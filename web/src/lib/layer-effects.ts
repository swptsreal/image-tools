/** Mask cache + layer style compositing dùng chung cho preview và export. */

import { ctx2d, makeCanvas } from "./canvas";
import { getCachedImage, loadImage } from "./image-cache";
import type { EraseHole, LayerMask, LayerStyle } from "./layers";

const maskImageCache = new Map<string, HTMLImageElement>();
const liveMaskOverrides = new Map<string, HTMLCanvasElement>();
const loadingMasks = new Map<string, Promise<HTMLImageElement | null>>();

export function setLiveMask(layerId: string, canvas: HTMLCanvasElement) {
  liveMaskOverrides.set(layerId, canvas);
}

export function clearLiveMask(layerId: string) {
  liveMaskOverrides.delete(layerId);
}

export function getLiveMask(layerId: string): HTMLCanvasElement | null {
  return liveMaskOverrides.get(layerId) ?? null;
}

export async function ensureMaskImage(ref: string): Promise<HTMLImageElement | null> {
  if (!ref) return null;
  const cached = maskImageCache.get(ref);
  if (cached) return cached;
  const pending = loadingMasks.get(ref);
  if (pending) return pending;
  const task = loadImage(ref)
    .then((img) => {
      maskImageCache.set(ref, img);
      loadingMasks.delete(ref);
      return img;
    })
    .catch(() => {
      loadingMasks.delete(ref);
      return null;
    });
  loadingMasks.set(ref, task);
  return task;
}

export function getMaskSourceSync(
  overlay: { id?: string; mask?: LayerMask },
  maskOverride?: CanvasImageSource | null,
): CanvasImageSource | null {
  if (maskOverride) return maskOverride;
  if (overlay.id) {
    const live = liveMaskOverrides.get(overlay.id);
    if (live) return live;
  }
  if (!overlay.mask || overlay.mask.enabled === false || !overlay.mask.ref) return null;
  return maskImageCache.get(overlay.mask.ref) ?? getCachedImage(overlay.mask.ref);
}

export function hasActiveMask(overlay: { mask?: LayerMask }): boolean {
  return Boolean(overlay.mask && overlay.mask.enabled !== false && overlay.mask.ref);
}

export function hasActiveStyle(style: LayerStyle | undefined | null): boolean {
  if (!style) return false;
  return Boolean(
    (style.stroke && style.stroke.width > 0) ||
      style.dropShadow ||
      style.glow ||
      style.gradientOverlay,
  );
}

export function stylePad(style: LayerStyle | undefined | null, basePad = 0): number {
  let pad = basePad;
  if (!style) return pad;
  if (style.stroke && style.stroke.width > 0) {
    pad = Math.max(pad, style.stroke.width + 2);
  }
  if (style.dropShadow) {
    pad = Math.max(
      pad,
      style.dropShadow.blur + Math.max(Math.abs(style.dropShadow.x), Math.abs(style.dropShadow.y)) + 2,
    );
  }
  if (style.glow) pad = Math.max(pad, style.glow.blur * 1.5 + 2);
  return Math.ceil(pad);
}

export function overlayExtraPad(overlay: Record<string, unknown>): number {
  const box = { w: Number(overlay.width ?? 0), h: Number(overlay.height ?? 0) };
  void box;
  let pad = 0;
  if (overlay.shadow && (overlay.type === "shape" || overlay.type === "sticker")) {
    pad = Math.max(
      pad,
      Number(overlay.shadowBlur ?? 18) + Math.abs(Number(overlay.shadowOffsetY ?? 8)),
    );
  }
  if (Array.isArray(overlay.eraseHoles) && overlay.eraseHoles.length > 0) pad = Math.max(pad, 6);
  if (overlay.type === "image" && overlay.shadow) {
    pad = Math.max(
      pad,
      Number(overlay.shadowBlur ?? 18) + Math.abs(Number(overlay.shadowOffsetY ?? 8)),
    );
  }
  if (overlay.type === "text" && overlay.shadow) {
    pad = Math.max(pad, Number(overlay.fontSize ?? 32) * 0.25);
  }
  const blur = Number(overlay.blur ?? 0);
  if (blur > 0) pad = Math.max(pad, Math.ceil(blur * 2.5) + 2);
  const style = overlay.style as LayerStyle | undefined;
  if (style) pad = Math.max(pad, stylePad(style));
  if (hasActiveMask(overlay as { mask?: LayerMask })) pad = Math.max(pad, 2);
  return Math.ceil(pad);
}

/** Khoét lỗ tẩy (eraseHoles) lên content canvas đã vẽ nội dung (gốc toạ độ = box.x-pad, box.y-pad). */
export function applyEraseHolesToCanvas(
  canvas: HTMLCanvasElement,
  holes: EraseHole[],
  boxW: number,
  boxH: number,
  pad: number,
) {
  if (holes.length === 0) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.save();
  ctx.globalCompositeOperation = "destination-out";
  const minSide = Math.max(1, Math.min(boxW, boxH));
  for (const hole of holes) {
    const cx = pad + boxW * hole.x;
    const cy = pad + boxH * hole.y;
    const radius = Math.max(0.5, hole.r * minSide);
    const gradient = ctx.createRadialGradient(cx, cy, radius * 0.45, cx, cy, radius);
    gradient.addColorStop(0, "rgba(0,0,0,1)");
    gradient.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Áp layer mask (destination-in) lên content canvas. Mask là ảnh doc-size. */
export function applyMaskToContentCanvas(
  canvas: HTMLCanvasElement,
  maskSource: CanvasImageSource,
  originX: number,
  originY: number,
  docWidth: number,
  docHeight: number,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.save();
  ctx.globalCompositeOperation = "destination-in";
  ctx.translate(-originX, -originY);
  ctx.drawImage(maskSource, 0, 0, docWidth, docHeight);
  ctx.restore();
}

function makeSilhouette(source: HTMLCanvasElement, color: string): HTMLCanvasElement {
  const canvas = makeCanvas(source.width, source.height);
  const ctx = ctx2d(canvas);
  ctx.drawImage(source, 0, 0);
  ctx.globalCompositeOperation = "source-in";
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.globalCompositeOperation = "source-over";
  return canvas;
}

function drawShadowLayer(
  out: HTMLCanvasElement,
  silhouette: HTMLCanvasElement,
  shadow: { color: string; blur: number; x: number; y: number; opacity: number },
  passes = 1,
) {
  const temp = makeCanvas(out.width, out.height);
  const tctx = ctx2d(temp);
  tctx.save();
  tctx.shadowColor = shadow.color;
  tctx.shadowBlur = Math.max(0, shadow.blur);
  tctx.shadowOffsetX = shadow.x;
  tctx.shadowOffsetY = shadow.y;
  tctx.drawImage(silhouette, 0, 0);
  tctx.restore();
  // Chỉ giữ phần bóng đổ bên ngoài silhouette gốc.
  tctx.globalCompositeOperation = "destination-out";
  tctx.drawImage(silhouette, 0, 0);
  tctx.globalCompositeOperation = "source-over";
  const octx = ctx2d(out);
  octx.save();
  octx.globalAlpha = Math.max(0, Math.min(1, shadow.opacity));
  for (let i = 0; i < passes; i++) octx.drawImage(temp, 0, 0);
  octx.restore();
}

function drawStrokeLayer(
  out: HTMLCanvasElement,
  silhouette: HTMLCanvasElement,
  stroke: { color: string; width: number; opacity?: number },
) {
  const colored = makeSilhouette(silhouette, stroke.color);
  const octx = ctx2d(out);
  const radius = Math.max(0.5, stroke.width);
  const steps = Math.min(48, Math.max(16, Math.ceil((Math.PI * 2 * radius) / 2)));
  octx.save();
  octx.globalAlpha = Math.max(0, Math.min(1, stroke.opacity ?? 1));
  for (let i = 0; i < steps; i++) {
    const angle = (Math.PI * 2 * i) / steps;
    octx.drawImage(colored, Math.cos(angle) * radius, Math.sin(angle) * radius);
  }
  octx.restore();
}

function gradientColorStops(style: LayerStyle["gradientOverlay"]): [string, string] {
  return [style?.from ?? "#ffffff", style?.to ?? "#000000"];
}

/** Áp layer style (stroke, drop shadow, glow, gradient overlay) lên content canvas. */
export function applyLayerStyleToCanvas(
  content: HTMLCanvasElement,
  overlay: Record<string, unknown>,
  box: { w: number; h: number },
  pad: number,
  fillOpacity: number,
): HTMLCanvasElement {
  const blur = Number(overlay.blur ?? 0);
  if (blur > 0) pad = Math.max(pad, Math.ceil(blur * 2.5) + 2);
  const style = overlay.style as LayerStyle | undefined;
  if (!hasActiveStyle(style) || !style) {
    if (fillOpacity >= 0.999) return content;
    const faded = makeCanvas(content.width, content.height);
    const fctx = ctx2d(faded);
    fctx.globalAlpha = Math.max(0, Math.min(1, fillOpacity));
    fctx.drawImage(content, 0, 0);
    return faded;
  }
  const width = content.width;
  const height = content.height;
  const out = makeCanvas(width, height);
  const octx = ctx2d(out);
  const silhouette = makeSilhouette(content, "#ffffff");

  // 1. Outer glow
  if (style.glow) {
    drawShadowLayer(
      out,
      silhouette,
      {
        color: style.glow.color,
        blur: Math.max(0, style.glow.blur),
        x: 0,
        y: 0,
        opacity: style.glow.opacity ?? 0.8,
      },
      2,
    );
  }
  // 2. Drop shadow
  if (style.dropShadow) {
    drawShadowLayer(out, silhouette, {
      color: style.dropShadow.color,
      blur: Math.max(0, style.dropShadow.blur),
      x: style.dropShadow.x,
      y: style.dropShadow.y,
      opacity: style.dropShadow.opacity ?? 0.6,
    });
  }
  // 3. Stroke (ngoài)
  if (style.stroke && style.stroke.width > 0) {
    drawStrokeLayer(out, silhouette, style.stroke);
  }
  // 4. Nội dung (fill opacity chỉ áp cho phần nội dung)
  octx.save();
  octx.globalAlpha = Math.max(0, Math.min(1, fillOpacity));
  octx.drawImage(content, 0, 0);
  octx.restore();
  // 5. Gradient overlay (chỉ trên pixel của nội dung)
  if (style.gradientOverlay) {
    const [from, to] = gradientColorStops(style.gradientOverlay);
    const gradientCanvas = makeCanvas(width, height);
    const gctx = ctx2d(gradientCanvas);
    const angle = ((style.gradientOverlay.angle ?? 0) * Math.PI) / 180;
    const cx = width / 2;
    const cy = height / 2;
    const half = Math.max(width, height) / 2;
    const grad = gctx.createLinearGradient(
      cx - Math.cos(angle) * half,
      cy - Math.sin(angle) * half,
      cx + Math.cos(angle) * half,
      cy + Math.sin(angle) * half,
    );
    grad.addColorStop(0, from);
    grad.addColorStop(1, to);
    gctx.fillStyle = grad;
    gctx.fillRect(0, 0, width, height);
    gctx.globalCompositeOperation = "destination-in";
    gctx.drawImage(content, 0, 0);
    gctx.globalCompositeOperation = "source-over";
    octx.save();
    octx.globalAlpha = Math.max(0, Math.min(1, style.gradientOverlay.opacity ?? 0.6));
    const blend = String(style.gradientOverlay.blendMode ?? "normal");
    octx.globalCompositeOperation =
      blend === "normal" ? "source-over" : (blend as GlobalCompositeOperation);
    octx.drawImage(gradientCanvas, 0, 0);
    octx.restore();
  }
  void box;
  void pad;
  return out;
}
