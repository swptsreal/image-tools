/** Dựng context cho Gemini: mô tả document + thumbnail + ảnh target. */

import { fileFromUrl, fileToDataUrl } from "../lib/data-url";
import { loadImage } from "../lib/image-cache";
import { ctx2d, drawCover, loadBitmap, makeCanvas, toBlob } from "../lib/canvas";
import {
  isBackground,
  isImageLayer,
  layerBounds,
  overlayName,
  type Layer,
} from "../lib/layers";
import { backgroundFile, flattenDocument } from "../lib/render-layers";
import type { PendingFile } from "../files";
import type { DocSummary, LayerSummary } from "./types";

const THUMB_MAX = 1536;

export async function docSize(doc: PendingFile): Promise<{ width: number; height: number }> {
  const background = doc.layers.find(isBackground);
  const image = await loadImage(background?.url ?? doc.url);
  return { width: image.naturalWidth, height: image.naturalHeight };
}

function summarizeLayer(layer: Layer): LayerSummary {
  if (isBackground(layer)) {
    return {
      id: layer.id,
      type: "raster",
      name: "Background",
      hidden: layer.hidden,
      locked: layer.locked,
      groupId: null,
    };
  }
  const bounds = layerBounds(layer);
  const value = layer as Record<string, unknown>;
  return {
    id: layer.id,
    type: layer.type,
    name: overlayName(layer),
    hidden: layer.hidden,
    locked: layer.locked,
    groupId: typeof layer.groupId === "string" ? layer.groupId : null,
    x: Math.round(bounds.x),
    y: Math.round(bounds.y),
    width: Math.round(bounds.w),
    height: Math.round(bounds.h),
    rotation: Number(value.rotation ?? 0),
    opacity: Number(value.opacity ?? 1),
    ...(layer.type === "text" ? { text: String(value.text ?? "") } : {}),
    ...(layer.type === "shape" ? { shape: String(value.shape ?? "") } : {}),
  };
}

async function makeThumbnail(doc: PendingFile): Promise<string> {
  const flat = await flattenDocument(doc);
  const url = await fileToDataUrl(flat);
  const image = await loadImage(url);
  const scale = Math.min(1, THUMB_MAX / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = makeCanvas(image.naturalWidth * scale, image.naturalHeight * scale);
  const context = ctx2d(canvas);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.82);
}

export async function summarizeDoc(doc: PendingFile): Promise<{
  summary: DocSummary;
  thumbnail: string;
}> {
  const { width, height } = await docSize(doc);
  const placeholders: string[] = [];
  for (const layer of doc.layers) {
    if (layer.type !== "text") continue;
    const text = String((layer as unknown as Record<string, unknown>).text ?? "");
    for (const match of text.matchAll(/(\\?)\{\{\s*([^}]+?)\s*\}\}/g)) {
      if (match[1] === "\\") continue;
      const key = match[2]!.trim();
      if (key && !placeholders.includes(key)) placeholders.push(key);
    }
  }
  const summary: DocSummary = {
    width,
    height,
    activeLayerId: doc.activeLayerId,
    layers: doc.layers.map(summarizeLayer),
    groups: doc.groups.map((group) => ({
      id: group.id,
      name: group.name,
      hidden: group.hidden,
      locked: group.locked,
    })),
    title: doc.title,
    activePageId: doc.activePageId,
    pages: doc.pages.map((page) => ({
      id: page.id,
      name: page.name,
      width: page.width,
      height: page.height,
      active: page.id === doc.activePageId,
    })),
    placeholders,
  };
  const thumbnail = await makeThumbnail(doc);
  return { summary, thumbnail };
}

export type TargetKind =
  | { kind: "background"; layerId: string }
  | { kind: "image-layer"; layerId: string }
  | { kind: "composite"; layerId?: undefined };

export function targetKind(doc: PendingFile): TargetKind {
  const background = doc.layers.find(isBackground);
  const selected = doc.layers.find((layer) => layer.id === doc.activeLayerId);
  if (background && selected?.id === background.id) {
    return { kind: "background", layerId: background.id };
  }
  if (selected && isImageLayer(selected)) {
    return { kind: "image-layer", layerId: selected.id };
  }
  return { kind: "composite" };
}

/** Ảnh gửi cho model theo target hiện tại. */
export async function targetImageFile(doc: PendingFile): Promise<File> {
  const target = targetKind(doc);
  if (target.kind === "background") return backgroundFile(doc);
  if (target.kind === "image-layer") {
    const layer = doc.layers.find((item) => item.id === target.layerId);
    if (layer && isImageLayer(layer)) return fileFromUrl(layer.url, layer.name);
  }
  return flattenDocument(doc);
}

/** Vẽ ảnh kết quả vừa khung target (cover, căn giữa) để không lệch bố cục. */
export async function fitImageFile(file: File, width: number, height: number): Promise<File> {
  const bitmap = await loadBitmap(file);
  const canvas = makeCanvas(width, height);
  const context = ctx2d(canvas);
  drawCover(context, bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const type = file.type === "image/jpeg" ? "image/jpeg" : "image/png";
  const blob = await toBlob(canvas, type, type === "image/jpeg" ? 0.92 : undefined);
  const base = file.name.replace(/\.[^.]+$/, "");
  return new File([blob], `${base}-fit.${type === "image/jpeg" ? "jpg" : "png"}`, {
    type,
    lastModified: Date.now(),
  });
}

export async function fileToPngDataUrl(file: File): Promise<string> {
  return fileToDataUrl(file);
}
