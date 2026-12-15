/**
 * Content-addressed Blob Store (SHA-256) trên IndexedDB để dedupe ảnh
 * giữa document hiện tại, các layer ảnh/logo/mask và toàn bộ history snapshot.
 */

import {
  allBlobKeys,
  allFiles,
  deleteBlobs,
  getBlob,
  hasBlob,
  putBlob,
  type StoredFile,
} from "./idb";

export const BLOB_REF_PREFIX = "blob-ref://";

const blobHashCache = new WeakMap<Blob, Promise<string>>();
const storedHashes = new Set<string>();
const hashToBlob = new Map<string, Blob>();
const hashToUrl = new Map<string, string>();
const urlToHash = new Map<string, { hash: string; size: number }>();

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i]!.toString(16).padStart(2, "0");
  }
  return out;
}

/** Fallback băm nhanh khi không có crypto.subtle (ví dụ môi trường non-secure). */
function fallbackHash(bytes: Uint8Array): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i]!;
    h1 ^= b;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= b + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `fnv-${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0)
    .toString(16)
    .padStart(8, "0")}-${bytes.length}`;
}

export function hashBlob(blob: Blob): Promise<string> {
  const cached = blobHashCache.get(blob);
  if (cached) return cached;
  const task = (async () => {
    const buffer = await blob.arrayBuffer();
    if (typeof crypto !== "undefined" && crypto.subtle) {
      const digest = await crypto.subtle.digest("SHA-256", buffer);
      return bytesToHex(new Uint8Array(digest));
    }
    return fallbackHash(new Uint8Array(buffer));
  })();
  blobHashCache.set(blob, task);
  return task;
}

/** Lưu blob 1 lần duy nhất theo hash; trả về hash và kích thước. */
export async function storeBlob(
  blob: Blob,
): Promise<{ hash: string; size: number; type: string }> {
  const hash = await hashBlob(blob);
  hashToBlob.set(hash, blob);
  if (!storedHashes.has(hash)) {
    const exists = await hasBlob(hash).catch(() => false);
    if (!exists) {
      await putBlob({
        hash,
        blob,
        size: blob.size,
        type: blob.type || "application/octet-stream",
        updatedAt: Date.now(),
      });
    }
    storedHashes.add(hash);
  }
  return { hash, size: blob.size, type: blob.type || "application/octet-stream" };
}

/** Đọc lại blob từ cache hoặc IndexedDB. */
export async function loadBlob(hash: string): Promise<Blob | null> {
  const cached = hashToBlob.get(hash);
  if (cached) return cached;
  const record = await getBlob(hash);
  if (!record?.blob) return null;
  storedHashes.add(hash);
  hashToBlob.set(hash, record.blob);
  return record.blob;
}

/** Trả về Object URL ổn định cho một blob-ref hash (tự cache). */
export async function resolveBlobUrl(hash: string): Promise<string | null> {
  const existing = hashToUrl.get(hash);
  if (existing) return existing;
  const blob = await loadBlob(hash);
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  hashToUrl.set(hash, url);
  urlToHash.set(url, { hash, size: blob.size });
  return url;
}

function dataUrlToBlob(url: string): Blob | null {
  const comma = url.indexOf(",");
  if (comma < 0) return null;
  const header = url.slice(5, comma);
  const payload = url.slice(comma + 1);
  const isBase64 = header.endsWith(";base64");
  const mime = (isBase64 ? header.slice(0, -7) : header) || "application/octet-stream";
  try {
    if (isBase64) {
      const bin = atob(payload);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new Blob([bytes], { type: mime });
    }
    return new Blob([decodeURIComponent(payload)], { type: mime });
  } catch {
    return null;
  }
}

async function externalizeUrl(
  url: string,
  refs: Map<string, number>,
): Promise<string> {
  if (!url) return url;
  if (url.startsWith(BLOB_REF_PREFIX)) {
    const hash = url.slice(BLOB_REF_PREFIX.length);
    const cached = hashToBlob.get(hash);
    if (!refs.has(hash)) refs.set(hash, cached?.size ?? 0);
    return url;
  }
  const known = urlToHash.get(url);
  if (known) {
    if (!storedHashes.has(known.hash)) {
      const cached = hashToBlob.get(known.hash);
      if (cached) await storeBlob(cached);
    }
    refs.set(known.hash, known.size);
    return `${BLOB_REF_PREFIX}${known.hash}`;
  }

  let blob: Blob | null = null;
  if (url.startsWith("data:")) {
    blob = dataUrlToBlob(url);
  } else if (url.startsWith("blob:")) {
    try {
      const res = await fetch(url);
      if (res.ok) blob = await res.blob();
    } catch {
      return url;
    }
  }
  if (!blob) return url;

  const stored = await storeBlob(blob);
  urlToHash.set(url, { hash: stored.hash, size: stored.size });
  refs.set(stored.hash, stored.size);
  return `${BLOB_REF_PREFIX}${stored.hash}`;
}

/**
 * Thay mọi data:/blob: URL trong layersJson (maskUrl, image/logo url) thành
 * `blob-ref://<hash>` và lưu blob vào store `blobs`.
 */
export async function externalizeLayersJson(
  layersJson: string,
): Promise<{ json: string; refs: Map<string, number> }> {
  const refs = new Map<string, number>();
  if (!layersJson) return { json: layersJson, refs };
  let parsed: unknown;
  try {
    parsed = JSON.parse(layersJson);
  } catch {
    return { json: layersJson, refs };
  }
  if (!Array.isArray(parsed)) return { json: layersJson, refs };

  let changed = false;
  const out = await Promise.all(
    parsed.map(async (raw) => {
      if (!raw || typeof raw !== "object") return raw;
      const layer = { ...(raw as Record<string, unknown>) };
      if (typeof layer.maskUrl === "string" && layer.maskUrl) {
        const next = await externalizeUrl(layer.maskUrl, refs);
        if (next !== layer.maskUrl) {
          layer.maskUrl = next;
          changed = true;
        }
      }
      if (
        (layer.type === "image" || layer.type === "logo") &&
        typeof layer.url === "string" &&
        layer.url
      ) {
        const next = await externalizeUrl(layer.url, refs);
        if (next !== layer.url) {
          layer.url = next;
          changed = true;
        }
      }
      return layer;
    }),
  );

  return { json: changed ? JSON.stringify(out) : layersJson, refs };
}

/** Khôi phục `blob-ref://<hash>` trong layersJson thành Object URL dùng được cho canvas/img. */
export async function hydrateLayersJson(
  layersJson: string | undefined | null,
): Promise<string> {
  if (!layersJson || !layersJson.includes(BLOB_REF_PREFIX)) {
    return layersJson ?? "";
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(layersJson);
  } catch {
    return layersJson;
  }
  if (!Array.isArray(parsed)) return layersJson;

  let changed = false;
  const out = await Promise.all(
    parsed.map(async (raw) => {
      if (!raw || typeof raw !== "object") return raw;
      const layer = { ...(raw as Record<string, unknown>) };
      if (typeof layer.maskUrl === "string" && layer.maskUrl.startsWith(BLOB_REF_PREFIX)) {
        const hash = layer.maskUrl.slice(BLOB_REF_PREFIX.length);
        const resolved = await resolveBlobUrl(hash);
        if (resolved) {
          layer.maskUrl = resolved;
          changed = true;
        } else {
          delete layer.maskUrl;
          changed = true;
        }
      }
      if (
        (layer.type === "image" || layer.type === "logo") &&
        typeof layer.url === "string" &&
        layer.url.startsWith(BLOB_REF_PREFIX)
      ) {
        const hash = layer.url.slice(BLOB_REF_PREFIX.length);
        const resolved = await resolveBlobUrl(hash);
        if (resolved) {
          layer.url = resolved;
          changed = true;
        }
      }
      return layer;
    }),
  );

  return changed ? JSON.stringify(out) : layersJson;
}

function collectRefsFromJson(json: string | undefined, target: Set<string>): void {
  if (!json || !json.includes(BLOB_REF_PREFIX)) return;
  const regex = /blob-ref:\/\/([a-z0-9-]+)/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(json)) !== null) {
    if (match[1]) target.add(match[1]);
  }
}

function collectFileRefs(record: StoredFile, target: Set<string>): void {
  if (record.blobHash) target.add(record.blobHash);
  if (record.originalHash) target.add(record.originalHash);
  collectRefsFromJson(record.layersJson, target);
  for (const snap of record.history ?? []) {
    if (snap.fileHash) target.add(snap.fileHash);
    collectRefsFromJson(snap.layersJson, target);
  }
}

/** Dọn các blob trong IndexedDB không còn document hay history nào tham chiếu tới. */
export async function gcBlobs(): Promise<number> {
  try {
    const [files, keys] = await Promise.all([allFiles(), allBlobKeys()]);
    if (keys.length === 0) return 0;
    const active = new Set<string>();
    for (const file of files) collectFileRefs(file, active);

    const orphan = keys.filter((key) => !active.has(key));
    if (orphan.length === 0) return 0;

    await deleteBlobs(orphan);
    for (const hash of orphan) {
      storedHashes.delete(hash);
      hashToBlob.delete(hash);
      const url = hashToUrl.get(hash);
      if (url) {
        hashToUrl.delete(hash);
        urlToHash.delete(url);
        URL.revokeObjectURL(url);
      }
    }
    return orphan.length;
  } catch {
    return 0;
  }
}
