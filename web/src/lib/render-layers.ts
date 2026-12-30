import { ctx2d, makeCanvas, toBlob } from "./canvas";
import { wt } from "../i18n/locale";
import { loadImage } from "./image-cache";
import { drawShape, type ShapeGradient, type ShapeKind } from "./shapes";
import { drawStroke, type DrawStroke } from "./strokes";
import {
  isBackground,
  type EraseHole,
  type Layer,
  type LayerGroup,
  type LayerMask,
} from "./layers";
import { measureTextOverlay, paintTextOverlay } from "./typography";
import { ensureCustomFontsLoaded, ensureFontLoaded } from "./fonts";
import {
  applyAdjustmentToCanvas,
  type AdjustmentKind,
  type AdjustmentParams,
} from "./adjustments";
import {
  applyEraseHolesToCanvas,
  applyLayerStyleToCanvas,
  applyMaskToContentCanvas,
  ensureMaskImage,
  hasActiveMask,
  hasActiveStyle,
  overlayExtraPad,
} from "./layer-effects";

const FONT = '"Be Vietnam Pro", "Segoe UI", sans-serif';

/** Cache canvas đã áp mask theo cặp url|mask để live preview không decode lại. */
const maskedCache = new Map<string, HTMLCanvasElement>();

async function rasterCanvas(
  url: string,
  maskUrl?: string,
): Promise<HTMLCanvasElement | HTMLImageElement> {
  const image = await loadImage(url);
  if (!maskUrl) return image;

  const key = `${url}|${maskUrl}`;
  const cached = maskedCache.get(key);
  if (cached) return cached;

  const canvas = makeCanvas(image.naturalWidth, image.naturalHeight);
  const ctx = ctx2d(canvas);
  ctx.drawImage(image, 0, 0);
  try {
    const mask = await loadImage(maskUrl);
    ctx.globalCompositeOperation = "destination-in";
    ctx.drawImage(mask, 0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = "source-over";
  } catch {
    /* mask lỗi thì giữ ảnh gốc */
  }
  maskedCache.set(key, canvas);
  if (maskedCache.size > 6) {
    const oldest = maskedCache.keys().next().value;
    if (oldest) maskedCache.delete(oldest);
  }
  return canvas;
}

function boxOf(
  ctx: CanvasRenderingContext2D,
  overlay: Record<string, unknown>,
  scale: number,
) {
  if (overlay.type === "text") {
    const size = measureTextOverlay(overlay);
    return {
      x: Number(overlay.x ?? 0) * scale,
      y: Number(overlay.y ?? 0) * scale,
      w: size.width * scale,
      h: size.height * scale,
    };
  }
  if (overlay.type === "brush") {
    const points = (overlay.points ?? []) as { x: number; y: number }[];
    if (points.length === 0) {
      return { x: Number(overlay.x ?? 0), y: Number(overlay.y ?? 0), w: 0, h: 0 };
    }
    const pad = Number(overlay.width ?? 4) * scale * 0.5;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const point of points) {
      minX = Math.min(minX, point.x * scale);
      minY = Math.min(minY, point.y * scale);
      maxX = Math.max(maxX, point.x * scale);
      maxY = Math.max(maxY, point.y * scale);
    }
    return {
      x: minX - pad,
      y: minY - pad,
      w: maxX - minX + pad * 2,
      h: maxY - minY + pad * 2,
    };
  }
  if (overlay.type === "draw") {
    const strokes = (overlay.strokes ?? []) as DrawStroke[];
    if (strokes.length === 0) {
      return { x: Number(overlay.x ?? 0), y: Number(overlay.y ?? 0), w: 0, h: 0 };
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let pad = 0;
    for (const stroke of strokes) {
      pad = Math.max(pad, stroke.width * scale * 0.8);
      for (const point of stroke.points) {
        minX = Math.min(minX, point.x * scale);
        minY = Math.min(minY, point.y * scale);
        maxX = Math.max(maxX, point.x * scale);
        maxY = Math.max(maxY, point.y * scale);
      }
    }
    return {
      x: minX - pad,
      y: minY - pad,
      w: maxX - minX + pad * 2,
      h: maxY - minY + pad * 2,
    };
  }
  if (overlay.type === "adjust") {
    return { x: 0, y: 0, w: 0, h: 0 };
  }
  return {
    x: Number(overlay.x ?? 0) * scale,
    y: Number(overlay.y ?? 0) * scale,
    w: Number(overlay.width ?? 0) * scale,
    h: Number(overlay.height ?? 0) * scale,
  };
}

/** Xoay/lật quanh tâm hộp layer trước khi vẽ. */
function orient(
  ctx: CanvasRenderingContext2D,
  overlay: Record<string, unknown>,
  scale: number,
) {
  let rotation = Number(overlay.rotation ?? 0);
  let mirror =
    typeof overlay.mirror === "boolean" ? overlay.mirror : Boolean(overlay.flipX);
  if (typeof overlay.mirror !== "boolean" && overlay.flipY) {
    rotation = 180 - rotation;
    mirror = !mirror;
  }
  if (!rotation && !mirror) return;
  const box = boxOf(ctx, overlay, scale);
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  ctx.translate(cx, cy);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.scale(mirror ? -1 : 1, 1);
  ctx.translate(-cx, -cy);
}

async function drawOverlayContent(
  ctx: CanvasRenderingContext2D,
  overlay: Record<string, unknown>,
  scale = 1,
) {
  if (overlay.type === "text") {
    paintTextOverlay(ctx, overlay, scale);
    return;
  }

  if (overlay.type === "shape") {
    drawShape(
      ctx,
      {
        shape: String(overlay.shape ?? "rect") as ShapeKind,
        x: Number(overlay.x ?? 0),
        y: Number(overlay.y ?? 0),
        width: Number(overlay.width ?? 0),
        height: Number(overlay.height ?? 0),
        fill: overlay.fill ? String(overlay.fill) : null,
        fillGradient:
          overlay.fillGradient && typeof overlay.fillGradient === "object"
            ? (overlay.fillGradient as ShapeGradient)
            : null,
        stroke: overlay.stroke ? String(overlay.stroke) : null,
        strokeWidth: Number(overlay.strokeWidth ?? 2),
        strokeDash: Array.isArray(overlay.strokeDash)
          ? (overlay.strokeDash as number[])
          : null,
        lineCap: overlay.lineCap ? (String(overlay.lineCap) as CanvasLineCap) : undefined,
        lineJoin: overlay.lineJoin
          ? (String(overlay.lineJoin) as CanvasLineJoin)
          : undefined,
        radius: Number(overlay.radius ?? 0),
        invertX: Boolean(overlay.invertX),
        invertY: Boolean(overlay.invertY),
        shadow: Boolean(overlay.shadow),
        shadowBlur: Number(overlay.shadowBlur ?? 18),
        shadowColor: overlay.shadowColor ? String(overlay.shadowColor) : undefined,
        shadowOffsetY: Number(overlay.shadowOffsetY ?? 8),
      },
      scale,
    );
    return;
  }

  if (overlay.type === "draw") {
    for (const stroke of (overlay.strokes ?? []) as DrawStroke[]) {
      drawStroke(ctx, stroke, scale);
    }
    return;
  }

  if (overlay.type === "brush") {
    const points = (overlay.points ?? []) as { x: number; y: number }[];
    if (points.length > 0) {
      ctx.beginPath();
      ctx.moveTo(points[0]!.x * scale, points[0]!.y * scale);
      for (let i = 1; i < points.length; i++) {
        ctx.lineTo(points[i]!.x * scale, points[i]!.y * scale);
      }
      ctx.strokeStyle = String(overlay.color ?? "#f97316");
      ctx.lineWidth = Math.max(1, Number(overlay.width ?? 4) * scale);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.stroke();
    }
    return;
  }

  if (
    overlay.type === "logo" ||
    overlay.type === "sticker" ||
    overlay.type === "image"
  ) {
    const url = String(overlay.url ?? "");
    if (url) {
      const image = await loadImage(url);
      if (overlay.type === "image" && overlay.shadow) {
        ctx.shadowColor = String(overlay.shadowColor ?? "rgba(0,0,0,0.45)");
        ctx.shadowBlur = Number(overlay.shadowBlur ?? 18) * scale;
        ctx.shadowOffsetY = Number(overlay.shadowOffsetY ?? 8) * scale;
      }
      const x = Number(overlay.x ?? 0) * scale;
      const y = Number(overlay.y ?? 0) * scale;
      const width = Number(overlay.width ?? 0) * scale;
      const height = Number(overlay.height ?? 0) * scale;
      ctx.drawImage(image, x, y, width, height);
      if (overlay.type === "image" && Number(overlay.borderWidth ?? 0) > 0) {
        ctx.shadowColor = "transparent";
        ctx.strokeStyle = String(overlay.borderColor ?? "#ffffff");
        ctx.lineWidth = Number(overlay.borderWidth ?? 0) * scale;
        ctx.strokeRect(x, y, width, height);
      }
    }
  }
}

async function resolveMaskImage(overlay: Record<string, unknown>) {
  const mask = overlay.mask as LayerMask | undefined;
  if (!hasActiveMask({ mask }) || !mask?.ref) return null;
  return ensureMaskImage(mask.ref);
}

function blendOf(value: unknown): GlobalCompositeOperation {
  const blend = String(value ?? "normal");
  return blend === "normal" ? "source-over" : (blend as GlobalCompositeOperation);
}

/**
 * Vẽ overlay: nhanh khi không có mask/style, còn lại render offscreen để áp
 * erase holes → layer mask → layer styles → opacity/blend/fillOpacity.
 */
async function drawOverlay(
  ctx: CanvasRenderingContext2D,
  overlay: Record<string, unknown>,
  scale = 1,
) {
  if (overlay.hidden || overlay.type === "adjust") return;
  const holes =
    (overlay.type === "shape" || overlay.type === "sticker") &&
    Array.isArray(overlay.eraseHoles)
      ? (overlay.eraseHoles as EraseHole[])
      : [];
  const maskActive = hasActiveMask({ mask: overlay.mask as LayerMask | undefined });
  const styleActive = hasActiveStyle(overlay.style as never);
  const fillOpacity = Math.max(0, Math.min(1, Number(overlay.fillOpacity ?? 1)));
  const blur = Math.max(0, Number(overlay.blur ?? 0));
  const opacity = Number(overlay.opacity ?? 1);

  if (!holes.length && !maskActive && !styleActive) {
    ctx.save();
    ctx.globalAlpha = opacity * fillOpacity;
    ctx.globalCompositeOperation = blendOf(overlay.blendMode);
    if (blur > 0) ctx.filter = `blur(${blur * scale}px)`;
    orient(ctx, overlay, scale);
    await drawOverlayContent(ctx, overlay, scale);
    ctx.restore();
    return;
  }

  const box = boxOf(ctx, overlay, 1);
  const pad = Math.max(
    overlayExtraPad(overlay),
    holes.length > 0 ? 6 : 2,
  );
  const width = Math.max(1, Math.ceil(box.w + pad * 2));
  const height = Math.max(1, Math.ceil(box.h + pad * 2));
  const content = makeCanvas(width, height);
  const cctx = ctx2d(content);
  cctx.save();
  cctx.translate(-(box.x - pad), -(box.y - pad));
  if (blur > 0) cctx.filter = `blur(${blur}px)`;
  await drawOverlayContent(
    cctx,
    {
      ...overlay,
      eraseHoles: [],
      style: undefined,
      mask: undefined,
      fillOpacity: 1,
      opacity: 1,
      blendMode: "normal",
      rotation: 0,
      mirror: false,
      flipX: false,
      flipY: false,
    },
    1,
  );
  cctx.restore();

  if (holes.length > 0) {
    applyEraseHolesToCanvas(content, holes, box.w, box.h, pad);
  }
  if (maskActive) {
    const maskImage = await resolveMaskImage(overlay);
    if (maskImage) {
      const mw =
        maskImage instanceof HTMLCanvasElement
          ? maskImage.width
          : maskImage.naturalWidth || ctx.canvas.width;
      const mh =
        maskImage instanceof HTMLCanvasElement
          ? maskImage.height
          : maskImage.naturalHeight || ctx.canvas.height;
      applyMaskToContentCanvas(content, maskImage, box.x - pad, box.y - pad, mw, mh);
    }
  }
  const finalCanvas = applyLayerStyleToCanvas(
    content,
    overlay,
    { w: box.w, h: box.h },
    pad,
    fillOpacity,
  );

  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.globalCompositeOperation = blendOf(overlay.blendMode);
  orient(ctx, overlay, scale);
  ctx.drawImage(
    finalCanvas,
    (box.x - pad) * scale,
    (box.y - pad) * scale,
    finalCanvas.width * scale,
    finalCanvas.height * scale,
  );
  ctx.restore();
}

export interface LayerOverride {
  url: string;
  width?: number;
  height?: number;
}

async function paintLayer(
  ctx: CanvasRenderingContext2D,
  layer: Layer,
  scale: number,
  overrides: Map<string, LayerOverride> | undefined,
  includeBackground: boolean,
) {
  if (layer.type === "raster") {
    if (!includeBackground) return;
    const image = await rasterCanvas(layer.url, layer.maskUrl);
    const width = image instanceof HTMLCanvasElement ? image.width : image.naturalWidth;
    const height = image instanceof HTMLCanvasElement ? image.height : image.naturalHeight;
    ctx.drawImage(image, 0, 0, width * scale, height * scale);
    return;
  }

  const overlay = layer as unknown as Record<string, unknown>;
  let source = overlay;
  const override = overrides?.get(layer.id);
  if (override) {
    const image = await loadImage(override.url);
    const width = override.width ?? Number(overlay.width ?? image.naturalWidth);
    const height =
      override.height ??
      Math.max(1, Math.round((width * image.naturalHeight) / Math.max(1, image.naturalWidth)));
    source = { ...overlay, url: override.url, width, height };
  }
  await drawOverlay(ctx, source, scale);
}

async function paintOne(
  ctx: CanvasRenderingContext2D,
  layer: Layer,
  scale: number,
  overrides: Map<string, LayerOverride> | undefined,
  includeBackground: boolean,
) {
  if (layer.type === "adjust") {
    const overlay = layer as unknown as Record<string, unknown>;
    const kind = String(overlay.adjustment ?? "levels") as AdjustmentKind;
    const params = (overlay.params ?? {}) as AdjustmentParams;
    if (kind === "lut" && (!(params as { size?: number }).size || !(params as { data?: number[] }).data?.length)) {
      return;
    }
    const maskImage = await resolveMaskImage(overlay);
    applyAdjustmentToCanvas(ctx, kind, params, maskImage);
    return;
  }
  await paintLayer(ctx, layer, scale, overrides, includeBackground);
}

async function renderLayerWithClips(
  ctx: CanvasRenderingContext2D,
  layer: Layer,
  children: Layer[] | undefined,
  scale: number,
  overrides: Map<string, LayerOverride> | undefined,
  includeBackground: boolean,
) {
  await paintOne(ctx, layer, scale, overrides, includeBackground);
  if (!children || children.length === 0 || layer.type === "adjust") return;
  const visibleChildren = children.filter((child) => !child.hidden);
  if (visibleChildren.length === 0) return;
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  const baseCanvas = makeCanvas(width, height);
  const bctx = ctx2d(baseCanvas);
  await paintOne(bctx, layer, scale, overrides, false);
  for (const child of visibleChildren) {
    const childCanvas = makeCanvas(width, height);
    const cctx = ctx2d(childCanvas);
    await paintOne(cctx, child, scale, overrides, false);
    cctx.save();
    cctx.globalCompositeOperation = "destination-in";
    cctx.drawImage(baseCanvas, 0, 0);
    cctx.restore();
    ctx.drawImage(childCanvas, 0, 0);
  }
}

async function renderScope(
  ctx: CanvasRenderingContext2D,
  layers: Layer[],
  groups: LayerGroup[],
  scale: number,
  overrides: Map<string, LayerOverride> | undefined,
  includeBackground: boolean,
) {
  const groupById = new Map(groups.map((group) => [group.id, group]));
  const drawnGroups = new Set<string>();
  const items: Array<
    | { kind: "layer"; layer: Layer }
    | { kind: "group"; group: LayerGroup; children: Layer[] }
  > = [];

  for (const layer of layers) {
    const group = layer.groupId ? groupById.get(layer.groupId) : undefined;
    if (!group) {
      items.push({ kind: "layer", layer });
      continue;
    }
    if (drawnGroups.has(group.id)) continue;
    drawnGroups.add(group.id);
    items.push({
      kind: "group",
      group,
      children: layers.filter((child) => child.groupId === group.id),
    });
  }

  const clipChildren = new Map<string, Layer[]>();
  for (const layer of layers) {
    const clippedTo = (layer as unknown as Record<string, unknown>).clippedTo;
    if (typeof clippedTo === "string" && clippedTo) {
      const list = clipChildren.get(clippedTo) ?? [];
      list.push(layer);
      clipChildren.set(clippedTo, list);
    }
  }

  for (const item of items) {
    if (item.kind === "layer") {
      const clippedTo = (item.layer as unknown as Record<string, unknown>).clippedTo;
      if (item.layer.hidden || (typeof clippedTo === "string" && clippedTo)) continue;
      await renderLayerWithClips(
        ctx,
        item.layer,
        clipChildren.get(item.layer.id),
        scale,
        overrides,
        includeBackground,
      );
      continue;
    }

    const { group, children } = item;
    if (group.hidden) continue;
    const offscreen = makeCanvas(ctx.canvas.width, ctx.canvas.height);
    const octx = ctx2d(offscreen);
    await renderScope(octx, children, [], scale, overrides, includeBackground);
    ctx.save();
    ctx.globalAlpha = group.opacity ?? 1;
    ctx.globalCompositeOperation = blendOf(group.blendMode);
    ctx.drawImage(offscreen, 0, 0);
    ctx.restore();
  }
}

export async function renderLayers(
  ctx: CanvasRenderingContext2D,
  layers: Layer[],
  groups: LayerGroup[],
  scale = 1,
  includeBackground = true,
  overrides?: Map<string, LayerOverride>,
) {
  await renderScope(ctx, layers, groups, scale, overrides, includeBackground);
}

/** Xuất riêng Background đã áp mask thành file (giữ định dạng gốc khi có thể). */
export async function backgroundFile(doc: {
  layers: Layer[];
  file: File;
}): Promise<File> {
  const background = doc.layers.find(isBackground);
  if (!background) return doc.file;
  if (!background.maskUrl) return background.file;

  const image = await loadImage(background.url);
  const canvas = makeCanvas(image.naturalWidth, image.naturalHeight);
  const ctx = ctx2d(canvas);
  ctx.drawImage(await rasterCanvas(background.url, background.maskUrl), 0, 0);
  const blob = await toBlob(canvas, "image/png");
  const base = doc.file.name.replace(/\.[^.]+$/, "");
  return new File([blob], `${base}-masked.png`, { type: "image/png" });
}

async function prepareLayerFonts(layers: Layer[]) {
  await document.fonts.load(`700 24px ${FONT}`).catch(() => undefined);
  await ensureCustomFontsLoaded().catch(() => undefined);
  const ids = new Set<string>();
  for (const layer of layers) {
    const value = layer as unknown as Record<string, unknown>;
    if (value.type === "text" && typeof value.fontId === "string" && value.fontId) {
      ids.add(value.fontId);
    }
  }
  await Promise.all([...ids].map((id) => ensureFontLoaded(id)));
}

export async function flattenDocument(doc: {
  layers: Layer[];
  groups: LayerGroup[];
  file: File;
}): Promise<File> {
  await prepareLayerFonts(doc.layers);
  const background = doc.layers.find(isBackground);
  if (!background) throw new Error(wt("builtin.renderLayers.backgroundNotFound"));
  const image = await loadImage(background.url);
  const canvas = makeCanvas(image.naturalWidth, image.naturalHeight);
  const ctx = ctx2d(canvas);
  await renderLayers(ctx, doc.layers, doc.groups, 1);
  const blob = await toBlob(canvas, "image/png");
  const base = doc.file.name.replace(/\.[^.]+$/, "");
  return new File([blob], `${base}-composite.png`, { type: "image/png" });
}

/** Flatten document với một layer ảnh được thay bằng file mới (preview theo layer). */
export async function flattenDocumentWithLayer(
  doc: {
    layers: Layer[];
    groups: LayerGroup[];
    file: File;
  },
  layerId: string,
  file: File,
): Promise<File> {
  await prepareLayerFonts(doc.layers);
  const background = doc.layers.find(isBackground);
  if (!background) throw new Error(wt("builtin.renderLayers.backgroundNotFound"));
  const image = await loadImage(background.url);
  const canvas = makeCanvas(image.naturalWidth, image.naturalHeight);
  const ctx = ctx2d(canvas);
  const url = URL.createObjectURL(file);
  try {
    await renderLayers(ctx, doc.layers, doc.groups, 1, true, new Map([[layerId, { url }]]));
  } finally {
    URL.revokeObjectURL(url);
  }
  const blob = await toBlob(canvas, "image/png");
  const base = doc.file.name.replace(/\.[^.]+$/, "");
  return new File([blob], `${base}-layer-preview.png`, { type: "image/png" });
}


/** Render toàn bộ layer + background của một trang ra canvas (dùng export/preview). */
export async function renderPageCanvas(
  page: { layers: Layer[]; groups: LayerGroup[]; file?: File },
  scale = 1,
): Promise<HTMLCanvasElement> {
  await prepareLayerFonts(page.layers);
  const background = page.layers.find(isBackground);
  if (!background) throw new Error(wt("builtin.renderLayers.backgroundNotFound"));
  const image = await loadImage(background.url);
  const canvas = makeCanvas(
    Math.max(1, Math.round(image.naturalWidth * scale)),
    Math.max(1, Math.round(image.naturalHeight * scale)),
  );
  const ctx = ctx2d(canvas);
  await renderLayers(ctx, page.layers, page.groups, scale);
  return canvas;
}

/** Flatten một trang thành PNG (không đụng document gốc). */
export async function flattenPage(
  page: { layers: Layer[]; groups: LayerGroup[]; file?: File; name?: string },
  baseName = "page",
): Promise<File> {
  const canvas = await renderPageCanvas(page, 1);
  const blob = await toBlob(canvas, "image/png");
  const safe = baseName.replace(/.[^.]+$/, "").replace(/[\/:*?"<>|]+/g, "-").slice(0, 60) || "page";
  return new File([blob], `${safe}.png`, { type: "image/png" });
}
