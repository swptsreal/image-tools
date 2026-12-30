/**
 * Clipboard dùng chung cho vùng chọn & layer xuyên suốt editor (LayerDock + ComposePanel).
 * Đồng bộ thêm bản PNG lên clipboard hệ thống (navigator.clipboard) khi trình duyệt cho phép.
 */
import { useSyncExternalStore } from "react";
import type { PendingFile } from "../files";
import { ctx2d, makeCanvas, toBlob } from "./canvas";
import { fileToDataUrl } from "./data-url";
import { loadImage } from "./image-cache";
import {
  isBackground,
  layerBounds,
  type ImageLayer,
  type Layer,
  type LayerGroup,
  type OverlayLayer,
} from "./layers";
import { backgroundFile, renderLayers } from "./render-layers";
import { translateStrokes, type DrawStroke } from "./strokes";
import { wt } from "../i18n/locale";

export interface CopiedGroupMeta {
  name: string;
  hidden: boolean;
  locked: boolean;
  collapsed: boolean;
  opacity?: number;
  blendMode?: string;
}

export interface LayerClipboardEntry {
  kind: "selection" | "layers";
  /** Bản sao sâu các overlay layer (khi dán sẽ sinh id mới). */
  layers: OverlayLayer[];
  /** Metadata nhóm nếu sao chép cả nhóm. */
  group?: CopiedGroupMeta | null;
  /** Key của document nguồn để quyết định lệch toạ độ khi dán trong cùng ảnh hay khác ảnh. */
  sourceDocKey: string | null;
  /** Dấu vân tay của blob PNG đã ghi lên clipboard hệ thống (để phân biệt với ảnh ngoài). */
  osBlobFingerprint?: string | null;
  copiedAt: number;
}

let currentEntry: LayerClipboardEntry | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function getLayerClipboard(): LayerClipboardEntry | null {
  return currentEntry;
}

export function setLayerClipboard(entry: LayerClipboardEntry | null): void {
  currentEntry = entry;
  emit();
}

export function subscribeLayerClipboard(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useLayerClipboard(): LayerClipboardEntry | null {
  return useSyncExternalStore(
    subscribeLayerClipboard,
    getLayerClipboard,
    getLayerClipboard,
  );
}

/**
 * Dấu vân tay theo kích thước + mẫu pixel (16×16 lượng tử hoá) của ảnh Blob.
 * Bền vững với việc Chromium/OS re-encode lại PNG bytes khi ghi/đọc navigator.clipboard.
 */
export async function blobFingerprint(blob: Blob): Promise<string> {
  try {
    if (typeof createImageBitmap === "function") {
      const bmp = await createImageBitmap(blob);
      try {
        const w = bmp.width;
        const h = bmp.height;
        const sample = makeCanvas(16, 16);
        const ctx = ctx2d(sample);
        ctx.clearRect(0, 0, 16, 16);
        ctx.drawImage(bmp, 0, 0, 16, 16);
        const data = ctx.getImageData(0, 0, 16, 16).data;
        let hash1 = 2166136261 >>> 0;
        let hash2 = 2166136261 >>> 0;
        for (let i = 0; i < data.length; i++) {
          // Lượng tử hoá 4-bit để chịu sai số ±1 khi trình duyệt premultiply alpha lúc re-encode PNG.
          const q = (data[i]! + 8) >> 4;
          hash1 = Math.imul(hash1 ^ q, 16777619) >>> 0;
          hash2 = Math.imul(hash2 ^ ((q << 4) | (i & 15)), 2246822519) >>> 0;
        }
        return `px:${w}x${h}:${hash1.toString(16)}:${hash2.toString(16)}`;
      } finally {
        bmp.close();
      }
    }
  } catch {
    /* fallback sang hash bytes bên dưới */
  }
  const headSize = Math.min(64, blob.size);
  const tailStart = Math.max(0, blob.size - 64);
  const [headBuf, tailBuf] = await Promise.all([
    blob.slice(0, headSize).arrayBuffer(),
    blob.slice(tailStart, blob.size).arrayBuffer(),
  ]);
  const toHex = (buf: ArrayBuffer) =>
    Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
  return `raw:${blob.size}:${blob.type}:${toHex(headBuf)}:${toHex(tailBuf)}`;
}

/** Ghi PNG lên clipboard hệ thống (bỏ qua êm nếu trình duyệt không hỗ trợ / từ chối quyền). */
export async function writePngToOsClipboard(
  blob: Blob,
): Promise<{ written: boolean; fingerprint: string }> {
  const fingerprint = await blobFingerprint(blob);
  try {
    if (
      typeof navigator !== "undefined" &&
      navigator.clipboard &&
      typeof navigator.clipboard.write === "function" &&
      typeof ClipboardItem !== "undefined"
    ) {
      await navigator.clipboard.write([
        new ClipboardItem({ [blob.type || "image/png"]: blob }),
      ]);
      return { written: true, fingerprint };
    }
  } catch {
    /* clipboard hệ thống không khả dụng hoặc bị chặn */
  }
  return { written: false, fingerprint };
}

export type OsClipboardReadResult =
  | { status: "image"; blob: Blob; type: string; fingerprint: string }
  | { status: "empty" }
  | { status: "denied" };

/** Đọc ảnh từ clipboard hệ thống (nếu có). */
export async function readImageFromOsClipboard(): Promise<OsClipboardReadResult> {
  try {
    if (
      typeof navigator === "undefined" ||
      !navigator.clipboard ||
      typeof navigator.clipboard.read !== "function"
    ) {
      return { status: "denied" };
    }
    const items = await navigator.clipboard.read();
    for (const item of items) {
      const type = item.types.find((value) => value.startsWith("image/"));
      if (!type) continue;
      const blob = await item.getType(type);
      const fingerprint = await blobFingerprint(blob);
      return { status: "image", blob, type, fingerprint };
    }
    return { status: "empty" };
  } catch {
    return { status: "denied" };
  }
}

/** Kiểm tra quyền clipboard-read đã được cấp sẵn chưa (không bật popup xin quyền). */
export async function hasClipboardReadPermission(): Promise<boolean> {
  try {
    if (typeof navigator === "undefined" || !navigator.permissions?.query) {
      return false;
    }
    const status = await navigator.permissions.query({
      name: "clipboard-read" as PermissionName,
    });
    return status.state === "granted";
  } catch {
    return false;
  }
}

export function deepCloneOverlay(layer: OverlayLayer): OverlayLayer {
  return JSON.parse(JSON.stringify(layer)) as OverlayLayer;
}

/** Chuyển Background layer (kể cả mask xoá nền nếu có) thành ImageLayer độc lập để dán sang ảnh khác. */
export async function backgroundToImageLayer(doc: PendingFile): Promise<ImageLayer> {
  const file = await backgroundFile(doc);
  const url = await fileToDataUrl(file);
  const img = await loadImage(url);
  return {
    id: crypto.randomUUID(),
    type: "image",
    name: doc.file.name || "Background",
    url,
    x: 0,
    y: 0,
    width: img.naturalWidth,
    height: img.naturalHeight,
    opacity: 1,
    hidden: false,
    locked: false,
    groupId: null,
  };
}

/** Render các layer thành PNG Blob (cùng kích thước document) để ghi lên clipboard hệ thống. */
async function renderLayersToPngBlob(
  doc: PendingFile,
  targetLayers: Layer[],
  groups: LayerGroup[],
): Promise<Blob | null> {
  if (targetLayers.length === 0) return null;
  try {
    const background = doc.layers.find(isBackground);
    const base = background
      ? await loadImage(background.url)
      : { naturalWidth: 1200, naturalHeight: 1200 };
    const canvas = makeCanvas(base.naturalWidth, base.naturalHeight);
    const ctx = ctx2d(canvas);
    // Tạm bỏ hidden để layer đang ẩn vẫn có hình PNG khi dán ra ứng dụng ngoài.
    const visibleCopies = targetLayers.map((layer) => ({ ...layer, hidden: false }));
    const visibleGroups = groups.map((group) => ({ ...group, hidden: false }));
    await renderLayers(ctx, visibleCopies, visibleGroups, 1, true);
    return await toBlob(canvas, "image/png");
  } catch {
    return null;
  }
}

/** Sao chép 1 hoặc nhiều layer (kể cả Background) hoặc 1 nhóm vào clipboard chung + clipboard hệ thống. */
export async function copyLayersToClipboard(
  doc: PendingFile,
  targetLayers: Layer[],
  group?: LayerGroup | null,
): Promise<{ count: number; osWritten: boolean }> {
  const prepared: OverlayLayer[] = [];
  for (const layer of targetLayers) {
    if (isBackground(layer)) {
      if (layer.removed) continue;
      prepared.push(await backgroundToImageLayer(doc));
    } else {
      prepared.push(deepCloneOverlay(layer));
    }
  }
  if (prepared.length === 0) return { count: 0, osWritten: false };

  const groupMeta: CopiedGroupMeta | null = group
    ? {
        name: group.name,
        hidden: group.hidden,
        locked: group.locked,
        collapsed: group.collapsed,
        opacity: group.opacity,
        blendMode: group.blendMode,
      }
    : null;

  const entry: LayerClipboardEntry = {
    kind: "layers",
    layers: prepared,
    group: groupMeta,
    sourceDocKey: doc.key,
    osBlobFingerprint: null,
    copiedAt: Date.now(),
  };
  // Lưu ngay vào clipboard nội bộ để thao tác dán hoạt động tức thì.
  setLayerClipboard(entry);

  let osWritten = false;
  const pngBlob = await renderLayersToPngBlob(doc, targetLayers, doc.groups);
  if (pngBlob) {
    const res = await writePngToOsClipboard(pngBlob);
    osWritten = res.written;
    if (currentEntry === entry) {
      setLayerClipboard({ ...entry, osBlobFingerprint: res.fingerprint });
    }
  }

  return { count: prepared.length, osWritten };
}

/** Sao chép vùng chọn (đã cắt sẵn ra PNG) vào clipboard chung + clipboard hệ thống. */
export async function copySelectionToClipboard(params: {
  sourceDocKey: string | null;
  url: string;
  blob: Blob;
  x: number;
  y: number;
  w: number;
  h: number;
}): Promise<{ osWritten: boolean }> {
  const overlay: ImageLayer = {
    id: crypto.randomUUID(),
    type: "image",
    name: wt("builtin.layerClipboard.selectionName"),
    url: params.url,
    x: params.x,
    y: params.y,
    width: params.w,
    height: params.h,
    opacity: 1,
    hidden: false,
    locked: false,
    groupId: null,
  };
  const entry: LayerClipboardEntry = {
    kind: "selection",
    layers: [overlay],
    group: null,
    sourceDocKey: params.sourceDocKey,
    osBlobFingerprint: null,
    copiedAt: Date.now(),
  };
  setLayerClipboard(entry);

  const res = await writePngToOsClipboard(params.blob);
  if (currentEntry === entry) {
    setLayerClipboard({ ...entry, osBlobFingerprint: res.fingerprint });
  }
  return { osWritten: res.written };
}

function shiftOverlay(layer: OverlayLayer, dx: number, dy: number): OverlayLayer {
  if (dx === 0 && dy === 0) return layer;
  const next: OverlayLayer = { ...layer };
  if (typeof next.x === "number") next.x = Math.round(next.x + dx);
  if (typeof next.y === "number") next.y = Math.round(next.y + dy);
  if (next.type === "brush" && Array.isArray(next.points)) {
    next.points = (next.points as { x: number; y: number }[]).map((p) => ({
      x: p.x + dx,
      y: p.y + dy,
    }));
  }
  if (next.type === "draw" && Array.isArray(next.strokes)) {
    next.strokes = translateStrokes(next.strokes as DrawStroke[], dx, dy);
  }
  return next;
}

/** Đọc kích thước tự nhiên của document đích. */
export async function documentDimensions(
  doc: PendingFile,
): Promise<{ w: number; h: number } | null> {
  const bg = doc.layers.find(isBackground);
  const url = bg?.url ?? doc.url;
  if (!url) return null;
  try {
    const img = await loadImage(url);
    return { w: img.naturalWidth, h: img.naturalHeight };
  } catch {
    return null;
  }
}

/**
 * Tạo bản sao layer mới (ID mới, remap clippedTo/groupId, căn vị trí hợp lý)
 * để dán vào document đích.
 */
export function instantiateClipboardEntry(
  entry: LayerClipboardEntry,
  targetDocKey: string,
  targetSize: { w: number; h: number } | null,
  options: { targetGroupId?: string | null } = {},
): { layers: OverlayLayer[]; group: LayerGroup | null } {
  const sameDoc = entry.sourceDocKey !== null && entry.sourceDocKey === targetDocKey;
  const newGroup: LayerGroup | null = entry.group
    ? {
        id: crypto.randomUUID(),
        name: entry.group.name,
        hidden: entry.group.hidden,
        locked: entry.group.locked,
        collapsed: entry.group.collapsed,
        opacity: entry.group.opacity,
        blendMode: entry.group.blendMode,
      }
    : null;

  const idMap = new Map<string, string>();
  for (const layer of entry.layers) {
    idMap.set(layer.id, crypto.randomUUID());
  }

  let cloned = entry.layers.map((raw) => {
    const copy = deepCloneOverlay(raw);
    copy.id = idMap.get(raw.id) ?? crypto.randomUUID();
    copy.groupId = newGroup ? newGroup.id : (options.targetGroupId ?? null);
    if (copy.clippedTo) {
      copy.clippedTo = idMap.get(copy.clippedTo) ?? null;
    }
    return copy;
  });

  if (sameDoc && entry.kind === "layers") {
    cloned = cloned.map((layer) => shiftOverlay(layer, 12, 12));
  } else if (!sameDoc && targetSize && targetSize.w > 0 && targetSize.h > 0) {
    // Khi dán sang ảnh khác: nếu cụm layer nằm hoàn toàn ngoài khung đích thì căn giữa vào khung đích.
    const boxes = cloned
      .filter((layer) => layer.type !== "adjust")
      .map((layer) => layerBounds(layer))
      .filter((b) => b.w > 0 || b.h > 0);
    if (boxes.length > 0) {
      const minX = Math.min(...boxes.map((b) => b.x));
      const minY = Math.min(...boxes.map((b) => b.y));
      const maxX = Math.max(...boxes.map((b) => b.x + b.w));
      const maxY = Math.max(...boxes.map((b) => b.y + b.h));
      const outOfView =
        maxX <= 0 || minX >= targetSize.w || maxY <= 0 || minY >= targetSize.h;
      if (outOfView) {
        const bw = maxX - minX;
        const bh = maxY - minY;
        const dx = Math.round((targetSize.w - bw) / 2 - minX);
        const dy = Math.round((targetSize.h - bh) / 2 - minY);
        cloned = cloned.map((layer) => shiftOverlay(layer, dx, dy));
      }
    }
  }

  return { layers: cloned, group: newGroup };
}
