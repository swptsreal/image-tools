import { useEffect, useMemo, useRef, useState } from 'react';
import { createElement } from 'react';
import {
  AlignCenter,
  BadgePercent,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  Crown,
  Download,
  Eye,
  EyeOff,
  Flame,
  Folder,
  FolderMinus,
  FolderPlus,
  Gift,
  Heart,
  ImagePlus,
  Lock,
  MapPin,
  Sparkles,
  Square,
  Star,
  ThumbsUp,
  Trash2,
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
import { isBackground, type OverlayLayer } from '../lib/layers';
import {
  backgroundFile,
  flattenDocument,
  renderLayers,
} from '../lib/render-layers';
import type { PendingFile } from '../files';
import { usePreview } from '../preview-context';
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
  shape: 'rect' | 'ellipse' | 'line' | 'arrow';
  width: number;
  height: number;
  fill: string | null;
  stroke: string | null;
  strokeWidth: number;
  radius: number;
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
}

type Overlay =
  | TextOverlay
  | LogoOverlay
  | ShapeOverlay
  | BrushOverlay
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

const SHAPE_LABELS: Record<ShapeOverlay['shape'], string> = {
  rect: 'Chữ nhật',
  ellipse: 'Ellipse',
  line: 'Đường',
  arrow: 'Mũi tên',
};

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

function drawOne(
  ctx: CanvasRenderingContext2D,
  overlay: Overlay,
  bitmaps: Map<string, HTMLImageElement>,
  scale = 1
) {
  if (overlay.hidden) return;
  ctx.save();
  ctx.globalAlpha = overlay.opacity;
  const blend = String(overlay.blendMode ?? 'normal');
  ctx.globalCompositeOperation =
    blend === 'normal' ? 'source-over' : (blend as GlobalCompositeOperation);
  orient(ctx, overlay, scale);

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
    const w = overlay.width * scale;
    const h = overlay.height * scale;
    const radius = Math.min(overlay.radius * scale, w / 2, h / 2);
    if (overlay.shadow) {
      ctx.shadowColor = overlay.shadowColor ?? 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = (overlay.shadowBlur ?? 18) * scale;
      ctx.shadowOffsetY = (overlay.shadowOffsetY ?? 8) * scale;
    }
    ctx.beginPath();
    if (overlay.shape === 'rect') {
      if (radius > 0) ctx.roundRect(overlay.x, overlay.y, w, h, radius);
      else ctx.rect(overlay.x, overlay.y, w, h);
    } else if (overlay.shape === 'ellipse') {
      ctx.ellipse(
        overlay.x + w / 2,
        overlay.y + h / 2,
        w / 2,
        h / 2,
        0,
        0,
        Math.PI * 2
      );
    } else {
      ctx.moveTo(overlay.x, overlay.y);
      ctx.lineTo(overlay.x + w, overlay.y + h);
    }
    if (overlay.fill && overlay.shape !== 'line' && overlay.shape !== 'arrow') {
      ctx.fillStyle = overlay.fill;
      ctx.fill();
    }
    if (overlay.stroke) {
      ctx.strokeStyle = overlay.stroke;
      ctx.lineWidth = Math.max(1, overlay.strokeWidth * scale);
      ctx.stroke();
    }
    if (overlay.shape === 'arrow') {
      const angle = Math.atan2(h, w);
      const head = Math.max(10, overlay.strokeWidth * scale * 4);
      ctx.beginPath();
      ctx.moveTo(overlay.x + w, overlay.y + h);
      ctx.lineTo(
        overlay.x + w - head * Math.cos(angle - Math.PI / 7),
        overlay.y + h - head * Math.sin(angle - Math.PI / 7)
      );
      ctx.lineTo(
        overlay.x + w - head * Math.cos(angle + Math.PI / 7),
        overlay.y + h - head * Math.sin(angle + Math.PI / 7)
      );
      ctx.closePath();
      ctx.fillStyle = overlay.stroke ?? '#ffffff';
      ctx.fill();
    }
  }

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
  for (let i = overlays.length - 1; i >= 0; i--) {
    const overlay = overlays[i]!;
    if (overlay.hidden || overlay.locked) continue;
    const box = boundsOf(ctx, overlay);
    const point = unrotatePoint(overlay, box, x, y);
    if (
      point.x >= box.x &&
      point.x <= box.x + box.w &&
      point.y >= box.y &&
      point.y <= box.y + box.h
    ) {
      return overlay;
    }
  }
  return null;
}

export default function ComposePanel() {
  const image = useActiveImage();
  const { setLayers, setGroups: setDocGroups, setActiveLayerId, flush } = image;
  const { setPreviewFile } = usePreview();
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const { mode } = useToolMode();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [tick, setTick] = useState(0);
  const [canvasMenu, setCanvasMenu] = useState<{
    x: number;
    y: number;
    id: string | null;
  } | null>(null);
  const [guides, setGuides] = useState<{
    x: number | null;
    y: number | null;
  } | null>(null);
  const [snapEnabled, setSnapEnabled] = useState(true);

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
  const bitmaps = useRef<Map<string, HTMLImageElement>>(new Map());
  const logoInput = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const drag = useRef<{
    mode: 'move' | 'resize' | 'group';
    id: string;
    startX: number;
    startY: number;
    overlay: Overlay;
    groupStart?: Map<string, { x: number; y: number }>;
  } | null>(null);
  const brushRef = useRef<string | null>(null);
  const previewToken = useRef(0);
  const picker = useFilePicker(image.addFiles);

  const selectedOverlay =
    overlays.find((overlay) => overlay.id === selected) ?? null;
  const selectedGroupMembers = selectedGroup
    ? overlays.filter(
        (overlay) => overlay.groupId === selectedGroup && !groupHidden(overlay),
      )
    : [];
  const menuOverlay = canvasMenu?.id
    ? (overlays.find((overlay) => overlay.id === canvasMenu.id) ?? null)
    : null;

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
  // Vẽ nền + overlay + khung chọn trên cùng canvas để blend mode hoạt động đúng.
  useEffect(() => {
    const canvas = overlayRef.current;
    if (!canvas || !natural) return;
    if (canvas.width !== natural.w || canvas.height !== natural.h) {
      canvas.width = natural.w;
      canvas.height = natural.h;
    }
    const ctx = ctx2d(canvas);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    let cancelled = false;

    void (async () => {
      const background = image.active?.layers.find(isBackground);
      if (background) {
        await renderLayers(ctx, [background], [], 1);
      }
      if (cancelled) return;
      drawAll(
        ctx,
        overlays.filter((overlay) => !groupHidden(overlay)),
        groups,
        bitmaps.current
      );

      if (selectedOverlay && !groupHidden(selectedOverlay)) {
        const box = boundsOf(ctx, selectedOverlay);
        ctx.save();
        orient(ctx, selectedOverlay);
        ctx.strokeStyle = '#5b8cff';
        ctx.lineWidth = Math.max(1, natural.w / 700);
        ctx.setLineDash([8, 5]);
        ctx.strokeRect(box.x, box.y, box.w, box.h);
        ctx.setLineDash([]);
        if (selectedOverlay.type !== 'brush') {
          const handle = Math.max(8, natural.w * 0.014);
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = '#5b8cff';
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
        ctx.restore();
      }

      if (selectedGroupMembers.length > 0) {
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (const member of selectedGroupMembers) {
          const memberBox = boundsOf(ctx, member);
          minX = Math.min(minX, memberBox.x);
          minY = Math.min(minY, memberBox.y);
          maxX = Math.max(maxX, memberBox.x + memberBox.w);
          maxY = Math.max(maxY, memberBox.y + memberBox.h);
        }
        ctx.save();
        ctx.strokeStyle = "#22c55e";
        ctx.lineWidth = Math.max(1.5, natural.w / 600);
        ctx.setLineDash([10, 6]);
        ctx.strokeRect(minX, minY, maxX - minX, maxY - minY);
        ctx.restore();
      }

      if (guides) {
        ctx.save();
        ctx.strokeStyle = 'rgba(91, 140, 255, 0.95)';
        ctx.lineWidth = Math.max(1, natural.w / 900);
        ctx.setLineDash([7, 5]);
        if (guides.x !== null) {
          ctx.beginPath();
          ctx.moveTo(guides.x, 0);
          ctx.lineTo(guides.x, natural.h);
          ctx.stroke();
        }
        if (guides.y !== null) {
          ctx.beginPath();
          ctx.moveTo(0, guides.y);
          ctx.lineTo(natural.w, guides.y);
          ctx.stroke();
        }
        ctx.restore();
      }
    })().catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [
    overlays,
    groups,
    selected,
    selectedOverlay,
    selectedGroupMembers,
    natural,
    tick,
    image.active,
    guides,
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

  function addShape(shape: ShapeOverlay['shape']) {
    if (!natural) return;
    const id = crypto.randomUUID();
    const width = Math.round(natural.w * 0.28);
    const height = Math.round(natural.h * 0.2);
    const overlay: ShapeOverlay = {
      id,
      type: 'shape',
      shape,
      x: Math.round((natural.w - width) / 2),
      y: Math.round((natural.h - height) / 2),
      width,
      height,
      fill: shape === 'line' || shape === 'arrow' ? null : '#5b8cff',
      stroke: shape === 'line' || shape === 'arrow' ? '#ffffff' : null,
      strokeWidth: Math.max(2, Math.round(natural.w * 0.006)),
      radius: shape === 'rect' ? Math.round(natural.w * 0.02) : 0,
      opacity: 1,
      hidden: false,
      locked: false,
      groupId: selectedGroup,
    };
    setOverlays((prev) => [...prev, overlay]);
    setSelected(id);
    setDone(false);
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

  function onDown(event: React.PointerEvent<HTMLCanvasElement>) {
    if (mode === 'pan' || !natural) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const p = point(event);

    if (mode === 'brush') {
      const id = crypto.randomUUID();
      const overlay: BrushOverlay = {
        id,
        type: 'brush',
        points: [p],
        color: '#f97316',
        width: Math.max(3, Math.round(natural.w * 0.008)),
        x: 0,
        y: 0,
        opacity: 1,
        hidden: false,
        locked: false,
        groupId: selectedGroup,
      };
      setOverlays((prev) => [...prev, overlay]);
      setSelected(id);
      brushRef.current = id;
      setDone(false);
      return;
    }

    const ctx = ctx2d(event.currentTarget);

    if (selectedOverlay && selectedOverlay.type !== 'brush') {
      const box = boundsOf(ctx, selectedOverlay);
      const handle = Math.max(12, natural.w * 0.028);
      const nearHandle =
        Math.abs(p.x - (box.x + box.w)) < handle &&
        Math.abs(p.y - (box.y + box.h)) < handle;
      if (nearHandle) {
        drag.current = {
          mode: 'resize',
          id: selectedOverlay.id,
          startX: p.x,
          startY: p.y,
          overlay: selectedOverlay,
        };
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
        overlay: target,
        groupStart: new Map(
          overlays
            .filter((overlay) => overlay.groupId === selectedGroup)
            .map((overlay) => [
              overlay.id,
              { x: Number(overlay.x ?? 0), y: Number(overlay.y ?? 0) },
            ]),
        ),
      };
      return;
    }
    setSelected(target.id);
    drag.current = {
      mode: 'move',
      id: target.id,
      startX: p.x,
      startY: p.y,
      overlay: target,
    };
  }

  function onMove(event: React.PointerEvent<HTMLCanvasElement>) {
    if (brushRef.current) {
      const p = point(event);
      const id = brushRef.current;
      setOverlays((prev) =>
        prev.map((overlay) =>
          overlay.id === id && overlay.type === 'brush'
            ? { ...overlay, points: [...overlay.points, p] }
            : overlay
        )
      );
      return;
    }

    const start = drag.current;
    if (!start || !natural) return;
    const p = point(event);
    const dx = p.x - start.startX;
    const dy = p.y - start.startY;
    const ctx = ctx2d(event.currentTarget);
    const box = boundsOf(ctx, start.overlay);

    if (start.mode === 'group' && start.groupStart) {
      setOverlays((prev) =>
        prev.map((overlay) => {
          const origin = start.groupStart!.get(overlay.id);
          return origin
            ? { ...overlay, x: origin.x + dx, y: origin.y + dy }
            : overlay;
        }),
      );
      return;
    }

    if (start.mode === 'move') {
      if (start.overlay.type === 'brush') {
        updateOverlay(start.id, {
          points: start.overlay.points.map((point) => ({
            x: point.x + dx,
            y: point.y + dy,
          })),
        } as Partial<Overlay>);
        return;
      }
      let x = Math.max(0, Math.min(natural.w - box.w, start.overlay.x + dx));
      let y = Math.max(0, Math.min(natural.h - box.h, start.overlay.y + dy));

      // Smart guides: snap cạnh hoặc tâm layer vào cạnh/tâm canvas và layer khác.
      const threshold = Math.max(4, natural.w * 0.006);
      const targetXs = [0, natural.w / 2, natural.w];
      const targetYs = [0, natural.h / 2, natural.h];
      const others = overlays.filter(
        (overlay) =>
          overlay.id !== start.id && !overlay.hidden && !groupHidden(overlay)
      );
      for (const other of others) {
        const otherBox = boundsOf(ctx, other);
        targetXs.push(
          otherBox.x,
          otherBox.x + otherBox.w / 2,
          otherBox.x + otherBox.w
        );
        targetYs.push(
          otherBox.y,
          otherBox.y + otherBox.h / 2,
          otherBox.y + otherBox.h
        );
      }
      const moved = boundsOf(ctx, { ...start.overlay, x, y } as Overlay);
      const ownXs = [moved.x, moved.x + moved.w / 2, moved.x + moved.w];
      const ownYs = [moved.y, moved.y + moved.h / 2, moved.y + moved.h];
      let bestX: { delta: number; guide: number } | null = null;
      let bestY: { delta: number; guide: number } | null = null;
      for (const own of ownXs) {
        for (const target of targetXs) {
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
        for (const target of targetYs) {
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
      setGuides({
        x: snapEnabled ? (bestX?.guide ?? null) : null,
        y: snapEnabled ? (bestY?.guide ?? null) : null,
      });
      updateOverlay(start.id, { x, y } as Partial<Overlay>);
      return;
    }

    if (
      start.overlay.type === 'logo' ||
      start.overlay.type === 'shape' ||
      start.overlay.type === 'sticker'
    ) {
      const ratio = start.overlay.height / Math.max(1, start.overlay.width);
      const width = Math.max(24, Math.min(natural.w, start.overlay.width + dx));
      updateOverlay(start.id, {
        width,
        height: Math.round(width * ratio),
      } as Partial<Overlay>);
    } else if (start.overlay.type === 'text') {
      const fontSize = Math.max(
        10,
        Math.min(natural.w * 0.4, start.overlay.fontSize + (dx + dy) / 2)
      );
      updateOverlay(start.id, { fontSize } as Partial<Overlay>);
    }
  }

  function onUp() {
    drag.current = null;
    brushRef.current = null;
    setGuides(null);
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
                  mode === 'brush'
                    ? 'crosshair'
                    : mode === 'pan'
                      ? 'inherit'
                      : 'default',
              }}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              onContextMenu={onCanvasContext}
              onDoubleClick={() => {
                if (selectedOverlay?.type === 'text') textRef.current?.focus();
              }}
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
                    onClick={() => addShape('rect')}
                    disabled={!natural}
                    aria-label="Thêm hình dạng"
                    title="Thêm hình dạng"
                  >
                    <Square size={13} aria-hidden="true" />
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
              </div>

              <div className="field">
                <label>Template</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {TEMPLATES.map((template) => (
                    <button
                      key={template.id}
                      type="button"
                      className="btn btn-sm btn-ghost"
                      onClick={() => addTemplate(template)}
                      disabled={!natural}
                    >
                      {template.label}
                    </button>
                  ))}
                </div>
                <div className="hint">
                  Dùng Nền &amp; khung nếu muốn đổi tỉ lệ 1:1 / 9:16.
                </div>
              </div>

              <div className="field">
                <label>Sticker</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {STICKERS.map((sticker) => (
                    <button
                      key={sticker.id}
                      type="button"
                      className="btn btn-sm btn-ghost"
                      onClick={() => void addSticker(sticker.id)}
                      title={sticker.label}
                      aria-label={`Thêm sticker ${sticker.label}`}
                      disabled={!natural}
                    >
                      {createElement(sticker.Icon, { size: 17 })}
                    </button>
                  ))}
                </div>
              </div>

              {selectedOverlay?.type === 'image' && (
                <div className="field">
                  <label>Ảnh trong lớp</label>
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
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {(
                        Object.keys(SHAPE_LABELS) as ShapeOverlay['shape'][]
                      ).map((shape) => (
                        <button
                          key={shape}
                          type="button"
                          className={`btn btn-sm${
                            selectedOverlay.shape === shape
                              ? ' btn-primary'
                              : ' btn-ghost'
                          }`}
                          onClick={() =>
                            updateOverlay(selectedOverlay.id, { shape })
                          }
                        >
                          {SHAPE_LABELS[shape]}
                        </button>
                      ))}
                    </div>
                  </div>

                  {selectedOverlay.shape !== 'line' &&
                    selectedOverlay.shape !== 'arrow' && (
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

                  <div className="field">
                    <label>
                      Độ dày viền — {Math.round(selectedOverlay.strokeWidth)}px
                    </label>
                    <input
                      type="range"
                      min={1}
                      max={40}
                      step={1}
                      value={selectedOverlay.strokeWidth}
                      onChange={(e) =>
                        updateOverlay(selectedOverlay.id, {
                          strokeWidth: Number(e.target.value),
                        })
                      }
                    />
                  </div>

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
                  <div className="field">
                    <label>
                      Độ dày — {Math.round(selectedOverlay.width)}px
                    </label>
                    <input
                      type="range"
                      min={1}
                      max={Math.max(
                        10,
                        Math.round((natural?.w ?? 1000) * 0.04)
                      )}
                      step={1}
                      value={selectedOverlay.width}
                      onChange={(e) =>
                        updateOverlay(selectedOverlay.id, {
                          width: Number(e.target.value),
                        })
                      }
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

              {error && <div className="notice error">{error}</div>}
            </div>

            <div className="inspector-actions">
              <div className="quota-note">Đã tự lưu · Ctrl+S</div>
              {picker.input}
            </div>
          </>
        }
      />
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
                    ? image.pending.map((item) => ({
                        id: `tray-${item.key}`,
                        label: `Thêm ${item.file.name}`,
                        icon: ImagePlus,
                        onSelect: () => void addFromTray(item),
                      }))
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
    </>
  );
}
