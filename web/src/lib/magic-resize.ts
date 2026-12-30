/** Magic Resize: đổi kích thước trang/thông minh neo layer, nền, mask, guide. */

import { ctx2d, makeCanvas, toBlob } from "./canvas";
import { isBackground, type Layer, type LayerGroup } from "./layers";
import { loadImage } from "./image-cache";
import { styleScale, validatePageSize, type DocPage } from "./pages";
import { measureTextOverlay } from "./typography";
import { strokesBounds } from "./strokes";
import { wt } from "../i18n/locale";

export type MagicLayout = "smart" | "uniform" | "stretch";
export type MagicBackgroundMode = "cover" | "contain" | "stretch";

export interface MagicResizeOptions {
  layout?: MagicLayout;
  backgroundMode?: MagicBackgroundMode;
  fillColor?: string;
}

export interface LayerBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

function numberField(layer: Record<string, unknown>, key: string, fallback = 0): number {
  const n = Number(layer[key]);
  return Number.isFinite(n) ? n : fallback;
}

export function layerBox(layer: Layer): LayerBox | null {
  const rec = layer as unknown as Record<string, unknown>;
  if (rec.type === "adjust" || rec.type === "raster") return null;
  if (rec.type === "text") {
    const size = measureTextOverlay(rec);
    return {
      x: numberField(rec, "x"),
      y: numberField(rec, "y"),
      w: Math.max(1, size.width),
      h: Math.max(1, size.height),
    };
  }
  if (rec.type === "draw") {
    const strokes = Array.isArray(rec.strokes) ? rec.strokes : [];
    if (strokes.length === 0) {
      return {
        x: numberField(rec, "x"),
        y: numberField(rec, "y"),
        w: Math.max(1, numberField(rec, "width", 1)),
        h: Math.max(1, numberField(rec, "height", 1)),
      };
    }
    return strokesBounds(strokes as never);
  }
  if (rec.type === "brush") {
    const points = Array.isArray(rec.points) ? (rec.points as { x: number; y: number }[]) : [];
    if (points.length === 0) {
      return { x: numberField(rec, "x"), y: numberField(rec, "y"), w: 1, h: 1 };
    }
    const pad = numberField(rec, "width", 4) / 2;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of points) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
    return {
      x: minX - pad,
      y: minY - pad,
      w: Math.max(1, maxX - minX + pad * 2),
      h: Math.max(1, maxY - minY + pad * 2),
    };
  }
  return {
    x: numberField(rec, "x"),
    y: numberField(rec, "y"),
    w: Math.max(1, numberField(rec, "width", 1)),
    h: Math.max(1, numberField(rec, "height", 1)),
  };
}

type Anchor = "start" | "center" | "end" | "free";

function anchorOf(centerNorm: number): Anchor {
  if (centerNorm <= 0.12) return "start";
  if (Math.abs(centerNorm - 0.5) <= 0.12) return "center";
  if (centerNorm >= 0.88) return "end";
  return "free";
}

interface Placement {
  x: number;
  y: number;
  w: number;
  h: number;
}

function placeSmart(
  box: LayerBox,
  oldW: number,
  oldH: number,
  newW: number,
  newH: number,
  layout: MagicLayout,
  isText: boolean,
): Placement {
  const sx = newW / oldW;
  const sy = newH / oldH;
  const s = Math.min(sx, sy);
  const cxN = (box.x + box.w / 2) / oldW;
  const cyN = (box.y + box.h / 2) / oldH;
  const ax = anchorOf(cxN);
  const ay = anchorOf(cyN);
  const spanX = box.x <= oldW * 0.05 && box.x + box.w >= oldW * 0.95 && box.w >= oldW * 0.8;
  const fullBleed = box.w >= oldW * 0.9 && box.h >= oldH * 0.9;
  if (layout === "stretch") {
    return { x: box.x * sx, y: box.y * sy, w: Math.max(1, box.w * sx), h: Math.max(1, box.h * sy) };
  }
  if (layout === "smart" && fullBleed) {
    const coverScale = Math.max(sx, sy);
    const w = box.w * coverScale;
    const h = box.h * coverScale;
    return { x: (newW - w) / 2, y: (newH - h) / 2, w, h };
  }
  const w = spanX && !isText ? box.w * sx : Math.max(1, box.w * s);
  const h = Math.max(1, box.h * s);
  let x: number;
  if (ax === "start") x = box.x;
  else if (ax === "center") x = (newW - w) / 2;
  else if (ax === "end") x = newW - (oldW - (box.x + box.w)) - w;
  else x = cxN * newW - w / 2;
  let y: number;
  if (ay === "start") y = box.y;
  else if (ay === "center") y = (newH - h) / 2;
  else if (ay === "end") y = newH - (oldH - (box.y + box.h)) - h;
  else y = cyN * newH - h / 2;
  // Clamp nhẹ để layer không trôi hẳn khỏi trang nhưng vẫn giữ khoảng cách mép khi vừa.
  const maxX = Math.max(0, newW - w);
  const maxY = Math.max(0, newH - h);
  if (x > maxX) x = maxX;
  if (y > maxY) y = maxY;
  if (ax === "start" && box.x >= 0) x = Math.min(box.x, maxX);
  if (ay === "start" && box.y >= 0) y = Math.min(box.y, maxY);
  return { x, y, w, h };
}

async function resampleMaskUrl(
  ref: string,
  oldW: number,
  oldH: number,
  newW: number,
  newH: number,
  mode: MagicBackgroundMode,
  fill: string,
): Promise<string | null> {
  try {
    const image = await loadImage(ref);
    const canvas = makeCanvas(newW, newH);
    const ctx = ctx2d(canvas);
    if (mode === "contain") {
      ctx.fillStyle = fill;
      ctx.fillRect(0, 0, newW, newH);
    }
    drawImageFit(ctx, image, oldW, oldH, newW, newH, mode);
    return canvas.toDataURL("image/png");
  } catch {
    return null;
  }
}

function drawImageFit(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource & { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number },
  oldW: number,
  oldH: number,
  newW: number,
  newH: number,
  mode: MagicBackgroundMode,
): void {
  const iw = image.naturalWidth ?? image.width ?? oldW;
  const ih = image.naturalHeight ?? image.height ?? oldH;
  const sx = newW / Math.max(1, oldW);
  const sy = newH / Math.max(1, oldH);
  if (mode === "stretch") {
    ctx.drawImage(image, 0, 0, iw, ih, 0, 0, newW, newH);
    return;
  }
  const scale = mode === "cover" ? Math.max(sx, sy) : Math.min(sx, sy);
  const w = iw * scale;
  const h = ih * scale;
  ctx.drawImage(image, (newW - w) / 2, (newH - h) / 2, w, h);
}

function transformLayerGeometry(
  layer: Layer,
  oldPageW: number,
  oldPageH: number,
  newPageW: number,
  newPageH: number,
  layout: MagicLayout,
): { layer: Layer; spriteBox?: LayerBox } {
  const rec = { ...(layer as unknown as Record<string, unknown>) };
  if (rec.type === "adjust") return { layer: rec as unknown as Layer };
  const box = layerBox(layer);
  if (!box) return { layer: rec as unknown as Layer };
  const sx = newPageW / oldPageW;
  const sy = newPageH / oldPageH;
  const s = Math.min(sx, sy);
  const isText = rec.type === "text";
  const place = placeSmart(box, oldPageW, oldPageH, newPageW, newPageH, layout, isText);
  const scaleX = place.w / Math.max(1, box.w);
  const scaleY = place.h / Math.max(1, box.h);
  const uniformScale = Math.min(scaleX, scaleY);

  const setStyle = () => {
    if (rec.style) rec.style = styleScale(rec.style, scaleX, scaleY, uniformScale);
  };

  if (isText) {
    rec.x = place.x;
    rec.y = place.y;
    rec.fontSize = Math.max(1, numberField(rec, "fontSize", 32) * s);
    if (Number(rec.letterSpacing ?? 0)) rec.letterSpacing = Number(rec.letterSpacing) * s;
    if (Number(rec.boxWidth ?? 0) > 0) rec.boxWidth = Number(rec.boxWidth) * scaleX;
    if (Number(rec.boxHeight ?? 0) > 0) rec.boxHeight = Number(rec.boxHeight) * scaleY;
    if (Number(rec.outlineWidth ?? 0) > 0) rec.outlineWidth = Number(rec.outlineWidth) * s;
    if (Number(rec.backgroundRadius ?? 0) > 0) rec.backgroundRadius = Number(rec.backgroundRadius) * s;
    if (rec.textPath && typeof rec.textPath === "object") {
      const tp = { ...(rec.textPath as Record<string, unknown>) };
      if (Number(tp.radius ?? 0) > 0) tp.radius = Number(tp.radius) * s;
      rec.textPath = tp;
    }
    setStyle();
    return { layer: rec as unknown as Layer };
  }

  if (rec.type === "image" || rec.type === "logo" || rec.type === "sticker") {
    rec.x = place.x;
    rec.y = place.y;
    rec.width = place.w;
    rec.height = place.h;
    if (Number(rec.shadowBlur ?? 0) > 0) rec.shadowBlur = Number(rec.shadowBlur) * s;
    if (Number(rec.shadowOffsetY ?? 0) > 0) rec.shadowOffsetY = Number(rec.shadowOffsetY) * s;
    if (Number(rec.borderWidth ?? 0) > 0) rec.borderWidth = Number(rec.borderWidth) * s;
    setStyle();
    return { layer: rec as unknown as Layer };
  }

  if (rec.type === "shape") {
    rec.x = place.x;
    rec.y = place.y;
    rec.width = place.w;
    rec.height = place.h;
    if (Number(rec.radius ?? 0) > 0) rec.radius = Number(rec.radius) * uniformScale;
    if (Number(rec.strokeWidth ?? 0) > 0) rec.strokeWidth = Number(rec.strokeWidth) * uniformScale;
    if (Number(rec.shadowBlur ?? 0) > 0) rec.shadowBlur = Number(rec.shadowBlur) * s;
    if (Number(rec.shadowOffsetY ?? 0) > 0) rec.shadowOffsetY = Number(rec.shadowOffsetY) * s;
    setStyle();
    return { layer: rec as unknown as Layer };
  }

  if (rec.type === "brush") {
    const points = Array.isArray(rec.points) ? (rec.points as { x: number; y: number }[]) : [];
    rec.points = points.map((p) => ({
      x: place.x + (p.x - box.x) * scaleX,
      y: place.y + (p.y - box.y) * scaleY,
    }));
    rec.width = Math.max(1, numberField(rec, "width", 4) * uniformScale);
    setStyle();
    return { layer: rec as unknown as Layer };
  }

  if (rec.type === "draw") {
    const strokes = Array.isArray(rec.strokes) ? (rec.strokes as Array<Record<string, unknown>>) : [];
    rec.strokes = strokes.map((stroke) => {
      const pts = Array.isArray(stroke.points) ? (stroke.points as { x: number; y: number }[]) : [];
      return {
        ...stroke,
        width: Math.max(1, Number(stroke.width ?? 4) * uniformScale),
        points: pts.map((p) => ({
          x: place.x + (p.x - box.x) * scaleX,
          y: place.y + (p.y - box.y) * scaleY,
        })),
      };
    });
    setStyle();
    return { layer: rec as unknown as Layer };
  }

  // fallback: object có width/height
  rec.x = place.x;
  rec.y = place.y;
  rec.width = place.w;
  rec.height = place.h;
  setStyle();
  return { layer: rec as unknown as Layer };
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  oldW: number,
  oldH: number,
  newW: number,
  newH: number,
  mode: MagicBackgroundMode,
  fillColor?: string,
): void {
  if (mode !== "cover" && fillColor) {
    ctx.fillStyle = fillColor;
    ctx.fillRect(0, 0, newW, newH);
  }
  // Ảnh nền luôn cover/contain/stretch theo đúng kích thước ảnh gốc của trang.
  const naturalW = image.naturalWidth || oldW;
  const naturalH = image.naturalHeight || oldH;
  const sx = newW / Math.max(1, naturalW);
  const sy = newH / Math.max(1, naturalH);
  if (mode === "stretch") {
    ctx.drawImage(image, 0, 0, naturalW, naturalH, 0, 0, newW, newH);
    return;
  }
  const scale = mode === "cover" ? Math.max(sx, sy) : Math.min(sx, sy);
  const w = naturalW * scale;
  const h = naturalH * scale;
  ctx.drawImage(image, (newW - w) / 2, (newH - h) / 2, w, h);
}

export async function magicResizePage(
  page: DocPage,
  targetW: number,
  targetH: number,
  options: MagicResizeOptions = {},
): Promise<DocPage> {
  const w = Math.round(targetW);
  const h = Math.round(targetH);
  const sizeError = validatePageSize(w, h);
  if (sizeError) throw new Error(sizeError);
  const oldW = page.width || w;
  const oldH = page.height || h;
  const layout = options.layout ?? "smart";
  const backgroundMode = options.backgroundMode ?? "cover";
  const fillColor = options.fillColor ?? "#ffffff";
  const bgIndex = page.layers.findIndex(isBackground);
  const oldBg = bgIndex >= 0 ? (page.layers[bgIndex] as unknown as Record<string, unknown>) : null;
  const newLayers: Layer[] = [];
  let newBgFile: File | undefined;
  let newBgUrl: string | undefined;

  for (let i = 0; i < page.layers.length; i++) {
    const layer = page.layers[i]!;
    if (isBackground(layer)) {
      const bgRec = layer as unknown as Record<string, unknown>;
      const image = await loadImage(String(bgRec.url ?? page.background.url ?? ""));
      const canvas = makeCanvas(w, h);
      const ctx = ctx2d(canvas);
      const hasFill = page.background.kind !== "transparent" || Boolean(options.fillColor);
      if (backgroundMode !== "cover" && hasFill) {
        ctx.fillStyle = fillColor;
        ctx.fillRect(0, 0, w, h);
      }
      drawBackground(ctx, image, oldW, oldH, w, h, backgroundMode, options.fillColor ? fillColor : undefined);
      const blob = await toBlob(canvas, "image/png");
      const file = new File([blob], `page-${w}x${h}.png`, { type: "image/png" });
      const url = URL.createObjectURL(file);
      newBgFile = file;
      newBgUrl = url;
      const nextBg: Record<string, unknown> = {
        ...bgRec,
        file,
        url,
      };
      if (typeof bgRec.maskUrl === "string" && bgRec.maskUrl) {
        const resampled = await resampleMaskUrl(bgRec.maskUrl, oldW, oldH, w, h, backgroundMode, fillColor);
        if (resampled) nextBg.maskUrl = resampled;
      }
      newLayers.push(nextBg as unknown as Layer);
      continue;
    }
    const transformed = transformLayerGeometry(layer, oldW, oldH, w, h, layout).layer;
    const rec = transformed as unknown as Record<string, unknown>;
    if (rec.mask && typeof rec.mask === "object") {
      const mask = rec.mask as { ref?: string; enabled?: boolean; linked?: boolean; feather?: number };
      if (mask.ref) {
        const resampled = await resampleMaskUrl(
          mask.ref,
          oldW,
          oldH,
          w,
          h,
          layout === "stretch" ? "stretch" : "cover",
          fillColor,
        );
        if (resampled) rec.mask = { ...mask, ref: resampled };
      }
    }
    newLayers.push(rec as unknown as Layer);
  }

  if (newLayers.length === 0 || !newLayers.some(isBackground)) {
    // Trang không có Background (hiếm): tạo nền trắng.
    const file = await new Promise<File>((resolve, reject) => {
      const canvas = makeCanvas(w, h);
      const ctx = ctx2d(canvas);
      ctx.fillStyle = fillColor;
      ctx.fillRect(0, 0, w, h);
      canvas.toBlob((blob) => {
        if (blob) resolve(new File([blob], `page-${w}x${h}.png`, { type: "image/png" }));
        else reject(new Error(wt("builtin.pages.backgroundCreateFailed")));
      }, "image/png");
    });
    const url = URL.createObjectURL(file);
    newBgFile = file;
    newBgUrl = url;
    newLayers.unshift({
      id: oldBg?.id ?? crypto.randomUUID(),
      type: "raster",
      name: "Background",
      file,
      url,
      hidden: false,
      locked: true,
      groupId: null,
      isBackground: true,
    } as unknown as Layer);
  }

  const guides = page.guides.map((guide) => ({
    ...guide,
    pos:
      guide.axis === "x"
        ? Math.round(guide.pos * (w / Math.max(1, oldW)))
        : Math.round(guide.pos * (h / Math.max(1, oldH))),
  }));

  return {
    ...page,
    width: w,
    height: h,
    background: {
      ...page.background,
      file: newBgFile ?? page.background.file,
      url: newBgUrl ?? page.background.url,
      hash: undefined,
    },
    layers: newLayers,
    guides,
    groups: page.groups.map((group) => ({ ...group })) as LayerGroup[],
  };
}

export async function magicResizePages(
  pages: DocPage[],
  targetW: number,
  targetH: number,
  options: MagicResizeOptions = {},
): Promise<DocPage[]> {
  const out: DocPage[] = [];
  for (const page of pages) {
    out.push(await magicResizePage(page, targetW, targetH, options));
  }
  return out;
}

export async function previewMagicResize(
  page: DocPage,
  targetW: number,
  targetH: number,
  options: MagicResizeOptions = {},
  maxSize = 320,
): Promise<string> {
  const resized = await magicResizePage(page, targetW, targetH, options);
  try {
    const { renderPageCanvas } = await import("./render-layers");
    const full = await renderPageCanvas(resized, 1);
    const scale = Math.min(maxSize / full.width, maxSize / full.height, 1);
    const canvas = makeCanvas(Math.max(1, Math.round(full.width * scale)), Math.max(1, Math.round(full.height * scale)));
    const ctx = ctx2d(canvas);
    ctx.drawImage(full, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.82);
  } finally {
    for (const layer of resized.layers) {
      if (isBackground(layer) && layer.url && layer.url !== page.background.url) {
        URL.revokeObjectURL(layer.url);
      }
    }
  }
}
