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

  if (overlay.type === "logo" || overlay.type === "sticker") {
    const url = String(overlay.url ?? "");
    if (url) {
      const image = await loadImage(url);
      ctx.drawImage(
        image,
        Number(overlay.x ?? 0),
        Number(overlay.y ?? 0),
        Number(overlay.width ?? 0) * scale,
        Number(overlay.height ?? 0) * scale,
      );
    }
  }

  ctx.restore();
}

export async function renderLayers(
  ctx: CanvasRenderingContext2D,
  layers: Layer[],
  groups: LayerGroup[],
  scale = 1,
  includeBackground = true,
) {
  const hiddenGroups = new Set(
    groups.filter((group) => group.hidden).map((group) => group.id),
  );

  for (const layer of layers) {
    if (layer.hidden) continue;
    if (layer.groupId && hiddenGroups.has(layer.groupId)) continue;

    if (layer.type === "raster") {
      if (!includeBackground) continue;
      const image = await rasterCanvas(layer.url, layer.maskUrl);
      const width = image instanceof HTMLCanvasElement ? image.width : image.naturalWidth;
      const height = image instanceof HTMLCanvasElement ? image.height : image.naturalHeight;
      ctx.drawImage(image, 0, 0, width * scale, height * scale);
      continue;
    }

    await drawOverlay(ctx, layer as unknown as Record<string, unknown>, scale);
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
