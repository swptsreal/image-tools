import { useEffect, useMemo, useRef, useState } from 'react';
import { createElement } from 'react';
import {
  AlignCenter,
  BadgePercent,
  Brush,
  ChevronDown,
  ChevronUp,
  Circle,
  CircleDashed,
  ClipboardPaste,
  Copy,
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
  Heart,
  Highlighter,
  ImagePlus,
  Lock,
  MapPin,
  Minus,
  MoveUpRight,
  Pen,
  Pencil,
  QrCode,
  RectangleHorizontal,
  Sparkles,
  Square,
  Star,
  ThumbsUp,
  Trash2,
  Triangle,
  Type,
  Unlock,
  Zap,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import EditorShell from '../components/EditorShell';
import EditorCanvas from '../components/EditorCanvas';
import Filmstrip from '../components/Filmstrip';
import ContextMenu from '../components/ContextMenu';
import { ctx2d, loadBitmap, makeCanvas, toBlob } from '../lib/canvas';
import { loadImage, getCachedImage } from '../lib/image-cache';
import { isBackground, type EraseHole, type OverlayLayer } from '../lib/layers';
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
import type { PendingFile } from '../files';
import { usePreview } from '../preview-context';
import { usePanelStatus, useStatus } from '../status-context';
import {
  extractPaletteFromSource,
  pushRecentColor,
  rgbToHex,
  type PaletteSwatch,
} from '../lib/color-analysis';
import PaletteStrip from '../components/PaletteStrip';
import QrModal from '../components/QrModal';
import type { QrConfig } from '../lib/qr';
import { useToolMode } from '../tool-mode-context';
import { useShortcuts } from '../shortcuts-context';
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
  outline?: string | null;
  outlineWidth?: number;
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
  stroke: string | null;
  strokeWidth: number;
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
}

type Overlay =
  | TextOverlay
  | LogoOverlay
  | ShapeOverlay
  | BrushOverlay
  | DrawOverlay
  | StickerOverlay
  | ImageOverlay;

const STICKERS: { id: string; label: string; Icon: LucideIcon }[] = [
  { id: 'star', label: 'Sao', Icon: Star },
  { id: 'heart', label: 'Tim', Icon: Heart },
  { id: 'sparkles', label: 'Lấp lánh', Icon: Sparkles },
  { id: 'flame', label: 'Lửa', Icon: Flame },
  { id: 'crown', label: 'Vương miện', Icon: Crown },
  { id: 'gift', label: 'Quà', Icon: Gift },
  { id: 'zap', label: 'Tia chớp', Icon: Zap },
  { id: 'badge', label: 'Giảm giá', Icon: BadgePercent },
  { id: 'thumbs', label: 'Like', Icon: ThumbsUp },
  { id: 'pin', label: 'Vị trí', Icon: MapPin },
];

const stickerUrls = new Map<string, string>();

async function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Không đọc được file.'));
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
    label: 'Sale',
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
      return [shape, textLayer(n, 'SALE 50%', 0.075, 0.075, 0.045)];
    },
  },
  {
    id: 'quote',
    label: 'Quote',
    build: (n) => [textLayer(n, 'CÂU NÓI HAY\nCỦA BẠN', 0.1, 0.38, 0.055)],
  },
  {
    id: 'story',
    label: 'Story',
    build: (n) => [
      textLayer(n, 'TIÊU ĐỀ', 0.08, 0.08, 0.065),
      textLayer(n, 'Mô tả ngắn cho ảnh story', 0.08, 0.83, 0.03),
    ],
  },
  {
    id: 'product',
    label: 'Sản phẩm',
    build: (n) => [
      textLayer(n, 'TÊN SẢN PHẨM', 0.06, 0.74, 0.042),
      textLayer(n, '199.000đ', 0.06, 0.82, 0.036, '#FFD166'),
    ],
  },
  {
    id: 'minimal',
    label: 'Minimal',
    build: (n) => [textLayer(n, 'less is more', 0.14, 0.45, 0.045)],
  },
];

const PEN_ICONS: Record<PenKind, LucideIcon> = {
  brush: Brush,
  pen: Pen,
  marker: Highlighter,
  pencil: Pencil,
};

const PEN_SHORT: Record<PenKind, string> = {
  brush: 'Cọ',
  pen: 'Mực',
  marker: 'Dạ',
  pencil: 'Chì',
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
  { label: 'Đặc', value: 100 },
  { label: 'Mờ nhẹ', value: 85 },
  { label: 'Mờ', value: 65 },
  { label: 'Mờ vừa', value: 45 },
  { label: 'Rất mờ', value: 25 },
  { label: 'Mờ tối đa', value: 10 },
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
  const rounded = Math.round(value);
  const matched = presets.some((preset) => preset.value === rounded)
    ? String(rounded)
    : '';
  return (
    <div className="field">
      <label>{label}</label>
      <div className="measure-row">
        <input
          className="input"
          type="number"
          min={min}
          max={max}
          step={1}
          value={rounded}
          onChange={(e) => {
            const next = Number(e.target.value);
            if (!Number.isFinite(next)) return;
            onChange(Math.max(min, Math.min(max, next)));
          }}
          aria-label={`${label} (tuỳ chỉnh)`}
        />
        <select
          className="select"
          value={matched}
          onChange={(e) => {
            if (e.target.value) onChange(Number(e.target.value));
          }}
          aria-label={`${label} nhanh`}
        >
          <option value="">Tuỳ chỉnh</option>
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
const LINE = 1.24;

function fontOf(overlay: TextOverlay, scale = 1): string {
  return `${overlay.italic ? 'italic ' : ''}${overlay.bold ? '700' : '400'} ${
    overlay.fontSize * scale
  }px ${FONT}`;
}

function textBox(
  ctx: CanvasRenderingContext2D,
  overlay: TextOverlay,
  scale = 1
) {
  ctx.font = fontOf(overlay, scale);
  const lines = overlay.text.split('\n');
  let width = 0;
  for (const line of lines) {
    width = Math.max(width, ctx.measureText(line || ' ').width);
  }
  const height = Math.max(1, lines.length) * overlay.fontSize * scale * LINE;
  return { width, height, lines };
}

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
  const box = textBox(ctx, overlay, scale);
  return { x: overlay.x, y: overlay.y, w: box.width, h: box.height };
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
  if (overlay.type === 'text') {
    const box = textBox(ctx, overlay, scale);
    if (overlay.background) {
      ctx.fillStyle = overlay.background;
      const pad = overlay.fontSize * scale * 0.18;
      ctx.fillRect(
        overlay.x - pad,
        overlay.y - pad,
        box.width + pad * 2,
        box.height + pad * 2
      );
    }
    ctx.font = fontOf(overlay, scale);
    ctx.textBaseline = 'top';
    ctx.fillStyle = overlay.color;
    if (overlay.shadow) {
      ctx.shadowColor = 'rgba(0,0,0,0.55)';
      ctx.shadowBlur = overlay.fontSize * scale * 0.16;
      ctx.shadowOffsetY = overlay.fontSize * scale * 0.05;
    }
    if (overlay.outline) {
      ctx.strokeStyle = overlay.outline;
      ctx.lineWidth = Math.max(1, Number(overlay.outlineWidth ?? 2) * scale);
      ctx.lineJoin = 'round';
      box.lines.forEach((line, index) => {
        ctx.strokeText(
          line,
          overlay.x,
          overlay.y + index * overlay.fontSize * scale * LINE
        );
      });
    }
    box.lines.forEach((line, index) => {
      ctx.fillText(
        line,
        overlay.x,
        overlay.y + index * overlay.fontSize * scale * LINE
      );
    });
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
        stroke: overlay.stroke,
        strokeWidth: overlay.strokeWidth,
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

/** Vẽ hình/sticker có lỗ tẩy: render object ra offscreen rồi khoét lỗ. */
function drawMaskedOverlay(
  ctx: CanvasRenderingContext2D,
  overlay: Overlay,
  holes: EraseHole[],
  bitmaps: Map<string, HTMLImageElement>,
  scale = 1
) {
  const box = boundsOf(ctx, overlay, 1);
  const shadowStyle = overlay as {
    shadow?: boolean;
    shadowBlur?: number;
    shadowOffsetY?: number;
  };
  const shadowPad = shadowStyle.shadow
    ? (Number(shadowStyle.shadowBlur ?? 18) +
        Math.abs(Number(shadowStyle.shadowOffsetY ?? 8))) *
      1.15
    : 0;
  const pad = Math.max(6, shadowPad);
  const width = Math.max(1, Math.ceil(box.w + pad * 2));
  const height = Math.max(1, Math.ceil(box.h + pad * 2));
  const offscreen = makeCanvas(width, height);
  const octx = ctx2d(offscreen);
  octx.save();
  octx.translate(-(box.x - pad), -(box.y - pad));
  drawOverlayContent(
    octx,
    {
      ...overlay,
      rotation: 0,
      mirror: false,
      flipX: false,
      flipY: false,
      opacity: 1,
      eraseHoles: [],
    } as Overlay,
    bitmaps,
    1
  );
  octx.restore();

  octx.globalCompositeOperation = 'destination-out';
  const minSide = Math.max(1, Math.min(box.w, box.h));
  for (const hole of holes) {
    const cx = pad + box.w * hole.x;
    const cy = pad + box.h * hole.y;
    const radius = Math.max(0.5, hole.r * minSide);
    const gradient = octx.createRadialGradient(
      cx,
      cy,
      radius * 0.45,
      cx,
      cy,
      radius
    );
    gradient.addColorStop(0, 'rgba(0,0,0,1)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    octx.fillStyle = gradient;
    octx.beginPath();
    octx.arc(cx, cy, radius, 0, Math.PI * 2);
    octx.fill();
  }
  octx.globalCompositeOperation = 'source-over';

  ctx.save();
  ctx.globalAlpha = overlay.opacity;
  const blend = String(overlay.blendMode ?? 'normal');
  ctx.globalCompositeOperation =
    blend === 'normal' ? 'source-over' : (blend as GlobalCompositeOperation);
  orient(ctx, overlay, scale);
  ctx.drawImage(
    offscreen,
    box.x - pad,
    box.y - pad,
    (box.w + pad * 2) * scale,
    (box.h + pad * 2) * scale
  );
  ctx.restore();
}

function drawOne(
  ctx: CanvasRenderingContext2D,
  overlay: Overlay,
  bitmaps: Map<string, HTMLImageElement>,
  scale = 1
) {
  if (overlay.hidden) return;
  const holes =
    (overlay.type === 'shape' || overlay.type === 'sticker') &&
    Array.isArray(overlay.eraseHoles)
      ? overlay.eraseHoles
      : [];
  if (holes.length > 0) {
    drawMaskedOverlay(ctx, overlay, holes, bitmaps, scale);
    return;
  }

  ctx.save();
  ctx.globalAlpha = overlay.opacity;
  const blend = String(overlay.blendMode ?? 'normal');
  ctx.globalCompositeOperation =
    blend === 'normal' ? 'source-over' : (blend as GlobalCompositeOperation);
  orient(ctx, overlay, scale);
  drawOverlayContent(ctx, overlay, bitmaps, scale);
  ctx.restore();
}
function drawAll(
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

  for (const item of items) {
    if (item.kind === 'layer') {
      drawOne(ctx, item.overlay, bitmaps, scale);
      continue;
    }
    const { group, children } = item;
    if (group.hidden) continue;
    const offscreen = makeCanvas(ctx.canvas.width, ctx.canvas.height);
    const octx = ctx2d(offscreen);
    for (const child of children) drawOne(octx, child, bitmaps, scale);
    ctx.save();
    ctx.globalAlpha = group.opacity ?? 1;
    const blend = String(group.blendMode ?? 'normal');
    ctx.globalCompositeOperation =
      blend === 'normal' ? 'source-over' : (blend as GlobalCompositeOperation);
    ctx.drawImage(offscreen, 0, 0);
    ctx.restore();
  }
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
    if (overlay.hidden || overlay.locked) continue;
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
  const image = useActiveImage();
  const { setLayers, setGroups: setDocGroups, setActiveLayerId, flush } = image;
  const { setPreviewFile } = usePreview();
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const { mode, setMode } = useToolMode();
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
  const [bgVersion, setBgVersion] = useState(0);

  const key = image.active?.key ?? null;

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
      { label: 'Mảnh', value: Math.max(1, Math.round(base * 0.35)) },
      { label: 'Vừa', value: base },
      { label: 'Đậm', value: Math.max(2, Math.round(base * 2)) },
      { label: 'Rất đậm', value: Math.max(3, Math.round(base * 4)) },
    ];
  }, [natural?.w]);

  // Nạp font để canvas và preview khớp nhau.
  useEffect(() => {
    void document.fonts
      .load(`700 24px ${FONT}`)
      .then(() => setTick((value) => value + 1));
  }, []);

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
  }, [image.active?.key]);

  // Đổi chế độ/ảnh thì bỏ nét đang vẽ dở, tránh preview nằm lại trên canvas.
  useEffect(() => {
    if (mode !== 'brush') strokeRef.current = null;
    if (mode !== 'shape') shapeDraftRef.current = null;
    guidesRef.current = null;
    cancelLiveFrame();
    clearLive();
  }, [mode, image.active?.key]);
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
  }, [natural?.w, natural?.h, backgroundLayer?.url, backgroundLayer?.maskUrl]);

  /** Vẽ nền + layer + khung chọn; dùng cho cả React và khi kéo/thả trực tiếp. */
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
    const ctx = ctx2d(canvas);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (bgCanvas.current) {
      ctx.drawImage(bgCanvas.current, 0, 0, canvas.width, canvas.height);
    }
    const visible = list.filter((overlay) => !groupHidden(overlay));
    drawAll(ctx, visible, groups, bitmaps.current);

    if (mode === 'select' && selection && !groupHidden(selection)) {
      const box = boundsOf(ctx, selection);
      const rect = canvas.getBoundingClientRect();
      const viewScale = Math.max(
        0.05,
        rect.width / Math.max(1, natural.w)
      );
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
        ctx.lineWidth = Math.max(1.5, natural.w / 600);
        ctx.setLineDash([10, 6]);
        ctx.strokeRect(minX, minY, maxX - minX, maxY - minY);
        ctx.restore();
      }
    }

    if (mode === 'select' && guideState) {
      ctx.save();
      ctx.strokeStyle = 'rgba(91, 140, 255, 0.95)';
      ctx.lineWidth = Math.max(1, natural.w / 900);
      ctx.setLineDash([7, 5]);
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
      eraseRef.current
    ) {
      return;
    }
    paintScene(overlays, selectedOverlay, guidesRef.current);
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
  ]);

  // Preview full-res để header tải đúng bản đang thấy (chưa commit).
  useEffect(() => {
    if (
      !image.active ||
      !natural ||
      (overlays.length === 0 && !image.backgroundMaskUrl)
    ) {
      setPreviewFile(null);
      return;
    }
    const current = ++previewToken.current;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const baseFile = await backgroundFile(image.active!);
          const bitmap = await loadBitmap(baseFile);
          const canvas = makeCanvas(bitmap.width, bitmap.height);
          const ctx = ctx2d(canvas);
          const scale = bitmap.width / natural.w;
          ctx.drawImage(bitmap, 0, 0);
          drawAll(
            ctx,
            overlays.filter((overlay) => !groupHidden(overlay)),
            groups,
            bitmaps.current,
            scale
          );
          bitmap.close();
          const jpeg = baseFile.type === 'image/jpeg';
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
    }, 320);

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
        if (!bitmaps.current.has(overlay.id)) {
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

  function updateOverlay(id: string, patch: Partial<Overlay>) {
    setOverlays((prev) =>
      prev.map((overlay) =>
        overlay.id === id ? ({ ...overlay, ...patch } as Overlay) : overlay
      )
    );
    setDone(false);
  }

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
      text: 'Nội dung mới',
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
      setDone(false);
      setTick((value) => value + 1);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thêm được ảnh vào layer.'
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
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const type = item.types.find((value) => value.startsWith('image/'));
        if (!type) continue;
        const blob = await item.getType(type);
        const ext = type.split('/')[1] || 'png';
        await addImageFile(
          new File([blob], `clipboard.${ext}`, { type }),
          `clipboard.${ext}`
        );
        return;
      }
      setError('Clipboard không có ảnh.');
    } catch {
      setError('Không đọc được clipboard. Hãy cấp quyền hoặc dùng Ctrl/Cmd+V.');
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
      setDone(false);
      setTick((value) => value + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thêm được logo.');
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
    setDone(false);
    setTick((value) => value + 1);
  }

  function addTemplate(template: (typeof TEMPLATES)[number]) {
    if (!natural) return;
    const items = template
      .build(natural)
      .map((item) => ({ ...item, groupId: selectedGroup }));
    setOverlays((prev) => [...prev, ...items]);
    if (items[0]) setSelected(items[0].id);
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

  function drawEraserCursor(p: { x: number; y: number }) {
    const ctx = liveContext();
    if (!ctx) return;
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    const radius = Math.max(6, drawWidthValue / 2);
    ctx.save();
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
    ctx.lineWidth = Math.max(1, radius * 0.22);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius + Math.max(1, radius * 0.22), 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.setLineDash([radius * 0.7, radius * 0.6]);
    ctx.lineWidth = Math.max(1, radius * 0.16);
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
      } else if (start.type === 'logo' || start.type === 'sticker') {
        const ratio = start.height / Math.max(1, start.width);
        const width = Math.max(24, Math.min(natural.w, start.width + dx));
        draft = {
          ...start,
          width,
          height: Math.round(width * ratio),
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
          x = Math.max(0, Math.min(natural.w - it.box.w, x));
          y = Math.max(0, Math.min(natural.h - it.box.h, y));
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

  function paintLive() {
    rafRef.current = null;
    const active = strokeRef.current;
    const ctx = liveContext();
    if (!ctx) return;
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
      if (p) drawEraserCursor(p);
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
    const overlayCtx = overlayRef.current?.getContext('2d');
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
        name: 'Vẽ tay',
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
    const overlayCtx = overlayRef.current?.getContext('2d');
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
    const label = `QR: ${cleanText.slice(0, 24) || 'mã QR'}`;
    if (qrModal.editId) {
      updateOverlay(qrModal.editId, {
        url: dataUrl,
        name: label,
        qrConfig: config,
      });
      notify('Đã cập nhật lớp QR', 'info');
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
    notify('Đã chèn lớp mã QR', 'info');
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
    notify(`Đã chọn màu ${hex}`, 'info');
  }

  function onDown(event: React.PointerEvent<HTMLCanvasElement>) {
    if (mode === 'pan' || !natural) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const p = point(event);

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

    const ctx = ctx2d(event.currentTarget);

    if (
      selectedOverlay &&
      !groupHidden(selectedOverlay) &&
      !selectedOverlay.locked
    ) {
      const handle = handleHit(selectedOverlay, p);
      if (handle) {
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
      if (mode === 'eyedropper' && natural) {
        const p = point(event);
        const hex = sampleCanvasColor(p);
        if (hex) setEyedropHover({ hex, x: event.clientX, y: event.clientY });
        return;
      }
      if (mode === 'select' && selectedOverlay) {
        const p = point(event);
        const handle = handleHit(selectedOverlay, p);
        event.currentTarget.style.cursor =
          handle === 'rotate'
            ? 'grab'
            : handle === 'resize'
              ? 'nwse-resize'
              : 'default';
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
      { keys: 't', label: 'Thêm chữ', handler: addText },
      {
        keys: 'mod+j',
        label: 'Nhân bản lớp đang chọn',
        handler: () => selected && duplicateOverlay(selected),
      },
      {
        keys: 'mod+;',
        label: 'Bật/tắt snapping',
        handler: () => setSnapEnabled((value) => !value),
      },
      {
        keys: 'delete',
        label: 'Xoá lớp đang chọn',
        handler: () => selected && removeOverlay(selected),
      },
      {
        keys: 'backspace',
        label: 'Xoá lớp đang chọn',
        handler: () => selected && removeOverlay(selected),
      },
      {
        keys: 'mod+d',
        label: 'Nhân bản lớp',
        handler: () => selected && duplicateOverlay(selected),
      },
      {
        keys: 'mod+s',
        label: 'Lưu',
        allowInInput: true,
        handler: persistNow,
      },
      {
        keys: 'escape',
        label: 'Bỏ chọn',
        allowInInput: true,
        handler: () => {
          setSelected(null);
          (document.activeElement as HTMLElement | null)?.blur();
        },
      },
    ],
    10
  );

  return (
    <>
      <EditorShell
        toolbar={<ClientToolbar />}
        canvas={
          <EditorCanvas
            src={image.active?.url ?? null}
            maskSrc={image.backgroundMaskUrl}
            alt={image.active?.file.name ?? ''}
            onDropFiles={image.addFiles}
            onDropFilmKey={(key) => {
              const item = image.pending.find((entry) => entry.key === key);
              if (item) void addFromTray(item);
            }}
            onEmptyClick={() => {
              if (selected) setSelected(null);
            }}
            onPick={picker.open}
            onImageSize={setNatural}
          >
            <canvas
              ref={overlayRef}
              className="canvas-layer"
              style={{
                pointerEvents: mode === 'pan' ? 'none' : 'auto',
                touchAction: 'none',
                cursor:
                  mode === 'brush' || mode === 'shape' || mode === 'eyedropper'
                    ? 'crosshair'
                    : mode === 'pan'
                      ? 'inherit'
                      : 'default',
              }}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              onPointerLeave={() => setEyedropHover(null)}
              onContextMenu={onCanvasContext}
              onDoubleClick={() => {
                if (selectedOverlay?.type === 'text') textRef.current?.focus();
              }}
            />
            <canvas
              ref={liveRef}
              className="canvas-layer canvas-live"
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
            left={`${image.pending.length} ảnh`}
          />
        }
        inspector={
          <>
            <div className="inspector-head">
              <div className="inspector-title">Edit</div>
            </div>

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

              <div className="draw-panel">
                <div className="field">
                  <label>Bút vẽ</label>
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
                      title="Tẩy nét vẽ và hình"
                      aria-label="Tẩy"
                      aria-pressed={eraser}
                    >
                      <Eraser size={13} aria-hidden="true" />
                      <span>Tẩy</span>
                    </button>
                  </div>
                  <div className="hint">
                    Nét vẽ gộp layer “Vẽ tay”; Tẩy khoét theo nét kéo trên nét
                    vẽ/hình/sticker.
                  </div>
                </div>

                <div className="field">
                  <label>Màu nét</label>
                  <div className="measure-row">
                    <input
                      type="color"
                      value={drawColor}
                      onChange={(e) => setDrawColor(e.target.value)}
                      aria-label="Màu nét vẽ"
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
                          aria-label={`Màu ${color}`}
                          title={color}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                <MeasureField
                  label="Độ dày"
                  value={drawWidthValue}
                  min={1}
                  max={Math.max(200, Math.round((natural?.w ?? 2000) * 0.3))}
                  suffix=" px"
                  presets={widthPresets}
                  onChange={setDrawWidth}
                />

                <MeasureField
                  label="Độ mờ"
                  value={drawOpacity}
                  min={5}
                  max={100}
                  suffix="%"
                  presets={OPACITY_PRESETS}
                  onChange={setDrawOpacity}
                />

                <div className="field">
                  <div className="field-head">
                    <label>Hình dạng</label>
                    <button
                      type="button"
                      className={`btn btn-sm${shapeFill ? ' btn-primary' : ' btn-ghost'}`}
                      onClick={() => setShapeFill((value) => !value)}
                      aria-pressed={shapeFill}
                      style={{ height: 24, padding: '0 9px', fontSize: 11 }}
                    >
                      Đổ màu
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
                    Kéo hoặc bấm để vẽ hình · sticker thêm ngay.
                  </div>
                  <div className="sticker-row">
                    {STICKERS.map((sticker) => (
                      <button
                        key={sticker.id}
                        type="button"
                        className="shape-btn"
                        onClick={() => void addSticker(sticker.id)}
                        title={sticker.label}
                        aria-label={`Thêm sticker ${sticker.label}`}
                        disabled={!natural}
                      >
                        {createElement(sticker.Icon, { size: 16 })}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="field">
                <label>Thêm lớp</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={addText}
                    disabled={!natural}
                    aria-label="Thêm chữ"
                    title="Thêm chữ"
                  >
                    <Type size={13} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => logoInput.current?.click()}
                    disabled={!natural}
                    aria-label="Thêm logo"
                    title="Thêm logo"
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
                    aria-label="Thêm mã QR"
                    title="Thêm mã QR"
                  >
                    <QrCode size={13} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() => selected && center(selected)}
                    disabled={!selectedOverlay}
                    aria-label="Canh giữa lớp"
                    title="Canh giữa lớp"
                  >
                    <AlignCenter size={13} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() => selected && duplicateOverlay(selected)}
                    disabled={!selectedOverlay}
                    aria-label="Nhân bản lớp"
                    title="Nhân bản lớp"
                  >
                    <Copy size={13} aria-hidden="true" />
                  </button>
                </div>
                <select
                  className="select"
                  value=""
                  disabled={!natural}
                  aria-label="Chèn template"
                  onChange={(e) => {
                    const template = TEMPLATES.find(
                      (item) => item.id === e.target.value
                    );
                    if (template) addTemplate(template);
                    e.target.value = '';
                  }}
                >
                  <option value="">Chèn template…</option>
                  {TEMPLATES.map((template) => (
                    <option key={template.id} value={template.id}>
                      {template.label}
                    </option>
                  ))}
                </select>
                <div className="hint">
                  Dùng Nền &amp; khung nếu muốn đổi tỉ lệ 1:1 / 9:16.
                </div>
              </div>

              <PaletteStrip
                swatches={palette}
                showRecent
                onPickColor={applyPickedColor}
              />

              {selectedOverlay?.type === 'image' && (
                <div className="field">
                  <label>Ảnh trong lớp</label>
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
                      Sửa mã QR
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
                      label="Rộng (px)"
                      value={Math.round(selectedOverlay.width)}
                      min={8}
                      max={8000}
                      onChange={(width) =>
                        updateOverlay(selectedOverlay.id, { width })
                      }
                    />
                    <NumberField
                      label="Cao (px)"
                      value={Math.round(selectedOverlay.height)}
                      min={8}
                      max={8000}
                      onChange={(height) =>
                        updateOverlay(selectedOverlay.id, { height })
                      }
                    />
                  </div>
                  <div className="hint">
                    Kéo trực tiếp trên canvas để di chuyển hoặc đổi kích thước.
                  </div>
                  <div className="hint">
                    Chọn layer này rồi chạy tool server (nén, convert, xoá nền…)
                    để xử lý riêng layer.
                  </div>
                  <div className="field">
                    <label>Hiệu ứng lớp ảnh</label>
                    <div
                      style={{ display: 'flex', alignItems: 'center', gap: 8 }}
                    >
                      <button
                        type="button"
                        className={`btn btn-sm${selectedOverlay.shadow ? ' btn-primary' : ' btn-ghost'}`}
                        onClick={() =>
                          updateOverlay(selectedOverlay.id, {
                            shadow: !selectedOverlay.shadow,
                          })
                        }
                      >
                        Bóng đổ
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
                        style={{ flex: 1 }}
                        aria-label="Độ mờ bóng đổ"
                      />
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        marginTop: 6,
                      }}
                    >
                      <input
                        type="color"
                        value={selectedOverlay.borderColor ?? '#ffffff'}
                        aria-label="Màu viền lớp ảnh"
                        onChange={(e) =>
                          updateOverlay(selectedOverlay.id, {
                            borderColor: e.target.value,
                            borderWidth: selectedOverlay.borderWidth ?? 4,
                          })
                        }
                        style={{
                          width: 42,
                          height: 32,
                          padding: 2,
                          background: 'var(--surface-2)',
                          border: '1px solid var(--border)',
                          borderRadius: 7,
                        }}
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
                        style={{ flex: 1 }}
                        aria-label="Độ dày viền lớp ảnh"
                      />
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        onClick={() =>
                          updateOverlay(selectedOverlay.id, { borderWidth: 0 })
                        }
                      >
                        Tắt viền
                      </button>
                    </div>
                  </div>
                  <div className="field">
                    <label>
                      Xoay — {Math.round(Number(selectedOverlay.rotation ?? 0))}
                      °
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
                    <label>Kiểu hình</label>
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
                            aria-label={`Đổi thành ${SHAPE_LABELS[shape]}`}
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
                      <label>Màu nền</label>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                        }}
                      >
                        <input
                          type="color"
                          value={selectedOverlay.fill ?? '#5b8cff'}
                          onChange={(e) =>
                            updateOverlay(selectedOverlay.id, {
                              fill: e.target.value,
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
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          onClick={() =>
                            updateOverlay(selectedOverlay.id, {
                              fill: selectedOverlay.fill ? null : '#5b8cff',
                            })
                          }
                        >
                          {selectedOverlay.fill ? 'Bỏ nền' : 'Bật nền'}
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="field">
                    <label>Viền</label>
                    <div
                      style={{ display: 'flex', alignItems: 'center', gap: 10 }}
                    >
                      <input
                        type="color"
                        value={selectedOverlay.stroke ?? '#ffffff'}
                        onChange={(e) =>
                          updateOverlay(selectedOverlay.id, {
                            stroke: e.target.value,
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
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        onClick={() =>
                          updateOverlay(selectedOverlay.id, {
                            stroke: selectedOverlay.stroke ? null : '#ffffff',
                          })
                        }
                      >
                        {selectedOverlay.stroke ? 'Bỏ viền' : 'Bật viền'}
                      </button>
                    </div>
                  </div>

                  <MeasureField
                    label="Độ dày viền"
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
                        Bo góc — {Math.round(selectedOverlay.radius)}px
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
                    label="Độ mờ"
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
                      Xoay — {Math.round(Number(selectedOverlay.rotation ?? 0))}
                      °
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
                    <label>Bóng đổ</label>
                    <div
                      style={{ display: 'flex', alignItems: 'center', gap: 8 }}
                    >
                      <button
                        type="button"
                        className={`btn btn-sm${selectedOverlay.shadow ? ' btn-primary' : ' btn-ghost'}`}
                        onClick={() =>
                          updateOverlay(selectedOverlay.id, {
                            shadow: !selectedOverlay.shadow,
                          })
                        }
                      >
                        {selectedOverlay.shadow ? 'Đang bật' : 'Tắt'}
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
                        style={{ flex: 1 }}
                        aria-label="Độ mờ bóng hình"
                      />
                    </div>
                  </div>
                </>
              )}

              {selectedOverlay?.type === 'sticker' && (
                <>
                  <div className="field">
                    <label>Đổi sticker</label>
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
                    <label>Màu sticker</label>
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
                    <label>Độ mờ — {selectedOverlay.opacity.toFixed(2)}</label>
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
                    <label>Màu nét vẽ</label>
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
                    label="Độ dày"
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
                    label="Độ mờ"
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
                    <label htmlFor="ov-text">Nội dung</label>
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
                    label="Cỡ chữ (px)"
                    value={Math.round(selectedOverlay.fontSize)}
                    min={10}
                    max={Math.max(20, Math.round((natural?.w ?? 2000) * 0.4))}
                    onChange={(value) =>
                      updateOverlay(selectedOverlay.id, { fontSize: value })
                    }
                  />
                  <div className="field">
                    <label>Viền chữ</label>
                    <div
                      style={{ display: 'flex', alignItems: 'center', gap: 8 }}
                    >
                      <input
                        type="color"
                        value={selectedOverlay.outline ?? '#000000'}
                        aria-label="Màu viền chữ"
                        onChange={(e) =>
                          updateOverlay(selectedOverlay.id, {
                            outline: e.target.value,
                            outlineWidth: selectedOverlay.outlineWidth ?? 2,
                          })
                        }
                        style={{
                          width: 42,
                          height: 32,
                          padding: 2,
                          background: 'var(--surface-2)',
                          border: '1px solid var(--border)',
                          borderRadius: 7,
                        }}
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
                        style={{ flex: 1 }}
                        aria-label="Độ dày viền chữ"
                      />
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        onClick={() =>
                          updateOverlay(selectedOverlay.id, { outline: null })
                        }
                      >
                        Tắt
                      </button>
                    </div>
                  </div>
                  <div className="field">
                    <label>Màu chữ</label>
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
                  <div className="field">
                    <label>Độ mờ — {selectedOverlay.opacity.toFixed(2)}</label>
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
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className={`btn btn-sm${selectedOverlay.bold ? ' btn-primary' : ' btn-ghost'}`}
                      onClick={() =>
                        updateOverlay(selectedOverlay.id, {
                          bold: !selectedOverlay.bold,
                        })
                      }
                    >
                      Đậm
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm${selectedOverlay.italic ? ' btn-primary' : ' btn-ghost'}`}
                      onClick={() =>
                        updateOverlay(selectedOverlay.id, {
                          italic: !selectedOverlay.italic,
                        })
                      }
                    >
                      Nghiêng
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm${selectedOverlay.shadow ? ' btn-primary' : ' btn-ghost'}`}
                      onClick={() =>
                        updateOverlay(selectedOverlay.id, {
                          shadow: !selectedOverlay.shadow,
                        })
                      }
                    >
                      Đổ bóng
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm${selectedOverlay.background ? ' btn-primary' : ' btn-ghost'}`}
                      onClick={() =>
                        updateOverlay(selectedOverlay.id, {
                          background: selectedOverlay.background
                            ? null
                            : '#000000',
                        })
                      }
                    >
                      Nền chữ
                    </button>
                  </div>
                  {selectedOverlay.background && (
                    <div className="field">
                      <label>Màu nền chữ</label>
                      <input
                        type="color"
                        value={selectedOverlay.background}
                        onChange={(e) =>
                          updateOverlay(selectedOverlay.id, {
                            background: e.target.value,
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
                  )}
                </>
              )}

              {selectedOverlay?.type === 'logo' && (
                <>
                  <div className="field">
                    <label>Logo — {selectedOverlay.name}</label>
                    <div className="hint">
                      Kéo logo để đổi vị trí; kéo ô vuông góc dưới phải để đổi
                      cỡ.
                    </div>
                  </div>
                  <div className="field">
                    <label>Độ mờ — {selectedOverlay.opacity.toFixed(2)}</label>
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
            </div>
            <div className="inspector-actions sr-only">{picker.input}</div>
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
                  {
                    id: 'duplicate',
                    label: 'Nhân bản lớp',
                    icon: Copy,
                    shortcut: 'Ctrl/Cmd+J',
                    onSelect: () => duplicateOverlay(menuOverlay.id),
                  },
                  {
                    id: 'center',
                    label: 'Căn giữa canvas',
                    icon: AlignCenter,
                    onSelect: () => center(menuOverlay.id),
                  },
                  {
                    id: 'up',
                    label: 'Đưa lên',
                    icon: ChevronUp,
                    onSelect: () => moveOverlay(menuOverlay.id, 1),
                  },
                  {
                    id: 'down',
                    label: 'Đưa xuống',
                    icon: ChevronDown,
                    onSelect: () => moveOverlay(menuOverlay.id, -1),
                  },
                  { kind: 'separator' },
                  {
                    id: 'hide',
                    label: menuOverlay.hidden ? 'Hiện lớp' : 'Ẩn lớp',
                    icon: menuOverlay.hidden ? Eye : EyeOff,
                    onSelect: () =>
                      updateOverlay(menuOverlay.id, {
                        hidden: !menuOverlay.hidden,
                      }),
                  },
                  {
                    id: 'lock',
                    label: menuOverlay.locked ? 'Mở khoá lớp' : 'Khoá lớp',
                    icon: menuOverlay.locked ? Unlock : Lock,
                    onSelect: () =>
                      updateOverlay(menuOverlay.id, {
                        locked: !menuOverlay.locked,
                      }),
                  },
                  { kind: 'separator' },
                  {
                    id: 'opacity-sub',
                    label: 'Độ mờ',
                    children: [1, 0.75, 0.5, 0.25].map((val) => ({
                      id: `canvas-op-${val}`,
                      label: `Độ mờ ${Math.round(val * 100)}%`,
                      active: Math.abs(Number(menuOverlay.opacity ?? 1) - val) < 0.02,
                      onSelect: () => updateOverlay(menuOverlay.id, { opacity: val }),
                    })),
                  },
                  {
                    id: 'blend-sub',
                    label: 'Hoà trộn (Blend)',
                    children: [
                      { value: 'normal', label: 'Thường' },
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
                    label: 'Xuất layer PNG',
                    icon: Download,
                    onSelect: () => void exportOverlay(menuOverlay.id),
                  },
                  { kind: 'separator' },
                  {
                    id: 'delete',
                    label: 'Xoá lớp',
                    icon: Trash2,
                    danger: true,
                    onSelect: () => removeOverlay(menuOverlay.id),
                  },
                ]
              : [
                  {
                    id: 'paste',
                    label: 'Dán ảnh từ clipboard',
                    icon: ClipboardPaste,
                    shortcut: 'Ctrl/Cmd+V',
                    onSelect: () => void pasteFromClipboard(),
                  },
                  { kind: 'separator' },
                  ...(image.pending.length > 0
                    ? [
                        {
                          id: 'tray-sub',
                          label: 'Thêm ảnh từ khay',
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
                          label: 'Khay ảnh trống',
                          disabled: true,
                          onSelect: () => undefined,
                        },
                      ]),
                ]
          }
        />
      )}
      <QrModal
        open={qrModal.open}
        initial={qrModal.initial}
        editing={Boolean(qrModal.editId)}
        onClose={() =>
          setQrModal((prev) => ({ ...prev, open: false, editId: null }))
        }
        onInsert={insertOrUpdateQr}
      />
    </>
  );
}
