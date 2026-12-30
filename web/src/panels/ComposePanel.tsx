import { useEffect, useMemo, useRef, useState } from 'react';
import { createElement } from 'react';
import {
  AlignCenter,
  ArrowDownToLine,
  BadgePercent,
  Bold,
  Brush,
  ChevronDown,
  ChevronUp,
  Circle,
  CircleDashed,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Crown,
  Download,
  Eraser,
  Eye,
  EyeOff,
  Flame,
  Folder,
  FolderMinus,
  FolderPlus,
  Gift,
  Grid3x3,
  Heart,
  Highlighter,
  ImagePlus,
  Italic,
  Lasso,
  Layers,
  Lock,
  MapPin,
  Minus,
  MoveUpRight,
  PaintBucket,
  Pen,
  Pencil,
  QrCode,
  RectangleHorizontal,
  Ruler,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Square,
  SquareDashedMousePointer,
  Star,
  ThumbsUp,
  Trash2,
  Triangle,
  Type,
  Unlock,
  WandSparkles,
  X,
  Zap,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import EditorShell from '../components/EditorShell';
import EditorCanvas from '../components/EditorCanvas';
import Filmstrip from '../components/Filmstrip';
import ContextMenu, { type ContextMenuItem } from '../components/ContextMenu';
import { ctx2d, downloadBlob, loadBitmap, makeCanvas, toBlob } from '../lib/canvas';
import { loadImage, getCachedImage } from '../lib/image-cache';
import {
  isBackground,
  type EraseHole,
  type GuideLine,
  type Layer,
  type LayerColorTag,
  type LayerMask,
  type LayerStyle,
  type OverlayLayer,
} from '../lib/layers';
import {
  copyLayersToClipboard,
  copySelectionToClipboard,
  getLayerClipboard,
  hasClipboardReadPermission,
  instantiateClipboardEntry,
  readImageFromOsClipboard,
  useLayerClipboard,
} from '../lib/layer-clipboard';
import {
  applyAdjustmentToCanvas,
  type AdjustmentKind,
  type AdjustmentParams,
} from '../lib/adjustments';
import {
  applyEraseHolesToCanvas,
  applyLayerStyleToCanvas,
  applyMaskToContentCanvas,
  ensureMaskImage,
  getLiveMask,
  getMaskSourceSync,
  hasActiveMask,
  hasActiveStyle,
  overlayExtraPad,
  setLiveMask,
  clearLiveMask,
} from '../lib/layer-effects';
import {
  ensureCustomFontsLoaded,
  ensureFontLoaded,
  listFonts,
  registerCustomFontFile,
  deleteCustomFont,
} from '../lib/fonts';
import { measureTextOverlay, paintTextOverlay } from '../lib/typography';
import {
  buildSelectionVisual,
  clampSelectionDelta,
  combineSelection,
  ellipseSelection,
  featherSelection,
  hasSelectionPixels,
  lassoSelection,
  pointInSelection,
  rectSelection,
  selectionFromCanvasAlpha,
  selectionToMaskCanvas,
  translateSelection,
  wandSelection,
  type SelectionMask,
  type SelectionOp,
} from '../lib/selection';
import {
  backgroundFile,
  flattenDocument,
  renderLayers,
} from '../lib/render-layers';
import {
  SHAPE_LABELS,
  SHAPE_ORDER,
  drawShape,
  isAspectLockedShape,
  isClosedShape,
  type ShapeKind,
  type ShapeStyle,
} from '../lib/shapes';
import {
  PEN_LABELS,
  PEN_ORDER,
  distanceToSegment,
  drawStroke,
  penAlpha,
  previewStrokeWidth,
  simplifyPoints,
  strokesBounds,
  strokesHit,
  translateStrokes,
  type DrawStroke,
  type PenKind,
  type StrokePoint,
} from '../lib/strokes';
import { useFiles, type PendingFile } from '../files';
import DesignDrawer, {
  type DesignDrawerTab,
  type DesignResourceView,
} from '../components/DesignDrawer';
import PageBar from '../components/PageBar';
import { DEFAULT_BRAND_KIT, loadBrandKit, type BrandKit, type BrandLogo } from '../lib/library';
import { brandLogoUrl } from '../lib/brand-kit';
import { resourceSvg, svgToDataUrl, type ResourceDef } from '../lib/resources';
import { importSvgFile } from '../lib/svg-import';
import type { TextPathConfig } from '../lib/text-path';
import { exportPageBlob, exportPdf } from '../lib/export-presets';
import { usePreview } from '../preview-context';
import { usePanelStatus, useStatus } from '../status-context';
import {
  extractPaletteFromSource,
  pushRecentColor,
  rgbToHex,
  type PaletteSwatch,
} from '../lib/color-analysis';
import PaletteStrip from '../components/PaletteStrip';
import NumberInput from '../components/NumberInput';
import QrModal from '../components/QrModal';
import GenFillModal from '../components/GenFillModal';
import InspectorTabs from '../components/InspectorTabs';
import { runGeminiGenFill, type GenFillResult } from '../lib/gen-fill';
import { getConfig as getGeminiConfig, isUnlocked as isGeminiUnlocked } from '../agent/key-store';
import { renderQrToDataUrl, type QrConfig } from '../lib/qr';
import { useToolMode } from '../tool-mode-context';
import { useShortcuts } from '../shortcuts-context';
import { useI18n } from '../i18n/I18nProvider';
import { wt } from '../i18n/locale';
import {
  ClientToolbar,
  NumberField,
  toFilmItems,
  useActiveImage,
  useFilePicker,
} from './common';

interface BaseOverlay {
  id: string;
  x: number;
  y: number;
  opacity: number;
  hidden: boolean;
  locked: boolean;
  blendMode?: string;
  groupId?: string | null;
  /** Góc xoay quanh tâm layer (độ). */
  rotation?: number;
  /** Lật ngang trước khi xoay. */
  mirror?: boolean;
  flipX?: boolean;
  flipY?: boolean;
  /** Lỗ tẩy đã khoét (hình/sticker). */
  eraseHoles?: EraseHole[];
  mask?: LayerMask;
  clippedTo?: string | null;
  style?: LayerStyle;
  lockAlpha?: boolean;
  fillOpacity?: number;
  blur?: number;
  colorTag?: LayerColorTag | null;
}

interface LayerGroup {
  id: string;
  name: string;
  collapsed: boolean;
  hidden: boolean;
  locked: boolean;
  opacity?: number;
  blendMode?: string;
}

interface TextOverlay extends BaseOverlay {
  type: 'text';
  text: string;
  fontSize: number;
  color: string;
  bold: boolean;
  italic: boolean;
  shadow: boolean;
  background: string | null;
  backgroundRadius?: number;
  outline?: string | null;
  outlineWidth?: number;
  fontId?: string;
  fontFamily?: string;
  fontWeight?: number;
  letterSpacing?: number;
  lineHeight?: number;
  textAlign?: 'left' | 'center' | 'right';
  boxWidth?: number;
  boxHeight?: number;
  autoFit?: boolean;
  textPath?: TextPathConfig;
}

interface LogoOverlay extends BaseOverlay {
  type: 'logo';
  url: string;
  name: string;
  width: number;
  height: number;
}

interface ShapeOverlay extends BaseOverlay {
  type: 'shape';
  shape: ShapeKind;
  width: number;
  height: number;
  fill: string | null;
  fillGradient?: { from: string; to: string; angle: number } | null;
  stroke: string | null;
  strokeWidth: number;
  strokeDash?: number[] | null;
  lineCap?: CanvasLineCap;
  lineJoin?: CanvasLineJoin;
  radius: number;
  /** Đường/mũi tên/cong: đảo hướng để giữ đúng chiều kéo. */
  invertX?: boolean;
  invertY?: boolean;
  shadow?: boolean;
  shadowBlur?: number;
  shadowColor?: string;
  shadowOffsetY?: number;
}

interface BrushOverlay extends BaseOverlay {
  type: 'brush';
  points: { x: number; y: number }[];
  color: string;
  width: number;
}

/** Mọi nét vẽ tay nằm chung một layer này. */
interface DrawOverlay extends BaseOverlay {
  type: 'draw';
  name?: string;
  strokes: DrawStroke[];
}

interface StickerOverlay extends BaseOverlay {
  type: 'sticker';
  icon: string;
  color: string;
  url: string;
  width: number;
  height: number;
}

interface ImageOverlay extends BaseOverlay {
  type: 'image';
  name: string;
  url: string;
  width: number;
  height: number;
  shadow?: boolean;
  shadowBlur?: number;
  shadowColor?: string;
  shadowOffsetY?: number;
  borderColor?: string;
  borderWidth?: number;
  qrConfig?: QrConfig;
  svgSource?: string;
  svgMeta?: { viewBox: string; width: number; height: number };
  /** Layer Retouch (Clone Stamp / Spot Healing) vẽ non-destructive. */
  isRetouch?: boolean;
}

interface AdjustOverlay extends BaseOverlay {
  type: 'adjust';
  adjustment: AdjustmentKind;
  params: AdjustmentParams;
  name?: string;
}

type Overlay =
  | TextOverlay
  | LogoOverlay
  | ShapeOverlay
  | BrushOverlay
  | DrawOverlay
  | StickerOverlay
  | ImageOverlay
  | AdjustOverlay;

const STICKERS: { id: string; label: string; Icon: LucideIcon }[] = [
  { id: 'star', get label() { return wt('compose.stickers.star'); }, Icon: Star },
  { id: 'heart', get label() { return wt('compose.stickers.heart'); }, Icon: Heart },
  { id: 'sparkles', get label() { return wt('compose.stickers.sparkles'); }, Icon: Sparkles },
  { id: 'flame', get label() { return wt('compose.stickers.flame'); }, Icon: Flame },
  { id: 'crown', get label() { return wt('compose.stickers.crown'); }, Icon: Crown },
  { id: 'gift', get label() { return wt('compose.stickers.gift'); }, Icon: Gift },
  { id: 'zap', get label() { return wt('compose.stickers.zap'); }, Icon: Zap },
  { id: 'badge', get label() { return wt('compose.stickers.badge'); }, Icon: BadgePercent },
  { id: 'thumbs', get label() { return wt('compose.stickers.thumbs'); }, Icon: ThumbsUp },
  { id: 'pin', get label() { return wt('compose.stickers.pin'); }, Icon: MapPin },
];

const stickerUrls = new Map<string, string>();

async function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error(wt('compose.errors.readFileFailed')));
    reader.readAsDataURL(file);
  });
}

async function stickerUrl(icon: string, color: string): Promise<string> {
  const key = `${icon}|${color}`;
  const cached = stickerUrls.get(key);
  if (cached) return cached;
  const entry = STICKERS.find((item) => item.id === icon) ?? STICKERS[0]!;
  const { renderToStaticMarkup } = await import('react-dom/server');
  const svg = renderToStaticMarkup(
    createElement(entry.Icon, {
      size: 128,
      color,
      strokeWidth: 1.9,
      fill: 'none',
    })
  );
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  stickerUrls.set(key, url);
  return url;
}

function textLayer(
  natural: { w: number; h: number },
  text: string,
  x: number,
  y: number,
  size: number,
  color = '#FFFFFF'
): TextOverlay {
  return {
    id: crypto.randomUUID(),
    type: 'text',
    text,
    x: Math.round(natural.w * x),
    y: Math.round(natural.h * y),
    fontSize: Math.max(14, Math.round(natural.w * size)),
    color,
    opacity: 1,
    bold: true,
    italic: false,
    shadow: true,
    background: null,
    hidden: false,
    locked: false,
  };
}

const TEMPLATES: {
  id: string;
  label: string;
  build: (n: { w: number; h: number }) => Overlay[];
}[] = [
  {
    id: 'sale',
    get label() {
      return wt('compose.templates.sale');
    },
    build: (n) => {
      const w = Math.round(n.w * 0.42);
      const h = Math.round(n.h * 0.11);
      const shape: ShapeOverlay = {
        id: crypto.randomUUID(),
        type: 'shape',
        shape: 'rect',
        x: Math.round(n.w * 0.05),
        y: Math.round(n.h * 0.06),
        width: w,
        height: h,
        fill: '#ef4444',
        stroke: null,
        strokeWidth: 0,
        radius: Math.round(n.w * 0.012),
        opacity: 0.95,
        hidden: false,
        locked: false,
      };
      return [shape, textLayer(n, wt('compose.templates.saleText'), 0.075, 0.075, 0.045)];
    },
  },
  {
    id: 'quote',
    get label() {
      return wt('compose.templates.quote');
    },
    build: (n) => [textLayer(n, wt('compose.templates.quoteText'), 0.1, 0.38, 0.055)],
  },
  {
    id: 'story',
    get label() {
      return wt('compose.templates.story');
    },
    build: (n) => [
      textLayer(n, wt('compose.templates.storyTitle'), 0.08, 0.08, 0.065),
      textLayer(n, wt('compose.templates.storyDesc'), 0.08, 0.83, 0.03),
    ],
  },
  {
    id: 'product',
    get label() {
      return wt('compose.templates.product');
    },
    build: (n) => [
      textLayer(n, wt('compose.templates.productTitle'), 0.06, 0.74, 0.042),
      textLayer(n, wt('compose.templates.productPrice'), 0.06, 0.82, 0.036, '#FFD166'),
    ],
  },
  {
    id: 'minimal',
    get label() {
      return wt('compose.templates.minimal');
    },
    build: (n) => [textLayer(n, wt('compose.templates.minimalText'), 0.14, 0.45, 0.045)],
  },
];

const PEN_ICONS: Record<PenKind, LucideIcon> = {
  brush: Brush,
  pen: Pen,
  marker: Highlighter,
  pencil: Pencil,
};

const PEN_SHORT: Record<PenKind, string> = {
  get brush() { return wt('compose.penShort.brush'); },
  get pen() { return wt('compose.penShort.pen'); },
  get marker() { return wt('compose.penShort.marker'); },
  get pencil() { return wt('compose.penShort.pencil'); },
};

const SHAPE_ICONS: Record<ShapeKind, LucideIcon> = {
  arrow: MoveUpRight,
  line: Minus,
  curve: CircleDashed,
  rect: RectangleHorizontal,
  square: Square,
  ellipse: CircleDashed,
  circle: Circle,
  triangle: Triangle,
  star: Star,
};

const OPACITY_PRESETS = [
  { get label() { return wt('compose.opacityPresets.solid'); }, value: 100 },
  { get label() { return wt('compose.opacityPresets.light'); }, value: 85 },
  { get label() { return wt('compose.opacityPresets.medium'); }, value: 65 },
  { get label() { return wt('compose.opacityPresets.semi'); }, value: 45 },
  { get label() { return wt('compose.opacityPresets.faint'); }, value: 25 },
  { get label() { return wt('compose.opacityPresets.minimal'); }, value: 10 },
];

const COLOR_SWATCHES = [
  '#f97316',
  '#ef4444',
  '#eab308',
  '#22c55e',
  '#3b82f6',
  '#a855f7',
  '#ffffff',
  '#111827',
];

/** Ô nhập số + select mức nhanh cho độ dày/độ mờ. */
function MeasureField({
  label,
  value,
  min,
  max,
  suffix = '',
  presets,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  suffix?: string;
  presets: { label: string; value: number }[];
  onChange: (value: number) => void;
}) {
  const { t } = useI18n();
  const rounded = Math.round(value);
  const matched = presets.some((preset) => preset.value === rounded)
    ? String(rounded)
    : '';
  return (
    <div className="field">
      <label>{label}</label>
      <div className="measure-row">
        <NumberInput
          className="input"
          min={min}
          max={max}
          step={1}
          value={rounded}
          onChange={onChange}
          aria-label={t('compose.measure.customAria', { label })}
        />
        <select
          className="select"
          value={matched}
          onChange={(e) => {
            if (e.target.value) onChange(Number(e.target.value));
          }}
          aria-label={t('compose.measure.quickAria', { label })}
        >
          <option value="">{t('compose.measure.customOption')}</option>
          {presets.map((preset) => (
            <option key={preset.value} value={preset.value}>
              {preset.label} · {preset.value}
              {suffix}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

const FONT = '"Be Vietnam Pro", "Segoe UI", sans-serif';

function boundsOf(
  ctx: CanvasRenderingContext2D,
  overlay: Overlay,
  scale = 1
): { x: number; y: number; w: number; h: number } {
  if (overlay.type === 'logo') {
    return {
      x: overlay.x,
      y: overlay.y,
      w: overlay.width * scale,
      h: overlay.height * scale,
    };
  }
  if (overlay.type === 'image') {
    return {
      x: overlay.x,
      y: overlay.y,
      w: overlay.width * scale,
      h: overlay.height * scale,
    };
  }
  if (overlay.type === 'shape') {
    return {
      x: overlay.x,
      y: overlay.y,
      w: overlay.width * scale,
      h: overlay.height * scale,
    };
  }
  if (overlay.type === 'sticker') {
    return {
      x: overlay.x,
      y: overlay.y,
      w: overlay.width * scale,
      h: overlay.height * scale,
    };
  }
  if (overlay.type === 'draw') {
    const box = strokesBounds(overlay.strokes);
    return {
      x: box.x * scale,
      y: box.y * scale,
      w: box.w * scale,
      h: box.h * scale,
    };
  }
  if (overlay.type === 'brush') {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const point of overlay.points) {
      minX = Math.min(minX, point.x);
      minY = Math.min(minY, point.y);
      maxX = Math.max(maxX, point.x);
      maxY = Math.max(maxY, point.y);
    }
    const pad = overlay.width * scale * 0.5;
    return {
      x: minX - pad,
      y: minY - pad,
      w: Math.max(1, maxX - minX + pad * 2),
      h: Math.max(1, maxY - minY + pad * 2),
    };
  }
  if (overlay.type === 'adjust') {
    return { x: 0, y: 0, w: 0, h: 0 };
  }
  const size = measureTextOverlay(overlay);
  return {
    x: overlay.x,
    y: overlay.y,
    w: Math.max(1, size.width * scale),
    h: Math.max(1, size.height * scale),
  };
}

function orient(ctx: CanvasRenderingContext2D, overlay: Overlay, scale = 1) {
  let rotation = overlay.rotation ?? 0;
  let mirror =
    typeof overlay.mirror === 'boolean'
      ? overlay.mirror
      : Boolean(overlay.flipX);
  if (typeof overlay.mirror !== 'boolean' && overlay.flipY) {
    rotation = 180 - rotation;
    mirror = !mirror;
  }
  if (!rotation && !mirror) return;
  const box = boundsOf(ctx, overlay, scale);
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  ctx.translate(cx, cy);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.scale(mirror ? -1 : 1, 1);
  ctx.translate(-cx, -cy);
}

function unrotatePoint(
  overlay: Overlay,
  box: { x: number; y: number; w: number; h: number },
  x: number,
  y: number
) {
  let rotation = overlay.rotation ?? 0;
  let mirror =
    typeof overlay.mirror === 'boolean'
      ? overlay.mirror
      : Boolean(overlay.flipX);
  if (typeof overlay.mirror !== 'boolean' && overlay.flipY) {
    rotation = 180 - rotation;
    mirror = !mirror;
  }
  if (!rotation && !mirror) return { x, y };
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  let dx = x - cx;
  let dy = y - cy;
  if (mirror) dx = -dx;
  const angle = (-rotation * Math.PI) / 180;
  return {
    x: cx + dx * Math.cos(angle) - dy * Math.sin(angle),
    y: cy + dx * Math.sin(angle) + dy * Math.cos(angle),
  };
}

function drawOverlayContent(
  ctx: CanvasRenderingContext2D,
  overlay: Overlay,
  bitmaps: Map<string, HTMLImageElement>,
  scale = 1
) {
  if (overlay.type === 'adjust') return;
  if (overlay.type === 'text') {
    paintTextOverlay(ctx, overlay, scale);
  } else if (overlay.type === 'logo') {
    const bitmap = bitmaps.get(overlay.id);
    if (bitmap) {
      ctx.drawImage(
        bitmap,
        overlay.x,
        overlay.y,
        overlay.width * scale,
        overlay.height * scale
      );
    }
  } else if (overlay.type === 'sticker') {
    const image = overlay.url ? getCachedImage(overlay.url) : null;
    if (image) {
      ctx.drawImage(
        image,
        overlay.x,
        overlay.y,
        overlay.width * scale,
        overlay.height * scale
      );
    }
  } else if (overlay.type === 'image') {
    const image = overlay.url ? getCachedImage(overlay.url) : null;
    if (image) {
      if (overlay.shadow) {
        ctx.shadowColor = overlay.shadowColor ?? 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = (overlay.shadowBlur ?? 18) * scale;
        ctx.shadowOffsetY = (overlay.shadowOffsetY ?? 8) * scale;
      }
      ctx.drawImage(
        image,
        overlay.x,
        overlay.y,
        overlay.width * scale,
        overlay.height * scale
      );
      if ((overlay.borderWidth ?? 0) > 0) {
        ctx.shadowColor = 'transparent';
        ctx.strokeStyle = overlay.borderColor ?? '#ffffff';
        ctx.lineWidth = (overlay.borderWidth ?? 0) * scale;
        ctx.strokeRect(
          overlay.x,
          overlay.y,
          overlay.width * scale,
          overlay.height * scale
        );
      }
    }
  } else if (overlay.type === 'draw') {
    for (const stroke of overlay.strokes) {
      drawStroke(ctx, stroke, scale);
    }
  } else if (overlay.type === 'brush') {
    if (overlay.points.length > 0) {
      ctx.beginPath();
      ctx.moveTo(overlay.points[0]!.x * scale, overlay.points[0]!.y * scale);
      for (let i = 1; i < overlay.points.length; i++) {
        ctx.lineTo(overlay.points[i]!.x * scale, overlay.points[i]!.y * scale);
      }
      ctx.strokeStyle = overlay.color;
      ctx.lineWidth = Math.max(1, overlay.width * scale);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
  } else {
    drawShape(
      ctx,
      {
        shape: overlay.shape,
        x: overlay.x,
        y: overlay.y,
        width: overlay.width,
        height: overlay.height,
        fill: overlay.fill,
        fillGradient: overlay.fillGradient ?? null,
        stroke: overlay.stroke,
        strokeWidth: overlay.strokeWidth,
        strokeDash: overlay.strokeDash ?? null,
        lineCap: overlay.lineCap,
        lineJoin: overlay.lineJoin,
        radius: overlay.radius,
        invertX: overlay.invertX,
        invertY: overlay.invertY,
        shadow: overlay.shadow,
        shadowBlur: overlay.shadowBlur,
        shadowColor: overlay.shadowColor,
        shadowOffsetY: overlay.shadowOffsetY,
      },
      scale
    );
  }
}

function maskSourceSize(source: CanvasImageSource): { w: number; h: number } {
  if (source instanceof HTMLCanvasElement) return { w: source.width, h: source.height };
  if (source instanceof HTMLImageElement) return { w: source.naturalWidth, h: source.naturalHeight };
  const value = source as unknown as { width?: number; height?: number };
  return { w: Number(value.width ?? 1), h: Number(value.height ?? 1) };
}

function blendModeOf(value: unknown): GlobalCompositeOperation {
  const blend = String(value ?? 'normal');
  return blend === 'normal' ? 'source-over' : (blend as GlobalCompositeOperation);
}

/** Vẽ một overlay kiểu đồng bộ (preview) — parity với render-layers.drawOverlay. */
function paintOverlay(
  ctx: CanvasRenderingContext2D,
  overlay: Overlay,
  bitmaps: Map<string, HTMLImageElement>,
  scale = 1
) {
  if (overlay.hidden || overlay.type === 'adjust') return;
  const holes =
    (overlay.type === 'shape' || overlay.type === 'sticker') &&
    Array.isArray(overlay.eraseHoles)
      ? overlay.eraseHoles
      : [];
  const maskActive = hasActiveMask(overlay);
  const styleActive = hasActiveStyle(overlay.style);
  const fillOpacity = Math.max(0, Math.min(1, Number(overlay.fillOpacity ?? 1)));
  const blur = Math.max(0, Number(overlay.blur ?? 0));

  if (holes.length === 0 && !maskActive && !styleActive) {
    ctx.save();
    ctx.globalAlpha = overlay.opacity * fillOpacity;
    ctx.globalCompositeOperation = blendModeOf(overlay.blendMode);
    if (blur > 0) ctx.filter = `blur(${blur * scale}px)`;
    orient(ctx, overlay, scale);
    drawOverlayContent(ctx, overlay, bitmaps, scale);
    ctx.restore();
    return;
  }

  const box = boundsOf(ctx, overlay, 1);
  const pad = Math.max(
    overlayExtraPad(overlay as unknown as Record<string, unknown>),
    holes.length > 0 ? 6 : 2
  );
  const width = Math.max(1, Math.ceil(box.w + pad * 2));
  const height = Math.max(1, Math.ceil(box.h + pad * 2));
  const content = makeCanvas(width, height);
  const cctx = ctx2d(content);
  cctx.save();
  cctx.translate(-(box.x - pad), -(box.y - pad));
  if (blur > 0) cctx.filter = `blur(${blur}px)`;
  drawOverlayContent(
    cctx,
    {
      ...overlay,
      eraseHoles: [],
      mask: undefined,
      style: undefined,
      fillOpacity: 1,
      opacity: 1,
      blendMode: 'normal',
      rotation: 0,
      mirror: false,
      flipX: false,
      flipY: false,
      hidden: false,
    } as Overlay,
    bitmaps,
    1
  );
  cctx.restore();

  if (holes.length > 0) applyEraseHolesToCanvas(content, holes, box.w, box.h, pad);
  if (maskActive) {
    const maskSource = getMaskSourceSync(overlay);
    if (maskSource) {
      const size = maskSourceSize(maskSource);
      if (size.w > 0 && size.h > 0) {
        applyMaskToContentCanvas(content, maskSource, box.x - pad, box.y - pad, size.w, size.h);
      }
    }
  }
  const finalCanvas = applyLayerStyleToCanvas(
    content,
    overlay as unknown as Record<string, unknown>,
    { w: box.w, h: box.h },
    pad,
    fillOpacity
  );
  ctx.save();
  ctx.globalAlpha = overlay.opacity;
  ctx.globalCompositeOperation = blendModeOf(overlay.blendMode);
  orient(ctx, overlay, scale);
  ctx.drawImage(
    finalCanvas,
    (box.x - pad) * scale,
    (box.y - pad) * scale,
    finalCanvas.width * scale,
    finalCanvas.height * scale
  );
  ctx.restore();
}

function applyAdjustmentOverlay(ctx: CanvasRenderingContext2D, overlay: AdjustOverlay) {
  if (overlay.hidden) return;
  const params = overlay.params as { size?: number; data?: number[] };
  if (overlay.adjustment === 'lut' && (!params?.size || !params?.data?.length)) return;
  const maskSource = hasActiveMask(overlay) ? getMaskSourceSync(overlay) : null;
  applyAdjustmentToCanvas(ctx, overlay.adjustment, overlay.params, maskSource);
}

function drawWithClips(
  ctx: CanvasRenderingContext2D,
  overlay: Overlay,
  children: Overlay[] | undefined,
  bitmaps: Map<string, HTMLImageElement>,
  scale: number
) {
  if (overlay.type === 'adjust') {
    applyAdjustmentOverlay(ctx, overlay);
    return;
  }
  paintOverlay(ctx, overlay, bitmaps, scale);
  if (!children || children.length === 0) return;
  const visibleChildren = children.filter((child) => !child.hidden && child.type !== 'adjust');
  if (visibleChildren.length === 0) return;
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  const baseCanvas = makeCanvas(width, height);
  const bctx = ctx2d(baseCanvas);
  paintOverlay(bctx, overlay, bitmaps, scale);
  for (const child of visibleChildren) {
    const childCanvas = makeCanvas(width, height);
    const cctx = ctx2d(childCanvas);
    paintOverlay(cctx, child, bitmaps, scale);
    cctx.save();
    cctx.globalCompositeOperation = 'destination-in';
    cctx.drawImage(baseCanvas, 0, 0);
    cctx.restore();
    ctx.drawImage(childCanvas, 0, 0);
  }
}

function drawScope(
  ctx: CanvasRenderingContext2D,
  overlays: Overlay[],
  groups: LayerGroup[],
  bitmaps: Map<string, HTMLImageElement>,
  scale = 1
) {
  const groupById = new Map(groups.map((group) => [group.id, group]));
  const drawn = new Set<string>();
  const items: Array<
    | { kind: 'layer'; overlay: Overlay }
    | { kind: 'group'; group: LayerGroup; children: Overlay[] }
  > = [];

  for (const overlay of overlays) {
    const group = overlay.groupId ? groupById.get(overlay.groupId) : undefined;
    if (!group) {
      items.push({ kind: 'layer', overlay });
      continue;
    }
    if (drawn.has(group.id)) continue;
    drawn.add(group.id);
    items.push({
      kind: 'group',
      group,
      children: overlays.filter((child) => child.groupId === group.id),
    });
  }

  const clipChildren = new Map<string, Overlay[]>();
  for (const overlay of overlays) {
    if (overlay.clippedTo) {
      const list = clipChildren.get(overlay.clippedTo) ?? [];
      list.push(overlay);
      clipChildren.set(overlay.clippedTo, list);
    }
  }

  for (const item of items) {
    if (item.kind === 'layer') {
      if (item.overlay.hidden || item.overlay.clippedTo) continue;
      drawWithClips(ctx, item.overlay, clipChildren.get(item.overlay.id), bitmaps, scale);
      continue;
    }
    const { group, children } = item;
    if (group.hidden) continue;
    const offscreen = makeCanvas(ctx.canvas.width, ctx.canvas.height);
    const octx = ctx2d(offscreen);
    drawScope(octx, children, [], bitmaps, scale);
    ctx.save();
    ctx.globalAlpha = group.opacity ?? 1;
    ctx.globalCompositeOperation = blendModeOf(group.blendMode);
    ctx.drawImage(offscreen, 0, 0);
    ctx.restore();
  }
}

function drawAll(
  ctx: CanvasRenderingContext2D,
  overlays: Overlay[],
  groups: LayerGroup[],
  bitmaps: Map<string, HTMLImageElement>,
  scale = 1
) {
  drawScope(ctx, overlays, groups, bitmaps, scale);
}
function hit(
  ctx: CanvasRenderingContext2D,
  overlays: Overlay[],
  x: number,
  y: number
): Overlay | null {
  // Dung sai theo pixel màn hình: tay/chuột cảm ứng dễ chọn nét hơn.
  const rect = ctx.canvas.getBoundingClientRect();
  const viewScale = Math.max(0.05, rect.width / Math.max(1, ctx.canvas.width));
  const coarse =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const tolerance = Math.max(2, (coarse ? 10 : 3) / viewScale);
  for (let i = overlays.length - 1; i >= 0; i--) {
    const overlay = overlays[i]!;
    if (overlay.hidden || overlay.locked || overlay.type === 'adjust') continue;
    const box = boundsOf(ctx, overlay);
    const point = unrotatePoint(overlay, box, x, y);
    const inside =
      point.x >= box.x &&
      point.x <= box.x + box.w &&
      point.y >= box.y &&
      point.y <= box.y + box.h;
    if (!inside) continue;
    // Nét vẽ: chỉ chọn khi click trúng nét để không chắn thao tác khác.
    if (overlay.type === 'draw') {
      if (strokesHit(overlay.strokes, point.x, point.y, tolerance)) return overlay;
      continue;
    }
    if (overlay.type === 'brush') {
      const stroke: DrawStroke = {
        id: overlay.id,
        pen: 'brush',
        color: overlay.color,
        width: overlay.width,
        opacity: 1,
        points: overlay.points,
      };
      if (strokesHit([stroke], point.x, point.y, tolerance)) return overlay;
      continue;
    }
    return overlay;
  }
  return null;
}

export default function ComposePanel() {
  const { t } = useI18n();
  const image = useActiveImage();
  const filesApi = useFiles();
  const { setLayers, setGroups: setDocGroups, setActiveLayerId, flush } = image;
  const { setPreviewFile } = usePreview();
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const { mode, modeSeq, setMode } = useToolMode();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const { notify } = useStatus();
  usePanelStatus({ error });
  const [palette, setPalette] = useState<PaletteSwatch[]>([]);
  const [eyedropHover, setEyedropHover] = useState<{
    hex: string;
    x: number;
    y: number;
  } | null>(null);
  const [qrModal, setQrModal] = useState<{
    open: boolean;
    editId: string | null;
    initial: QrConfig | null;
  }>({ open: false, editId: null, initial: null });

  useEffect(() => {
    const onOpenQr = () =>
      setQrModal({ open: true, editId: null, initial: null });
    window.addEventListener('it:open-qr', onOpenQr);
    return () => window.removeEventListener('it:open-qr', onOpenQr);
  }, []);
  const [tick, setTick] = useState(0);
  const [canvasMenu, setCanvasMenu] = useState<{
    x: number;
    y: number;
    id: string | null;
  } | null>(null);
  const guidesRef = useRef<{
    x: number | null;
    y: number | null;
  } | null>(null);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [penKind, setPenKind] = useState<PenKind>('brush');
  const [eraser, setEraser] = useState(false);
  const [drawColor, setDrawColor] = useState('#f97316');
  const [drawWidth, setDrawWidth] = useState(0);
  const [drawOpacity, setDrawOpacity] = useState(100);
  const [shapeKind, setShapeKind] = useState<ShapeKind>('arrow');
  const [shapeFill, setShapeFill] = useState(true);
  const [editTab, setEditTab] = useState<'draw' | 'add' | 'layer' | 'effects'>('draw');
  const lastModeSeqRef = useRef(modeSeq);
  useEffect(() => {
    if (modeSeq === lastModeSeqRef.current) return;
    lastModeSeqRef.current = modeSeq;
    if (mode === 'select') setEditTab('layer');
  }, [mode, modeSeq]);
  const [designOpen, setDesignOpen] = useState(false);
  const [designTab, setDesignTab] = useState<DesignDrawerTab>('templates');
  const [designResourceView, setDesignResourceView] = useState<DesignResourceView>('templates');
  const [brandKit, setBrandKit] = useState<BrandKit>(() => ({
    ...DEFAULT_BRAND_KIT,
    colors: [],
    fonts: [],
    logos: [],
  }));
  const [bgVersion, setBgVersion] = useState(0);
  // v2.4: vùng chọn, mask, guides/grid, adjustment presets
  const selectionRef = useRef<SelectionMask | null>(null);
  const selectionVisualRef = useRef<{
    fill: HTMLCanvasElement;
    boundary: Path2D;
  } | null>(null);
  const selectDraftRef = useRef<{
    mode: 'marquee' | 'ellipse' | 'lasso';
    start: { x: number; y: number };
    current: { x: number; y: number };
    points: { x: number; y: number }[];
    shift: boolean;
    alt: boolean;
  } | null>(null);
  const selectionMoveRef = useRef<{
    base: SelectionMask;
    start: { x: number; y: number };
    startClient: { x: number; y: number };
    dx: number;
    dy: number;
    moved: boolean;
    wandClick?: { x: number; y: number };
  } | null>(null);
  const [hasSelection, setHasSelection] = useState(false);
  const [selectionTick, setSelectionTick] = useState(0);
  const [featherPx, setFeatherPx] = useState(0);
  const [wandTolerance, setWandTolerance] = useState(32);
  const layerClipboard = useLayerClipboard();
  const [maskEditId, setMaskEditId] = useState<string | null>(null);
  const [genFillOpen, setGenFillOpen] = useState(false);

  useEffect(() => {
    const onOpenGenFill = () => {
      if (selectionRef.current && hasSelectionPixels(selectionRef.current)) {
        setGenFillOpen(true);
      } else {
        notify(t('compose.notify.needSelectionForGenFill'), 'warn');
      }
    };
    window.addEventListener('it:open-genfill', onOpenGenFill);
    return () => window.removeEventListener('it:open-genfill', onOpenGenFill);
  }, [notify]);

  // Phím mũi tên để dịch chuyển vùng chọn từng pixel (Shift = 10px).
  useEffect(() => {
    if (!hasSelection) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const mask = selectionRef.current;
      if (!mask || !hasSelectionPixels(mask)) return;
      const step = event.shiftKey ? 10 : 1;
      let dx = 0;
      let dy = 0;
      if (event.key === 'ArrowLeft') dx = -step;
      else if (event.key === 'ArrowRight') dx = step;
      else if (event.key === 'ArrowUp') dy = -step;
      else if (event.key === 'ArrowDown') dy = step;
      else return;
      event.preventDefault();
      const next = translateSelection(mask, dx, dy);
      if (next !== mask) applySelectionMask(next);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hasSelection]);
  const maskPaintRef = useRef<{
    layerId: string;
    canvas: HTMLCanvasElement;
    last: { x: number; y: number };
    erase: boolean;
    width: number;
    opacity: number;
    color: string;
  } | null>(null);
  const styleClipboardRef = useRef<LayerStyle | null>(null);
  const [guides, setGuides] = useState<GuideLine[]>([]);
  const [rulersVisible, setRulersVisible] = useState(false);
  const [gridVisible, setGridVisible] = useState(false);
  const [gridSize, setGridSize] = useState(24);

  const key = image.active?.key ?? null;
  const pages = image.active?.pages ?? [];
  const activePageId = image.active?.activePageId ?? '';
  const activePage = pages.find((page) => page.id === activePageId) ?? pages[0] ?? null;
  const isDesignDoc = Boolean(image.active?.isDesign);

  const overlays = useMemo(
    () =>
      (image.active?.layers ?? []).filter(
        (layer) => !isBackground(layer)
      ) as unknown as Overlay[],
    [image.active?.layers]
  );
  const groups = useMemo(
    () => image.active?.groups ?? [],
    [image.active?.groups]
  );
  const selected = image.active?.activeLayerId ?? null;
  const selectedGroup =
    selected && groups.some((group) => group.id === selected) ? selected : null;

  const setSelected = (id: string | null) => {
    if (key) setActiveLayerId(key, id);
  };

  const setOverlays = (
    updater: Overlay[] | ((prev: Overlay[]) => Overlay[])
  ) => {
    if (!key) return;
    const next = typeof updater === 'function' ? updater(overlays) : updater;
    setLayers(key, next as unknown as OverlayLayer[]);
    setDone(false);
  };

  const setGroups = (
    updater: LayerGroup[] | ((prev: LayerGroup[]) => LayerGroup[])
  ) => {
    if (!key) return;
    const next = typeof updater === 'function' ? updater(groups) : updater;
    setDocGroups(key, next);
  };

  function groupFor(overlay: Overlay): LayerGroup | null {
    if (!overlay.groupId) return null;
    return groups.find((group) => group.id === overlay.groupId) ?? null;
  }

  function groupHidden(overlay: Overlay): boolean {
    return Boolean(groupFor(overlay)?.hidden);
  }

  function groupLocked(overlay: Overlay): boolean {
    return Boolean(groupFor(overlay)?.locked);
  }

  const overlayRef = useRef<HTMLCanvasElement>(null);
  const bgCanvas = useRef<HTMLCanvasElement | null>(null);
  const bitmaps = useRef<Map<string, HTMLImageElement>>(new Map());
  const logoInput = useRef<HTMLInputElement>(null);
  const fontInput = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const drag = useRef<{
    mode: 'move' | 'resize' | 'rotate' | 'group' | 'erase';
    id: string;
    startX: number;
    startY: number;
    overlay: Overlay;
    box: { x: number; y: number; w: number; h: number };
    groupStart?: Map<string, { x: number; y: number }>;
    startRotation?: number;
    startAngle?: number;
    targetsX?: number[];
    targetsY?: number[];
    lastX?: number;
    lastY?: number;
    shift?: boolean;
    moved?: boolean;
  } | null>(null);
  const eraseRef = useRef<{
    parts: Map<string, StrokePoint[][]>;
    holes: Map<string, EraseHole[]>;
    overlayIds: Set<string>;
    moved: boolean;
    last?: { x: number; y: number };
  } | null>(null);
  const liveRef = useRef<HTMLCanvasElement>(null);
  const strokeRef = useRef<{ value: DrawStroke; drawn: number } | null>(null);
  const shapeDraftRef = useRef<{
    start: { x: number; y: number };
    current: { x: number; y: number };
  } | null>(null);
  const rafRef = useRef<number | null>(null);
  const previewToken = useRef(0);
  const picker = useFilePicker(image.addFiles);
  const [docViewReadyKey, setDocViewReadyKey] = useState("");

  useEffect(() => {
    let alive = true;
    void loadBrandKit().then((kit) => {
      if (alive) setBrandKit(kit);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    try {
      const requested = localStorage.getItem('it_design_open');
      if (!requested) return;
      localStorage.removeItem('it_design_open');
      if (requested === 'templates') openDesign('templates');
      else if (requested === 'pages') openDesign('pages');
      else if (requested === 'brand') openDesign('brand');
      else if (requested === 'data') openDesign('data');
      else if (requested === 'io') openDesign('io');
      else if (requested === 'resources') openDesign('templates', 'resources');
    } catch {
      /* bỏ qua */
    }
  }, []);

  const selectedOverlay =
    overlays.find((overlay) => overlay.id === selected) ?? null;
  const menuOverlay = canvasMenu?.id
    ? (overlays.find((overlay) => overlay.id === canvasMenu.id) ?? null)
    : null;

  const drawWidthValue =
    drawWidth > 0 ? drawWidth : Math.max(2, Math.round((natural?.w ?? 1200) * 0.008));
  const drawOpacityValue = Math.max(0.05, Math.min(1, drawOpacity / 100));

  const widthPresets = useMemo(() => {
    const base = Math.max(1, Math.round((natural?.w ?? 1200) / 125));
    return [
      { label: t('compose.widthPresets.thin'), value: Math.max(1, Math.round(base * 0.35)) },
      { label: t('compose.widthPresets.medium'), value: base },
      { label: t('compose.widthPresets.thick'), value: Math.max(2, Math.round(base * 2)) },
      { label: t('compose.widthPresets.extraThick'), value: Math.max(3, Math.round(base * 4)) },
    ];
  }, [natural?.w, t]);

  // Nạp font để canvas và preview khớp nhau.
  useEffect(() => {
    void document.fonts
      .load(`700 24px ${FONT}`)
      .then(() => setTick((value) => value + 1));
    void ensureCustomFontsLoaded().then(() => setTick((value) => value + 1));
  }, []);

  // Nạp trước mask + font tuỳ chỉnh cho text layer.
  useEffect(() => {
    let cancelled = false;
    const tasks: Promise<unknown>[] = [];
    for (const overlay of overlays) {
      if (overlay.mask?.ref) tasks.push(ensureMaskImage(overlay.mask.ref));
      if (overlay.type === 'text' && overlay.fontId) {
        tasks.push(ensureFontLoaded(overlay.fontId));
      }
    }
    if (tasks.length > 0) {
      void Promise.all(tasks).then(() => {
        if (!cancelled) setTick((value) => value + 1);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [overlays]);

  // Option "Thiết kế" trên rail: mở DesignDrawer khi đang ở Edit.
  useEffect(() => {
    const onOpenDesign = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          tab?: DesignDrawerTab;
          resourceView?: DesignResourceView;
        }>
      ).detail;
      openDesign(
        detail?.tab ?? 'templates',
        detail?.resourceView ?? 'templates'
      );
    };
    window.addEventListener('it:open-design', onOpenDesign);
    return () => window.removeEventListener('it:open-design', onOpenDesign);
  }, []);

  // Lưu/nạp thước, guide, grid theo từng trang (mirror localStorage v2.4 cho trang active).
  const docViewKey =
    key && activePageId ? `it_docview_${key}_${activePageId}` : key ? `it_docview_${key}` : "";
  useEffect(() => {
    if (!key) {
      setGuides([]);
      setRulersVisible(false);
      setGridVisible(false);
      setGridSize(24);
      setDocViewReadyKey("");
      return;
    }
    try {
      const rawPage = docViewKey ? localStorage.getItem(docViewKey) : null;
      const rawLegacy = localStorage.getItem(`it_docview_${key}`);
      const raw = rawPage ?? rawLegacy;
      if (raw) {
        const saved = JSON.parse(raw) as {
          guides?: GuideLine[];
          rulers?: boolean;
          gridVisible?: boolean;
          gridSize?: number;
        };
        setGuides(Array.isArray(saved.guides) ? saved.guides : []);
        setRulersVisible(Boolean(saved.rulers));
        setGridVisible(Boolean(saved.gridVisible));
        setGridSize(Number(saved.gridSize) > 0 ? Number(saved.gridSize) : 24);
      } else {
        setGuides([]);
        setRulersVisible(false);
        setGridVisible(false);
        setGridSize(24);
      }
    } catch {
      /* bỏ qua */
    } finally {
      setDocViewReadyKey(docViewKey);
    }
  }, [key, activePageId]);

  useEffect(() => {
    if (!key || !docViewKey) return;
    if (docViewReadyKey !== docViewKey) return;
    try {
      const payload = JSON.stringify({ guides, rulers: rulersVisible, gridVisible, gridSize });
      localStorage.setItem(docViewKey, payload);
      if (activePageId) localStorage.setItem(`it_docview_${key}`, payload);
    } catch {
      /* bỏ qua */
    }
  }, [docViewReadyKey, docViewKey, key, activePageId, guides, rulersVisible, gridVisible, gridSize]);

  // Lệnh từ Command Palette / nơi khác gửi vào editor.
  useEffect(() => {
    const onAction = (event: Event) => {
      const action = String((event as CustomEvent<unknown>).detail ?? '');
      switch (action) {
        case 'select-all':
          selectAll();
          break;
        case 'deselect':
          applySelectionMask(null);
          break;
        case 'fill':
          void fillSelection(false);
          break;
        case 'gradient':
          void fillSelection(true);
          break;
        case 'delete-selection':
          void deleteSelection();
          break;
        case 'copy-selection':
          void copySelection(false);
          break;
        case 'cut-selection':
          void copySelection(true);
          break;
        case 'paste-selection':
          void pasteSmart();
          break;
        case 'mask-from-selection':
          void maskFromSelection();
          break;
        case 'merge-down':
          void mergeDown();
          break;
        case 'toggle-rulers':
          setRulersVisible((value) => !value);
          break;
        case 'toggle-grid':
          setGridVisible((value) => !value);
          break;
        case 'clear-guides':
          setGuides([]);
          break;
        case 'upload-font':
          fontInput.current?.click();
          break;
        case 'open-design-templates':
          openDesign('templates');
          break;
        case 'open-design-resources':
          openDesign('templates', 'resources');
          break;
        case 'open-design-pages':
        case 'new-design':
        case 'magic-resize':
          openDesign('pages');
          break;
        case 'open-design-brand':
        case 'brand-kit':
          openDesign('brand');
          break;
        case 'open-design-data':
        case 'merge-csv':
          openDesign('data');
          break;
        case 'open-design-io':
        case 'import-svg':
        case 'export-svg':
          openDesign('io');
          break;
        case 'text-path':
          setEditTab('layer');
          notify(t('compose.notify.textPathHint'), 'info');
          break;
        case 'open-properties':
          setEditTab('layer');
          if (mode !== 'select' && !maskEditId) setMode('select');
          break;
        case 'add-page': {
          if (!key || !isDesignDoc) break;
          const id = filesApi.addPage(key);
          if (id) notify(t('compose.notify.addedBlankPage'), 'success');
          else notify(t('compose.notify.pageLimitReached'), 'warn');
          break;
        }
        case 'duplicate-page': {
          if (!key || !activePageId || !isDesignDoc) break;
          const id = filesApi.addPage(key, { duplicateOf: activePageId });
          if (id) notify(t('compose.notify.duplicatedPage'), 'success');
          break;
        }
        case 'delete-page': {
          if (!key || !activePageId || pages.length <= 1 || !isDesignDoc) break;
          filesApi.deletePage(key, activePageId);
          notify(t('compose.notify.deletedPage'), 'success');
          break;
        }
        case 'next-page': {
          if (!key || !isDesignDoc) break;
          const index = pages.findIndex((page) => page.id === activePageId);
          if (index >= 0 && index < pages.length - 1) {
            filesApi.setActivePage(key, pages[index + 1]!.id);
          }
          break;
        }
        case 'prev-page': {
          if (!key || !isDesignDoc) break;
          const index = pages.findIndex((page) => page.id === activePageId);
          if (index > 0) filesApi.setActivePage(key, pages[index - 1]!.id);
          break;
        }
        default:
          break;
      }
    };
    window.addEventListener('it:compose-action', onAction);
    return () => window.removeEventListener('it:compose-action', onAction);
  });

  // Đồng bộ thước/guide/lưới khi Agent hoặc nơi khác đổi localStorage.
  useEffect(() => {
    const onDocView = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          key?: string;
          view?: {
            guides?: unknown;
            rulers?: unknown;
            gridVisible?: unknown;
            gridSize?: unknown;
          };
        }>
      ).detail;
      if (!key || !detail || detail.key !== key || !detail.view) return;
      const view = detail.view;
      if (Array.isArray(view.guides)) setGuides(view.guides as GuideLine[]);
      if (typeof view.rulers === 'boolean') setRulersVisible(view.rulers);
      if (typeof view.gridVisible === 'boolean') setGridVisible(view.gridVisible);
      if (Number(view.gridSize) > 0) setGridSize(Number(view.gridSize));
    };
    window.addEventListener('it:docview-changed', onDocView);
    return () => window.removeEventListener('it:docview-changed', onDocView);
  }, [key]);

  // Nhận sự kiện magic resize để scale guide của trang hiện tại.
  useEffect(() => {
    const onResized = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          key?: string;
          pageId?: string;
          sx?: number;
          sy?: number;
        }>
      ).detail;
      if (!detail || !key || detail.key !== key || detail.pageId !== activePageId) return;
      const sx = Number(detail.sx) > 0 ? Number(detail.sx) : 1;
      const sy = Number(detail.sy) > 0 ? Number(detail.sy) : 1;
      setGuides((prev) =>
        prev.map((guide) => ({
          ...guide,
          pos:
            guide.axis === "x"
              ? Math.round(guide.pos * sx)
              : Math.round(guide.pos * sy),
        }))
      );
    };
    window.addEventListener("it:page-resized", onResized);
    return () => window.removeEventListener("it:page-resized", onResized);
  }, [key, activePageId]);

  // Cầu nối Agent (Gemini BYOK) -> thao tác vùng chọn/mask trên editor đang mở.
  useEffect(() => {
    const onAgentCommand = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          id?: string;
          action?: string;
          payload?: Record<string, unknown>;
        }>
      ).detail;
      if (!detail?.id || !detail.action) return;
      const commandId = detail.id;
      const respond = (result: Record<string, unknown>) => {
        window.dispatchEvent(
          new CustomEvent('it:agent-response', {
            detail: { id: commandId, ...result },
          })
        );
      };
      void (async () => {
        const payload = detail.payload ?? {};
        const num = (name: string, fallback: number) => {
          const value = Number(payload[name]);
          return Number.isFinite(value) ? value : fallback;
        };
        switch (detail.action) {
          case 'select-region': {
            if (!natural) throw new Error(t('compose.errors.noImage'));
            const shape = String(payload.shape ?? 'rect');
            let next: SelectionMask;
            if (shape === 'polygon') {
              const rawPoints = Array.isArray(payload.points) ? payload.points : [];
              const points = rawPoints.map((point) => {
                const record = (
                  point && typeof point === 'object' ? point : {}
                ) as Record<string, unknown>;
                return { x: Number(record.x) || 0, y: Number(record.y) || 0 };
              });
              if (points.length < 3) throw new Error(t('compose.errors.polygonMinPoints'));
              next = lassoSelection(natural.w, natural.h, points);
            } else {
              const x = num('x', 0);
              const y = num('y', 0);
              const width = num('width', natural.w);
              const height = num('height', natural.h);
              next =
                shape === 'ellipse'
                  ? ellipseSelection(natural.w, natural.h, x, y, x + width, y + height)
                  : rectSelection(natural.w, natural.h, x, y, x + width, y + height);
            }
            const feather = Math.max(0, Math.round(num('feather', 0)));
            if (feather > 0) next = featherSelection(next, feather);
            const opRaw = String(payload.op ?? 'new');
            const op: SelectionOp =
              opRaw === 'add' || opRaw === 'subtract' || opRaw === 'intersect'
                ? opRaw
                : 'new';
            const combined = combineSelection(selectionRef.current, next, op);
            applySelectionMask(combined.w > 0 && combined.h > 0 ? combined : null);
            respond({
              ok: true,
              bounds: { x: combined.x, y: combined.y, w: combined.w, h: combined.h },
              op,
            });
            break;
          }
          case 'fill-selection': {
            if (!selectionRef.current || !hasSelectionPixels(selectionRef.current)) {
              throw new Error(t('compose.errors.noSelection'));
            }
            const gradient = payload.mode === 'gradient';
            await fillSelection(gradient);
            respond({ ok: true, mode: gradient ? 'gradient' : 'solid' });
            break;
          }
          case 'delete-selection': {
            if (!selectionRef.current) throw new Error(t('compose.errors.noSelection'));
            await deleteSelection();
            respond({ ok: true });
            break;
          }
          case 'mask-from-selection': {
            if (!selectionRef.current) throw new Error(t('compose.errors.noSelection'));
            await maskFromSelection();
            respond({ ok: true });
            break;
          }
          case 'generative-fill': {
            if (!selectionRef.current || !hasSelectionPixels(selectionRef.current)) {
              throw new Error(t('compose.errors.noSelectionGenFill'));
            }
            const promptText = String(payload.prompt ?? '').trim();
            if (!promptText) throw new Error(t('compose.errors.missingPromptGenFill'));
            const cfg = isGeminiUnlocked() ? getGeminiConfig() : null;
            if (!cfg) throw new Error(t('compose.errors.geminiLocked'));
            const composite = currentCompositeCanvas();
            if (!composite) throw new Error(t('compose.errors.noImage'));
            const featherVal = Number(payload.feather ?? 4);
            const ctrl = new AbortController();
            const res = await runGeminiGenFill(
              cfg,
              composite,
              selectionRef.current,
              promptText,
              Number.isFinite(featherVal) ? Math.max(0, Math.min(24, featherVal)) : 4,
              ctrl.signal,
            );
            commitGenFill(res);
            respond({
              ok: true,
              label: res.label,
              model: res.model,
              cost: res.cost,
              width: res.width,
              height: res.height,
            });
            break;
          }
          default:
            respond({ ok: false, error: t('compose.errors.unsupportedCommand', { action: String(detail.action ?? '') }) });
        }
      })().catch((error) => {
        respond({ ok: false, error: error instanceof Error ? error.message : String(error) });
      });
    };
    window.addEventListener('it:agent-command', onAgentCommand);
    return () => window.removeEventListener('it:agent-command', onAgentCommand);
  });

  useEffect(() => {
    const current = bitmaps.current;
    return () => {
      current.clear();
    };
  }, []);

  useEffect(() => {
    bitmaps.current.clear();
    setDone(false);
    setError(null);
  }, [image.active?.key, activePageId]);

  useEffect(() => {
    selectionRef.current = null;
    selectionVisualRef.current = null;
    setHasSelection(false);
    strokeRef.current = null;
    shapeDraftRef.current = null;
    selectDraftRef.current = null;
    selectionMoveRef.current = null;
    maskPaintRef.current = null;
    setMaskEditId(null);
    drag.current = null;
    guidesRef.current = null;
    cancelLiveFrame();
    clearLive();
  }, [activePageId]);

  // Đổi chế độ/ảnh thì bỏ nét đang vẽ dở, tránh preview nằm lại trên canvas.
  useEffect(() => {
    if (mode !== 'brush') strokeRef.current = null;
    if (mode !== 'shape') shapeDraftRef.current = null;
    selectionMoveRef.current = null;
    guidesRef.current = null;
    cancelLiveFrame();
    clearLive();
  }, [mode, image.active?.key, activePageId]);
  // Cache ảnh nền để mỗi frame kéo/thả chỉ cần drawImage, không render lại layer.
  const backgroundLayer = image.active?.layers.find(isBackground);
  useEffect(() => {
    let cancelled = false;
    bgCanvas.current = null;
    if (!natural || !backgroundLayer) {
      setBgVersion((value) => value + 1);
      return;
    }
    const canvas = makeCanvas(natural.w, natural.h);
    const ctx = ctx2d(canvas);
    void renderLayers(ctx, [backgroundLayer], [], 1)
      .then(() => {
        if (cancelled) return;
        bgCanvas.current = canvas;
        setPalette(extractPaletteFromSource(canvas, 6));
        setBgVersion((value) => value + 1);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [
    natural?.w,
    natural?.h,
    backgroundLayer?.url,
    backgroundLayer?.maskUrl,
    backgroundLayer?.hidden,
  ]);

  /** Vẽ nền + layer + grid/guides + vùng chọn + khung chọn. */
  function paintScene(
    list: Overlay[],
    selection: Overlay | null,
    guideState: { x: number | null; y: number | null } | null
  ) {
    const canvas = overlayRef.current;
    if (!canvas || !natural) return;
    if (canvas.width !== natural.w || canvas.height !== natural.h) {
      canvas.width = natural.w;
      canvas.height = natural.h;
    }
    const ctx = ctx2d(canvas, true);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (bgCanvas.current) {
      ctx.drawImage(bgCanvas.current, 0, 0, canvas.width, canvas.height);
    }
    const visible = list.filter((overlay) => !groupHidden(overlay));
    drawAll(ctx, visible, groups, bitmaps.current);

    const rect = canvas.getBoundingClientRect();
    const viewScale = Math.max(0.05, rect.width / Math.max(1, natural.w));

    // Grid (chỉ preview)
    if (gridVisible && gridSize > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.13)';
      ctx.lineWidth = Math.max(0.5, 0.7 / viewScale);
      ctx.beginPath();
      for (let x = gridSize; x < natural.w; x += gridSize) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, natural.h);
      }
      for (let y = gridSize; y < natural.h; y += gridSize) {
        ctx.moveTo(0, y);
        ctx.lineTo(natural.w, y);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Guides cố định
    if (guides.length > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(91, 140, 255, 0.85)';
      ctx.lineWidth = Math.max(1, 1 / viewScale);
      for (const guide of guides) {
        ctx.beginPath();
        if (guide.axis === 'x') {
          ctx.moveTo(guide.pos, 0);
          ctx.lineTo(guide.pos, natural.h);
        } else {
          ctx.moveTo(0, guide.pos);
          ctx.lineTo(natural.w, guide.pos);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    // Vùng chọn
    const selectionVisible =
      mode === 'select' ||
      mode === 'marquee' ||
      mode === 'ellipse' ||
      mode === 'lasso' ||
      mode === 'wand';
    if (selectionVisible && selectionVisualRef.current) {
      const visual = selectionVisualRef.current;
      const move = selectionMoveRef.current;
      ctx.save();
      if (move && (move.dx !== 0 || move.dy !== 0)) {
        ctx.translate(move.dx, move.dy);
      }
      ctx.drawImage(visual.fill, 0, 0);
      ctx.lineWidth = Math.max(1, 1.2 / viewScale);
      ctx.setLineDash([6 / viewScale, 4 / viewScale]);
      ctx.strokeStyle = 'rgba(0,0,0,0.65)';
      ctx.stroke(visual.boundary);
      ctx.lineDashOffset = 5 / viewScale;
      ctx.strokeStyle = '#9dbcff';
      ctx.stroke(visual.boundary);
      ctx.restore();
    }

    if (mode === 'select' && selection && !groupHidden(selection)) {
      const box = boundsOf(ctx, selection);
      const line = Math.max(1, 1.2 / viewScale);
      const handle = Math.max(8, 11 / viewScale);
      ctx.save();
      orient(ctx, selection);
      ctx.strokeStyle = '#5b8cff';
      ctx.lineWidth = line;
      ctx.setLineDash([8 / viewScale, 5 / viewScale]);
      ctx.strokeRect(box.x, box.y, box.w, box.h);
      ctx.setLineDash([]);

      if (selection.type !== 'brush' && selection.type !== 'draw') {
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#5b8cff';
        ctx.lineWidth = line;
        ctx.fillRect(
          box.x + box.w - handle / 2,
          box.y + box.h - handle / 2,
          handle,
          handle
        );
        ctx.strokeRect(
          box.x + box.w - handle / 2,
          box.y + box.h - handle / 2,
          handle,
          handle
        );
      }

      // Tay nắm xoay ở góc trên phải.
      const radius = handle * 0.8;
      const hx = box.x + box.w;
      const hy = box.y;
      ctx.beginPath();
      ctx.arc(hx, hy, radius, 0, Math.PI * 2);
      ctx.fillStyle = '#5b8cff';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1, line * 0.8);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(hx, hy, radius * 0.46, -Math.PI * 0.75, Math.PI * 0.6);
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.restore();
    }

    if (mode === 'select' && selectedGroup) {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const member of visible.filter(
        (overlay) => overlay.groupId === selectedGroup
      )) {
        const memberBox = boundsOf(ctx, member);
        minX = Math.min(minX, memberBox.x);
        minY = Math.min(minY, memberBox.y);
        maxX = Math.max(maxX, memberBox.x + memberBox.w);
        maxY = Math.max(maxY, memberBox.y + memberBox.h);
      }
      if (Number.isFinite(minX)) {
        ctx.save();
        ctx.strokeStyle = '#22c55e';
        ctx.lineWidth = Math.max(1.5, 1.5 / viewScale);
        ctx.setLineDash([10, 6]);
        ctx.strokeRect(minX, minY, maxX - minX, maxY - minY);
        ctx.restore();
      }
    }

    if (mode === 'select' && guideState) {
      ctx.save();
      ctx.strokeStyle = 'rgba(91, 140, 255, 0.95)';
      ctx.lineWidth = Math.max(1, 1.2 / viewScale);
      ctx.setLineDash([7 / viewScale, 5 / viewScale]);
      if (guideState.x !== null) {
        ctx.beginPath();
        ctx.moveTo(guideState.x, 0);
        ctx.lineTo(guideState.x, natural.h);
        ctx.stroke();
      }
      if (guideState.y !== null) {
        ctx.beginPath();
        ctx.moveTo(0, guideState.y);
        ctx.lineTo(natural.w, guideState.y);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
  // Vẽ nền + overlay + khung chọn trên cùng canvas để blend mode hoạt động đúng.
  useEffect(() => {
    if (
      drag.current ||
      strokeRef.current ||
      shapeDraftRef.current ||
      eraseRef.current ||
      selectDraftRef.current ||
      maskPaintRef.current
    ) {
      return;
    }
    let rafId: number | null = requestAnimationFrame(() => {
      rafId = null;
      paintScene(overlays, selectedOverlay, guidesRef.current);
    });
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [
    overlays,
    groups,
    selected,
    selectedOverlay,
    natural,
    tick,
    image.active,
    bgVersion,
    mode,
    selectionTick,
    guides,
    gridVisible,
    gridSize,
  ]);

  // Preview full-res để header tải đúng bản đang thấy (chưa commit).
  useEffect(() => {
    if (
      !image.active ||
      !natural ||
      (overlays.length === 0 && !image.backgroundMaskUrl && !backgroundLayer?.hidden)
    ) {
      setPreviewFile(null);
      return;
    }
    const current = ++previewToken.current;
    const hideBg = Boolean(backgroundLayer?.hidden);
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const baseFile = await backgroundFile(image.active!);
          const bitmap = await loadBitmap(baseFile);
          const canvas = makeCanvas(bitmap.width, bitmap.height);
          const ctx = ctx2d(canvas, true);
          const scale = bitmap.width / natural.w;
          if (!hideBg) ctx.drawImage(bitmap, 0, 0);
          drawAll(
            ctx,
            overlays.filter((overlay) => !groupHidden(overlay)),
            groups,
            bitmaps.current,
            scale
          );
          bitmap.close();
          const jpeg = !hideBg && baseFile.type === 'image/jpeg';
          const blob = await toBlob(
            canvas,
            jpeg ? 'image/jpeg' : 'image/png',
            jpeg ? 0.94 : undefined
          );
          if (previewToken.current !== current) return;
          setPreviewFile(
            new File(
              [blob],
              `${image.active!.file.name.replace(/\.[^.]+$/, '')}-compose-preview.${jpeg ? 'jpg' : 'png'}`,
              { type: jpeg ? 'image/jpeg' : 'image/png' }
            )
          );
        } catch {
          /* preview lỗi thì header dùng ảnh hiện tại */
        }
      })();
    }, 650);

    return () => clearTimeout(timer);
  }, [overlays, groups, natural, tick, image.active, setPreviewFile]);

  useEffect(
    () => () => {
      setPreviewFile(null);
    },
    [setPreviewFile]
  );

  // Nạp sẵn ảnh sticker khi đổi icon/màu.
  useEffect(() => {
    let cancelled = false;
    for (const overlay of overlays) {
      if (overlay.type === 'logo' || overlay.type === 'image') {
        const cached = bitmaps.current.get(overlay.id);
        if (!cached || cached.src !== overlay.url) {
          void loadImage(overlay.url).then((image) => {
            if (cancelled) return;
            bitmaps.current.set(overlay.id, image);
            setTick((value) => value + 1);
          });
        }
        continue;
      }
      if (overlay.type !== 'sticker') continue;
      if (overlay.url) {
        if (!getCachedImage(overlay.url)) {
          void loadImage(overlay.url).then(() => {
            if (!cancelled) setTick((value) => value + 1);
          });
        }
        continue;
      }
      void stickerUrl(overlay.icon, overlay.color).then(async (url) => {
        await loadImage(url);
        if (cancelled) return;
        setOverlays((prev) =>
          prev.map((item) => (item.id === overlay.id ? { ...item, url } : item))
        );
        setTick((value) => value + 1);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [overlays]);

  function persistNow() {
    if (key) void flush(key);
  }

  function openDesign(
    tab: DesignDrawerTab = 'templates',
    resourceView: DesignResourceView = 'templates'
  ) {
    setDesignTab(tab);
    setDesignResourceView(resourceView);
    setDesignOpen(true);
  }

  function handleImageSize(size: { w: number; h: number }) {
    setNatural(size);
    if (key && activePageId) {
      filesApi.syncPageDimensions(key, activePageId, size.w, size.h);
    }
  }

  function applyBrandColor(hex: string) {
    setDrawColor(hex);
    if (selectedOverlay && !selectedOverlay.locked) {
      if (
        selectedOverlay.type === 'text' ||
        selectedOverlay.type === 'sticker'
      ) {
        updateOverlay(selectedOverlay.id, {
          color: hex,
          ...(selectedOverlay.type === 'sticker' ? { url: '' } : {}),
        } as Partial<Overlay>);
      } else if (selectedOverlay.type === 'shape') {
        const closed = isClosedShape(selectedOverlay.shape);
        if (closed && selectedOverlay.fill) {
          updateOverlay(selectedOverlay.id, { fill: hex });
        } else {
          updateOverlay(selectedOverlay.id, { stroke: hex });
        }
      } else if (selectedOverlay.type === 'image' && selectedOverlay.qrConfig) {
        const nextConfig = { ...selectedOverlay.qrConfig, fg: hex };
        updateOverlay(selectedOverlay.id, {
          qrConfig: nextConfig,
          url: renderQrToDataUrl(nextConfig),
        });
      }
    }
    notify(t('compose.notify.appliedBrandColor', { hex }), 'info');
  }

  function patchTextPath(patch: Partial<TextPathConfig>) {
    if (!selectedOverlay || selectedOverlay.type !== 'text') return;
    const current: TextPathConfig =
      selectedOverlay.textPath && selectedOverlay.textPath.kind !== 'none'
        ? selectedOverlay.textPath
        : {
            kind: 'arc',
            startAngle: -90,
            sweep: 120,
            bend: 0.5,
            offset: 0,
            flip: false,
          };
    updateOverlay(selectedOverlay.id, {
      textPath: { ...current, ...patch },
    } as Partial<Overlay>);
  }

  function applyBrandFont(fontId: string) {
    if (selectedOverlay?.type !== 'text') {
      notify(t('compose.notify.selectTextForBrandFont'), 'info');
      return;
    }
    applyFontToSelected(fontId);
    notify(t('compose.notify.appliedBrandFont'), 'info');
  }

  async function insertBrandLogo(logo: BrandLogo) {
    if (!natural) throw new Error(t('compose.errors.noDesign'));
    const url = await brandLogoUrl(logo);
    if (!url) throw new Error(t('compose.errors.brandLogoFailed'));
    const image = await loadImage(url);
    const width = Math.max(24, Math.round(natural.w * 0.25));
    const height = Math.max(
      1,
      Math.round(width * ((image.naturalHeight || 1) / Math.max(1, image.naturalWidth)))
    );
    const id = crypto.randomUUID();
    bitmaps.current.set(id, image);
    const overlay: LogoOverlay = {
      id,
      type: 'logo',
      url,
      name: logo.name,
      width,
      height,
      x: Math.round((natural.w - width) / 2),
      y: Math.round((natural.h - height) / 2),
      opacity: 1,
      hidden: false,
      locked: false,
      groupId: selectedGroup,
    };
    setOverlays((prev) => [...prev, overlay]);
    setSelected(id);
    setMode('select');
    setEditTab('layer');
    setDone(false);
    setTick((value) => value + 1);
  }

  async function insertResource(resource: ResourceDef) {
    if (!natural) throw new Error(t('compose.errors.noDesign'));
    const url = svgToDataUrl(resourceSvg(resource, '#f97316'));
    const image = await loadImage(url);
    const fullPage = resource.category === 'background' || resource.category === 'frame';
    let width = natural.w;
    let height = natural.h;
    let x = 0;
    let y = 0;
    if (!fullPage) {
      const side = Math.round(Math.min(natural.w, natural.h) * 0.25);
      width = side;
      height = side;
      x = Math.round((natural.w - width) / 2);
      y = Math.round((natural.h - height) / 2);
    }
    const id = crypto.randomUUID();
    bitmaps.current.set(id, image);
    const overlay: ImageOverlay = {
      id,
      type: 'image',
      name: resource.name,
      url,
      x,
      y,
      width,
      height,
      opacity: 1,
      hidden: false,
      locked: false,
      groupId: selectedGroup,
    };
    setOverlays((prev) => [...prev, overlay]);
    setSelected(id);
    setMode('select');
    setEditTab('layer');
    setDone(false);
    setTick((value) => value + 1);
  }

  async function importSvgLayer(file: File) {
    if (!natural) {
      notify(t('compose.notify.addImageBeforeSvg'), 'info');
      return;
    }
    try {
      const result = await importSvgFile(file, natural.w, natural.h);
      const layer = result.layer as unknown as ImageOverlay;
      if (layer.url) {
        bitmaps.current.set(layer.id, await loadImage(layer.url));
      }
      setOverlays((prev) => [...prev, layer]);
      setSelected(layer.id);
      setMode('select');
      setEditTab('layer');
      setDone(false);
      setTick((value) => value + 1);
      notify(
        result.warnings.length > 0
          ? t('compose.notify.importedSvgSanitized', { name: file.name })
          : t('compose.notify.importedSvg', { name: file.name }),
        'success'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : t('compose.errors.importSvgFailed'), 'error');
    }
  }

  async function exportPagePng(pageId: string) {
    if (!image.active) return;
    const page =
      image.active.pages.find((entry) => entry.id === pageId) ?? activePage;
    if (!page) return;
    try {
      const output = await exportPageBlob(page, {
        width: page.width || 1080,
        height: page.height || 1080,
        format: 'png',
        name: image.active.title ?? image.active.file.name,
        pageLabel: page.name,
      });
      downloadBlob(output.file, output.file.name);
      notify(t('compose.notify.exportedFile', { name: output.file.name }), 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : t('compose.errors.exportPageFailed'), 'error');
    }
  }

  async function exportAllPagesPdf() {
    if (!image.active) return;
    const pages = image.active.pages;
    const base =
      pages.find((page) => page.id === image.active!.activePageId) ?? pages[0];
    if (!base) return;
    try {
      const bytes = await exportPdf(pages, {
        name: image.active.title ?? image.active.file.name,
        width: base.width || 1080,
        height: base.height || 1080,
        dpi: 96,
        quality: 0.92,
        fillColor: '#ffffff',
      });
      const safeBase = (image.active.title ?? image.active.file.name)
        .replace(/\.[^.]+$/, '')
        .replace(/[\\/:*?"<>|]+/g, '-')
        .slice(0, 60);
      downloadBlob(
        new Blob([bytes.slice().buffer as ArrayBuffer], { type: 'application/pdf' }),
        `${safeBase || 'design'}.pdf`
      );
      notify(t('compose.notify.exportedPdf', { count: pages.length }), 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : t('compose.errors.exportPdfFailed'), 'error');
    }
  }

  function handleDropFiles(files: FileList | File[]) {
    const all = Array.from(files);
    const svgFiles = all.filter(
      (file) => file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)
    );
    const rest = all.filter((file) => !svgFiles.includes(file));
    if (rest.length > 0) image.addFiles(rest);
    for (const file of svgFiles) void importSvgLayer(file);
  }

  function updateOverlay(id: string, patch: Partial<Overlay>) {
    setOverlays((prev) =>
      prev.map((overlay) =>
        overlay.id === id ? ({ ...overlay, ...patch } as Overlay) : overlay
      )
    );
    setDone(false);
  }

  // ----------------------------------------------------------- v2.4 helpers

  function applySelectionMask(mask: SelectionMask | null) {
    const next = mask && mask.w > 0 && mask.h > 0 ? mask : null;
    selectionRef.current = next;
    selectionVisualRef.current = next ? buildSelectionVisual(next) : null;
    setHasSelection(Boolean(next));
    setSelectionTick((value) => value + 1);
  }

  function clearSelection() {
    applySelectionMask(null);
  }

  function currentCompositeCanvas(): HTMLCanvasElement | null {
    if (!natural) return null;
    const canvas = makeCanvas(natural.w, natural.h);
    const ctx = ctx2d(canvas);
    if (bgCanvas.current) ctx.drawImage(bgCanvas.current, 0, 0, natural.w, natural.h);
    drawAll(
      ctx,
      overlays.filter((overlay) => !overlay.hidden && !groupHidden(overlay)),
      groups,
      bitmaps.current
    );
    return canvas;
  }

  function currentCompositeImage(): ImageData | null {
    const canvas = currentCompositeCanvas();
    if (!canvas) return null;
    return ctx2d(canvas).getImageData(0, 0, canvas.width, canvas.height);
  }

  function commitGenFill(result: GenFillResult) {
    const id = crypto.randomUUID();
    const layer: ImageOverlay = {
      id,
      type: 'image',
      name: result.label,
      url: result.dataUrl,
      x: result.x,
      y: result.y,
      width: result.width,
      height: result.height,
      opacity: 1,
      hidden: false,
      locked: false,
      groupId: null,
    };
    setOverlays((prev) => [...prev, layer]);
    setSelected(id);
    applySelectionMask(null);
    setMode('select');
    setEditTab('layer');
    notify(t('compose.notify.insertedLayer', { label: result.label }), 'info');
  }

  /** Raster layer đang chọn (hoặc toàn bộ layer hiện tại) ra canvas doc-size. */
  async function rasterizeSelectionSource(): Promise<HTMLCanvasElement | null> {
    if (!natural || !image.active) return null;
    const canvas = makeCanvas(natural.w, natural.h);
    const ctx = ctx2d(canvas);
    const selectedLayer = image.active.layers.find((layer) => layer.id === selected);
    if (selectedLayer && !isBackground(selectedLayer)) {
      await renderLayers(ctx, [selectedLayer as unknown as Layer], [], 1, false);
      return canvas;
    }
    if (selectedLayer && isBackground(selectedLayer)) {
      await renderLayers(ctx, [selectedLayer], [], 1, true);
      return canvas;
    }
    await renderLayers(
      ctx,
      image.active.layers.filter((layer) => !layer.hidden),
      groups,
      1,
      true
    );
    return canvas;
  }

  async function layerFromSelection() {
    const mask = selectionRef.current;
    if (!mask || !natural) return;
    const source = await rasterizeSelectionSource();
    if (!source) return;
    const width = Math.max(1, mask.w);
    const height = Math.max(1, mask.h);
    const out = makeCanvas(width, height);
    const octx = ctx2d(out);
    octx.drawImage(source, -mask.x, -mask.y);
    octx.globalCompositeOperation = 'destination-in';
    octx.drawImage(selectionToMaskCanvas(mask), -mask.x, -mask.y);
    octx.globalCompositeOperation = 'source-over';
    const url = out.toDataURL('image/png');
    const id = crypto.randomUUID();
    const img = await loadImage(url);
    bitmaps.current.set(id, img);
    const overlay: ImageOverlay = {
      id,
      type: 'image',
      name: t('compose.layerNames.selection'),
      url,
      x: mask.x,
      y: mask.y,
      width,
      height,
      opacity: 1,
      hidden: false,
      locked: false,
      groupId: selectedGroup,
    };
    setOverlays((prev) => [...prev, overlay]);
    setSelected(id);
    setMode('select');
    setEditTab('layer');
    setDone(false);
    setTick((value) => value + 1);
    notify(t('compose.notify.createdLayerFromSelection'), 'success');
  }

  async function copySelection(cut = false) {
    const mask = selectionRef.current;
    if (!mask || !natural) return;
    const source = await rasterizeSelectionSource();
    if (!source) return;
    const width = Math.max(1, mask.w);
    const height = Math.max(1, mask.h);
    const out = makeCanvas(width, height);
    const octx = ctx2d(out);
    octx.drawImage(source, -mask.x, -mask.y);
    octx.globalCompositeOperation = 'destination-in';
    octx.drawImage(selectionToMaskCanvas(mask), -mask.x, -mask.y);
    octx.globalCompositeOperation = 'source-over';
    const url = out.toDataURL('image/png');
    const blob = await toBlob(out, 'image/png');
    await copySelectionToClipboard({
      sourceDocKey: key,
      url,
      blob,
      x: mask.x,
      y: mask.y,
      w: width,
      h: height,
    });
    if (cut) {
      await deleteSelection();
      notify(t('compose.notify.cutSelection'), 'success');
    } else {
      notify(t('compose.notify.copiedSelection'), 'success');
    }
  }

  async function copyActiveLayerOrSelection(cut = false) {
    const mask = selectionRef.current;
    if (mask && hasSelectionPixels(mask)) {
      await copySelection(cut);
      return;
    }
    if (!image.active) return;
    if (selectedGroup) {
      const grp = groups.find((g) => g.id === selectedGroup);
      if (!grp) return;
      const children = image.active.layers.filter(
        (layer): layer is OverlayLayer => !isBackground(layer) && layer.groupId === grp.id
      );
      if (children.length === 0) {
        notify(t('compose.notify.emptyGroupCopy'), 'info');
        return;
      }
      await copyLayersToClipboard(image.active, children, grp);
      if (cut && !grp.locked) {
        setOverlays((prev) => prev.filter((item) => item.groupId !== grp.id));
        setGroups((prev) => prev.filter((item) => item.id !== grp.id));
        setSelected(null);
        notify(t('compose.notify.cutGroup', { name: grp.name }), 'success');
      } else {
        notify(t('compose.notify.copiedGroup', { name: grp.name }), 'success');
      }
      return;
    }
    const target = selected
      ? image.active.layers.find((layer) => layer.id === selected) ?? null
      : null;
    if (!target || (isBackground(target) && target.removed)) return;
    const { count } = await copyLayersToClipboard(image.active, [target]);
    if (count === 0) return;
    if (cut && !isBackground(target) && !target.locked) {
      removeOverlay(target.id);
      notify(t('compose.notify.cutLayer'), 'success');
    } else {
      notify(t('compose.notify.copiedLayer'), 'success');
    }
  }

  async function copyOverlayFromCanvas(overlay: Overlay) {
    if (!image.active) return;
    const target = image.active.layers.find((layer) => layer.id === overlay.id);
    if (!target) return;
    const { count } = await copyLayersToClipboard(image.active, [target]);
    if (count > 0) notify(t('compose.notify.copiedLayer'), 'success');
  }

  function pasteFromLayerClipboard(): boolean {
    const entry = getLayerClipboard();
    if (!entry || !natural || !key) return false;
    const { layers: nextLayers, group: nextGroup } = instantiateClipboardEntry(
      entry,
      key,
      natural,
      { targetGroupId: selectedGroup }
    );
    if (nextLayers.length === 0) return false;
    if (nextGroup) {
      setGroups((prev) => [...prev, nextGroup]);
    }
    setOverlays((prev) => [...prev, ...(nextLayers as unknown as Overlay[])]);
    const last = nextLayers[nextLayers.length - 1];
    if (last) setSelected(last.id);
    setMode('select');
    setEditTab('layer');
    setDone(false);
    setTick((value) => value + 1);
    if (entry.kind === 'selection') {
      notify(t('compose.notify.pastedSelection'), 'success');
    } else if (nextGroup) {
      notify(t('compose.notify.pastedGroup', { name: nextGroup.name }), 'success');
    } else if (nextLayers.length > 1) {
      notify(t('compose.notify.pastedLayers', { count: nextLayers.length }), 'success');
    } else {
      notify(t('compose.notify.pastedLayer'), 'success');
    }
    return true;
  }

  async function pasteSmart() {
    const entry = getLayerClipboard();
    if (entry) {
      // Nếu trình duyệt đã có sẵn quyền đọc clipboard hệ thống (không bật popup),
      // kiểm tra xem người dùng có vừa copy ảnh khác từ ngoài app hay không.
      if (entry.osBlobFingerprint && (await hasClipboardReadPermission())) {
        const os = await readImageFromOsClipboard();
        if (os.status === 'image' && os.fingerprint !== entry.osBlobFingerprint) {
          const ext = os.type.split('/')[1] || 'png';
          await addImageFile(
            new File([os.blob], `clipboard.${ext}`, { type: os.type }),
            `clipboard.${ext}`
          );
          notify(t('compose.notify.pastedImageFromClipboard'), 'success');
          return;
        }
      }
      pasteFromLayerClipboard();
      return;
    }
    await pasteFromClipboard();
  }

  async function deleteSelection() {
    const mask = selectionRef.current;
    if (!mask || !natural || !image.active || !key) return;
    const selectedLayer =
      image.active.layers.find((layer) => layer.id === selected) ??
      image.active.layers.find((layer) => isBackground(layer) && !layer.removed);
    if (!selectedLayer) {
      notify(t('compose.notify.selectLayerToDeleteSelection'), 'info');
      return;
    }
    if (!isBackground(selectedLayer) && selectedLayer.locked) {
      notify(t('compose.notify.layerLocked'), 'info');
      return;
    }
    const selCanvas = selectionToMaskCanvas(mask);
    if (isBackground(selectedLayer)) {
      const canvas = makeCanvas(natural.w, natural.h);
      const ctx = ctx2d(canvas);
      if (image.backgroundMaskUrl) {
        try {
          const img = await loadImage(image.backgroundMaskUrl);
          ctx.drawImage(img, 0, 0, natural.w, natural.h);
        } catch {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, natural.w, natural.h);
        }
      } else {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, natural.w, natural.h);
      }
      ctx.globalCompositeOperation = 'destination-out';
      ctx.drawImage(selCanvas, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      image.setMask(key, canvas.toDataURL('image/png'), t('compose.historyLabels.deleteSelection'));
      return;
    }
    const overlay = selectedLayer as unknown as Overlay;
    const canvas = makeCanvas(natural.w, natural.h);
    const ctx = ctx2d(canvas);
    if (overlay.mask?.ref) {
      const existing = await ensureMaskImage(overlay.mask.ref);
      if (existing) ctx.drawImage(existing, 0, 0, natural.w, natural.h);
      else {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, natural.w, natural.h);
      }
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, natural.w, natural.h);
    }
    ctx.globalCompositeOperation = 'destination-out';
    ctx.drawImage(selCanvas, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    const ref = canvas.toDataURL('image/png');
    await ensureMaskImage(ref);
    updateOverlay(overlay.id, {
      mask: { ...(overlay.mask ?? {}), ref, enabled: true },
    } as Partial<Overlay>);
    setTick((value) => value + 1);
  }

  async function maskFromSelection() {
    const mask = selectionRef.current;
    if (!mask || !natural || !image.active || !key) return;
    const selectedLayer =
      image.active.layers.find((layer) => layer.id === selected) ??
      image.active.layers.find((layer) => isBackground(layer) && !layer.removed);
    if (!selectedLayer) {
      notify(t('compose.notify.selectLayerForMask'), 'info');
      return;
    }
    if (!isBackground(selectedLayer) && selectedLayer.locked) {
      notify(t('compose.notify.layerLocked'), 'info');
      return;
    }
    const selCanvas = selectionToMaskCanvas(mask);
    if (isBackground(selectedLayer)) {
      const canvas = makeCanvas(natural.w, natural.h);
      const ctx = ctx2d(canvas);
      if (image.backgroundMaskUrl) {
        try {
          const img = await loadImage(image.backgroundMaskUrl);
          ctx.drawImage(img, 0, 0, natural.w, natural.h);
        } catch {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, natural.w, natural.h);
        }
      } else {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, natural.w, natural.h);
      }
      ctx.globalCompositeOperation = 'destination-in';
      ctx.drawImage(selCanvas, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      image.setMask(key, canvas.toDataURL('image/png'), t('compose.historyLabels.maskFromSelection'));
      notify(t('compose.notify.createdMaskForBg'), 'success');
      return;
    }
    const overlay = selectedLayer as unknown as Overlay;
    if (overlay.type === 'adjust') {
      const ref = selCanvas.toDataURL('image/png');
      await ensureMaskImage(ref);
      updateOverlay(overlay.id, {
        mask: { ...(overlay.mask ?? {}), ref, enabled: true },
      } as Partial<Overlay>);
      setTick((value) => value + 1);
      notify(t('compose.notify.createdMaskFromSelection'), 'success');
      return;
    }
    const canvas = makeCanvas(natural.w, natural.h);
    const ctx = ctx2d(canvas);
    if (overlay.mask?.ref) {
      const existing = await ensureMaskImage(overlay.mask.ref);
      if (existing) ctx.drawImage(existing, 0, 0, natural.w, natural.h);
      else {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, natural.w, natural.h);
      }
      ctx.globalCompositeOperation = 'destination-in';
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, natural.w, natural.h);
      ctx.globalCompositeOperation = 'destination-in';
    }
    ctx.drawImage(selCanvas, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    const ref = canvas.toDataURL('image/png');
    await ensureMaskImage(ref);
    updateOverlay(overlay.id, {
      mask: { ...(overlay.mask ?? {}), ref, enabled: true },
    } as Partial<Overlay>);
    setTick((value) => value + 1);
    notify(t('compose.notify.createdMaskFromSelection'), 'success');
  }

  function hexToRgba(hex: string, alpha: number): string {
    const clean = hex.replace('#', '');
    const full =
      clean.length === 3
        ? clean
            .split('')
            .map((ch) => ch + ch)
            .join('')
        : clean.padEnd(6, '0').slice(0, 6);
    const num = Number.parseInt(full, 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return `rgba(${r},${g},${b},${alpha})`;
  }

  async function fillSelection(gradient = false) {
    const rawMask = selectionRef.current;
    if (!rawMask || !natural) return;
    let mask = rawMask;
    const selectedLayer = image.active?.layers.find((layer) => layer.id === selected);
    if (
      selectedLayer &&
      !isBackground(selectedLayer) &&
      (selectedLayer as unknown as Overlay).lockAlpha
    ) {
      const layerCanvas = makeCanvas(natural.w, natural.h);
      const lctx = ctx2d(layerCanvas);
      await renderLayers(lctx, [selectedLayer as unknown as Layer], [], 1, false);
      mask = combineSelection(mask, selectionFromCanvasAlpha(layerCanvas), 'intersect');
      if (!hasSelectionPixels(mask)) return;
    }
    const width = Math.max(1, mask.w);
    const height = Math.max(1, mask.h);
    const canvas = makeCanvas(width, height);
    const ctx = ctx2d(canvas);
    if (gradient) {
      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, drawColor);
      grad.addColorStop(1, hexToRgba(drawColor, 0));
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = drawColor;
    }
    ctx.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(selectionToMaskCanvas(mask), -mask.x, -mask.y);
    ctx.globalCompositeOperation = 'source-over';
    const id = crypto.randomUUID();
    const overlay: ImageOverlay = {
      id,
      type: 'image',
      name: gradient ? t('compose.layerNames.selectionGradient') : t('compose.layerNames.selectionFill'),
      url: canvas.toDataURL('image/png'),
      x: mask.x,
      y: mask.y,
      width,
      height,
      opacity: 1,
      hidden: false,
      locked: false,
      groupId: selectedGroup,
    };
    const selectedIndex = overlays.findIndex((item) => item.id === selected);
    setOverlays((prev) => {
      if (selectedIndex < 0) return [...prev, overlay];
      const next = [...prev];
      next.splice(Math.min(next.length, selectedIndex + 1), 0, overlay);
      return next;
    });
    setSelected(id);
    setDone(false);
  }

  function selectAll() {
    if (!natural) return;
    applySelectionMask(rectSelection(natural.w, natural.h, 0, 0, natural.w, natural.h));
  }

  async function mergeDown() {
    if (!natural || !selectedOverlay || selectedOverlay.type === 'adjust') return;
    const index = overlays.findIndex((overlay) => overlay.id === selectedOverlay.id);
    if (index <= 0) {
      notify(t('compose.notify.noLayerBelow'), 'info');
      return;
    }
    const below = overlays[index - 1]!;
    if (below.type === 'adjust') {
      notify(t('compose.notify.cannotMergeWithAdjust'), 'info');
      return;
    }
    const canvas = makeCanvas(natural.w, natural.h);
    const ctx = ctx2d(canvas);
    await renderLayers(
      ctx,
      [below as unknown as Layer, selectedOverlay as unknown as Layer],
      [],
      1,
      false
    );
    const id = crypto.randomUUID();
    const merged: ImageOverlay = {
      id,
      type: 'image',
      name: String((below as unknown as Record<string, unknown>).name ?? t('compose.layerNames.mergedLayer')),
      url: canvas.toDataURL('image/png'),
      x: 0,
      y: 0,
      width: natural.w,
      height: natural.h,
      opacity: 1,
      hidden: false,
      locked: false,
      groupId: below.groupId ?? null,
    };
    setOverlays((prev) => {
      const indexPrev = prev.findIndex((item) => item.id === below.id);
      if (indexPrev < 0) return prev;
      const next = prev.filter(
        (item) => item.id !== below.id && item.id !== selectedOverlay.id
      );
      next.splice(Math.min(indexPrev, next.length), 0, merged);
      return next;
    });
    setSelected(id);
    setDone(false);
    notify(t('compose.notify.mergedDown'), 'success');
  }

  function toggleClipping() {
    if (!selectedOverlay) return;
    if (selectedOverlay.clippedTo) {
      updateOverlay(selectedOverlay.id, { clippedTo: null } as Partial<Overlay>);
      return;
    }
    const index = overlays.findIndex((overlay) => overlay.id === selectedOverlay.id);
    const below = index > 0 ? overlays[index - 1] : null;
    if (!below || below.type === 'adjust' || below.type === 'draw') {
      notify(t('compose.notify.needBaseLayerForClip'), 'info');
      return;
    }
    updateOverlay(selectedOverlay.id, { clippedTo: below.id } as Partial<Overlay>);
  }

  function removeMask(layerId: string) {
    updateOverlay(layerId, { mask: undefined } as Partial<Overlay>);
    clearLiveMask(layerId);
    if (maskEditId === layerId) setMaskEditId(null);
  }

  function toggleMaskEnabled(overlay: Overlay) {
    if (!overlay.mask) return;
    updateOverlay(overlay.id, {
      mask: { ...overlay.mask, enabled: overlay.mask.enabled === false },
    } as Partial<Overlay>);
  }

  function toggleMaskEdit(overlay: Overlay) {
    if (!overlay.mask?.ref) return;
    if (maskEditId === overlay.id && !eraser) {
      setMaskEditId(null);
      setMode('select');
      clearLive();
      return;
    }
    setMaskEditId(overlay.id);
    setEraser(false);
    setMode('brush');
  }

  function toggleMaskErase(overlay: Overlay) {
    if (!overlay.mask?.ref) return;
    if (maskEditId === overlay.id && eraser) {
      setMaskEditId(null);
      setMode('select');
      clearLive();
      return;
    }
    setMaskEditId(overlay.id);
    setEraser(true);
    setMode('brush');
  }

  function paintMaskSegment(
    ref: NonNullable<typeof maskPaintRef.current>,
    from: { x: number; y: number },
    to: { x: number; y: number }
  ) {
    const ctx = ref.canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.globalCompositeOperation = ref.erase ? 'destination-out' : 'source-over';
    ctx.globalAlpha = ref.opacity;
    ctx.strokeStyle = ref.erase ? '#000000' : '#ffffff';
    ctx.lineWidth = Math.max(1, ref.width);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    ctx.restore();
  }

  function startMaskPaint(layer: Overlay, p: { x: number; y: number }) {
    if (!natural) return;
    const canvas =
      getLiveMask(layer.id) ?? makeCanvas(natural.w, natural.h);
    const ctx = ctx2d(canvas);
    if (!getLiveMask(layer.id)) {
      ctx.clearRect(0, 0, natural.w, natural.h);
      const source = getMaskSourceSync(layer);
      if (source) {
        try {
          ctx.drawImage(source, 0, 0, natural.w, natural.h);
        } catch {
          /* bỏ qua */
        }
      } else {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, natural.w, natural.h);
      }
      setLiveMask(layer.id, canvas);
    }
    maskPaintRef.current = {
      layerId: layer.id,
      canvas,
      last: p,
      erase: eraser,
      width: drawWidthValue,
      opacity: drawOpacityValue,
      color: drawColor,
    };
    paintMaskSegment(maskPaintRef.current, p, p);
    scheduleLive();
  }

  function finishMaskPaint() {
    const paint = maskPaintRef.current;
    maskPaintRef.current = null;
    cancelLiveFrame();
    clearLive();
    if (!paint) return;
    const overlay = overlays.find((item) => item.id === paint.layerId);
    const url = paint.canvas.toDataURL('image/png');
    void ensureMaskImage(url).then(() => {
      clearLiveMask(paint.layerId);
    });
    if (overlay) {
      updateOverlay(overlay.id, {
        mask: { ...(overlay.mask ?? {}), ref: url, enabled: true },
      } as Partial<Overlay>);
    }
    setDone(false);
  }

  function addGuide(axis: 'x' | 'y', pos: number) {
    if (!natural) return;
    const limit = axis === 'x' ? natural.w : natural.h;
    if (pos < 0 || pos > limit) return;
    setGuides((prev) => [
      ...prev,
      { id: crypto.randomUUID(), axis, pos: Math.round(pos * 10) / 10 },
    ]);
  }

  function removeGuide(id: string) {
    setGuides((prev) => prev.filter((guide) => guide.id !== id));
  }

  function applyStyleToSelected(style: LayerStyle) {
    if (!selectedOverlay || selectedOverlay.type === 'adjust') return;
    updateOverlay(selectedOverlay.id, { style } as Partial<Overlay>);
  }

  function patchSelectedStyle(patch: Partial<LayerStyle>) {
    if (!selectedOverlay || selectedOverlay.type === 'adjust') return;
    const next: LayerStyle = { ...(selectedOverlay.style ?? {}), ...patch };
    applyStyleToSelected(next);
  }

  async function uploadFont(file: File) {
    try {
      const def = await registerCustomFontFile(file);
      setTick((value) => value + 1);
      if (selectedOverlay?.type === 'text') {
        updateOverlay(selectedOverlay.id, {
          fontId: def.id,
          fontFamily: def.label,
        } as Partial<Overlay>);
      }
      notify(t('compose.notify.addedFont', { name: def.label }), 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : t('compose.errors.addFontFailed'), 'error');
    }
  }

  function applyFontToSelected(fontId: string) {
    setTick((value) => value + 1);
    void ensureFontLoaded(fontId).then(() => setTick((value) => value + 1));
    if (selectedOverlay?.type === 'text') {
      const def = listFonts().find((font) => font.id === fontId);
      updateOverlay(selectedOverlay.id, {
        fontId,
        fontFamily: def?.label ?? fontId,
      } as Partial<Overlay>);
    }
  }

  const fontList = useMemo(() => {
    void tick;
    return listFonts();
  }, [tick]);
  function shapeKindPatch(
    overlay: ShapeOverlay,
    shape: ShapeKind
  ): Partial<ShapeOverlay> {
    const closed = isClosedShape(shape);
    const patch: Partial<ShapeOverlay> = { shape };
    if (isAspectLockedShape(shape)) patch.height = overlay.width;
    if (!closed && !overlay.stroke) patch.stroke = overlay.fill ?? '#ffffff';
    if (closed && !overlay.fill) patch.fill = overlay.stroke ?? '#5b8cff';
    return patch;
  }

  function addText() {
    if (!natural) return;
    const id = crypto.randomUUID();
    const textCount = overlays.filter(
      (overlay) => overlay.type === 'text'
    ).length;
    const text: TextOverlay = {
      id,
      type: 'text',
      text: t('compose.layerNames.newText'),
      x: natural.w * 0.12,
      y: natural.h * (0.28 + (textCount % 4) * 0.24),
      fontSize: Math.max(18, Math.round(natural.w * 0.06)),
      color: '#FFFFFF',
      opacity: 1,
      bold: true,
      italic: false,
      shadow: true,
      background: null,
      hidden: false,
      locked: false,
      groupId: selectedGroup,
    };
    setOverlays((prev) => [...prev, text]);
    setSelected(id);
    setMode('select');
    setEditTab('layer');
    setDone(false);
  }

  async function addImageFile(file: File, name: string) {
    if (!natural) return;
    try {
      const url = await fileToDataUrl(file);
      const image = await loadImage(url);
      const maxW = natural.w * 0.6;
      const maxH = natural.h * 0.6;
      const scale = Math.min(
        maxW / image.naturalWidth,
        maxH / image.naturalHeight,
        1
      );
      const width = Math.max(24, Math.round(image.naturalWidth * scale));
      const height = Math.max(24, Math.round(image.naturalHeight * scale));
      const id = crypto.randomUUID();
      const overlay: ImageOverlay = {
        id,
        type: 'image',
        name,
        url,
        x: Math.round((natural.w - width) / 2),
        y: Math.round((natural.h - height) / 2),
        width,
        height,
        opacity: 1,
        hidden: false,
        locked: false,
        groupId: selectedGroup,
      };
      setOverlays((prev) => [...prev, overlay]);
      setSelected(id);
      setMode('select');
      setEditTab('layer');
      setDone(false);
      setTick((value) => value + 1);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t('compose.errors.addImageLayerFailed')
      );
    }
  }

  async function addFromTray(item: PendingFile) {
    const hasOverlay = item.layers.some(
      (layer) => !isBackground(layer) && !layer.hidden
    );
    const source = hasOverlay
      ? await flattenDocument(item)
      : await backgroundFile(item);
    await addImageFile(source, item.file.name);
  }

  async function pasteFromClipboard() {
    setError(null);
    const entry = getLayerClipboard();
    const os = await readImageFromOsClipboard();
    if (os.status === 'image') {
      if (entry && entry.osBlobFingerprint && entry.osBlobFingerprint === os.fingerprint) {
        pasteFromLayerClipboard();
        return;
      }
      const ext = os.type.split('/')[1] || 'png';
      await addImageFile(
        new File([os.blob], `clipboard.${ext}`, { type: os.type }),
        `clipboard.${ext}`
      );
      notify(t('compose.notify.pastedImageFromClipboard'), 'success');
      return;
    }
    if (entry && pasteFromLayerClipboard()) {
      return;
    }
    if (os.status === 'empty') {
      setError(t('compose.errors.clipboardNoImage'));
    } else {
      setError(t('compose.errors.clipboardDenied'));
    }
  }

  async function addLogo(file: File) {
    if (!natural) return;
    try {
      const url = await fileToDataUrl(file);
      const image = await loadImage(url);
      const id = crypto.randomUUID();
      const width = Math.max(28, Math.round(natural.w * 0.22));
      const height = Math.round(
        (image.naturalHeight / image.naturalWidth) * width
      );
      bitmaps.current.set(id, image);
      const logo: LogoOverlay = {
        id,
        type: 'logo',
        url,
        name: file.name,
        groupId: selectedGroup,
        x: Math.round((natural.w - width) / 2),
        y: Math.round((natural.h - height) / 2),
        width,
        height,
        opacity: 1,
        hidden: false,
        locked: false,
      };
      setOverlays((prev) => [...prev, logo]);
      setSelected(id);
      setMode('select');
      setEditTab('layer');
      setDone(false);
      setTick((value) => value + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('compose.errors.addLogoFailed'));
    }
  }

  async function addSticker(icon: string) {
    if (!natural) return;
    const color = '#FFD166';
    const url = await stickerUrl(icon, color);
    await loadImage(url);
    const id = crypto.randomUUID();
    const width = Math.round(natural.w * 0.16);
    const sticker: StickerOverlay = {
      id,
      type: 'sticker',
      icon,
      color,
      url,
      x: Math.round((natural.w - width) / 2),
      y: Math.round((natural.h - width) / 2),
      width,
      height: width,
      opacity: 1,
      hidden: false,
      locked: false,
      groupId: selectedGroup,
    };
    setOverlays((prev) => [...prev, sticker]);
    setSelected(id);
    setMode('select');
    setEditTab('layer');
    setDone(false);
    setTick((value) => value + 1);
  }

  function addTemplate(template: (typeof TEMPLATES)[number]) {
    if (!natural) return;
    const items = template
      .build(natural)
      .map((item) => ({ ...item, groupId: selectedGroup }));
    setOverlays((prev) => [...prev, ...items]);
    if (items[0]) {
      setSelected(items[0].id);
      setMode('select');
      setEditTab('layer');
    }
    setDone(false);
  }

  function duplicateOverlay(id: string) {
    if (!natural) return;
    const source = overlays.find((overlay) => overlay.id === id);
    if (!source) return;
    const copy = {
      ...source,
      id: crypto.randomUUID(),
      x: source.x + Math.round(natural.w * 0.03),
      y: source.y + Math.round(natural.h * 0.03),
    } as Overlay;
    if (copy.type === 'brush' && source.type === 'brush') {
      copy.points = source.points.map((point) => ({
        x: point.x + natural.w * 0.03,
        y: point.y + natural.h * 0.03,
      }));
    }
    if (copy.type === 'draw' && source.type === 'draw') {
      copy.strokes = translateStrokes(
        source.strokes,
        Math.round(natural.w * 0.03),
        Math.round(natural.h * 0.03)
      );
    }
    setOverlays((prev) => [...prev, copy]);
    setSelected(copy.id);
    setDone(false);
  }

  function removeOverlay(id: string) {
    bitmaps.current.delete(id);
    setOverlays((prev) => prev.filter((overlay) => overlay.id !== id));
    if (selected === id) setSelected(null);
    setDone(false);
  }

  function moveOverlay(id: string, delta: number) {
    setOverlays((prev) => {
      const index = prev.findIndex((overlay) => overlay.id === id);
      const target = index + delta;
      if (index < 0 || target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item!);
      return next;
    });
    setDone(false);
  }

  async function exportOverlay(id: string) {
    const overlay = overlays.find((item) => item.id === id);
    if (!overlay || !image.active) return;
    const { exportLayerFile } = await import('../lib/export-layer');
    const { saveFile } = await import('../lib/download');
    const file = await exportLayerFile(
      image.active,
      overlay as unknown as import('../lib/layers').Layer
    );
    saveFile(file);
  }

  function onCanvasContext(event: React.MouseEvent<HTMLCanvasElement>) {
    if (!natural) return;
    event.preventDefault();
    const p = point(event);
    if (
      mode === 'select' &&
      selectionRef.current &&
      pointInSelection(selectionRef.current, p.x, p.y)
    ) {
      selectionMoveRef.current = {
        base: selectionRef.current,
        start: p,
        startClient: { x: event.clientX, y: event.clientY },
        dx: 0,
        dy: 0,
        moved: false,
      };
      event.currentTarget.style.cursor = 'grabbing';
      return;
    }

    const ctx = ctx2d(event.currentTarget);
    const target = hit(
      ctx,
      overlays.filter(
        (overlay) => !groupHidden(overlay) && !groupLocked(overlay)
      ),
      p.x,
      p.y
    );
    if (target) {
      setSelected(target.id);
      setCanvasMenu({ x: event.clientX, y: event.clientY, id: target.id });
    } else {
      setSelected(null);
      setCanvasMenu({ x: event.clientX, y: event.clientY, id: null });
    }
  }

  function center(id: string) {
    if (!natural) return;
    setOverlays((prev) =>
      prev.map((overlay) => {
        if (overlay.id !== id) return overlay;
        const canvas = overlayRef.current;
        if (!canvas) return overlay;
        const box = boundsOf(ctx2d(canvas), overlay);
        return {
          ...overlay,
          x: Math.round((natural.w - box.w) / 2),
          y: Math.round((natural.h - box.h) / 2),
        };
      })
    );
  }

  function moveLayer(id: string, delta: number) {
    setOverlays((prev) => {
      const index = prev.findIndex((overlay) => overlay.id === id);
      const target = index + delta;
      if (index < 0 || target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item!);
      return next;
    });
  }

  function point(
    event:
      | React.PointerEvent<HTMLCanvasElement>
      | React.MouseEvent<HTMLCanvasElement>
  ) {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * event.currentTarget.width,
      y:
        ((event.clientY - rect.top) / rect.height) * event.currentTarget.height,
      rect,
    };
  }

  function toDoc(clientX: number, clientY: number, rect: DOMRect) {
    return {
      x: ((clientX - rect.left) / Math.max(1, rect.width)) * (natural?.w ?? 1),
      y: ((clientY - rect.top) / Math.max(1, rect.height)) * (natural?.h ?? 1),
    };
  }

  function liveContext(): CanvasRenderingContext2D | null {
    const canvas = liveRef.current;
    if (!canvas || !natural) return null;
    if (canvas.width !== natural.w || canvas.height !== natural.h) {
      canvas.width = natural.w;
      canvas.height = natural.h;
    }
    return canvas.getContext('2d');
  }

  function clearLive() {
    const canvas = liveRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    canvas.style.opacity = '1';
  }

  function cancelLiveFrame() {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }

  function appendStrokePoint(stroke: DrawStroke, p: { x: number; y: number }): boolean {
    const last = stroke.points[stroke.points.length - 1];
    const min = Math.max(0.75, stroke.width * 0.04);
    if (last && Math.hypot(p.x - last.x, p.y - last.y) < min) return false;
    stroke.points.push(p);
    return true;
  }

  function drawBrushCursor(p: { x: number; y: number }, dashed: boolean, width = drawWidthValue) {
    const ctx = liveContext();
    if (!ctx) return;
    if (liveRef.current) liveRef.current.style.opacity = '1';
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    const radius = Math.max(2, width / 2);
    const rect = overlayRef.current?.getBoundingClientRect();
    const pxScale =
      natural && rect && rect.width > 0 ? natural.w / rect.width : 1;
    const lw = Math.max(1, 1.4 * pxScale);
    ctx.save();
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.lineWidth = lw;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius + lw, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    if (dashed) ctx.setLineDash([Math.max(3, 4 * pxScale), Math.max(2.5, 3 * pxScale)]);
    ctx.lineWidth = lw;
    ctx.stroke();
    ctx.restore();
  }

  function splitStrokeParts(
    parts: StrokePoint[][],
    p: { x: number; y: number },
    limit: number
  ): StrokePoint[][] | null {
    let changed = false;
    const out: StrokePoint[][] = [];
    for (const part of parts) {
      let current: StrokePoint[] = [];
      for (let i = 0; i < part.length; i++) {
        const point = part[i]!;
        let hit = Math.hypot(point.x - p.x, point.y - p.y) <= limit;
        if (!hit && i > 0) {
          const previous = part[i - 1]!;
          hit =
            distanceToSegment(p.x, p.y, previous.x, previous.y, point.x, point.y) <=
            limit;
        }
        if (hit) {
          changed = true;
          if (current.length > 0) {
            out.push(current);
            current = [];
          }
        } else {
          current.push(point);
        }
      }
      if (current.length > 0) out.push(current);
    }
    return changed ? out : null;
  }

  function erasedList(er: {
    parts: Map<string, StrokePoint[][]>;
    holes: Map<string, EraseHole[]>;
    overlayIds: Set<string>;
  }): Overlay[] {
    return overlays
      .filter((overlay) => !er.overlayIds.has(overlay.id))
      .map((overlay) => {
        if (overlay.type === 'draw') {
          const strokes: DrawStroke[] = [];
          for (const stroke of overlay.strokes) {
            const parts = er.parts.get(stroke.id);
            if (!parts) {
              strokes.push(stroke);
              continue;
            }
            parts.forEach((points, index) => {
              strokes.push({
                ...stroke,
                id: index === 0 ? stroke.id : `${stroke.id}#${index}`,
                points,
              });
            });
          }
          return { ...overlay, strokes } as Overlay;
        }
        if (
          (overlay.type === 'shape' || overlay.type === 'sticker') &&
          er.holes.has(overlay.id)
        ) {
          return {
            ...overlay,
            eraseHoles: [
              ...(overlay.eraseHoles ?? []),
              ...er.holes.get(overlay.id)!,
            ],
          } as Overlay;
        }
        return overlay;
      })
      .filter(
        (overlay) => !(overlay.type === 'draw' && overlay.strokes.length === 0)
      );
  }

  function applyEraseAt(p: { x: number; y: number }) {
    const er = eraseRef.current;
    const canvas = overlayRef.current;
    if (!er || !canvas) return;
    const radius = Math.max(6, drawWidthValue / 2);
    const ctx = ctx2d(canvas);
    for (const overlay of overlays) {
      if (overlay.type === 'draw') {
        for (const stroke of overlay.strokes) {
          const parts = er.parts.get(stroke.id) ?? [stroke.points];
          const result = splitStrokeParts(
            parts,
            p,
            radius + stroke.width * 0.5
          );
          if (result) {
            er.parts.set(stroke.id, result);
            er.moved = true;
          }
        }
        continue;
      }
      const box = boundsOf(ctx, overlay);
      const local = unrotatePoint(overlay, box, p.x, p.y);
      const nearBox =
        local.x >= box.x - radius &&
        local.x <= box.x + box.w + radius &&
        local.y >= box.y - radius &&
        local.y <= box.y + box.h + radius;

      if (overlay.type === 'brush') {
        if (!er.overlayIds.has(overlay.id) && nearBox) {
          er.overlayIds.add(overlay.id);
          er.moved = true;
        }
        continue;
      }
      if (overlay.type !== 'shape' && overlay.type !== 'sticker') continue;
      if (!nearBox || box.w < 1 || box.h < 1) continue;
      const minSide = Math.max(1, Math.min(box.w, box.h));
      const list = er.holes.get(overlay.id) ?? [];
      const x = (local.x - box.x) / box.w;
      const y = (local.y - box.y) / box.h;
      const r = radius / minSide;
      const last = list[list.length - 1];
      if (
        last &&
        Math.hypot((x - last.x) * box.w, (y - last.y) * box.h) <
          radius * 0.35
      ) {
        continue;
      }
      list.push({ x, y, r });
      er.holes.set(overlay.id, list);
      er.moved = true;
    }
  }

  function collectGuideTargets(excludeId: string) {
    const canvas = overlayRef.current;
    if (!canvas || !natural) return { xs: [], ys: [] };
    const ctx = ctx2d(canvas);
    const xs = [0, natural.w / 2, natural.w];
    const ys = [0, natural.h / 2, natural.h];
    for (const guide of guides) {
      if (guide.axis === 'x') xs.push(guide.pos);
      else ys.push(guide.pos);
    }
    if (gridVisible && gridSize > 0) {
      for (let x = gridSize; x < natural.w; x += gridSize) xs.push(x);
      for (let y = gridSize; y < natural.h; y += gridSize) ys.push(y);
    }
    for (const other of overlays) {
      if (
        other.id === excludeId ||
        other.hidden ||
        groupHidden(other)
      ) {
        continue;
      }
      const box = boundsOf(ctx, other);
      xs.push(box.x, box.x + box.w / 2, box.x + box.w);
      ys.push(box.y, box.y + box.h / 2, box.y + box.h);
    }
    return { xs, ys };
  }

  function handleHit(overlay: Overlay, p: { x: number; y: number }) {
    const canvas = overlayRef.current;
    if (!canvas || !natural) return null;
    const ctx = ctx2d(canvas);
    const box = boundsOf(ctx, overlay);
    const local = unrotatePoint(overlay, box, p.x, p.y);
    const rect = canvas.getBoundingClientRect();
    const viewScale = Math.max(0.05, rect.width / Math.max(1, natural.w));
    const handle = Math.max(10, 12 / viewScale);
    if (
      Math.hypot(local.x - (box.x + box.w), local.y - box.y) <=
      Math.max(handle, handle * 0.8 * 1.7)
    ) {
      return 'rotate' as const;
    }
    if (overlay.type !== 'brush' && overlay.type !== 'draw') {
      if (
        Math.hypot(
          local.x - (box.x + box.w),
          local.y - (box.y + box.h)
        ) <= handle * 1.2
      ) {
        return 'resize' as const;
      }
    }
    return null;
  }

  function computeDragPreview(it: NonNullable<typeof drag.current>) {
    const canvas = overlayRef.current;
    if (!canvas || !natural) return null;
    const ctx = ctx2d(canvas);
    const dx = (it.lastX ?? it.startX) - it.startX;
    const dy = (it.lastY ?? it.startY) - it.startY;
    if (Math.abs(dx) >= 0.5 || Math.abs(dy) >= 0.5) it.moved = true;

    if (it.mode === 'group' && it.groupStart) {
      const list = overlays.map((overlay) => {
        const origin = it.groupStart!.get(overlay.id);
        if (!origin) return overlay;
        if (overlay.type === 'brush') {
          return {
            ...overlay,
            x: origin.x + dx,
            y: origin.y + dy,
            points: overlay.points.map((point) => ({
              x: point.x + dx,
              y: point.y + dy,
            })),
          } as Overlay;
        }
        if (overlay.type === 'draw') {
          return {
            ...overlay,
            x: origin.x + dx,
            y: origin.y + dy,
            strokes: translateStrokes(overlay.strokes, dx, dy),
          } as Overlay;
        }
        return { ...overlay, x: origin.x + dx, y: origin.y + dy };
      });
      return { list, selection: null as Overlay | null };
    }

    const start = it.overlay;
    let draft: Overlay | null = null;

    if (it.mode === 'rotate') {
      const center = {
        x: it.box.x + it.box.w / 2,
        y: it.box.y + it.box.h / 2,
      };
      const angle = Math.atan2(
        (it.lastY ?? it.startY) - center.y,
        (it.lastX ?? it.startX) - center.x
      );
      let rotation =
        (it.startRotation ?? 0) + ((angle - (it.startAngle ?? 0)) * 180) / Math.PI;
      if (it.shift) rotation = Math.round(rotation / 15) * 15;
      rotation = ((rotation + 180) % 360 + 360) % 360 - 180;
      draft = { ...start, rotation } as Overlay;
    } else if (it.mode === 'resize') {
      if (start.type === 'shape') {
        let width = Math.max(8, start.width + dx);
        let height = Math.max(8, start.height + dy);
        if (isAspectLockedShape(start.shape)) {
          const side = Math.max(width, height);
          width = side;
          height = side;
        }
        draft = { ...start, width, height } as Overlay;
      } else if (
        start.type === 'image' ||
        start.type === 'logo' ||
        start.type === 'sticker'
      ) {
        const maxDim = Math.max(8000, natural.w * 4, natural.h * 4);
        const ratio = start.height / Math.max(1, start.width);
        const width = Math.max(16, Math.min(maxDim, start.width + dx));
        const height = it.shift
          ? Math.max(16, Math.min(maxDim, start.height + dy))
          : Math.max(16, Math.min(maxDim, Math.round(width * ratio)));
        draft = {
          ...start,
          width,
          height,
        } as Overlay;
      } else if (start.type === 'text') {
        const fontSize = Math.max(
          10,
          Math.min(natural.w * 0.4, start.fontSize + (dx + dy) / 2)
        );
        draft = { ...start, fontSize } as Overlay;
      }
    } else if (it.mode === 'move') {
      if (start.type === 'brush') {
        draft = {
          ...start,
          points: start.points.map((point) => ({
            x: point.x + dx,
            y: point.y + dy,
          })),
        } as Overlay;
        guidesRef.current = null;
      } else if (start.type === 'draw') {
        draft = {
          ...start,
          strokes: translateStrokes(start.strokes, dx, dy),
        } as Overlay;
        guidesRef.current = null;
      } else {
        let x = start.x + dx;
        let y = start.y + dy;
        if (start.type === 'text' || start.type === 'shape' || start.type === 'logo' || start.type === 'sticker' || start.type === 'image') {
          const minX = Math.min(0, natural.w - it.box.w);
          const maxX = Math.max(0, natural.w - it.box.w);
          const minY = Math.min(0, natural.h - it.box.h);
          const maxY = Math.max(0, natural.h - it.box.h);
          x = Math.max(minX, Math.min(maxX, x));
          y = Math.max(minY, Math.min(maxY, y));
        }
        const threshold = Math.max(4, natural.w * 0.006);
        const moved = boundsOf(ctx, { ...start, x, y } as Overlay);
        const ownXs = [moved.x, moved.x + moved.w / 2, moved.x + moved.w];
        const ownYs = [moved.y, moved.y + moved.h / 2, moved.y + moved.h];
        let bestX: { delta: number; guide: number } | null = null;
        let bestY: { delta: number; guide: number } | null = null;
        for (const own of ownXs) {
          for (const target of it.targetsX ?? []) {
            const delta = target - own;
            if (
              Math.abs(delta) <= threshold &&
              (!bestX || Math.abs(delta) < Math.abs(bestX.delta))
            ) {
              bestX = { delta, guide: target };
            }
          }
        }
        for (const own of ownYs) {
          for (const target of it.targetsY ?? []) {
            const delta = target - own;
            if (
              Math.abs(delta) <= threshold &&
              (!bestY || Math.abs(delta) < Math.abs(bestY.delta))
            ) {
              bestY = { delta, guide: target };
            }
          }
        }
        if (bestX && snapEnabled) x += bestX.delta;
        if (bestY && snapEnabled) y += bestY.delta;
        guidesRef.current = {
          x: snapEnabled ? (bestX?.guide ?? null) : null,
          y: snapEnabled ? (bestY?.guide ?? null) : null,
        };
        draft = { ...start, x, y } as Overlay;
      }
    }

    if (!draft) return null;
    return {
      list: overlays.map((overlay) =>
        overlay.id === draft!.id ? draft! : overlay
      ),
      selection: draft,
    };
  }

  function paintDragPreview() {
    const it = drag.current;
    if (!it) return;
    const preview = computeDragPreview(it);
    if (!preview) return;
    paintScene(preview.list, preview.selection, guidesRef.current);
  }

  function paintSelectionDraft(
    ctx: CanvasRenderingContext2D,
    draft: NonNullable<typeof selectDraftRef.current>
  ) {
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    const rect = ctx.canvas.getBoundingClientRect();
    const viewScale = Math.max(0.05, rect.width / Math.max(1, ctx.canvas.width));
    const x = Math.min(draft.start.x, draft.current.x);
    const y = Math.min(draft.start.y, draft.current.y);
    const w = Math.abs(draft.current.x - draft.start.x);
    const h = Math.abs(draft.current.y - draft.start.y);
    ctx.save();
    ctx.strokeStyle = '#9dbcff';
    ctx.fillStyle = 'rgba(91,140,255,0.14)';
    ctx.lineWidth = Math.max(1, 1.3 / viewScale);
    ctx.setLineDash([6 / viewScale, 4 / viewScale]);
    ctx.beginPath();
    if (draft.mode === 'marquee') {
      ctx.rect(x, y, w, h);
    } else if (draft.mode === 'ellipse') {
      ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    } else if (draft.points.length > 0) {
      ctx.moveTo(draft.points[0]!.x, draft.points[0]!.y);
      for (let i = 1; i < draft.points.length; i++) {
        ctx.lineTo(draft.points[i]!.x, draft.points[i]!.y);
      }
      ctx.closePath();
    }
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function paintLive() {
    rafRef.current = null;
    const ctx = liveContext();
    if (!ctx) return;
    if (selectionMoveRef.current) {
      paintScene(overlays, selectedOverlay, null);
      return;
    }
    if (selectDraftRef.current) {
      paintSelectionDraft(ctx, selectDraftRef.current);
      return;
    }
    if (maskPaintRef.current) {
      const paint = maskPaintRef.current;
      paintScene(
        overlays.filter((overlay) => !overlay.hidden && !groupHidden(overlay)),
        selectedOverlay,
        null
      );
      drawBrushCursor(paint.last, paint.erase, paint.width);
      return;
    }

    const active = strokeRef.current;
    if (!active && !shapeDraftRef.current && !eraseRef.current && !drag.current) {
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      return;
    }
    if (active) {
      const points = active.value.points;
      if (points.length === 0) return;
      const from = Math.max(0, active.drawn - 1);
      const first = points[from]!;
      ctx.save();
      ctx.strokeStyle = active.value.color;
      ctx.lineWidth = previewStrokeWidth(active.value.pen, active.value.width);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(first.x, first.y);
      for (let i = from + 1; i < points.length; i++) {
        ctx.lineTo(points[i]!.x, points[i]!.y);
      }
      if (points.length === 1) ctx.lineTo(first.x, first.y);
      ctx.stroke();
      ctx.restore();
      active.drawn = points.length;
      return;
    }
    const draft = shapeDraftRef.current;
    if (draft) {
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      drawShape(ctx, shapeStyleFrom(shapeBox(draft)), 1);
      return;
    }
    if (eraseRef.current) {
      paintScene(erasedList(eraseRef.current), null, null);
      const p = eraseRef.current.last;
      if (p) drawBrushCursor(p, true, drawWidthValue);
      return;
    }
    if (drag.current) paintDragPreview();
  }

  function scheduleLive() {
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(paintLive);
  }

  function shapeBox(draft: {
    start: { x: number; y: number };
    current: { x: number; y: number };
  }) {
    const dx = draft.current.x - draft.start.x;
    const dy = draft.current.y - draft.start.y;
    const invertX = dx < 0;
    const invertY = dy < 0;
    let width = Math.abs(dx);
    let height = Math.abs(dy);
    let x = Math.min(draft.start.x, draft.current.x);
    let y = Math.min(draft.start.y, draft.current.y);
    if (isAspectLockedShape(shapeKind)) {
      const side = Math.max(width, height);
      width = side;
      height = side;
      x = invertX ? draft.start.x - side : draft.start.x;
      y = invertY ? draft.start.y - side : draft.start.y;
    }
    return { x, y, width, height, invertX, invertY };
  }

  function shapeStyleFrom(box: {
    x: number;
    y: number;
    width: number;
    height: number;
    invertX?: boolean;
    invertY?: boolean;
  }): ShapeStyle {
    const filled = isClosedShape(shapeKind) && shapeFill;
    return {
      shape: shapeKind,
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
      fill: filled ? drawColor : null,
      stroke: filled ? null : drawColor,
      strokeWidth: drawWidthValue,
      radius: shapeKind === 'rect' ? Math.round((natural?.w ?? 1000) * 0.02) : 0,
      invertX: box.invertX,
      invertY: box.invertY,
    };
  }

  function defaultShapeBox(point: { x: number; y: number }) {
    if (isAspectLockedShape(shapeKind)) {
      const side = Math.max(24, Math.round(Math.min(natural?.w ?? 1000, natural?.h ?? 1000) * 0.24));
      return {
        x: point.x - side / 2,
        y: point.y - side / 2,
        width: side,
        height: side,
        invertX: false,
        invertY: false,
      };
    }
    const width = Math.max(24, Math.round((natural?.w ?? 1000) * 0.24));
    const height = Math.max(18, Math.round((natural?.h ?? 1000) * 0.16));
    return {
      x: point.x - width / 2,
      y: point.y - height / 2,
      width,
      height,
      invertX: false,
      invertY: false,
    };
  }

  function beginStroke(p: { x: number; y: number }) {
    const value: DrawStroke = {
      id: crypto.randomUUID(),
      pen: penKind,
      color: drawColor,
      width: drawWidthValue,
      opacity: drawOpacityValue,
      points: [{ x: p.x, y: p.y }],
    };
    const ctx = liveContext();
    if (ctx) ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    if (liveRef.current) {
      // Vẽ đặc trên canvas preview, độ mờ do CSS để nét không bị sậm ở chỗ chồng.
      liveRef.current.style.opacity = String(value.opacity * penAlpha(value.pen));
    }
    strokeRef.current = { value, drawn: 0 };
    paintLive();
  }

  function finishStroke() {
    const active = strokeRef.current;
    strokeRef.current = null;
    cancelLiveFrame();
    if (!active) {
      clearLive();
      return;
    }
    const base = active.value;
    const points = simplifyPoints(base.points, Math.max(0.5, base.width * 0.05));
    const committed: DrawStroke = {
      ...base,
      points: points.length > 0 ? points : base.points,
    };
    // Vẽ ngay nét vừa xong lên canvas chính để không nháy khi canvas preview bị xoá.
    const overlayCtx = overlayRef.current?.getContext('2d', {
      willReadFrequently: true,
    });
    if (overlayCtx) drawStroke(overlayCtx, committed, 1);
    clearLive();
    const existing = overlays.find(
      (overlay) => overlay.type === 'draw'
    ) as DrawOverlay | undefined;
    if (existing) {
      setOverlays((prev) =>
        prev.map((overlay) =>
          overlay.id === existing.id
            ? {
                ...existing,
                strokes: [...existing.strokes, committed],
                hidden: false,
              }
            : overlay
        )
      );
    } else {
      const layer: DrawOverlay = {
        id: crypto.randomUUID(),
        type: 'draw',
        name: t('compose.layerNames.drawing'),
        x: 0,
        y: 0,
        opacity: 1,
        hidden: false,
        locked: false,
        groupId: null,
        strokes: [committed],
      };
      setOverlays((prev) => [...prev, layer]);
    }
    setDone(false);
  }

  function finishShape() {
    const draft = shapeDraftRef.current;
    shapeDraftRef.current = null;
    cancelLiveFrame();
    if (!draft || !natural) {
      clearLive();
      return;
    }
    let box = shapeBox(draft);
    if (box.width < 6 && box.height < 6) box = defaultShapeBox(draft.start);
    const style = shapeStyleFrom(box);
    const overlay: ShapeOverlay = {
      id: crypto.randomUUID(),
      type: 'shape',
      shape: style.shape,
      x: Math.round(style.x),
      y: Math.round(style.y),
      width: Math.max(6, Math.round(style.width)),
      height: Math.max(6, Math.round(style.height)),
      fill: style.fill,
      stroke: style.stroke,
      strokeWidth: Math.max(1, Math.round(style.strokeWidth)),
      radius: Math.round(style.radius),
      invertX: style.invertX,
      invertY: style.invertY,
      opacity: drawOpacityValue,
      hidden: false,
      locked: false,
      groupId: selectedGroup,
    };
    // Vẽ ngay hình vừa xong lên canvas chính để không nháy.
    const overlayCtx = overlayRef.current?.getContext('2d', {
      willReadFrequently: true,
    });
    if (overlayCtx) {
      overlayCtx.save();
      overlayCtx.globalAlpha = overlay.opacity;
      drawShape(overlayCtx, style, 1);
      overlayCtx.restore();
    }
    clearLive();
    setOverlays((prev) => [...prev, overlay]);
    setSelected(overlay.id);
    setDone(false);
  }

  function insertOrUpdateQr(config: QrConfig, dataUrl: string) {
    if (!natural) return;
    const cleanText = config.text.trim().replace(/^https?:\/\//i, '');
    const label = `QR: ${cleanText.slice(0, 24) || t('compose.layerNames.qrFallback')}`;
    if (qrModal.editId) {
      updateOverlay(qrModal.editId, {
        url: dataUrl,
        name: label,
        qrConfig: config,
      });
      notify(t('compose.notify.updatedQrLayer'), 'info');
      return;
    }
    const side = Math.round(
      Math.max(96, Math.min(360, Math.min(natural.w, natural.h) * 0.28))
    );
    const id = crypto.randomUUID();
    const overlay: ImageOverlay = {
      id,
      type: 'image',
      name: label,
      url: dataUrl,
      x: Math.round((natural.w - side) / 2),
      y: Math.round((natural.h - side) / 2),
      width: side,
      height: side,
      opacity: 1,
      hidden: false,
      locked: false,
      qrConfig: config,
    };
    setOverlays((prev) => [...prev, overlay]);
    setSelected(id);
    setMode('select');
    notify(t('compose.notify.insertedQrLayer'), 'info');
  }

  function sampleCanvasColor(p: { x: number; y: number }): string | null {
    const canvas = overlayRef.current;
    if (!canvas || !canvas.width || !canvas.height) return null;
    const x = Math.max(0, Math.min(canvas.width - 1, Math.floor(p.x)));
    const y = Math.max(0, Math.min(canvas.height - 1, Math.floor(p.y)));
    const pixel = ctx2d(canvas).getImageData(x, y, 1, 1).data;
    return rgbToHex(pixel[0]!, pixel[1]!, pixel[2]!);
  }

  function applyPickedColor(hex: string) {
    pushRecentColor(hex);
    setDrawColor(hex);
    try {
      void navigator.clipboard?.writeText(hex)?.catch(() => undefined);
    } catch {
      /* bỏ qua */
    }
    if (selectedOverlay && !selectedOverlay.locked) {
      if (selectedOverlay.type === 'text' || selectedOverlay.type === 'sticker') {
        updateOverlay(selectedOverlay.id, { color: hex });
      } else if (selectedOverlay.type === 'shape') {
        const closed = isClosedShape(selectedOverlay.shape);
        if (closed && selectedOverlay.fill) {
          updateOverlay(selectedOverlay.id, { fill: hex });
        } else {
          updateOverlay(selectedOverlay.id, { stroke: hex });
        }
      }
    }
    notify(t('compose.notify.pickedColor', { hex }), 'info');
  }

  function onDown(event: React.PointerEvent<HTMLCanvasElement>) {
    if (mode === 'pan' || !natural) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const p = point(event);

    if (mode === 'marquee' || mode === 'ellipse' || mode === 'lasso') {
      if (
        !event.shiftKey &&
        !event.altKey &&
        selectionRef.current &&
        pointInSelection(selectionRef.current, p.x, p.y)
      ) {
        selectionMoveRef.current = {
          base: selectionRef.current,
          start: p,
          startClient: { x: event.clientX, y: event.clientY },
          dx: 0,
          dy: 0,
          moved: false,
        };
        event.currentTarget.style.cursor = 'grabbing';
        return;
      }
      selectDraftRef.current = {
        mode,
        start: p,
        current: p,
        points: [p],
        shift: event.shiftKey,
        alt: event.altKey,
      };
      scheduleLive();
      return;
    }

    if (mode === 'wand') {
      if (
        !event.shiftKey &&
        !event.altKey &&
        selectionRef.current &&
        pointInSelection(selectionRef.current, p.x, p.y)
      ) {
        selectionMoveRef.current = {
          base: selectionRef.current,
          start: p,
          startClient: { x: event.clientX, y: event.clientY },
          dx: 0,
          dy: 0,
          moved: false,
          wandClick: p,
        };
        event.currentTarget.style.cursor = 'grabbing';
        return;
      }
      const imageData = currentCompositeImage();
      if (!imageData || !natural) return;
      const raw = wandSelection(
        imageData,
        Math.floor(p.x),
        Math.floor(p.y),
        wandTolerance
      );
      const feathered = featherSelection(raw, featherPx);
      const op: SelectionOp = event.altKey
        ? event.shiftKey
          ? 'intersect'
          : 'subtract'
        : event.shiftKey
          ? 'add'
          : 'new';
      applySelectionMask(combineSelection(selectionRef.current, feathered, op));
      setEyedropHover(null);
      return;
    }

    if (mode === 'eyedropper') {
      const hex = sampleCanvasColor(p);
      if (hex) {
        applyPickedColor(hex);
        setEyedropHover(null);
        if (!event.shiftKey) setMode('select');
      }
      return;
    }

    if (mode === 'brush') {
      if (maskEditId) {
        const maskLayer = overlays.find(
          (overlay) =>
            overlay.id === maskEditId &&
            overlay.mask?.ref &&
            overlay.mask.enabled !== false
        );
        if (maskLayer) {
          startMaskPaint(maskLayer, p);
          return;
        }
      }
      if (eraser) {
        eraseRef.current = {
          parts: new Map(),
          holes: new Map(),
          overlayIds: new Set(),
          moved: false,
          last: p,
        };
        applyEraseAt(p);
        scheduleLive();
      } else {
        beginStroke(p);
      }
      return;
    }

    if (mode === 'shape') {
      shapeDraftRef.current = { start: p, current: p };
      clearLive();
      if (liveRef.current) liveRef.current.style.opacity = String(drawOpacityValue);
      return;
    }

    if (
      mode === 'select' &&
      selectionRef.current &&
      pointInSelection(selectionRef.current, p.x, p.y)
    ) {
      selectionMoveRef.current = {
        base: selectionRef.current,
        start: p,
        startClient: { x: event.clientX, y: event.clientY },
        dx: 0,
        dy: 0,
        moved: false,
      };
      event.currentTarget.style.cursor = 'grabbing';
      return;
    }

    const ctx = ctx2d(event.currentTarget);

    if (
      selectedOverlay &&
      !groupHidden(selectedOverlay) &&
      !selectedOverlay.locked
    ) {
      const handle = handleHit(selectedOverlay, p);
      if (handle) {
        setEditTab('layer');
        const box = boundsOf(ctx, selectedOverlay);
        const center = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
        drag.current = {
          mode: handle,
          id: selectedOverlay.id,
          startX: p.x,
          startY: p.y,
          lastX: p.x,
          lastY: p.y,
          overlay: selectedOverlay,
          box,
          startRotation: Number(selectedOverlay.rotation ?? 0),
          startAngle:
            handle === 'rotate'
              ? Math.atan2(p.y - center.y, p.x - center.x)
              : undefined,
          shift: event.shiftKey,
        };
        event.currentTarget.style.cursor =
          handle === 'rotate' ? 'grabbing' : 'nwse-resize';
        return;
      }
    }

    const target = hit(
      ctx,
      overlays.filter(
        (overlay) => !groupHidden(overlay) && !groupLocked(overlay)
      ),
      p.x,
      p.y
    );
    if (!target) {
      setSelected(null);
      return;
    }
    if (selectedGroup && target.groupId === selectedGroup) {
      setEditTab('layer');
      drag.current = {
        mode: 'group',
        id: selectedGroup,
        startX: p.x,
        startY: p.y,
        lastX: p.x,
        lastY: p.y,
        overlay: target,
        box: boundsOf(ctx, target),
        shift: event.shiftKey,
        groupStart: new Map(
          overlays
            .filter((overlay) => overlay.groupId === selectedGroup)
            .map((overlay) => [
              overlay.id,
              { x: Number(overlay.x ?? 0), y: Number(overlay.y ?? 0) },
            ])
        ),
      };
      return;
    }
    setSelected(target.id);
    setEditTab('layer');
    const targets = collectGuideTargets(target.id);
    drag.current = {
      mode: 'move',
      id: target.id,
      startX: p.x,
      startY: p.y,
      lastX: p.x,
      lastY: p.y,
      overlay: target,
      box: boundsOf(ctx, target),
      targetsX: targets.xs,
      targetsY: targets.ys,
      shift: event.shiftKey,
    };
  }

  function onMove(event: React.PointerEvent<HTMLCanvasElement>) {
    const selMove = selectionMoveRef.current;
    if (selMove) {
      const rect = event.currentTarget.getBoundingClientRect();
      const next = toDoc(event.clientX, event.clientY, rect);
      if (
        !selMove.moved &&
        Math.hypot(
          event.clientX - selMove.startClient.x,
          event.clientY - selMove.startClient.y
        ) >= 3
      ) {
        selMove.moved = true;
      }
      if (selMove.moved) {
        const clamped = clampSelectionDelta(
          selMove.base,
          Math.round(next.x - selMove.start.x),
          Math.round(next.y - selMove.start.y)
        );
        if (clamped.dx !== selMove.dx || clamped.dy !== selMove.dy) {
          selMove.dx = clamped.dx;
          selMove.dy = clamped.dy;
          scheduleLive();
        }
      }
      return;
    }

    const selDraft = selectDraftRef.current;
    if (selDraft) {
      const rect = event.currentTarget.getBoundingClientRect();
      const next = toDoc(event.clientX, event.clientY, rect);
      selDraft.current = next;
      if (selDraft.mode === 'lasso') {
        const last = selDraft.points[selDraft.points.length - 1];
        if (!last || Math.hypot(next.x - last.x, next.y - last.y) > 1.5) {
          selDraft.points.push(next);
        }
      }
      scheduleLive();
      return;
    }

    const maskPaint = maskPaintRef.current;
    if (maskPaint) {
      const rect = event.currentTarget.getBoundingClientRect();
      const native = event.nativeEvent as PointerEvent;
      const coalesced =
        typeof native.getCoalescedEvents === 'function'
          ? native.getCoalescedEvents()
          : [];
      const list = coalesced.length > 0 ? coalesced : [native];
      for (const item of list) {
        const next = toDoc(item.clientX, item.clientY, rect);
        paintMaskSegment(maskPaint, maskPaint.last, next);
        maskPaint.last = next;
      }
      scheduleLive();
      return;
    }

    const active = strokeRef.current;
    if (active) {
      const rect = event.currentTarget.getBoundingClientRect();
      const native = event.nativeEvent as PointerEvent;
      const coalesced =
        typeof native.getCoalescedEvents === 'function'
          ? native.getCoalescedEvents()
          : [];
      const list = coalesced.length > 0 ? coalesced : [native];
      let appended = false;
      for (const item of list) {
        if (appendStrokePoint(active.value, toDoc(item.clientX, item.clientY, rect))) {
          appended = true;
        }
      }
      if (appended) scheduleLive();
      return;
    }

    const draft = shapeDraftRef.current;
    if (draft) {
      const rect = event.currentTarget.getBoundingClientRect();
      draft.current = toDoc(event.clientX, event.clientY, rect);
      scheduleLive();
      return;
    }

    const erasing = eraseRef.current;
    if (erasing) {
      const rect = event.currentTarget.getBoundingClientRect();
      const native = event.nativeEvent as PointerEvent;
      const coalesced =
        typeof native.getCoalescedEvents === 'function'
          ? native.getCoalescedEvents()
          : [];
      const list = coalesced.length > 0 ? coalesced : [native];
      for (const item of list) {
        const p = toDoc(item.clientX, item.clientY, rect);
        erasing.last = p;
        applyEraseAt(p);
      }
      scheduleLive();
      return;
    }

    const start = drag.current;
    if (!start) {
      if (mode === 'brush' && natural) {
        const p = point(event);
        const width =
          maskEditId || eraser
            ? drawWidthValue
            : previewStrokeWidth(penKind, drawWidthValue);
        drawBrushCursor(p, eraser, width);
        return;
      }
      if (mode === 'eyedropper' && natural) {
        const p = point(event);
        const hex = sampleCanvasColor(p);
        if (hex) setEyedropHover({ hex, x: event.clientX, y: event.clientY });
        return;
      }
      if (
        (mode === 'marquee' ||
          mode === 'ellipse' ||
          mode === 'lasso' ||
          mode === 'wand') &&
        natural
      ) {
        const p = point(event);
        const insideSel =
          !event.shiftKey &&
          !event.altKey &&
          pointInSelection(selectionRef.current, p.x, p.y);
        event.currentTarget.style.cursor = insideSel ? 'move' : 'crosshair';
        return;
      }
      if (mode === 'select' && natural) {
        const p = point(event);
        if (pointInSelection(selectionRef.current, p.x, p.y)) {
          event.currentTarget.style.cursor = 'move';
          return;
        }
        if (selectedOverlay) {
          const handle = handleHit(selectedOverlay, p);
          event.currentTarget.style.cursor =
            handle === 'rotate'
              ? 'grab'
              : handle === 'resize'
                ? 'nwse-resize'
                : 'default';
        } else {
          event.currentTarget.style.cursor = 'default';
        }
      }
      return;
    }

    const p = point(event);
    start.lastX = p.x;
    start.lastY = p.y;
    start.shift = event.shiftKey;
    event.currentTarget.style.cursor =
      start.mode === 'rotate'
        ? 'grabbing'
        : start.mode === 'resize'
          ? 'nwse-resize'
          : 'move';
    scheduleLive();
  }

  function onUp() {
    const selMove = selectionMoveRef.current;
    if (selMove) {
      selectionMoveRef.current = null;
      cancelLiveFrame();
      if (overlayRef.current) {
        overlayRef.current.style.cursor =
          mode === 'select' ? 'move' : 'move';
      }
      if (selMove.moved && (selMove.dx !== 0 || selMove.dy !== 0)) {
        applySelectionMask(
          translateSelection(selMove.base, selMove.dx, selMove.dy)
        );
      } else if (!selMove.moved && selMove.wandClick && natural) {
        const imageData = currentCompositeImage();
        if (imageData) {
          const raw = wandSelection(
            imageData,
            Math.floor(selMove.wandClick.x),
            Math.floor(selMove.wandClick.y),
            wandTolerance
          );
          const feathered = featherSelection(raw, featherPx);
          applySelectionMask(combineSelection(selectionRef.current, feathered, 'new'));
          setEyedropHover(null);
        }
      } else {
        paintScene(overlays, selectedOverlay, null);
      }
      return;
    }

    const selDraft = selectDraftRef.current;
    if (selDraft) {
      selectDraftRef.current = null;
      cancelLiveFrame();
      clearLive();
      if (!natural) return;
      let mask =
        selDraft.mode === 'lasso'
          ? lassoSelection(natural.w, natural.h, selDraft.points)
          : selDraft.mode === 'ellipse'
            ? ellipseSelection(
                natural.w,
                natural.h,
                selDraft.start.x,
                selDraft.start.y,
                selDraft.current.x,
                selDraft.current.y
              )
            : rectSelection(
                natural.w,
                natural.h,
                selDraft.start.x,
                selDraft.start.y,
                selDraft.current.x,
                selDraft.current.y
              );
      mask = featherSelection(mask, featherPx);
      const op: SelectionOp = selDraft.alt
        ? selDraft.shift
          ? 'intersect'
          : 'subtract'
        : selDraft.shift
          ? 'add'
          : 'new';
      applySelectionMask(combineSelection(selectionRef.current, mask, op));
      return;
    }

    if (maskPaintRef.current) {
      finishMaskPaint();
      return;
    }

    if (strokeRef.current) finishStroke();
    if (shapeDraftRef.current) finishShape();

    const erasing = eraseRef.current;
    if (erasing) {
      eraseRef.current = null;
      cancelLiveFrame();
      clearLive();
      drag.current = null;
      guidesRef.current = null;
      if (erasing.moved) setOverlays(erasedList(erasing));
      return;
    }

    const interaction = drag.current;
    drag.current = null;
    cancelLiveFrame();
    clearLive();
    guidesRef.current = null;
    if (!interaction) return;

    const preview = computeDragPreview(interaction);
    if (interaction.moved && preview) {
      setOverlays(preview.list);
    } else {
      paintScene(overlays, selectedOverlay, null);
    }
  }

  useShortcuts(
    'Edit',
    [
      { keys: 't', label: t('compose.shortcuts.addText'), handler: addText },
      {
        keys: 'mod+j',
        label: t('compose.shortcuts.layerFromSelOrDup'),
        handler: () => {
          if (selectionRef.current) void layerFromSelection();
          else if (selected) duplicateOverlay(selected);
        },
      },
      {
        keys: 'mod+;',
        label: t('compose.shortcuts.toggleSnap'),
        handler: () => setSnapEnabled((value) => !value),
      },
      {
        keys: 'delete',
        label: t('compose.shortcuts.deleteSelOrLayer'),
        handler: () => {
          if (selectionRef.current) {
            void deleteSelection();
          } else if (selected && backgroundLayer && selected === backgroundLayer.id && key) {
            if (overlays.length === 0) image.removePending(key);
            else image.removeBackground(key);
          } else if (selected) {
            removeOverlay(selected);
          }
        },
      },
      {
        keys: 'backspace',
        label: t('compose.shortcuts.deleteSelOrLayer'),
        handler: () => {
          if (selectionRef.current) {
            void deleteSelection();
          } else if (selected && backgroundLayer && selected === backgroundLayer.id && key) {
            if (overlays.length === 0) image.removePending(key);
            else image.removeBackground(key);
          } else if (selected) {
            removeOverlay(selected);
          }
        },
      },
      {
        keys: 'mod+d',
        label: t('compose.shortcuts.deselectOrDup'),
        handler: () => {
          if (selectionRef.current) applySelectionMask(null);
          else if (selected) duplicateOverlay(selected);
        },
      },
      {
        keys: 'mod+a',
        label: t('compose.shortcuts.selectAll'),
        handler: selectAll,
      },
      { keys: 'mod+c', label: t('compose.shortcuts.copySelOrLayer'), handler: () => void copyActiveLayerOrSelection(false) },
      { keys: 'mod+x', label: t('compose.shortcuts.cutSelOrLayer'), handler: () => void copyActiveLayerOrSelection(true) },
      { keys: 'mod+v', label: t('compose.shortcuts.pasteSelOrLayer'), handler: () => void pasteSmart() },
      {
        keys: 'alt+backspace',
        label: t('compose.shortcuts.fillSelection'),
        handler: () => {
          if (selectionRef.current) void fillSelection(false);
        },
      },
      { keys: 'mod+e', label: t('compose.shortcuts.mergeDown'), handler: () => void mergeDown() },
      {
        keys: 'alt+pagedown',
        label: t('compose.shortcuts.nextPage'),
        handler: () => {
          if (!key || !isDesignDoc) return;
          const index = pages.findIndex((page) => page.id === activePageId);
          if (index >= 0 && index < pages.length - 1) {
            filesApi.setActivePage(key, pages[index + 1]!.id);
          }
        },
      },
      {
        keys: 'alt+pageup',
        label: t('compose.shortcuts.prevPage'),
        handler: () => {
          if (!key || !isDesignDoc) return;
          const index = pages.findIndex((page) => page.id === activePageId);
          if (index > 0) filesApi.setActivePage(key, pages[index - 1]!.id);
        },
      },
      {
        keys: 'mod+alt+n',
        label: t('compose.shortcuts.addBlankPage'),
        handler: () => {
          if (!key || !isDesignDoc) return;
          filesApi.addPage(key);
        },
      },
      {
        keys: 'mod+s',
        label: t('compose.shortcuts.save'),
        allowInInput: true,
        handler: persistNow,
      },
      {
        keys: 'escape',
        label: t('compose.shortcuts.deselect'),
        allowInInput: true,
        handler: () => {
          if (selectionRef.current) applySelectionMask(null);
          else if (maskEditId) {
            setMaskEditId(null);
            setMode('select');
            clearLive();
          } else setSelected(null);
          (document.activeElement as HTMLElement | null)?.blur();
        },
      },
    ],
    10
  );

  const selectionMenuItems: ContextMenuItem[] = selectionRef.current
    ? [
        {
          id: 'sel-deselect',
          label: t('compose.selectionMenu.deselect'),
          onSelect: () => applySelectionMask(null),
        },
        {
          id: 'sel-fill',
          label: t('compose.selectionMenu.fill'),
          onSelect: () => void fillSelection(false),
        },
        {
          id: 'sel-gradient',
          label: t('compose.selectionMenu.gradient'),
          onSelect: () => void fillSelection(true),
        },
        {
          id: 'sel-delete',
          label: t('compose.selectionMenu.delete'),
          onSelect: () => void deleteSelection(),
        },
        {
          id: 'sel-new-layer',
          label: t('compose.selectionMenu.newLayer'),
          shortcut: 'Ctrl/Cmd+J',
          onSelect: () => void layerFromSelection(),
        },
        {
          id: 'sel-mask',
          label: t('compose.selectionMenu.createMask'),
          onSelect: () => void maskFromSelection(),
        },
        {
          id: 'sel-copy',
          label: t('compose.selectionMenu.copy'),
          shortcut: 'Ctrl/Cmd+C',
          onSelect: () => void copySelection(false),
        },
        {
          id: 'sel-cut',
          label: t('compose.selectionMenu.cut'),
          shortcut: 'Ctrl/Cmd+X',
          onSelect: () => void copySelection(true),
        },
        { id: 'sel-paste', label: t('compose.selectionMenu.paste'), shortcut: 'Ctrl/Cmd+V', disabled: !layerClipboard, onSelect: () => void pasteSmart() },
        { kind: 'separator' },
      ]
    : [];

  return (
    <>
      <EditorShell
        toolbar={<ClientToolbar />}
        canvas={
          <EditorCanvas
            src={image.active?.url ?? null}
            maskSrc={image.backgroundMaskUrl}
            alt={image.active?.file.name ?? ''}
            onDropFiles={handleDropFiles}
            onDropFilmKey={(key) => {
              const item = image.pending.find((entry) => entry.key === key);
              if (item) void addFromTray(item);
            }}
            onEmptyClick={() => {
              if (selected) setSelected(null);
            }}
            onPick={picker.open}
            onImageSize={handleImageSize}
            rulers={rulersVisible}
            onAddGuide={addGuide}
            bottomFloating={
              image.active && isDesignDoc && pages.length > 0 ? (
                <PageBar
                  pages={pages}
                  activePageId={activePageId}
                  onSelect={(pageId) => {
                    if (key) filesApi.setActivePage(key, pageId);
                  }}
                  onAdd={() => {
                    if (!key) return;
                    const id = filesApi.addPage(key);
                    if (id) notify(t('compose.notify.addedBlankPage'), 'success');
                    else notify(t('compose.notify.pageLimitReached'), 'warn');
                  }}
                  onDuplicate={(pageId) => {
                    if (!key) return;
                    filesApi.addPage(key, { duplicateOf: pageId });
                  }}
                  onDelete={(pageId) => {
                    if (!key) return;
                    filesApi.deletePage(key, pageId);
                  }}
                  onRename={(pageId, name) => {
                    if (key) filesApi.renamePage(key, pageId, name);
                  }}
                  onReorder={(fromId, toIndex) => {
                    if (key) filesApi.reorderPage(key, fromId, toIndex);
                  }}
                  onOpenDesign={(tab) => openDesign(tab ?? 'pages')}
                  onExportPage={(pageId) => void exportPagePng(pageId)}
                  onExportAllPdf={() => void exportAllPagesPdf()}
                />
              ) : undefined
            }
            floating={
              hasSelection ||
              mode === 'marquee' ||
              mode === 'ellipse' ||
              mode === 'lasso' ||
              mode === 'wand' ? (
                <div className="selection-bar" role="toolbar" aria-label={t('compose.selectionBar.ariaLabel')}>
                  {hasSelection && (
                    <>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => applySelectionMask(null)}
                        title={t('compose.selectionBar.deselectTitle')}
                      >
                        {t('compose.selectionBar.deselect')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => void fillSelection(false)}
                        aria-label={t('compose.selectionBar.fillAria')}
                        title={t('compose.selectionBar.fillAria')}
                      >
                        <PaintBucket size={13} aria-hidden="true" /> {t('compose.selectionBar.fill')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => void fillSelection(true)}
                        title={t('compose.selectionBar.gradientTitle')}
                      >
                        {t('compose.selectionBar.gradient')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => void deleteSelection()}
                        title={t('compose.selectionBar.deleteTitle')}
                      >
                        <Trash2 size={13} aria-hidden="true" /> {t('compose.selectionBar.delete')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => void copySelection(false)}
                        title={t('compose.selectionBar.copyTitle')}
                        aria-label={t('compose.selectionBar.copyAria')}
                      >
                        <Copy size={13} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => void copySelection(true)}
                        title={t('compose.selectionBar.cutTitle')}
                        aria-label={t('compose.selectionBar.cutAria')}
                      >
                        <Scissors size={13} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => void layerFromSelection()}
                        title={t('compose.selectionBar.newLayerTitle')}
                        aria-label={t('compose.selectionBar.newLayerAria')}
                      >
                        <Layers size={13} aria-hidden="true" /> {t('compose.selectionBar.newLayer')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => void maskFromSelection()}
                        title={t('compose.selectionBar.maskTitle')}
                      >
                        {t('compose.selectionBar.mask')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => setGenFillOpen(true)}
                        title={t('compose.selectionBar.genFillTitle')}
                      >
                        <Sparkles size={13} aria-hidden="true" /> {t('compose.selectionBar.genFill')}
                      </button>
                    </>
                  )}
                  <label className="selection-num">
                    {t('compose.selectionBar.feather')}
                    <NumberInput
                      min={0}
                      max={64}
                      value={featherPx}
                      onChange={setFeatherPx}
                      aria-label={t('compose.selectionBar.featherAria')}
                    />
                  </label>
                  {mode === 'wand' && (
                    <label className="selection-num">
                      {t('compose.selectionBar.tolerance')}
                      <NumberInput
                        min={0}
                        max={255}
                        value={wandTolerance}
                        onChange={setWandTolerance}
                        aria-label={t('compose.selectionBar.toleranceAria')}
                      />
                    </label>
                  )}
                </div>
              ) : undefined
            }
          >
            <canvas
              ref={overlayRef}
              className="canvas-layer"
              style={{
                pointerEvents: mode === 'pan' ? 'none' : 'auto',
                touchAction: 'none',
                cursor:
                  mode === 'brush' ||
                  mode === 'shape' ||
                  mode === 'eyedropper' ||
                  mode === 'marquee' ||
                  mode === 'ellipse' ||
                  mode === 'lasso' ||
                  mode === 'wand'
                    ? 'crosshair'
                    : mode === 'pan'
                      ? 'inherit'
                      : 'default',
              }}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              onPointerLeave={() => {
                setEyedropHover(null);
                if (
                  !strokeRef.current &&
                  !shapeDraftRef.current &&
                  !selectDraftRef.current &&
                  !selectionMoveRef.current &&
                  !maskPaintRef.current &&
                  !eraseRef.current &&
                  !drag.current
                ) {
                  clearLive();
                }
              }}
              onContextMenu={onCanvasContext}
              onDoubleClick={() => {
                if (selectedOverlay?.type === 'text') textRef.current?.focus();
              }}
            />
            <canvas
              ref={liveRef}
              className="canvas-live"
              aria-hidden="true"
              style={{ pointerEvents: 'none' }}
            />
          </EditorCanvas>
        }
        filmstrip={
          <Filmstrip
            items={toFilmItems(image.pending)}
            activeId={image.activeId}
            onSelect={image.setActiveId}
            onRemove={image.removePending}
            onAdd={picker.open}
            onAddToLayer={(key) => {
              const item = image.pending.find((entry) => entry.key === key);
              if (item) void addFromTray(item);
            }}
            left={t('compose.filmstrip.count', { count: image.pending.length })}
          />
        }
        inspector={
          <>
            <InspectorTabs
              tabs={[
                { id: 'draw', label: t('compose.tabs.draw') },
                { id: 'add', label: t('compose.tabs.add') },
                { id: 'effects', label: t('compose.tabs.effects') },
                { id: 'layer', label: t('compose.tabs.layer'), pinRight: true },
              ]}
              activeId={editTab}
              onSelect={(id) =>
                setEditTab(id as 'draw' | 'add' | 'layer' | 'effects')
              }
              ariaLabel={t('compose.tabs.ariaLabel')}
              srToolTitle={t('compose.tabs.srToolTitle')}
            />

            <div className="inspector-body">
              <input
                ref={logoInput}
                type="file"
                accept="image/png,image/webp,image/jpeg"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void addLogo(file);
                  e.target.value = '';
                }}
              />
              {brandKit.colors.length > 0 && (
                <div className="brand-quick-row" role="group" aria-label={t('compose.brand.colorsAria')}>
                  <span className="brand-quick-label">{t('compose.brand.label')}</span>
                  {brandKit.colors.map((color) => (
                    <button
                      key={color.id}
                      type="button"
                      className="swatch"
                      style={{ background: color.hex }}
                      aria-label={t('compose.brand.colorAria', { name: color.name })}
                      title={`${color.name} · ${color.hex}`}
                      onClick={() => applyBrandColor(color.hex)}
                    />
                  ))}
                </div>
              )}

              {editTab === 'draw' && (
                <>
              <div className="draw-panel">
                <div className="field">
                  <label>{t('compose.draw.brushLabel')}</label>
                  <div className="paint-row">
                    {PEN_ORDER.map((kind) => {
                      const Icon = PEN_ICONS[kind];
                      const active = penKind === kind && !eraser;
                      return (
                        <button
                          key={kind}
                          type="button"
                          className={`paint-btn${active ? ' active' : ''}`}
                          onClick={() => {
                            setPenKind(kind);
                            setEraser(false);
                            setMode('brush');
                          }}
                          title={PEN_LABELS[kind]}
                          aria-label={PEN_LABELS[kind]}
                          aria-pressed={active}
                        >
                          <Icon size={13} aria-hidden="true" />
                          <span>{PEN_SHORT[kind]}</span>
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      className={`paint-btn${eraser ? ' active' : ''}`}
                      onClick={() => {
                        setEraser(true);
                        setMode('brush');
                      }}
                      title={t('compose.draw.eraserTitle')}
                      aria-label={t('compose.draw.eraserAria')}
                      aria-pressed={eraser}
                    >
                      <Eraser size={13} aria-hidden="true" />
                      <span>{t('compose.draw.eraser')}</span>
                    </button>
                  </div>
                  <div className="hint">
                    {t('compose.draw.hint')}
                  </div>
                </div>

                <div className="field">
                  <label>{t('compose.draw.strokeColor')}</label>
                  <div className="measure-row">
                    <input
                      type="color"
                      value={drawColor}
                      onChange={(e) => setDrawColor(e.target.value)}
                      aria-label={t('compose.draw.strokeColorAria')}
                      style={{
                        width: 46,
                        height: 34,
                        padding: 2,
                        background: 'var(--surface-2)',
                        border: '1px solid var(--border)',
                        borderRadius: 7,
                        flex: '0 0 auto',
                      }}
                    />
                    <div className="swatch-row">
                      {COLOR_SWATCHES.map((color) => (
                        <button
                          key={color}
                          type="button"
                          className={`swatch${drawColor === color ? ' active' : ''}`}
                          style={{ background: color }}
                          onClick={() => setDrawColor(color)}
                          aria-label={t('compose.draw.colorAria', { color })}
                          title={color}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                <MeasureField
                  label={t('compose.draw.thickness')}
                  value={drawWidthValue}
                  min={1}
                  max={Math.max(200, Math.round((natural?.w ?? 2000) * 0.3))}
                  suffix=" px"
                  presets={widthPresets}
                  onChange={setDrawWidth}
                />

                <MeasureField
                  label={t('compose.draw.opacity')}
                  value={drawOpacity}
                  min={5}
                  max={100}
                  suffix="%"
                  presets={OPACITY_PRESETS}
                  onChange={setDrawOpacity}
                />

                <div className="field">
                  <div className="field-head">
                    <label>{t('compose.draw.shapes')}</label>
                    <button
                      type="button"
                      className={`btn btn-sm${shapeFill ? ' btn-primary' : ' btn-ghost'}`}
                      onClick={() => setShapeFill((value) => !value)}
                      aria-pressed={shapeFill}
                      style={{ height: 24, padding: '0 9px', fontSize: 11 }}
                    >
                      {t('compose.draw.fillToggle')}
                    </button>
                  </div>
                  <div className="shape-grid">
                    {SHAPE_ORDER.map((kind) => {
                      const Icon = SHAPE_ICONS[kind];
                      const active = shapeKind === kind && mode === 'shape';
                      return (
                        <button
                          key={kind}
                          type="button"
                          className={`shape-btn${active ? ' active' : ''}`}
                          onClick={() => {
                            setShapeKind(kind);
                            setMode('shape');
                          }}
                          title={SHAPE_LABELS[kind]}
                          aria-label={SHAPE_LABELS[kind]}
                          aria-pressed={active}
                        >
                          <Icon size={16} aria-hidden="true" />
                        </button>
                      );
                    })}
                  </div>
                  <div className="hint">
                    {t('compose.draw.shapesHint')}
                  </div>
                  <div className="sticker-row">
                    {STICKERS.map((sticker) => (
                      <button
                        key={sticker.id}
                        type="button"
                        className="shape-btn"
                        onClick={() => void addSticker(sticker.id)}
                        title={sticker.label}
                        aria-label={t('compose.draw.addStickerAria', { label: sticker.label })}
                        disabled={!natural}
                      >
                        {createElement(sticker.Icon, { size: 16 })}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
                </>
              )}

              {editTab === 'add' && (
                <>
              <div className="field">
                <label>{t('compose.add.addLayer')}</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={addText}
                    disabled={!natural}
                    aria-label={t('compose.add.addText')}
                    title={t('compose.add.addText')}
                  >
                    <Type size={13} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => logoInput.current?.click()}
                    disabled={!natural}
                    aria-label={t('compose.add.addLogo')}
                    title={t('compose.add.addLogo')}
                  >
                    <ImagePlus size={13} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      setQrModal({ open: true, editId: null, initial: null })
                    }
                    disabled={!natural}
                    aria-label={t('compose.add.addQr')}
                    title={t('compose.add.addQr')}
                  >
                    <QrCode size={13} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() => selected && center(selected)}
                    disabled={!selectedOverlay}
                    aria-label={t('compose.add.centerLayer')}
                    title={t('compose.add.centerLayer')}
                  >
                    <AlignCenter size={13} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() => selected && duplicateOverlay(selected)}
                    disabled={!selectedOverlay}
                    aria-label={t('compose.add.duplicateLayer')}
                    title={t('compose.add.duplicateLayer')}
                  >
                    <Copy size={13} aria-hidden="true" />
                  </button>
                </div>
                <select
                  className="select"
                  value=""
                  disabled={!natural}
                  aria-label={t('compose.add.insertTemplateAria')}
                  onChange={(e) => {
                    const template = TEMPLATES.find(
                      (item) => item.id === e.target.value
                    );
                    if (template) addTemplate(template);
                    e.target.value = '';
                  }}
                >
                  <option value="">{t('compose.add.insertTemplatePlaceholder')}</option>
                  {TEMPLATES.map((template) => (
                    <option key={template.id} value={template.id}>
                      {template.label}
                    </option>
                  ))}
                </select>
                <div className="hint">
                  {t('compose.add.hint')}
                </div>
              </div>

              <div className="field">
                <div className="field-head">
                  <label>{t('compose.add.rulersGridGuides')}</label>
                </div>
                <div className="measure-row" style={{ flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className={`btn btn-sm${rulersVisible ? ' btn-primary' : ' btn-ghost'}`}
                    onClick={() => setRulersVisible((value) => !value)}
                    aria-pressed={rulersVisible}
                    title={t('compose.add.rulersTitle')}
                  >
                    <Ruler size={13} aria-hidden="true" /> {t('compose.add.rulers')}
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm${gridVisible ? ' btn-primary' : ' btn-ghost'}`}
                    onClick={() => setGridVisible((value) => !value)}
                    aria-pressed={gridVisible}
                    title={t('compose.add.gridTitle')}
                  >
                    <Grid3x3 size={13} aria-hidden="true" /> {t('compose.add.grid')}
                  </button>
                  <NumberInput
                    className="input"
                    min={8}
                    max={256}
                    value={gridSize}
                    onChange={setGridSize}
                    aria-label={t('compose.add.gridSizeAria')}
                    title={t('compose.add.gridSizeTitle')}
                    style={{ width: 76, flex: '0 0 76px' }}
                  />
                </div>
                <div className="hint">
                  {t('compose.add.guidesHint')}
                </div>
                {guides.length > 0 && (
                  <div className="guide-list">
                    {guides.map((guide) => (
                      <span key={guide.id} className="guide-chip">
                        {guide.axis === 'x' ? t('compose.add.axisVertical') : t('compose.add.axisHorizontal')}{' '}
                        {Math.round(guide.pos)}px
                        <button
                          type="button"
                          onClick={() => removeGuide(guide.id)}
                          aria-label={t('compose.add.removeGuideAria')}
                        >
                          <Trash2 size={10} aria-hidden="true" />
                        </button>
                      </span>
                    ))}
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      onClick={() => setGuides([])}
                    >
                      {t('compose.add.clearGuides')}
                    </button>
                  </div>
                )}
              </div>
                </>
              )}

              {editTab === 'draw' && (
                <PaletteStrip
                  swatches={palette}
                  showRecent
                  onPickColor={applyPickedColor}
                />
              )}

              {editTab === 'layer' && selectedOverlay && (
                <div className="section-card prop-section">
                  <div className="prop-row">
                    <span className="prop-label">{t('compose.mask.label')}</span>
                    <div className="prop-icon-group">
                      <button
                        type="button"
                        className="prop-icon-btn"
                        onClick={() => void maskFromSelection()}
                        disabled={!hasSelection || selectedOverlay.type === 'draw'}
                        title={t('compose.mask.fromSelection')}
                        aria-label={t('compose.mask.fromSelection')}
                      >
                        <SquareDashedMousePointer size={14} aria-hidden="true" />
                      </button>
                      {selectedOverlay.mask?.ref && (
                        <>
                          <button
                            type="button"
                            className={`prop-icon-btn${maskEditId === selectedOverlay.id && !eraser ? ' active' : ''}`}
                            onClick={() => toggleMaskEdit(selectedOverlay)}
                            aria-pressed={maskEditId === selectedOverlay.id && !eraser}
                            title={t('compose.mask.editBrushTitle')}
                            aria-label={t('compose.mask.editBrushAria')}
                          >
                            <Brush size={14} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className={`prop-icon-btn${maskEditId === selectedOverlay.id && eraser ? ' active' : ''}`}
                            onClick={() => toggleMaskErase(selectedOverlay)}
                            aria-pressed={maskEditId === selectedOverlay.id && eraser}
                            title={t('compose.mask.editEraseTitle')}
                            aria-label={t('compose.mask.editEraseAria')}
                          >
                            <Eraser size={14} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className={`prop-icon-btn${selectedOverlay.mask.enabled === false ? '' : ' active'}`}
                            onClick={() => toggleMaskEnabled(selectedOverlay)}
                            aria-pressed={selectedOverlay.mask.enabled !== false}
                            title={
                              selectedOverlay.mask.enabled === false
                                ? t('compose.mask.enableMask')
                                : t('compose.mask.disableMask')
                            }
                            aria-label={
                              selectedOverlay.mask.enabled === false
                                ? t('compose.mask.enableMask')
                                : t('compose.mask.disableMask')
                            }
                          >
                            {selectedOverlay.mask.enabled === false ? (
                              <EyeOff size={14} aria-hidden="true" />
                            ) : (
                              <Eye size={14} aria-hidden="true" />
                            )}
                          </button>
                          <button
                            type="button"
                            className="prop-icon-btn danger"
                            onClick={() => removeMask(selectedOverlay.id)}
                            title={t('compose.mask.removeMask')}
                            aria-label={t('compose.mask.removeMask')}
                          >
                            <Trash2 size={14} aria-hidden="true" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  {selectedOverlay.mask?.ref && maskEditId === selectedOverlay.id && (
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        marginTop: 8,
                        paddingTop: 8,
                        borderTop: '1px solid var(--border)',
                        fontSize: 12,
                        color: 'var(--muted)',
                      }}
                    >
                      <span>{t('compose.mask.brushSize')}</span>
                      <input
                        type="range"
                        min={2}
                        max={Math.max(200, Math.round((natural?.w ?? 2000) * 0.25))}
                        value={drawWidthValue}
                        onChange={(e) => setDrawWidth(Number(e.target.value))}
                        aria-label={t('compose.mask.brushSizeAria')}
                        style={{ flex: 1 }}
                      />
                      <span style={{ minWidth: 38, textAlign: 'right' }}>
                        {drawWidthValue}px
                      </span>
                    </label>
                  )}
                  <div className="hint prop-info">
                    {selectedOverlay.mask?.ref
                      ? maskEditId === selectedOverlay.id
                        ? eraser
                          ? t('compose.mask.hintErasing')
                          : t('compose.mask.hintRevealing')
                        : t('compose.mask.hintHasMask')
                      : t('compose.mask.hintNoMask')}
                  </div>
                </div>
              )}

              {editTab === 'layer' && !selectedOverlay && (
                <div className="section-card">
                  <div className="hint prop-info">
                    {t('compose.layer.emptyHint')}
                  </div>
                </div>
              )}

              {editTab === 'effects' && selectedOverlay && selectedOverlay.type !== 'adjust' && (
                <div className="section-card">
                  <div className="field-head">
                    <label>{t('compose.effects.layerStyle')}</label>
                    <span style={{ display: 'flex', gap: 4 }}>
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        onClick={() => {
                          styleClipboardRef.current = selectedOverlay.style
                            ? (JSON.parse(
                                JSON.stringify(selectedOverlay.style)
                              ) as LayerStyle)
                            : {};
                          notify(t('compose.notify.copiedStyle'), 'info');
                        }}
                      >
                        {t('compose.effects.copy')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        onClick={() => {
                          if (styleClipboardRef.current) {
                            applyStyleToSelected(
                              JSON.parse(
                                JSON.stringify(styleClipboardRef.current)
                              ) as LayerStyle
                            );
                          }
                        }}
                      >
                        {t('compose.effects.paste')}
                      </button>
                    </span>
                  </div>

                  <div className="field">
                    <label className="style-toggle">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedOverlay.style?.stroke)}
                        onChange={(e) =>
                          patchSelectedStyle({
                            stroke: e.target.checked
                              ? {
                                  color: '#ffffff',
                                  width: Math.max(
                                    2,
                                    Math.round((natural?.w ?? 1000) * 0.006)
                                  ),
                                  opacity: 1,
                                }
                              : null,
                          })
                        }
                      />
                      {t('compose.effects.stroke')}
                    </label>
                    {selectedOverlay.style?.stroke && (
                      <div className="measure-row">
                        <input
                          type="color"
                          value={selectedOverlay.style.stroke.color}
                          aria-label={t('compose.effects.strokeColorAria')}
                          onChange={(e) =>
                            patchSelectedStyle({
                              stroke: {
                                ...selectedOverlay.style!.stroke!,
                                color: e.target.value,
                              },
                            })
                          }
                        />
                        <input
                          type="range"
                          min={1}
                          max={40}
                          value={selectedOverlay.style.stroke.width}
                          aria-label={t('compose.effects.strokeWidthAria')}
                          onChange={(e) =>
                            patchSelectedStyle({
                              stroke: {
                                ...selectedOverlay.style!.stroke!,
                                width: Number(e.target.value),
                              },
                            })
                          }
                        />
                        <span className="hint">
                          {Math.round(selectedOverlay.style.stroke.width)}px
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="field">
                    <label className="style-toggle">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedOverlay.style?.dropShadow)}
                        onChange={(e) =>
                          patchSelectedStyle({
                            dropShadow: e.target.checked
                              ? { color: '#000000', blur: 18, x: 0, y: 8, opacity: 0.6 }
                              : null,
                          })
                        }
                      />
                      {t('compose.effects.dropShadow')}
                    </label>
                    {selectedOverlay.style?.dropShadow && (
                      <div className="measure-row" style={{ flexWrap: 'wrap' }}>
                        <input
                          type="color"
                          value={selectedOverlay.style.dropShadow.color}
                          aria-label={t('compose.effects.shadowColorAria')}
                          onChange={(e) =>
                            patchSelectedStyle({
                              dropShadow: {
                                ...selectedOverlay.style!.dropShadow!,
                                color: e.target.value,
                              },
                            })
                          }
                        />
                        <input
                          type="range"
                          min={0}
                          max={60}
                          value={selectedOverlay.style.dropShadow.blur}
                          aria-label={t('compose.effects.shadowBlurAria')}
                          onChange={(e) =>
                            patchSelectedStyle({
                              dropShadow: {
                                ...selectedOverlay.style!.dropShadow!,
                                blur: Number(e.target.value),
                              },
                            })
                          }
                        />
                        <NumberInput
                          className="input"
                          min={-60}
                          max={60}
                          value={selectedOverlay.style.dropShadow.x}
                          aria-label={t('compose.effects.shadowXAria')}
                          style={{ width: 58, flex: '0 0 58px' }}
                          onChange={(next) =>
                            patchSelectedStyle({
                              dropShadow: {
                                ...selectedOverlay.style!.dropShadow!,
                                x: next,
                              },
                            })
                          }
                        />
                        <NumberInput
                          className="input"
                          min={-60}
                          max={60}
                          value={selectedOverlay.style.dropShadow.y}
                          aria-label={t('compose.effects.shadowYAria')}
                          style={{ width: 58, flex: '0 0 58px' }}
                          onChange={(next) =>
                            patchSelectedStyle({
                              dropShadow: {
                                ...selectedOverlay.style!.dropShadow!,
                                y: next,
                              },
                            })
                          }
                        />
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={selectedOverlay.style.dropShadow.opacity}
                          aria-label={t('compose.effects.shadowOpacityAria')}
                          onChange={(e) =>
                            patchSelectedStyle({
                              dropShadow: {
                                ...selectedOverlay.style!.dropShadow!,
                                opacity: Number(e.target.value),
                              },
                            })
                          }
                        />
                      </div>
                    )}
                  </div>

                  <div className="field">
                    <label className="style-toggle">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedOverlay.style?.glow)}
                        onChange={(e) =>
                          patchSelectedStyle({
                            glow: e.target.checked
                              ? { color: '#5b8cff', blur: 22, opacity: 0.8 }
                              : null,
                          })
                        }
                      />
                      {t('compose.effects.glow')}
                    </label>
                    {selectedOverlay.style?.glow && (
                      <div className="measure-row">
                        <input
                          type="color"
                          value={selectedOverlay.style.glow.color}
                          aria-label={t('compose.effects.glowColorAria')}
                          onChange={(e) =>
                            patchSelectedStyle({
                              glow: {
                                ...selectedOverlay.style!.glow!,
                                color: e.target.value,
                              },
                            })
                          }
                        />
                        <input
                          type="range"
                          min={0}
                          max={60}
                          value={selectedOverlay.style.glow.blur}
                          aria-label={t('compose.effects.glowBlurAria')}
                          onChange={(e) =>
                            patchSelectedStyle({
                              glow: {
                                ...selectedOverlay.style!.glow!,
                                blur: Number(e.target.value),
                              },
                            })
                          }
                        />
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={selectedOverlay.style.glow.opacity}
                          aria-label={t('compose.effects.glowOpacityAria')}
                          onChange={(e) =>
                            patchSelectedStyle({
                              glow: {
                                ...selectedOverlay.style!.glow!,
                                opacity: Number(e.target.value),
                              },
                            })
                          }
                        />
                      </div>
                    )}
                  </div>

                  <div className="field">
                    <label className="style-toggle">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedOverlay.style?.gradientOverlay)}
                        onChange={(e) =>
                          patchSelectedStyle({
                            gradientOverlay: e.target.checked
                              ? {
                                  from: '#5b8cff',
                                  to: '#ff5ba8',
                                  angle: 0,
                                  opacity: 0.55,
                                  blendMode: 'normal',
                                }
                              : null,
                          })
                        }
                      />
                      {t('compose.effects.gradientOverlay')}
                    </label>
                    {selectedOverlay.style?.gradientOverlay && (
                      <div className="measure-row" style={{ flexWrap: 'wrap' }}>
                        <input
                          type="color"
                          value={selectedOverlay.style.gradientOverlay.from}
                          aria-label={t('compose.effects.gradientFromAria')}
                          onChange={(e) =>
                            patchSelectedStyle({
                              gradientOverlay: {
                                ...selectedOverlay.style!.gradientOverlay!,
                                from: e.target.value,
                              },
                            })
                          }
                        />
                        <input
                          type="color"
                          value={selectedOverlay.style.gradientOverlay.to}
                          aria-label={t('compose.effects.gradientToAria')}
                          onChange={(e) =>
                            patchSelectedStyle({
                              gradientOverlay: {
                                ...selectedOverlay.style!.gradientOverlay!,
                                to: e.target.value,
                              },
                            })
                          }
                        />
                        <input
                          type="range"
                          min={0}
                          max={360}
                          value={selectedOverlay.style.gradientOverlay.angle}
                          aria-label={t('compose.effects.gradientAngleAria')}
                          onChange={(e) =>
                            patchSelectedStyle({
                              gradientOverlay: {
                                ...selectedOverlay.style!.gradientOverlay!,
                                angle: Number(e.target.value),
                              },
                            })
                          }
                        />
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={selectedOverlay.style.gradientOverlay.opacity}
                          aria-label={t('compose.effects.gradientOpacityAria')}
                          onChange={(e) =>
                            patchSelectedStyle({
                              gradientOverlay: {
                                ...selectedOverlay.style!.gradientOverlay!,
                                opacity: Number(e.target.value),
                              },
                            })
                          }
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}

              {editTab === 'effects' && (!selectedOverlay || selectedOverlay.type === 'adjust') && (
                <div className="section-card">
                  <div className="hint">
                    {t('compose.effects.emptyHint')}
                  </div>
                </div>
              )}

              {editTab === 'layer' && (
                <>
              {selectedOverlay && (
                <div className="section-card prop-section">
                  <div className="prop-row">
                    <select
                      className="select prop-tag-select"
                      value={selectedOverlay.colorTag ?? ''}
                      aria-label={t('compose.layer.colorTagAria')}
                      onChange={(e) =>
                        updateOverlay(selectedOverlay.id, {
                          colorTag: (e.target.value || null) as LayerColorTag | null,
                        } as Partial<Overlay>)
                      }
                    >
                      <option value="">{t('compose.layer.colorTagPlaceholder')}</option>
                      <option value="red">{t('compose.layer.colors.red')}</option>
                      <option value="orange">{t('compose.layer.colors.orange')}</option>
                      <option value="yellow">{t('compose.layer.colors.yellow')}</option>
                      <option value="green">{t('compose.layer.colors.green')}</option>
                      <option value="blue">{t('compose.layer.colors.blue')}</option>
                      <option value="purple">{t('compose.layer.colors.purple')}</option>
                      <option value="pink">{t('compose.layer.colors.pink')}</option>
                      <option value="gray">{t('compose.layer.colors.gray')}</option>
                    </select>
                    <div className="prop-icon-group">
                      <button
                        type="button"
                        className={`prop-icon-btn${selectedOverlay.lockAlpha ? ' active' : ''}`}
                        onClick={() =>
                          updateOverlay(selectedOverlay.id, {
                            lockAlpha: !selectedOverlay.lockAlpha,
                          } as Partial<Overlay>)
                        }
                        aria-pressed={Boolean(selectedOverlay.lockAlpha)}
                        title={t('compose.layer.lockAlphaTitle')}
                        aria-label={t('compose.layer.lockAlphaAria')}
                      >
                        {selectedOverlay.lockAlpha ? (
                          <Lock size={14} aria-hidden="true" />
                        ) : (
                          <Unlock size={14} aria-hidden="true" />
                        )}
                      </button>
                      {selectedOverlay.type !== 'adjust' && (
                        <>
                          <button
                            type="button"
                            className={`prop-icon-btn${selectedOverlay.clippedTo ? ' active' : ''}`}
                            onClick={toggleClipping}
                            aria-pressed={Boolean(selectedOverlay.clippedTo)}
                            title={t('compose.layer.clippingTitle')}
                            aria-label={t('compose.layer.clippingAria')}
                          >
                            <Scissors size={14} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="prop-icon-btn"
                            onClick={() => void mergeDown()}
                            disabled={
                              overlays.findIndex(
                                (overlay) => overlay.id === selectedOverlay.id
                              ) <= 0
                            }
                            title={t('compose.layer.mergeDownTitle')}
                            aria-label={t('compose.layer.mergeDownTitle')}
                          >
                            <ArrowDownToLine size={14} aria-hidden="true" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  {selectedOverlay.type !== 'adjust' && (
                    <>
                      <div className="prop-inline-slider">
                        <span className="prop-label">{t('compose.layer.fillLabel')}</span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={1}
                          value={Math.round((selectedOverlay.fillOpacity ?? 1) * 100)}
                          aria-label={t('compose.layer.fillAria')}
                          onChange={(e) =>
                            updateOverlay(selectedOverlay.id, {
                              fillOpacity: Number(e.target.value) / 100,
                            } as Partial<Overlay>)
                          }
                        />
                        <NumberInput
                          className="input prop-num-compact"
                          min={0}
                          max={100}
                          step={1}
                          value={Math.round((selectedOverlay.fillOpacity ?? 1) * 100)}
                          aria-label={t('compose.layer.fillCustomAria')}
                          onChange={(next) =>
                            updateOverlay(selectedOverlay.id, {
                              fillOpacity: next / 100,
                            } as Partial<Overlay>)
                          }
                        />
                        <span className="prop-unit">%</span>
                      </div>
                      <div className="prop-inline-slider" style={{ marginTop: 6 }}>
                        <span className="prop-label">{t('compose.layer.blurLabel')}</span>
                        <input
                          type="range"
                          min={0}
                          max={50}
                          step={0.5}
                          value={Math.min(50, Math.max(0, Number(selectedOverlay.blur ?? 0)))}
                          aria-label={t('compose.layer.blurAria')}
                          onChange={(e) =>
                            updateOverlay(selectedOverlay.id, {
                              blur: Number(e.target.value),
                            } as Partial<Overlay>)
                          }
                        />
                        <NumberInput
                          className="input prop-num-compact"
                          min={0}
                          max={100}
                          step={1}
                          value={Math.round(Number(selectedOverlay.blur ?? 0) * 10) / 10}
                          aria-label={t('compose.layer.blurCustomAria')}
                          onChange={(next) =>
                            updateOverlay(selectedOverlay.id, {
                              blur: next,
                            } as Partial<Overlay>)
                          }
                        />
                        <span className="prop-unit">px</span>
                      </div>
                    </>
                  )}
                </div>
              )}

              {selectedOverlay?.type === 'image' && (
                <div className="field">
                  <label>{t('compose.imageLayer.title')}</label>
                  {selectedOverlay.qrConfig && (
                    <button
                      type="button"
                      className="btn btn-sm btn-block"
                      onClick={() =>
                        setQrModal({
                          open: true,
                          editId: selectedOverlay.id,
                          initial: selectedOverlay.qrConfig ?? null,
                        })
                      }
                      style={{ marginBottom: 6 }}
                    >
                      <QrCode size={13} aria-hidden="true" />
                      {t('compose.imageLayer.editQr')}
                    </button>
                  )}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: 8,
                    }}
                  >
                    <NumberField
                      label={t('compose.imageLayer.widthPx')}
                      value={Math.round(selectedOverlay.width)}
                      min={8}
                      max={8000}
                      onChange={(width) =>
                        updateOverlay(selectedOverlay.id, { width })
                      }
                    />
                    <NumberField
                      label={t('compose.imageLayer.heightPx')}
                      value={Math.round(selectedOverlay.height)}
                      min={8}
                      max={8000}
                      onChange={(height) =>
                        updateOverlay(selectedOverlay.id, { height })
                      }
                    />
                  </div>
                  <div className="hint prop-info">
                    {t('compose.imageLayer.hint')}
                  </div>
                  <div className="field">
                    <label>{t('compose.imageLayer.shadowAndBorder')}</label>
                    <div className="prop-inline-slider">
                      <button
                        type="button"
                        className={`prop-icon-btn${selectedOverlay.shadow ? ' active' : ''}`}
                        onClick={() =>
                          updateOverlay(selectedOverlay.id, {
                            shadow: !selectedOverlay.shadow,
                          })
                        }
                        aria-pressed={Boolean(selectedOverlay.shadow)}
                        title={t('compose.imageLayer.toggleShadowTitle')}
                        aria-label={t('compose.imageLayer.shadowAria')}
                      >
                        <Sparkles size={14} aria-hidden="true" />
                      </button>
                      <input
                        type="range"
                        min={0}
                        max={60}
                        step={1}
                        value={selectedOverlay.shadowBlur ?? 18}
                        disabled={!selectedOverlay.shadow}
                        onChange={(e) =>
                          updateOverlay(selectedOverlay.id, {
                            shadowBlur: Number(e.target.value),
                          })
                        }
                        aria-label={t('compose.imageLayer.shadowBlurAria')}
                      />
                    </div>
                    <div className="prop-inline-slider" style={{ marginTop: 6 }}>
                      <input
                        type="color"
                        className="prop-color"
                        value={selectedOverlay.borderColor ?? '#ffffff'}
                        aria-label={t('compose.imageLayer.borderColorAria')}
                        onChange={(e) =>
                          updateOverlay(selectedOverlay.id, {
                            borderColor: e.target.value,
                            borderWidth: selectedOverlay.borderWidth ?? 4,
                          })
                        }
                      />
                      <input
                        type="range"
                        min={0}
                        max={40}
                        step={1}
                        value={selectedOverlay.borderWidth ?? 0}
                        onChange={(e) =>
                          updateOverlay(selectedOverlay.id, {
                            borderWidth: Number(e.target.value),
                          })
                        }
                        aria-label={t('compose.imageLayer.borderWidthAria')}
                      />
                      <button
                        type="button"
                        className="prop-icon-btn"
                        onClick={() =>
                          updateOverlay(selectedOverlay.id, { borderWidth: 0 })
                        }
                        disabled={!selectedOverlay.borderWidth}
                        title={t('compose.imageLayer.disableBorder')}
                        aria-label={t('compose.imageLayer.disableBorder')}
                      >
                        <X size={13} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <div className="field">
                    <label>
                      {t('compose.imageLayer.rotation', {
                        deg: Math.round(Number(selectedOverlay.rotation ?? 0)),
                      })}
                    </label>
                    <input
                      type="range"
                      min={-180}
                      max={180}
                      step={1}
                      value={Number(selectedOverlay.rotation ?? 0)}
                      onChange={(e) =>
                        updateOverlay(selectedOverlay.id, {
                          rotation: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                </div>
              )}

              {selectedOverlay?.type === 'shape' && (
                <>
                  <div className="field">
                    <label>{t('compose.shapeLayer.shapeType')}</label>
                    <div className="shape-grid">
                      {SHAPE_ORDER.map((shape) => {
                        const Icon = SHAPE_ICONS[shape];
                        const active = selectedOverlay.shape === shape;
                        return (
                          <button
                            key={shape}
                            type="button"
                            className={`shape-btn${active ? ' active' : ''}`}
                            onClick={() =>
                              updateOverlay(
                                selectedOverlay.id,
                                shapeKindPatch(selectedOverlay, shape) as Partial<Overlay>
                              )
                            }
                            title={SHAPE_LABELS[shape]}
                            aria-label={t('compose.shapeLayer.changeToAria', { label: SHAPE_LABELS[shape] })}
                            aria-pressed={active}
                          >
                            <Icon size={16} aria-hidden="true" />
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {isClosedShape(selectedOverlay.shape) && (
                    <div className="field">
                      <div className="field-head">
                        <label>{t('compose.shapeLayer.fillGradient')}</label>
                        <button
                          type="button"
                          className={`btn btn-sm${selectedOverlay.fillGradient ? ' btn-primary' : ' btn-ghost'}`}
                          onClick={() =>
                            updateOverlay(selectedOverlay.id, {
                              fillGradient: selectedOverlay.fillGradient
                                ? null
                                : {
                                    from: selectedOverlay.fill ?? '#5b8cff',
                                    to: '#ffffff',
                                    angle: 0,
                                  },
                            })
                          }
                          aria-pressed={Boolean(selectedOverlay.fillGradient)}
                        >
                          {selectedOverlay.fillGradient ? t('compose.shapeLayer.on') : t('compose.shapeLayer.off')}
                        </button>
                      </div>
                      {selectedOverlay.fillGradient && (
                        <div className="measure-row">
                          <input
                            type="color"
                            value={selectedOverlay.fillGradient.from}
                            aria-label={t('compose.shapeLayer.gradientFromAria')}
                            onChange={(e) =>
                              updateOverlay(selectedOverlay.id, {
                                fillGradient: {
                                  ...selectedOverlay.fillGradient!,
                                  from: e.target.value,
                                },
                              })
                            }
                          />
                          <input
                            type="color"
                            value={selectedOverlay.fillGradient.to}
                            aria-label={t('compose.shapeLayer.gradientToAria')}
                            onChange={(e) =>
                              updateOverlay(selectedOverlay.id, {
                                fillGradient: {
                                  ...selectedOverlay.fillGradient!,
                                  to: e.target.value,
                                },
                              })
                            }
                          />
                          <input
                            type="range"
                            min={0}
                            max={360}
                            value={selectedOverlay.fillGradient.angle}
                            aria-label={t('compose.shapeLayer.gradientAngleAria')}
                            onChange={(e) =>
                              updateOverlay(selectedOverlay.id, {
                                fillGradient: {
                                  ...selectedOverlay.fillGradient!,
                                  angle: Number(e.target.value),
                                },
                              })
                            }
                          />
                        </div>
                      )}
                    </div>
                  )}

                  <div className="field">
                    <label>{t('compose.shapeLayer.strokeStyle')}</label>
                    <div className="measure-row">
                      <select
                        className="select"
                        aria-label={t('compose.shapeLayer.dashAria')}
                        value={
                          !selectedOverlay.strokeDash?.length
                            ? 'solid'
                            : selectedOverlay.strokeDash[0] === 2
                              ? 'dot'
                              : (selectedOverlay.strokeDash[0] ?? 0) >= 24
                                ? 'long'
                                : 'dash'
                        }
                        onChange={(e) => {
                          const value = e.target.value;
                          const dash =
                            value === 'dash'
                              ? [12, 8]
                              : value === 'dot'
                                ? [2, 6]
                                : value === 'long'
                                  ? [24, 10]
                                  : null;
                          updateOverlay(selectedOverlay.id, { strokeDash: dash });
                        }}
                      >
                        <option value="solid">{t('compose.shapeLayer.dashSolid')}</option>
                        <option value="dash">{t('compose.shapeLayer.dashDash')}</option>
                        <option value="dot">{t('compose.shapeLayer.dashDot')}</option>
                        <option value="long">{t('compose.shapeLayer.dashLong')}</option>
                      </select>
                      <select
                        className="select"
                        aria-label={t('compose.shapeLayer.capAria')}
                        value={selectedOverlay.lineCap ?? 'round'}
                        onChange={(e) =>
                          updateOverlay(selectedOverlay.id, {
                            lineCap: e.target.value as CanvasLineCap,
                          })
                        }
                      >
                        <option value="round">{t('compose.shapeLayer.capRound')}</option>
                        <option value="butt">{t('compose.shapeLayer.capButt')}</option>
                        <option value="square">{t('compose.shapeLayer.capSquare')}</option>
                      </select>
                      <select
                        className="select"
                        aria-label={t('compose.shapeLayer.joinAria')}
                        value={selectedOverlay.lineJoin ?? 'round'}
                        onChange={(e) =>
                          updateOverlay(selectedOverlay.id, {
                            lineJoin: e.target.value as CanvasLineJoin,
                          })
                        }
                      >
                        <option value="round">{t('compose.shapeLayer.joinRound')}</option>
                        <option value="miter">{t('compose.shapeLayer.joinMiter')}</option>
                        <option value="bevel">{t('compose.shapeLayer.joinBevel')}</option>
                      </select>
                    </div>
                  </div>

                  <div className="prop-pair-grid">
                    {isClosedShape(selectedOverlay.shape) && (
                      <div className="field">
                        <label>{t('compose.shapeLayer.fill')}</label>
                        <div className="prop-icon-group">
                          <input
                            type="color"
                            className="prop-color"
                            value={selectedOverlay.fill ?? '#5b8cff'}
                            aria-label={t('compose.shapeLayer.fillColorAria')}
                            onChange={(e) =>
                              updateOverlay(selectedOverlay.id, {
                                fill: e.target.value,
                              })
                            }
                          />
                          <button
                            type="button"
                            className={`prop-icon-btn${selectedOverlay.fill ? ' active' : ''}`}
                            onClick={() =>
                              updateOverlay(selectedOverlay.id, {
                                fill: selectedOverlay.fill ? null : '#5b8cff',
                              })
                            }
                            aria-pressed={Boolean(selectedOverlay.fill)}
                            title={selectedOverlay.fill ? t('compose.shapeLayer.removeFill') : t('compose.shapeLayer.enableFill')}
                            aria-label={selectedOverlay.fill ? t('compose.shapeLayer.removeFill') : t('compose.shapeLayer.enableFill')}
                          >
                            {selectedOverlay.fill ? (
                              <Eye size={14} aria-hidden="true" />
                            ) : (
                              <EyeOff size={14} aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="field">
                      <label>{t('compose.shapeLayer.stroke')}</label>
                      <div className="prop-icon-group">
                        <input
                          type="color"
                          className="prop-color"
                          value={selectedOverlay.stroke ?? '#ffffff'}
                          aria-label={t('compose.shapeLayer.strokeColorAria')}
                          onChange={(e) =>
                            updateOverlay(selectedOverlay.id, {
                              stroke: e.target.value,
                            })
                          }
                        />
                        <button
                          type="button"
                          className={`prop-icon-btn${selectedOverlay.stroke ? ' active' : ''}`}
                          onClick={() =>
                            updateOverlay(selectedOverlay.id, {
                              stroke: selectedOverlay.stroke ? null : '#ffffff',
                            })
                          }
                          aria-pressed={Boolean(selectedOverlay.stroke)}
                          title={selectedOverlay.stroke ? t('compose.shapeLayer.removeStroke') : t('compose.shapeLayer.enableStroke')}
                          aria-label={selectedOverlay.stroke ? t('compose.shapeLayer.removeStroke') : t('compose.shapeLayer.enableStroke')}
                        >
                          {selectedOverlay.stroke ? (
                            <Eye size={14} aria-hidden="true" />
                          ) : (
                            <EyeOff size={14} aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  <MeasureField
                    label={t('compose.shapeLayer.strokeWidth')}
                    value={selectedOverlay.strokeWidth}
                    min={1}
                    max={Math.max(200, Math.round((natural?.w ?? 2000) * 0.2))}
                    suffix=" px"
                    presets={widthPresets}
                    onChange={(value) =>
                      updateOverlay(selectedOverlay.id, { strokeWidth: value })
                    }
                  />

                  {selectedOverlay.shape === 'rect' && (
                    <div className="field">
                      <label>
                        {t('compose.shapeLayer.cornerRadius', { px: Math.round(selectedOverlay.radius) })}
                      </label>
                      <input
                        type="range"
                        min={0}
                        max={Math.round((natural?.w ?? 1000) * 0.3)}
                        step={1}
                        value={selectedOverlay.radius}
                        onChange={(e) =>
                          updateOverlay(selectedOverlay.id, {
                            radius: Number(e.target.value),
                          })
                        }
                      />
                    </div>
                  )}

                  <MeasureField
                    label={t('compose.shapeLayer.opacity')}
                    value={Math.round(selectedOverlay.opacity * 100)}
                    min={5}
                    max={100}
                    suffix="%"
                    presets={OPACITY_PRESETS}
                    onChange={(value) =>
                      updateOverlay(selectedOverlay.id, { opacity: value / 100 })
                    }
                  />
                  <div className="field">
                    <label>
                      {t('compose.shapeLayer.rotation', {
                        deg: Math.round(Number(selectedOverlay.rotation ?? 0)),
                      })}
                    </label>
                    <input
                      type="range"
                      min={-180}
                      max={180}
                      step={1}
                      value={Number(selectedOverlay.rotation ?? 0)}
                      onChange={(e) =>
                        updateOverlay(selectedOverlay.id, {
                          rotation: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                  <div className="field">
                    <label>{t('compose.shapeLayer.shadow')}</label>
                    <div className="prop-inline-slider">
                      <button
                        type="button"
                        className={`prop-icon-btn${selectedOverlay.shadow ? ' active' : ''}`}
                        onClick={() =>
                          updateOverlay(selectedOverlay.id, {
                            shadow: !selectedOverlay.shadow,
                          })
                        }
                        aria-pressed={Boolean(selectedOverlay.shadow)}
                        title={selectedOverlay.shadow ? t('compose.shapeLayer.disableShadow') : t('compose.shapeLayer.enableShadow')}
                        aria-label={t('compose.shapeLayer.shadowAria')}
                      >
                        <Sparkles size={14} aria-hidden="true" />
                      </button>
                      <input
                        type="range"
                        min={0}
                        max={60}
                        step={1}
                        value={selectedOverlay.shadowBlur ?? 18}
                        disabled={!selectedOverlay.shadow}
                        onChange={(e) =>
                          updateOverlay(selectedOverlay.id, {
                            shadowBlur: Number(e.target.value),
                          })
                        }
                        aria-label={t('compose.shapeLayer.shadowBlurAria')}
                      />
                    </div>
                  </div>
                </>
              )}

              {selectedOverlay?.type === 'sticker' && (
                <>
                  <div className="field">
                    <label>{t('compose.stickerLayer.changeSticker')}</label>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {STICKERS.map((sticker) => (
                        <button
                          key={sticker.id}
                          type="button"
                          className={`btn btn-sm${
                            selectedOverlay.icon === sticker.id
                              ? ' btn-primary'
                              : ' btn-ghost'
                          }`}
                          onClick={() =>
                            updateOverlay(selectedOverlay.id, {
                              icon: sticker.id,
                              url: '',
                            })
                          }
                          aria-label={sticker.label}
                          title={sticker.label}
                        >
                          {createElement(sticker.Icon, { size: 17 })}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="field">
                    <label>{t('compose.stickerLayer.stickerColor')}</label>
                    <input
                      type="color"
                      value={selectedOverlay.color}
                      onChange={(e) =>
                        updateOverlay(selectedOverlay.id, {
                          color: e.target.value,
                          url: '',
                        })
                      }
                      style={{
                        width: 46,
                        height: 34,
                        padding: 2,
                        background: 'var(--surface-2)',
                        border: '1px solid var(--border)',
                        borderRadius: 7,
                      }}
                    />
                  </div>
                  <div className="field">
                    <label>{t('compose.stickerLayer.opacity', { value: selectedOverlay.opacity.toFixed(2) })}</label>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={selectedOverlay.opacity}
                      onChange={(e) =>
                        updateOverlay(selectedOverlay.id, {
                          opacity: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                </>
              )}

              {selectedOverlay?.type === 'brush' && (
                <>
                  <div className="field">
                    <label>{t('compose.brushLayer.strokeColor')}</label>
                    <input
                      type="color"
                      value={selectedOverlay.color}
                      onChange={(e) =>
                        updateOverlay(selectedOverlay.id, {
                          color: e.target.value,
                        })
                      }
                      style={{
                        width: 46,
                        height: 34,
                        padding: 2,
                        background: 'var(--surface-2)',
                        border: '1px solid var(--border)',
                        borderRadius: 7,
                      }}
                    />
                  </div>
                  <MeasureField
                    label={t('compose.brushLayer.thickness')}
                    value={selectedOverlay.width}
                    min={1}
                    max={Math.max(200, Math.round((natural?.w ?? 2000) * 0.2))}
                    suffix=" px"
                    presets={widthPresets}
                    onChange={(value) =>
                      updateOverlay(selectedOverlay.id, { width: value })
                    }
                  />
                  <MeasureField
                    label={t('compose.brushLayer.opacity')}
                    value={Math.round(selectedOverlay.opacity * 100)}
                    min={5}
                    max={100}
                    suffix="%"
                    presets={OPACITY_PRESETS}
                    onChange={(value) =>
                      updateOverlay(selectedOverlay.id, { opacity: value / 100 })
                    }
                  />
                </>
              )}

              {selectedOverlay?.type === 'text' && (
                <>
                  <div className="field">
                    <label htmlFor="ov-text">{t('compose.textLayer.content')}</label>
                    <textarea
                      id="ov-text"
                      ref={textRef}
                      className="input"
                      rows={3}
                      value={selectedOverlay.text}
                      onChange={(e) =>
                        updateOverlay(selectedOverlay.id, {
                          text: e.target.value,
                        })
                      }
                    />
                  </div>
                  <NumberField
                    label={t('compose.textLayer.fontSize')}
                    value={Math.round(selectedOverlay.fontSize)}
                    min={10}
                    max={Math.max(20, Math.round((natural?.w ?? 2000) * 0.4))}
                    onChange={(value) =>
                      updateOverlay(selectedOverlay.id, { fontSize: value })
                    }
                  />
                  <div className="field">
                    <label htmlFor="ov-font">{t('compose.textLayer.font')}</label>
                    <div className="measure-row">
                      <select
                        id="ov-font"
                        className="select"
                        value={selectedOverlay.fontId ?? 'be-vietnam-pro'}
                        onChange={(e) => applyFontToSelected(e.target.value)}
                      >
                        {fontList.map((font) => (
                          <option key={font.id} value={font.id}>
                            {font.label}
                            {font.source === 'custom' ? t('compose.textLayer.customFontSuffix') : ''}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => fontInput.current?.click()}
                        title={t('compose.textLayer.uploadFontTitle')}
                        aria-label={t('compose.textLayer.uploadFontAria')}
                      >
                        <ImagePlus size={13} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <div className="field">
                    <label>{t('compose.textLayer.weightAndAlign')}</label>
                    <div className="measure-row">
                      <select
                        className="select"
                        aria-label={t('compose.textLayer.weightAria')}
                        value={String(
                          Number(
                            selectedOverlay.fontWeight ??
                              (selectedOverlay.bold ? 700 : 400)
                          )
                        )}
                        onChange={(e) => {
                          const weight = Number(e.target.value);
                          updateOverlay(selectedOverlay.id, {
                            fontWeight: weight,
                            bold: weight >= 600,
                          });
                        }}
                      >
                        <option value="400">{t('compose.textLayer.weight400')}</option>
                        <option value="500">Medium 500</option>
                        <option value="600">SemiBold 600</option>
                        <option value="700">Bold 700</option>
                        <option value="800">ExtraBold 800</option>
                      </select>
                      <select
                        className="select"
                        aria-label={t('compose.textLayer.alignAria')}
                        value={selectedOverlay.textAlign ?? 'left'}
                        onChange={(e) =>
                          updateOverlay(selectedOverlay.id, {
                            textAlign: e.target.value as 'left' | 'center' | 'right',
                          })
                        }
                      >
                        <option value="left">{t('compose.textLayer.alignLeft')}</option>
                        <option value="center">{t('compose.textLayer.alignCenter')}</option>
                        <option value="right">{t('compose.textLayer.alignRight')}</option>
                      </select>
                    </div>
                  </div>
                  <div className="field">
                    <label>{t('compose.textLayer.spacing')}</label>
                    <div className="measure-row">
                      <NumberInput
                        className="input"
                        min={-20}
                        max={100}
                        value={Math.round(Number(selectedOverlay.letterSpacing ?? 0))}
                        onChange={(next) =>
                          updateOverlay(selectedOverlay.id, {
                            letterSpacing: next,
                          })
                        }
                        aria-label={t('compose.textLayer.letterSpacingAria')}
                        title="Letter spacing (px)"
                      />
                      <NumberInput
                        className="input"
                        min={0.6}
                        max={4}
                        step={0.05}
                        value={Number(selectedOverlay.lineHeight ?? 1.24)}
                        onChange={(next) =>
                          updateOverlay(selectedOverlay.id, {
                            lineHeight: next,
                          })
                        }
                        aria-label={t('compose.textLayer.lineHeightAria')}
                        title="Line height"
                      />
                    </div>
                  </div>
                  <div className="field">
                    <label>{t('compose.textLayer.textBox')}</label>
                    <div className="measure-row">
                      <NumberInput
                        className="input"
                        min={0}
                        max={Math.max(200, natural?.w ?? 4000)}
                        value={Math.round(Number(selectedOverlay.boxWidth ?? 0))}
                        onChange={(next) =>
                          updateOverlay(selectedOverlay.id, {
                            boxWidth: next,
                          })
                        }
                        aria-label={t('compose.textLayer.boxWidthAria')}
                        placeholder={t('compose.textLayer.boxWidthPlaceholder')}
                      />
                      <button
                        type="button"
                        className={`btn btn-sm${selectedOverlay.autoFit ? ' btn-primary' : ' btn-ghost'}`}
                        onClick={() =>
                          updateOverlay(selectedOverlay.id, {
                            autoFit: !selectedOverlay.autoFit,
                          })
                        }
                        aria-pressed={Boolean(selectedOverlay.autoFit)}
                        title={t('compose.textLayer.autoFitTitle')}
                      >
                        Auto-fit
                      </button>
                      <NumberInput
                        className="input"
                        min={0}
                        max={200}
                        value={Math.round(Number(selectedOverlay.backgroundRadius ?? 0))}
                        onChange={(next) =>
                          updateOverlay(selectedOverlay.id, {
                            backgroundRadius: next,
                          })
                        }
                        aria-label={t('compose.textLayer.bgRadiusAria')}
                        title={t('compose.textLayer.bgRadiusAria')}
                      />
                    </div>
                    <div className="hint">
                      {t('compose.textLayer.boxHint')}
                    </div>
                  </div>
                  <div className="field text-path-field">
                    <label htmlFor="ov-textpath-kind">{t('compose.textLayer.textPath')}</label>
                    <select
                      id="ov-textpath-kind"
                      className="select"
                      aria-label={t('compose.textLayer.textPathAria')}
                      value={selectedOverlay.textPath?.kind ?? 'none'}
                      onChange={(e) => {
                        const kind = e.target.value as TextPathConfig['kind'];
                        if (kind === 'none') {
                          updateOverlay(selectedOverlay.id, {
                            textPath: undefined,
                          } as Partial<Overlay>);
                        } else {
                          updateOverlay(selectedOverlay.id, {
                            textPath: {
                              kind,
                              startAngle: -90,
                              sweep: 120,
                              bend: 0.5,
                              offset: 0,
                              flip: false,
                            },
                          } as Partial<Overlay>);
                        }
                      }}
                    >
                      <option value="none">{t('compose.textLayer.pathNone')}</option>
                      <option value="arc">{t('compose.textLayer.pathArc')}</option>
                      <option value="circle">{t('compose.textLayer.pathCircle')}</option>
                      <option value="curve">{t('compose.textLayer.pathCurve')}</option>
                    </select>
                    {(selectedOverlay.textPath?.kind ?? 'none') !== 'none' && (
                      <div className="text-path-controls">
                        {selectedOverlay.textPath?.kind !== 'curve' && (
                          <div>
                            <label>
                              {t('compose.textLayer.pathRadius', {
                                px: Math.round(
                                  selectedOverlay.textPath?.radius ??
                                    (natural?.w ?? 1080) * 0.28
                                ),
                              })}
                            </label>
                            <input
                              type="range"
                              min={20}
                              max={Math.max(400, Math.round((natural?.w ?? 1080) * 0.9))}
                              step={1}
                              value={
                                selectedOverlay.textPath?.radius ??
                                Math.round((natural?.w ?? 1080) * 0.28)
                              }
                              aria-label={t('compose.textLayer.pathRadiusAria')}
                              onChange={(e) =>
                                patchTextPath({ radius: Number(e.target.value) })
                              }
                            />
                          </div>
                        )}
                        {selectedOverlay.textPath?.kind !== 'curve' && (
                          <div>
                            <label>
                              {t('compose.textLayer.pathStartAngle', {
                                deg: Math.round(selectedOverlay.textPath?.startAngle ?? -90),
                              })}
                            </label>
                            <input
                              type="range"
                              min={-180}
                              max={180}
                              step={1}
                              value={selectedOverlay.textPath?.startAngle ?? -90}
                              aria-label={t('compose.textLayer.pathStartAngleAria')}
                              onChange={(e) =>
                                patchTextPath({
                                  startAngle: Number(e.target.value),
                                })
                              }
                            />
                          </div>
                        )}
                        {selectedOverlay.textPath?.kind === 'arc' && (
                          <div>
                            <label>
                              {t('compose.textLayer.pathSweep', {
                                deg: Math.round(selectedOverlay.textPath?.sweep ?? 120),
                              })}
                            </label>
                            <input
                              type="range"
                              min={20}
                              max={340}
                              step={1}
                              value={selectedOverlay.textPath?.sweep ?? 120}
                              aria-label={t('compose.textLayer.pathSweepAria')}
                              onChange={(e) =>
                                patchTextPath({ sweep: Number(e.target.value) })
                              }
                            />
                          </div>
                        )}
                        {selectedOverlay.textPath?.kind === 'curve' && (
                          <div>
                            <label>
                              {t('compose.textLayer.pathBend', {
                                value: (selectedOverlay.textPath?.bend ?? 0.5).toFixed(2),
                              })}
                            </label>
                            <input
                              type="range"
                              min={-1}
                              max={1}
                              step={0.05}
                              value={selectedOverlay.textPath?.bend ?? 0.5}
                              aria-label={t('compose.textLayer.pathBendAria')}
                              onChange={(e) =>
                                patchTextPath({ bend: Number(e.target.value) })
                              }
                            />
                          </div>
                        )}
                        <div>
                          <label>
                            {t('compose.textLayer.pathOffset', {
                              pct: Math.round(selectedOverlay.textPath?.offset ?? 0),
                            })}
                          </label>
                          <input
                            type="range"
                            min={-100}
                            max={100}
                            step={1}
                            value={selectedOverlay.textPath?.offset ?? 0}
                            aria-label={t('compose.textLayer.pathOffsetAria')}
                            onChange={(e) =>
                              patchTextPath({ offset: Number(e.target.value) })
                            }
                          />
                        </div>
                        <label className="checkbox">
                          <input
                            type="checkbox"
                            checked={Boolean(selectedOverlay.textPath?.flip)}
                            aria-label={t('compose.textLayer.pathFlip')}
                            onChange={(e) =>
                              patchTextPath({ flip: e.target.checked })
                            }
                          />
                          <span>{t('compose.textLayer.pathFlip')}</span>
                        </label>
                      </div>
                    )}
                  </div>
                  {brandKit.fonts.length > 0 && (
                    <div className="field">
                      <label>{t('compose.brand.fonts')}</label>
                      <div className="chip-row">
                        {brandKit.fonts.map((font) => (
                          <button
                            key={font.id}
                            type="button"
                            className="chip"
                            aria-label={t('compose.brand.fontAria', { name: font.name })}
                            onClick={() => applyBrandFont(font.fontId)}
                          >
                            {font.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="field">
                    <label>{t('compose.textLayer.outline')}</label>
                    <div className="prop-inline-slider">
                      <input
                        type="color"
                        className="prop-color"
                        value={selectedOverlay.outline ?? '#000000'}
                        aria-label={t('compose.textLayer.outlineColorAria')}
                        onChange={(e) =>
                          updateOverlay(selectedOverlay.id, {
                            outline: e.target.value,
                            outlineWidth: selectedOverlay.outlineWidth ?? 2,
                          })
                        }
                      />
                      <input
                        type="range"
                        min={1}
                        max={16}
                        step={1}
                        value={selectedOverlay.outlineWidth ?? 2}
                        onChange={(e) =>
                          updateOverlay(selectedOverlay.id, {
                            outlineWidth: Number(e.target.value),
                          })
                        }
                        aria-label={t('compose.textLayer.outlineWidthAria')}
                      />
                      <button
                        type="button"
                        className="prop-icon-btn"
                        onClick={() =>
                          updateOverlay(selectedOverlay.id, { outline: null })
                        }
                        disabled={!selectedOverlay.outline}
                        title={t('compose.textLayer.disableOutline')}
                        aria-label={t('compose.textLayer.disableOutline')}
                      >
                        <X size={13} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <div className="field">
                    <label>{t('compose.textLayer.colorAndStyle')}</label>
                    <div className="prop-row">
                      <input
                        type="color"
                        className="prop-color"
                        value={selectedOverlay.color}
                        aria-label={t('compose.textLayer.textColorAria')}
                        onChange={(e) =>
                          updateOverlay(selectedOverlay.id, {
                            color: e.target.value,
                          })
                        }
                      />
                      <div className="prop-icon-group">
                        <button
                          type="button"
                          className={`prop-icon-btn${selectedOverlay.bold ? ' active' : ''}`}
                          onClick={() =>
                            updateOverlay(selectedOverlay.id, {
                              bold: !selectedOverlay.bold,
                              fontWeight: !selectedOverlay.bold ? 700 : 400,
                            })
                          }
                          aria-pressed={Boolean(selectedOverlay.bold)}
                          title={t('compose.textLayer.bold')}
                          aria-label={t('compose.textLayer.bold')}
                        >
                          <Bold size={14} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className={`prop-icon-btn${selectedOverlay.italic ? ' active' : ''}`}
                          onClick={() =>
                            updateOverlay(selectedOverlay.id, {
                              italic: !selectedOverlay.italic,
                            })
                          }
                          aria-pressed={Boolean(selectedOverlay.italic)}
                          title={t('compose.textLayer.italic')}
                          aria-label={t('compose.textLayer.italic')}
                        >
                          <Italic size={14} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className={`prop-icon-btn${selectedOverlay.shadow ? ' active' : ''}`}
                          onClick={() =>
                            updateOverlay(selectedOverlay.id, {
                              shadow: !selectedOverlay.shadow,
                            })
                          }
                          aria-pressed={Boolean(selectedOverlay.shadow)}
                          title={t('compose.textLayer.shadow')}
                          aria-label={t('compose.textLayer.shadow')}
                        >
                          <Sparkles size={14} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className={`prop-icon-btn${selectedOverlay.background ? ' active' : ''}`}
                          onClick={() =>
                            updateOverlay(selectedOverlay.id, {
                              background: selectedOverlay.background
                                ? null
                                : '#000000',
                            })
                          }
                          aria-pressed={Boolean(selectedOverlay.background)}
                          title={t('compose.textLayer.textBg')}
                          aria-label={t('compose.textLayer.textBg')}
                        >
                          <PaintBucket size={14} aria-hidden="true" />
                        </button>
                      </div>
                      {selectedOverlay.background && (
                        <input
                          type="color"
                          className="prop-color"
                          value={selectedOverlay.background}
                          title={t('compose.textLayer.textBgColorAria')}
                          aria-label={t('compose.textLayer.textBgColorAria')}
                          onChange={(e) =>
                            updateOverlay(selectedOverlay.id, {
                              background: e.target.value,
                            })
                          }
                        />
                      )}
                    </div>
                  </div>
                  <div className="field">
                    <label>{t('compose.textLayer.opacity', { pct: Math.round(selectedOverlay.opacity * 100) })}</label>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={selectedOverlay.opacity}
                      onChange={(e) =>
                        updateOverlay(selectedOverlay.id, {
                          opacity: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                </>
              )}

              {selectedOverlay?.type === 'logo' && (
                <>
                  <div className="field">
                    <label>{t('compose.logoLayer.label', { name: selectedOverlay.name })}</label>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr 1fr',
                        gap: 8,
                      }}
                    >
                      <NumberField
                        label={t('compose.logoLayer.widthPx')}
                        value={Math.round(selectedOverlay.width)}
                        min={8}
                        max={8000}
                        onChange={(width) =>
                          updateOverlay(selectedOverlay.id, { width })
                        }
                      />
                      <NumberField
                        label={t('compose.logoLayer.heightPx')}
                        value={Math.round(selectedOverlay.height)}
                        min={8}
                        max={8000}
                        onChange={(height) =>
                          updateOverlay(selectedOverlay.id, { height })
                        }
                      />
                    </div>
                    <div className="hint prop-info">
                      {t('compose.logoLayer.hint')}
                    </div>
                  </div>
                  <div className="field">
                    <label>{t('compose.logoLayer.opacity', { pct: Math.round(selectedOverlay.opacity * 100) })}</label>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={selectedOverlay.opacity}
                      onChange={(e) =>
                        updateOverlay(selectedOverlay.id, {
                          opacity: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                </>
              )}
                </>
              )}
            </div>
                        <div className="inspector-actions sr-only">
              <input
                ref={fontInput}
                type="file"
                accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2"
                aria-label={t('compose.fontInputAria')}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void uploadFont(file);
                  e.target.value = '';
                }}
              />
              {picker.input}
            </div>
          </>
        }
      />
      {mode === 'eyedropper' && eyedropHover && (
        <div
          className="eyedrop-loupe"
          style={{
            left: Math.min(window.innerWidth - 110, eyedropHover.x + 16),
            top: Math.max(8, eyedropHover.y - 34),
          }}
        >
          <span
            className="eyedrop-dot"
            style={{ background: eyedropHover.hex }}
          />
          <span>{eyedropHover.hex}</span>
        </div>
      )}
      {canvasMenu && (
        <ContextMenu
          x={canvasMenu.x}
          y={canvasMenu.y}
          onClose={() => setCanvasMenu(null)}
          items={
            menuOverlay
              ? [
                  ...selectionMenuItems,
                  {
                    id: 'copy-layer',
                    label: t('compose.contextMenu.copyLayer'),
                    icon: Copy,
                    shortcut: 'Ctrl/Cmd+C',
                    onSelect: () => void copyOverlayFromCanvas(menuOverlay),
                  },
                  {
                    id: 'paste-layer',
                    label: t('compose.contextMenu.pasteLayer'),
                    icon: ClipboardPaste,
                    shortcut: 'Ctrl/Cmd+V',
                    onSelect: () => void pasteFromClipboard(),
                  },
                  {
                    id: 'duplicate',
                    label: t('compose.contextMenu.duplicateLayer'),
                    icon: CopyPlus,
                    shortcut: 'Ctrl/Cmd+J',
                    onSelect: () => duplicateOverlay(menuOverlay.id),
                  },
                  {
                    id: 'center',
                    label: t('compose.contextMenu.centerCanvas'),
                    icon: AlignCenter,
                    onSelect: () => center(menuOverlay.id),
                  },
                  {
                    id: 'up',
                    label: t('compose.contextMenu.bringForward'),
                    icon: ChevronUp,
                    onSelect: () => moveOverlay(menuOverlay.id, 1),
                  },
                  {
                    id: 'down',
                    label: t('compose.contextMenu.sendBackward'),
                    icon: ChevronDown,
                    onSelect: () => moveOverlay(menuOverlay.id, -1),
                  },
                  { kind: 'separator' },
                  {
                    id: 'hide',
                    label: menuOverlay.hidden ? t('compose.contextMenu.showLayer') : t('compose.contextMenu.hideLayer'),
                    icon: menuOverlay.hidden ? Eye : EyeOff,
                    onSelect: () =>
                      updateOverlay(menuOverlay.id, {
                        hidden: !menuOverlay.hidden,
                      }),
                  },
                  {
                    id: 'lock',
                    label: menuOverlay.locked ? t('compose.contextMenu.unlockLayer') : t('compose.contextMenu.lockLayer'),
                    icon: menuOverlay.locked ? Unlock : Lock,
                    onSelect: () =>
                      updateOverlay(menuOverlay.id, {
                        locked: !menuOverlay.locked,
                      }),
                  },
                  { kind: 'separator' },
                  {
                    id: 'opacity-sub',
                    label: t('compose.contextMenu.opacity'),
                    children: [1, 0.75, 0.5, 0.25].map((val) => ({
                      id: `canvas-op-${val}`,
                      label: t('compose.contextMenu.opacityPercent', { pct: Math.round(val * 100) }),
                      active: Math.abs(Number(menuOverlay.opacity ?? 1) - val) < 0.02,
                      onSelect: () => updateOverlay(menuOverlay.id, { opacity: val }),
                    })),
                  },
                  {
                    id: 'blend-sub',
                    label: t('compose.contextMenu.blend'),
                    children: [
                      { value: 'normal', label: t('compose.contextMenu.blendNormal') },
                      { value: 'multiply', label: 'Multiply' },
                      { value: 'screen', label: 'Screen' },
                      { value: 'overlay', label: 'Overlay' },
                      { value: 'darken', label: 'Darken' },
                      { value: 'lighten', label: 'Lighten' },
                      { value: 'soft-light', label: 'Soft Light' },
                      { value: 'hard-light', label: 'Hard Light' },
                    ].map((b) => ({
                      id: `canvas-blend-${b.value}`,
                      label: b.label,
                      active: String(menuOverlay.blendMode ?? 'normal') === b.value,
                      onSelect: () => updateOverlay(menuOverlay.id, { blendMode: b.value }),
                    })),
                  },
                  { kind: 'separator' },
                  {
                    id: 'export',
                    label: t('compose.contextMenu.exportPng'),
                    icon: Download,
                    onSelect: () => void exportOverlay(menuOverlay.id),
                  },
                  {
                    id: 'design-resize',
                    label: t('compose.contextMenu.magicResize'),
                    icon: WandSparkles,
                    onSelect: () => openDesign('pages'),
                  },
                  {
                    id: 'design-save-template',
                    label: t('compose.contextMenu.saveAsTemplate'),
                    icon: Sparkles,
                    onSelect: () => openDesign('templates'),
                  },
                  { kind: 'separator' },
                  {
                    id: 'delete',
                    label: t('compose.contextMenu.deleteLayer'),
                    icon: Trash2,
                    danger: true,
                    onSelect: () => removeOverlay(menuOverlay.id),
                  },
                ]
              : [
                  ...selectionMenuItems,
                  {
                    id: 'paste',
                    label: t('compose.contextMenu.pasteImage'),
                    icon: ClipboardPaste,
                    shortcut: 'Ctrl/Cmd+V',
                    onSelect: () => void pasteFromClipboard(),
                  },
                  {
                    id: 'empty-magic-resize',
                    label: t('compose.contextMenu.magicResize'),
                    icon: WandSparkles,
                    onSelect: () => openDesign('pages'),
                  },
                  {
                    id: 'empty-save-template',
                    label: t('compose.contextMenu.saveAsTemplate'),
                    icon: Sparkles,
                    onSelect: () => openDesign('templates'),
                  },
                  { kind: 'separator' },
                  ...(image.pending.length > 0
                    ? [
                        {
                          id: 'tray-sub',
                          label: t('compose.contextMenu.addFromTray'),
                          icon: ImagePlus,
                          children: image.pending.map((item) => ({
                            id: `tray-${item.key}`,
                            label: item.file.name,
                            icon: ImagePlus,
                            onSelect: () => void addFromTray(item),
                          })),
                        },
                      ]
                    : [
                        {
                          id: 'empty',
                          label: t('compose.contextMenu.trayEmpty'),
                          disabled: true,
                          onSelect: () => undefined,
                        },
                      ]),
                ]
          }
        />
      )}
      <DesignDrawer
        open={designOpen}
        initialTab={designTab}
        initialResourceView={designResourceView}
        onClose={() => setDesignOpen(false)}
        brandKit={brandKit}
        onBrandKitChange={setBrandKit}
        selectedLayer={
          selectedOverlay
            ? (selectedOverlay as unknown as Record<string, unknown>)
            : null
        }
        onApplyBrandColor={applyBrandColor}
        onApplyBrandFont={applyBrandFont}
        onInsertBrandLogo={insertBrandLogo}
        onInsertResource={insertResource}
        onImportSvgFile={importSvgLayer}
      />
      <QrModal
        open={qrModal.open}
        initial={qrModal.initial}
        editing={Boolean(qrModal.editId)}
        onClose={() =>
          setQrModal((prev) => ({ ...prev, open: false, editId: null }))
        }
        onInsert={insertOrUpdateQr}
      />
      <GenFillModal
        open={genFillOpen}
        onClose={() => setGenFillOpen(false)}
        getComposite={currentCompositeCanvas}
        mask={selectionRef.current}
        onCommit={commitGenFill}
      />
    </>
  );
}
