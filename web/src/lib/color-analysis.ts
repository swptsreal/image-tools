/** Phân tích màu thuần client: Histogram RGB/Luma, trích bảng màu chủ đạo (median-cut), lịch sử hút màu. */

import { ctx2d, makeCanvas } from "./canvas";

export interface HistogramData {
  r: Uint32Array;
  g: Uint32Array;
  b: Uint32Array;
  luma: Uint32Array;
  maxRgb: number;
  maxLuma: number;
  meanLuma: number;
  total: number;
}

export interface PaletteSwatch {
  hex: string;
  r: number;
  g: number;
  b: number;
  percent: number;
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    "#" +
    clamp(r).toString(16).padStart(2, "0") +
    clamp(g).toString(16).padStart(2, "0") +
    clamp(b).toString(16).padStart(2, "0")
  );
}

/** Tính histogram 256 mức cho R, G, B và độ sáng (Rec.709). Bỏ qua pixel trong suốt. */
export function computeHistogram(imageData: ImageData): HistogramData {
  const r = new Uint32Array(256);
  const g = new Uint32Array(256);
  const b = new Uint32Array(256);
  const luma = new Uint32Array(256);
  const data = imageData.data;

  let total = 0;
  let lumaSum = 0;
  // Lấy mẫu bước 1 với ảnh nhỏ, bước 2 với ảnh lớn để luôn < 10ms.
  const pixels = data.length / 4;
  const stride = pixels > 400_000 ? 2 : 1;

  for (let p = 0; p < pixels; p += stride) {
    const i = p * 4;
    if (data[i + 3]! < 16) continue;
    const rv = data[i]!;
    const gv = data[i + 1]!;
    const bv = data[i + 2]!;
    const lv = Math.min(255, Math.round(0.2126 * rv + 0.7152 * gv + 0.0722 * bv));
    r[rv] = r[rv]! + 1;
    g[gv] = g[gv]! + 1;
    b[bv] = b[bv]! + 1;
    luma[lv] = luma[lv]! + 1;
    lumaSum += lv;
    total++;
  }

  let maxRgb = 1;
  let maxLuma = 1;
  for (let i = 0; i < 256; i++) {
    if (r[i]! > maxRgb) maxRgb = r[i]!;
    if (g[i]! > maxRgb) maxRgb = g[i]!;
    if (b[i]! > maxRgb) maxRgb = b[i]!;
    if (luma[i]! > maxLuma) maxLuma = luma[i]!;
  }

  return {
    r,
    g,
    b,
    luma,
    maxRgb,
    maxLuma,
    meanLuma: total > 0 ? lumaSum / total : 0,
    total,
  };
}

type RgbPixel = [number, number, number];

function bucketRange(pixels: RgbPixel[]): { channel: 0 | 1 | 2; span: number } {
  let minR = 255, maxR = 0;
  let minG = 255, maxG = 0;
  let minB = 255, maxB = 0;
  for (const p of pixels) {
    if (p[0] < minR) minR = p[0];
    if (p[0] > maxR) maxR = p[0];
    if (p[1] < minG) minG = p[1];
    if (p[1] > maxG) maxG = p[1];
    if (p[2] < minB) minB = p[2];
    if (p[2] > maxB) maxB = p[2];
  }
  const rSpan = maxR - minR;
  const gSpan = maxG - minG;
  const bSpan = maxB - minB;
  if (rSpan >= gSpan && rSpan >= bSpan) return { channel: 0, span: rSpan };
  if (gSpan >= rSpan && gSpan >= bSpan) return { channel: 1, span: gSpan };
  return { channel: 2, span: bSpan };
}

/** Trích bảng màu chủ đạo bằng median-cut (deterministic, < 10ms). */
export function extractPaletteFromImageData(
  imageData: ImageData,
  count = 6,
): PaletteSwatch[] {
  const target = Math.max(1, Math.min(12, Math.round(count)));
  const data = imageData.data;
  const pixels: RgbPixel[] = [];

  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]! < 128) continue;
    pixels.push([data[i]!, data[i + 1]!, data[i + 2]!]);
  }
  if (pixels.length === 0) return [];

  const buckets: RgbPixel[][] = [pixels];
  while (buckets.length < target) {
    // Chọn bucket có (span * log(size)) lớn nhất để chia.
    let bestIdx = -1;
    let bestScore = 0;
    let bestChannel: 0 | 1 | 2 = 0;
    for (let i = 0; i < buckets.length; i++) {
      const bucket = buckets[i]!;
      if (bucket.length < 4) continue;
      const { channel, span } = bucketRange(bucket);
      if (span < 12) continue;
      const score = span * Math.log2(bucket.length + 1);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
        bestChannel = channel;
      }
    }
    if (bestIdx < 0) break;
    const chosen = buckets.splice(bestIdx, 1)[0]!;
    chosen.sort((a, b) => a[bestChannel] - b[bestChannel]);
    const mid = Math.floor(chosen.length / 2);
    buckets.push(chosen.slice(0, mid), chosen.slice(mid));
  }

  const raw: { r: number; g: number; b: number; count: number }[] = buckets
    .filter((b) => b.length > 0)
    .map((bucket) => {
      let sr = 0, sg = 0, sb = 0;
      for (const p of bucket) {
        sr += p[0];
        sg += p[1];
        sb += p[2];
      }
      return {
        r: Math.round(sr / bucket.length),
        g: Math.round(sg / bucket.length),
        b: Math.round(sb / bucket.length),
        count: bucket.length,
      };
    })
    .sort((a, b) => b.count - a.count);

  // Gộp các màu quá gần nhau (khoảng cách Euclid < 20).
  const merged: typeof raw = [];
  for (const entry of raw) {
    const near = merged.find((existing) => {
      const dr = existing.r - entry.r;
      const dg = existing.g - entry.g;
      const db = existing.b - entry.b;
      return dr * dr + dg * dg + db * db < 20 * 20;
    });
    if (near) {
      const sum = near.count + entry.count;
      near.r = Math.round((near.r * near.count + entry.r * entry.count) / sum);
      near.g = Math.round((near.g * near.count + entry.g * entry.count) / sum);
      near.b = Math.round((near.b * near.count + entry.b * entry.count) / sum);
      near.count = sum;
    } else {
      merged.push({ ...entry });
    }
  }

  const total = pixels.length;
  return merged
    .sort((a, b) => b.count - a.count)
    .slice(0, target)
    .map((entry) => ({
      hex: rgbToHex(entry.r, entry.g, entry.b),
      r: entry.r,
      g: entry.g,
      b: entry.b,
      percent: Math.round((entry.count / total) * 100),
    }));
}

/** Downscale ảnh về <= 96px rồi trích bảng màu chủ đạo. */
export function extractPaletteFromSource(
  source: HTMLImageElement | HTMLCanvasElement | ImageBitmap,
  count = 6,
): PaletteSwatch[] {
  const sw = "naturalWidth" in source ? source.naturalWidth : source.width;
  const sh = "naturalHeight" in source ? source.naturalHeight : source.height;
  if (!sw || !sh) return [];
  const scale = Math.min(1, 96 / Math.max(sw, sh));
  const w = Math.max(1, Math.round(sw * scale));
  const h = Math.max(1, Math.round(sh * scale));
  const canvas = makeCanvas(w, h);
  const ctx = ctx2d(canvas);
  ctx.drawImage(source, 0, 0, w, h);
  return extractPaletteFromImageData(ctx.getImageData(0, 0, w, h), count);
}

/* ----------------------------------------------------- recent picked colors */

const RECENT_KEY = "it_recent_colors";
const RECENT_EVENT = "it:recent-colors";
const MAX_RECENT = 8;

export function loadRecentColors(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((v): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v))
      .slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

export function pushRecentColor(hex: string): string[] {
  const clean = hex.trim().toLowerCase();
  if (!/^#[0-9a-f]{6}$/.test(clean)) return loadRecentColors();
  const next = [clean, ...loadRecentColors().filter((c) => c !== clean)].slice(0, MAX_RECENT);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(RECENT_EVENT, { detail: next }));
  } catch {
    /* bỏ qua */
  }
  return next;
}

export function subscribeRecentColors(fn: (colors: string[]) => void): () => void {
  const onEvent = (event: Event) => {
    const detail = (event as CustomEvent<string[]>).detail;
    fn(Array.isArray(detail) ? detail : loadRecentColors());
  };
  window.addEventListener(RECENT_EVENT, onEvent);
  return () => window.removeEventListener(RECENT_EVENT, onEvent);
}
