/** Model lớp dùng chung cho mọi tool trong editor. */

import { SHAPE_LABELS, type ShapeKind } from "./shapes";
import { strokesBounds, type DrawStroke } from "./strokes";
import { measureTextOverlay } from "./typography";
import { wt } from "../i18n/locale";

export interface BackgroundLayer {
  id: string;
  type: "raster";
  name: string;
  file: File;
  url: string;
  hidden: boolean;
  locked: boolean;
  groupId: null;
  isBackground: true;
  /** Alpha mask data URL (xoá nền non-destructive). */
  maskUrl?: string;
  /** True khi người dùng đã xoá lớp Background (giữ khung kích thước trong suốt). */
  removed?: boolean;
}

/** Text / shape / sticker / logo / brush / draw / ảnh / adjustment lưu dạng object tự do. */
export type OverlayLayer = Record<string, unknown> & {
  id: string;
  type: "text" | "shape" | "sticker" | "logo" | "brush" | "draw" | "image" | "adjust";
  hidden: boolean;
  locked: boolean;
  groupId?: string | null;
  /** Các lỗ tẩy đã khoét trên object (hình/sticker). */
  eraseHoles?: EraseHole[];
  /** Layer mask không phá huỷ (PNG/doc-size, alpha = hiển thị). */
  mask?: LayerMask;
  /** Clipping mask: chỉ hiện trong alpha của layer base. */
  clippedTo?: string | null;
  /** Layer style (stroke, shadow, glow, gradient overlay). */
  style?: LayerStyle;
  /** Khoá pixel trong suốt (fill chỉ tác động phần đã có). */
  lockAlpha?: boolean;
  /** Độ đục của nội dung (tách khỏi opacity của cả style). */
  fillOpacity?: number;
  /** Làm mờ không phá huỷ (Gaussian blur theo px). */
  blur?: number;
  /** Nhãn màu layer kiểu Photoshop. */
  colorTag?: LayerColorTag | null;
};

export type LayerColorTag = "red" | "orange" | "yellow" | "green" | "blue" | "purple" | "pink" | "gray";

export interface LayerMask {
  /** ref ảnh PNG cùng kích thước document (alpha 0 = ẩn, 255 = hiện). */
  ref: string;
  enabled?: boolean;
  linked?: boolean;
  feather?: number;
}

export interface LayerStyleShadow {
  color: string;
  blur: number;
  x: number;
  y: number;
  opacity: number;
}

export interface LayerStyleGlow {
  color: string;
  blur: number;
  opacity: number;
}

export interface LayerStyleStroke {
  color: string;
  width: number;
  opacity?: number;
}

export interface LayerStyleGradientOverlay {
  from: string;
  to: string;
  angle: number;
  opacity: number;
  blendMode?: string;
}

export interface LayerStyle {
  stroke?: LayerStyleStroke | null;
  dropShadow?: LayerStyleShadow | null;
  glow?: LayerStyleGlow | null;
  gradientOverlay?: LayerStyleGradientOverlay | null;
}

export interface GuideLine {
  id: string;
  axis: "x" | "y";
  pos: number;
}

export type ImageLayer = OverlayLayer & {
  type: "image";
  name: string;
  /** Data URL để lưu được vào IndexedDB cùng document. */
  url: string;
  x: number;
  y: number;
  width: number;
  height: number;
  opacity: number;
};

export type Layer = BackgroundLayer | OverlayLayer;

/** Lỗ tẩy trên một object (toạ độ chuẩn hoá theo hộp bao của object). */
export interface EraseHole {
  /** Tâm theo 0..1 của chiều rộng hộp. */
  x: number;
  /** Tâm theo 0..1 của chiều cao hộp. */
  y: number;
  /** Bán kính theo 0..1 của cạnh nhỏ hộp. */
  r: number;
}

export interface LayerGroup {
  id: string;
  name: string;
  collapsed: boolean;
  hidden: boolean;
  locked: boolean;
  opacity?: number;
  blendMode?: string;
}

export function isBackground(layer: Layer): layer is BackgroundLayer {
  return layer.type === "raster";
}

export function isImageLayer(layer: Layer): layer is ImageLayer {
  return layer.type === "image";
}

export function overlayName(layer: Layer): string {
  if (isBackground(layer)) return "Background";
  const value = layer as Record<string, unknown>;
  if (value.name) return String(value.name);
  if (layer.type === "image") return String(value.name ?? wt("builtin.layers.names.image"));
  if (layer.type === "text") {
    const text = String(value.text ?? "").split("\n")[0];
    return text || wt("builtin.layers.names.text");
  }
  if (layer.type === "logo") return String(value.name ?? wt("builtin.layers.names.logo"));
  if (layer.type === "shape") {
    const kind = String(value.shape ?? "rect") as ShapeKind;
    return SHAPE_LABELS[kind] ?? wt("builtin.layers.names.shape");
  }
  if (layer.type === "sticker") return String(value.icon ?? wt("builtin.layers.names.sticker"));
  if (layer.type === "draw") return String(value.name ?? wt("builtin.layers.names.draw"));
  if (layer.type === "adjust") return String(value.name ?? wt("builtin.layers.names.adjust"));
  return wt("builtin.layers.names.brush");
}

export function layerTypeLabel(layer: Layer): string {
  if (isBackground(layer)) return wt("builtin.layers.types.background");
  if (layer.type === "image") return wt("builtin.layers.types.image");
  if (layer.type === "text") return wt("builtin.layers.types.text");
  if (layer.type === "logo") return wt("builtin.layers.types.logo");
  if (layer.type === "shape") return wt("builtin.layers.types.shape");
  if (layer.type === "sticker") return wt("builtin.layers.types.sticker");
  if (layer.type === "draw") return wt("builtin.layers.types.draw");
  if (layer.type === "adjust") return wt("builtin.layers.types.adjust");
  return wt("builtin.layers.types.brush");
}

/** Bỏ file/url khỏi background trước khi lưu JSON. */
export function serializeLayers(layers: Layer[]): string {
  return JSON.stringify(
    layers.map((layer) =>
      isBackground(layer)
        ? {
            id: layer.id,
            type: "raster",
            name: layer.name,
            hidden: layer.hidden,
            locked: layer.locked,
            groupId: null,
            isBackground: true,
            maskUrl: layer.maskUrl,
            removed: layer.removed,
          }
        : layer,
    ),
  );
}

export function parseLayers(raw: string | undefined | null): OverlayLayer[] {
  if (!raw) return [];
  try {
    const data = JSON.parse(raw) as Layer[];
    return data.filter((layer): layer is OverlayLayer => !isBackground(layer));
  } catch {
    return [];
  }
}

export function parseGroups(raw: string | undefined | null): LayerGroup[] {
  if (!raw) return [];
  try {
    const data = JSON.parse(raw) as LayerGroup[];
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export function parseBackgroundMask(raw: string | undefined | null): string | undefined {
  if (!raw) return undefined;
  try {
    const data = JSON.parse(raw) as { type?: string; maskUrl?: string }[];
    const background = data.find((layer) => layer.type === "raster");
    return background?.maskUrl;
  } catch {
    return undefined;
  }
}

export function parseBackgroundHidden(raw: string | undefined | null): boolean {
  if (!raw) return false;
  try {
    const data = JSON.parse(raw) as { type?: string; hidden?: boolean }[];
    const background = data.find((layer) => layer.type === "raster");
    return Boolean(background?.hidden);
  } catch {
    return false;
  }
}

export function parseBackgroundRemoved(raw: string | undefined | null): boolean {
  if (!raw) return false;
  try {
    const data = JSON.parse(raw) as { type?: string; removed?: boolean }[];
    const background = data.find((layer) => layer.type === "raster");
    return Boolean(background?.removed);
  } catch {
    return false;
  }
}

/** Biến đổi toạ độ/kích thước layer khi crop, thêm khung hoặc resize. */
export interface LayerTransform {
  dx?: number;
  dy?: number;
  sx?: number;
  sy?: number;
  /** Xoay cả document: 90 / -90 / 180 độ. */
  rotate?: number;
  width?: number;
  height?: number;
  flipX?: boolean;
  flipY?: boolean;
}

function textBounds(layer: OverlayLayer) {
  const size = measureTextOverlay(layer);
  return {
    x: Number(layer.x ?? 0),
    y: Number(layer.y ?? 0),
    w: size.width,
    h: size.height,
  };
}

function overlayBox(layer: OverlayLayer) {
  if (layer.type === "text") return textBounds(layer);
  if (layer.type === "draw") {
    const strokes = (layer.strokes ?? []) as DrawStroke[];
    if (strokes.length === 0) {
      return { x: Number(layer.x ?? 0), y: Number(layer.y ?? 0), w: 0, h: 0 };
    }
    return strokesBounds(strokes);
  }
  if (layer.type === "brush") {
    const points = (layer.points ?? []) as { x: number; y: number }[];
    if (points.length === 0) {
      return { x: Number(layer.x ?? 0), y: Number(layer.y ?? 0), w: 0, h: 0 };
    }
    const pad = Number(layer.width ?? 4) / 2;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const point of points) {
      minX = Math.min(minX, point.x);
      minY = Math.min(minY, point.y);
      maxX = Math.max(maxX, point.x);
      maxY = Math.max(maxY, point.y);
    }
    return {
      x: minX - pad,
      y: minY - pad,
      w: Math.max(1, maxX - minX + pad * 2),
      h: Math.max(1, maxY - minY + pad * 2),
    };
  }
  return {
    x: Number(layer.x ?? 0),
    y: Number(layer.y ?? 0),
    w: Number(layer.width ?? 0),
    h: Number(layer.height ?? 0),
  };
}

/** Hộp bao của overlay để align/distribute/export. */
export function layerBounds(layer: OverlayLayer) {
  return overlayBox(layer);
}

export function transformLayers(layers: Layer[], t: LayerTransform): Layer[] {  const dx = t.dx ?? 0;
  const dy = t.dy ?? 0;
  const sx = t.sx ?? 1;
  const sy = t.sy ?? 1;
  const rotate = t.rotate ?? 0;
  const docW = t.width ?? 0;
  const docH = t.height ?? 0;
  const rotating = rotate !== 0 || Boolean(t.flipX) || Boolean(t.flipY);

  return layers.map((layer) => {
    if (isBackground(layer)) return layer;
    let next: OverlayLayer = {
      ...layer,
      x: Number(layer.x ?? 0) * sx + dx,
      y: Number(layer.y ?? 0) * sy + dy,
    };
    if (typeof layer.width === "number") next.width = layer.width * sx;
    if (typeof layer.height === "number") next.height = layer.height * sy;
    if (typeof layer.fontSize === "number") {
      next.fontSize = layer.fontSize * Math.min(sx, sy);
    }
    if (typeof layer.letterSpacing === "number") {
      next.letterSpacing = layer.letterSpacing * Math.min(sx, sy);
    }
    if (typeof layer.boxWidth === "number") next.boxWidth = layer.boxWidth * sx;
    if (typeof layer.boxHeight === "number") next.boxHeight = layer.boxHeight * sy;
    if (layer.style && typeof layer.style === "object") {
      const style = layer.style as LayerStyle;
      const scale = Math.min(sx, sy);
      next.style = {
        stroke: style.stroke
          ? { ...style.stroke, width: style.stroke.width * scale }
          : style.stroke,
        dropShadow: style.dropShadow
          ? {
              ...style.dropShadow,
              blur: style.dropShadow.blur * scale,
              x: style.dropShadow.x * sx,
              y: style.dropShadow.y * sy,
            }
          : style.dropShadow,
        glow: style.glow ? { ...style.glow, blur: style.glow.blur * scale } : style.glow,
        gradientOverlay: style.gradientOverlay,
      };
    }
    if (typeof layer.radius === "number") next.radius = layer.radius * Math.min(sx, sy);
    if (typeof layer.blur === "number") next.blur = layer.blur * Math.min(sx, sy);
    if (typeof layer.strokeWidth === "number") {
      next.strokeWidth = layer.strokeWidth * Math.min(sx, sy);
    }
    if (Array.isArray(layer.points)) {
      next.points = (layer.points as { x: number; y: number }[]).map((point) => ({
        x: point.x * sx + dx,
        y: point.y * sy + dy,
      }));
    }
    if (Array.isArray(layer.strokes)) {
      const strokeScale = Math.min(sx, sy);
      next.strokes = (layer.strokes as DrawStroke[]).map((stroke) => ({
        ...stroke,
        width: stroke.width * strokeScale,
        points: stroke.points.map((point) => ({
          x: point.x * sx + dx,
          y: point.y * sy + dy,
        })),
      }));
    }

    if (!rotating) return next;

    const rotatePoint = (point: { x: number; y: number }) => {
      let x = point.x;
      let y = point.y;
      if (rotate === 90) {
        const nx = docH - y;
        y = x;
        x = nx;
      } else if (rotate === -90) {
        const ny = docW - x;
        x = y;
        y = ny;
      } else if (rotate === 180) {
        x = docW - x;
        y = docH - y;
      }
      if (t.flipX) x = docW - x;
      if (t.flipY) y = docH - y;
      return { x, y };
    };

    if (next.type === "brush" || next.type === "draw") {
      if (next.type === "brush") {
        next.points = ((next.points ?? []) as { x: number; y: number }[]).map(rotatePoint);
      } else {
        next.strokes = ((next.strokes ?? []) as DrawStroke[]).map((stroke) => ({
          ...stroke,
          points: stroke.points.map(rotatePoint),
        }));
      }
      return next;
    }

    if (next.type === "adjust") return next;

    const box = overlayBox(next);
    const localW = box.w;
    const localH = box.h;
    let rotation = normalizeAngle(Number(layer.rotation ?? 0));
    let mirror =
      typeof layer.mirror === "boolean"
        ? layer.mirror
        : Boolean(layer.flipX) !== Boolean(layer.flipY);
    let rotation90 = rotation === 90 || rotation === 270;
    let vw = rotation90 ? localH : localW;
    let vh = rotation90 ? localW : localH;
    let vx = box.x + localW / 2 - vw / 2;
    let vy = box.y + localH / 2 - vh / 2;

    if (rotate === 90) {
      const nx = docH - (vy + vh);
      const ny = vx;
      const nw = vh;
      const nh = vw;
      vx = nx;
      vy = ny;
      vw = nw;
      vh = nh;
    } else if (rotate === -90) {
      const nx = vy;
      const ny = docW - (vx + vw);
      const nw = vh;
      const nh = vw;
      vx = nx;
      vy = ny;
      vw = nw;
      vh = nh;
    } else if (rotate === 180) {
      vx = docW - (vx + vw);
      vy = docH - (vy + vh);
    }
    if (t.flipX) {
      vx = docW - (vx + vw);
      rotation = normalizeAngle(-rotation);
      mirror = !mirror;
    }
    if (t.flipY) {
      vy = docH - (vy + vh);
      rotation = normalizeAngle(180 - rotation);
      mirror = !mirror;
    }

    if (rotate !== 0) rotation = normalizeAngle(rotation + rotate);
    // Text/shape/logo giữ kích thước local; chỉ đặt lại tâm theo hộp visual.
    next.x = vx + vw / 2 - localW / 2;
    next.y = vy + vh / 2 - localH / 2;
    next.rotation = rotation;
    next.mirror = mirror;
    delete next.flipX;
    delete next.flipY;
    return next;
  });
}

function normalizeAngle(value: number): number {
  const angle = value % 360;
  return angle < 0 ? angle + 360 : angle;
}
