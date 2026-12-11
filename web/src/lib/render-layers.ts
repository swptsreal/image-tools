import { ctx2d, makeCanvas, toBlob } from "./canvas";
import { loadImage } from "./image-cache";
import { isBackground, type Layer, type LayerGroup } from "./layers";

const LINE = 1.24;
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


function fontOf(text: Record<string, unknown>, scale: number): string {
  return `${text.italic ? "italic " : ""}${text.bold ? "700" : "400"} ${
    Number(text.fontSize ?? 32) * scale
  }px ${FONT}`;
}

function textBox(
  ctx: CanvasRenderingContext2D,
  text: Record<string, unknown>,
  scale: number,
) {
  ctx.font = fontOf(text, scale);
  const lines = String(text.text ?? "").split("\n");
  let width = 0;
  for (const line of lines) {
    width = Math.max(width, ctx.measureText(line || " ").width);
  }
  const height =
    Math.max(1, lines.length) * Number(text.fontSize ?? 32) * scale * LINE;
  return { width, height, lines };
}

function boxOf(
  ctx: CanvasRenderingContext2D,
  overlay: Record<string, unknown>,
  scale: number,
) {
  if (overlay.type === "text") {
    const box = textBox(ctx, overlay, scale);
    return { x: Number(overlay.x ?? 0), y: Number(overlay.y ?? 0), w: box.width, h: box.height };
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
    return { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 };
  }
  return {
    x: Number(overlay.x ?? 0),
    y: Number(overlay.y ?? 0),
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

async function drawOverlay(
  ctx: CanvasRenderingContext2D,
  overlay: Record<string, unknown>,
  scale = 1,
) {
  if (overlay.hidden) return;
  ctx.save();
  ctx.globalAlpha = Number(overlay.opacity ?? 1);
  const blend = String(overlay.blendMode ?? "normal");
  ctx.globalCompositeOperation =
    blend === "normal" ? "source-over" : (blend as GlobalCompositeOperation);
  orient(ctx, overlay, scale);

  if (overlay.type === "text") {
    const box = textBox(ctx, overlay, scale);
    const x = Number(overlay.x ?? 0);
    const y = Number(overlay.y ?? 0);
    const fontSize = Number(overlay.fontSize ?? 32) * scale;
    if (overlay.background) {
      ctx.fillStyle = String(overlay.background);
      const pad = fontSize * 0.18;
      ctx.fillRect(x - pad, y - pad, box.width + pad * 2, box.height + pad * 2);
    }
    ctx.font = fontOf(overlay, scale);
    ctx.textBaseline = "top";
    ctx.fillStyle = String(overlay.color ?? "#FFFFFF");
    if (overlay.shadow) {
      ctx.shadowColor = "rgba(0,0,0,0.55)";
      ctx.shadowBlur = fontSize * 0.16;
      ctx.shadowOffsetY = fontSize * 0.05;
    }
    box.lines.forEach((line, index) => {
      if (overlay.outline) {
        ctx.strokeStyle = String(overlay.outline);
        ctx.lineWidth = Math.max(1, Number(overlay.outlineWidth ?? 2) * scale);
        ctx.lineJoin = "round";
        ctx.strokeText(line, x, y + index * fontSize * LINE);
      }
      ctx.fillText(line, x, y + index * fontSize * LINE);
    });
    ctx.restore();
    return;
  }

  if (overlay.type === "shape") {
    const x = Number(overlay.x ?? 0);
    const y = Number(overlay.y ?? 0);
    const w = Number(overlay.width ?? 0) * scale;
    const h = Number(overlay.height ?? 0) * scale;
    const radius = Math.min(Number(overlay.radius ?? 0) * scale, w / 2, h / 2);
    if (overlay.shadow) {
      ctx.shadowColor = String(overlay.shadowColor ?? "rgba(0,0,0,0.45)");
      ctx.shadowBlur = Number(overlay.shadowBlur ?? 18) * scale;
      ctx.shadowOffsetY = Number(overlay.shadowOffsetY ?? 8) * scale;
    }
    ctx.beginPath();
    if (overlay.shape === "rect") {
      if (radius > 0) ctx.roundRect(x, y, w, h, radius);
      else ctx.rect(x, y, w, h);
    } else if (overlay.shape === "ellipse") {
      ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    } else {
      ctx.moveTo(x, y);
      ctx.lineTo(x + w, y + h);
    }
    if (overlay.fill && overlay.shape !== "line" && overlay.shape !== "arrow") {
      ctx.fillStyle = String(overlay.fill);
      ctx.fill();
    }
    if (overlay.stroke) {
      ctx.strokeStyle = String(overlay.stroke);
      ctx.lineWidth = Math.max(1, Number(overlay.strokeWidth ?? 2) * scale);
      ctx.stroke();
    }
    if (overlay.shape === "arrow") {
      const angle = Math.atan2(h, w);
      const head = Math.max(10, Number(overlay.strokeWidth ?? 2) * scale * 4);
      ctx.beginPath();
      ctx.moveTo(x + w, y + h);
      ctx.lineTo(
        x + w - head * Math.cos(angle - Math.PI / 7),
        y + h - head * Math.sin(angle - Math.PI / 7),
      );
      ctx.lineTo(
        x + w - head * Math.cos(angle + Math.PI / 7),
        y + h - head * Math.sin(angle + Math.PI / 7),
      );
      ctx.closePath();
      ctx.fillStyle = String(overlay.stroke ?? "#ffffff");
      ctx.fill();
    }
    ctx.restore();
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
    ctx.restore();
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
      const x = Number(overlay.x ?? 0);
      const y = Number(overlay.y ?? 0);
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

export async function renderLayers(
  ctx: CanvasRenderingContext2D,
  layers: Layer[],
  groups: LayerGroup[],
  scale = 1,
  includeBackground = true,
  overrides?: Map<string, LayerOverride>,
) {
  const groupById = new Map(groups.map((group) => [group.id, group]));
  const drawnGroups = new Set<string>();
  const items: Array<
    { kind: "layer"; layer: Layer } | { kind: "group"; group: LayerGroup; children: Layer[] }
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

  for (const item of items) {
    if (item.kind === "layer") {
      if (item.layer.hidden) continue;
      await paintLayer(ctx, item.layer, scale, overrides, includeBackground);
      continue;
    }

    const { group, children } = item;
    if (group.hidden) continue;
    const offscreen = makeCanvas(ctx.canvas.width, ctx.canvas.height);
    const octx = ctx2d(offscreen);
    for (const child of children) {
      if (child.hidden) continue;
      await paintLayer(octx, child, scale, overrides, includeBackground);
    }
    ctx.save();
    ctx.globalAlpha = group.opacity ?? 1;
    const blend = String(group.blendMode ?? "normal");
    ctx.globalCompositeOperation =
      blend === "normal" ? "source-over" : (blend as GlobalCompositeOperation);
    ctx.drawImage(offscreen, 0, 0);
    ctx.restore();
  }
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

export async function flattenDocument(doc: {
  layers: Layer[];
  groups: LayerGroup[];
  file: File;
}): Promise<File> {
  await document.fonts.load(`700 24px ${FONT}`).catch(() => undefined);
  const background = doc.layers.find(isBackground);
  if (!background) throw new Error("Không tìm thấy Background.");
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
  await document.fonts.load(`700 24px ${FONT}`).catch(() => undefined);
  const background = doc.layers.find(isBackground);
  if (!background) throw new Error("Không tìm thấy Background.");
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
