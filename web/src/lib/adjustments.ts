/** Adjustment layer: công thức màu không phá huỷ + preset + LUT .cube. */

import { wt } from "../i18n/locale";

export type AdjustmentKind = "curves" | "levels" | "hsl" | "lut";

export interface CurvesParams {
  points: [number, number][];
}
export interface LevelsParams {
  inBlack: number;
  inWhite: number;
  gamma: number;
  outBlack: number;
  outWhite: number;
}
export interface HslParams {
  hue: number;
  saturation: number;
  lightness: number;
}
export interface LutParams {
  size: number;
  /** size^3 * 3 giá trị 0..255, thứ tự r nhanh nhất, rồi g, rồi b. */
  data: number[];
  name?: string;
}

export type AdjustmentParams = CurvesParams | LevelsParams | HslParams | LutParams;

export const ADJUSTMENT_LABELS: Record<AdjustmentKind, string> = {
  curves: "Curves",
  levels: "Levels",
  hsl: "HSL",
  lut: "LUT (.cube)",
};

export function defaultAdjustmentParams(kind: AdjustmentKind): AdjustmentParams {
  if (kind === "curves") {
    return {
      points: [
        [0, 0],
        [64, 64],
        [128, 128],
        [192, 192],
        [255, 255],
      ],
    } satisfies CurvesParams;
  }
  if (kind === "levels") {
    return { inBlack: 0, inWhite: 255, gamma: 1, outBlack: 0, outWhite: 255 } satisfies LevelsParams;
  }
  if (kind === "hsl") {
    return { hue: 0, saturation: 0, lightness: 0 } satisfies HslParams;
  }
  return { size: 0, data: [], name: "" } satisfies LutParams;
}

function clamp255(value: number): number {
  return value < 0 ? 0 : value > 255 ? 255 : value;
}

function curvesLut(params: CurvesParams): Uint8ClampedArray {
  const points = [...(params.points ?? [])]
    .map((pair) => [Math.max(0, Math.min(255, pair[0])), Math.max(0, Math.min(255, pair[1]))] as [number, number])
    .sort((a, b) => a[0] - b[0]);
  if (points.length === 0) points.push([0, 0], [255, 255]);
  const lut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) {
    if (i <= points[0]![0]) {
      lut[i] = Math.round(points[0]![1]);
      continue;
    }
    if (i >= points[points.length - 1]![0]) {
      lut[i] = Math.round(points[points.length - 1]![1]);
      continue;
    }
    for (let p = 0; p < points.length - 1; p++) {
      const a = points[p]!;
      const b = points[p + 1]!;
      if (i >= a[0] && i <= b[0]) {
        const t = (i - a[0]) / Math.max(1, b[0] - a[0]);
        lut[i] = Math.round(clamp255(a[1] + (b[1] - a[1]) * t));
        break;
      }
    }
  }
  return lut;
}

function levelsLut(params: LevelsParams): Uint8ClampedArray {
  const inBlack = params.inBlack ?? 0;
  const inWhite = Math.max(inBlack + 1, params.inWhite ?? 255);
  const gamma = Math.max(0.05, params.gamma ?? 1);
  const outBlack = params.outBlack ?? 0;
  const outWhite = params.outWhite ?? 255;
  const lut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) {
    const normalized = Math.max(0, Math.min(1, (i - inBlack) / (inWhite - inBlack)));
    const shaped = Math.pow(normalized, 1 / gamma);
    lut[i] = Math.round(clamp255(outBlack + shaped * (outWhite - outBlack)));
  }
  return lut;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
    else if (max === gn) h = ((bn - rn) / d + 2) / 6;
    else h = ((rn - gn) / d + 4) / 6;
  }
  return [h * 360, s * 100, l * 100];
}

function hueToRgb(p: number, q: number, t: number): number {
  let value = t;
  if (value < 0) value += 1;
  if (value > 1) value -= 1;
  if (value < 1 / 6) return p + (q - p) * 6 * value;
  if (value < 1 / 2) return q;
  if (value < 2 / 3) return p + (q - p) * (2 / 3 - value) * 6;
  return p;
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hn = (((h % 360) + 360) % 360) / 360;
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const ln = Math.max(0, Math.min(100, l)) / 100;
  if (sn === 0) {
    const v = Math.round(ln * 255);
    return [v, v, v];
  }
  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  return [
    Math.round(hueToRgb(p, q, hn + 1 / 3) * 255),
    Math.round(hueToRgb(p, q, hn) * 255),
    Math.round(hueToRgb(p, q, hn - 1 / 3) * 255),
  ];
}

function applyLutPixel(data: number[], size: number, r: number, g: number, b: number): [number, number, number] {
  const max = size - 1;
  const rf = (r / 255) * max;
  const gf = (g / 255) * max;
  const bf = (b / 255) * max;
  const r0 = Math.min(max, Math.floor(rf));
  const g0 = Math.min(max, Math.floor(gf));
  const b0 = Math.min(max, Math.floor(bf));
  const r1 = Math.min(max, r0 + 1);
  const g1 = Math.min(max, g0 + 1);
  const b1 = Math.min(max, b0 + 1);
  const fr = rf - r0;
  const fg = gf - g0;
  const fb = bf - b0;
  const at = (ri: number, gi: number, bi: number, channel: number) =>
    data[(bi * size * size + gi * size + ri) * 3 + channel] ?? 0;
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const out: [number, number, number] = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const c00 = lerp(at(r0, g0, b0, c), at(r1, g0, b0, c), fr);
    const c10 = lerp(at(r0, g1, b0, c), at(r1, g1, b0, c), fr);
    const c01 = lerp(at(r0, g0, b1, c), at(r1, g0, b1, c), fr);
    const c11 = lerp(at(r0, g1, b1, c), at(r1, g1, b1, c), fr);
    const c0 = lerp(c00, c10, fg);
    const c1 = lerp(c01, c11, fg);
    out[c] = clamp255(lerp(c0, c1, fb));
  }
  return out;
}

/** Áp dụng công thức chỉnh màu lên buffer RGBA. */
export function applyAdjustmentPixels(
  pixels: Uint8ClampedArray,
  kind: AdjustmentKind,
  params: AdjustmentParams,
) {
  if (kind === "lut") {
    const lut = params as LutParams;
    const size = lut.size;
    const data = lut.data;
    if (!data || data.length < 24 || size < 2) return;
    const maxIndex = size - 1;
    const size2 = size * size;
    const invMax = maxIndex / 255;
    for (let i = 0; i < pixels.length; i += 4) {
      if ((pixels[i + 3] ?? 0) === 0) continue;
      const rf = (pixels[i] ?? 0) * invMax;
      const gf = (pixels[i + 1] ?? 0) * invMax;
      const bf = (pixels[i + 2] ?? 0) * invMax;
      const r0 = rf >= maxIndex ? maxIndex : Math.floor(rf);
      const g0 = gf >= maxIndex ? maxIndex : Math.floor(gf);
      const b0 = bf >= maxIndex ? maxIndex : Math.floor(bf);
      const r1 = r0 < maxIndex ? r0 + 1 : r0;
      const g1 = g0 < maxIndex ? g0 + 1 : g0;
      const b1 = b0 < maxIndex ? b0 + 1 : b0;
      const fr = rf - r0;
      const fg = gf - g0;
      const fb = bf - b0;
      const baseB0 = b0 * size2;
      const baseB1 = b1 * size2;
      const i000 = (baseB0 + g0 * size + r0) * 3;
      const i100 = (baseB0 + g0 * size + r1) * 3;
      const i010 = (baseB0 + g1 * size + r0) * 3;
      const i110 = (baseB0 + g1 * size + r1) * 3;
      const i001 = (baseB1 + g0 * size + r0) * 3;
      const i101 = (baseB1 + g0 * size + r1) * 3;
      const i011 = (baseB1 + g1 * size + r0) * 3;
      const i111 = (baseB1 + g1 * size + r1) * 3;
      for (let c = 0; c < 3; c++) {
        const c00 = data[i000 + c]! + (data[i100 + c]! - data[i000 + c]!) * fr;
        const c10 = data[i010 + c]! + (data[i110 + c]! - data[i010 + c]!) * fr;
        const c01 = data[i001 + c]! + (data[i101 + c]! - data[i001 + c]!) * fr;
        const c11 = data[i011 + c]! + (data[i111 + c]! - data[i011 + c]!) * fr;
        const c0 = c00 + (c10 - c00) * fg;
        const c1 = c01 + (c11 - c01) * fg;
        pixels[i + c] = Math.round(clamp255(c0 + (c1 - c0) * fb));
      }
    }
    return;
  }
  if (kind === "hsl") {
    const p = params as HslParams;
    if (!p.hue && !p.saturation && !p.lightness) return;
    const satScale = 1 + p.saturation / 100;
    // Fast path: chỉ đổi độ bão hoà → không cần rgb↔hsl (nhanh gấp ~5 lần).
    if (p.hue === 0 && p.lightness === 0) {
      for (let i = 0; i < pixels.length; i += 4) {
        if ((pixels[i + 3] ?? 0) === 0) continue;
        const r = pixels[i]!;
        const g = pixels[i + 1]!;
        const b = pixels[i + 2]!;
        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        pixels[i] = clamp255(lum + (r - lum) * satScale);
        pixels[i + 1] = clamp255(lum + (g - lum) * satScale);
        pixels[i + 2] = clamp255(lum + (b - lum) * satScale);
      }
      return;
    }
    const hueShift = p.hue / 360;
    const lightAdd = p.lightness / 100;
    for (let i = 0; i < pixels.length; i += 4) {
      if ((pixels[i + 3] ?? 0) === 0) continue;
      const rn = (pixels[i] ?? 0) / 255;
      const gn = (pixels[i + 1] ?? 0) / 255;
      const bn = (pixels[i + 2] ?? 0) / 255;
      const max = rn >= gn ? (rn >= bn ? rn : bn) : gn >= bn ? gn : bn;
      const min = rn <= gn ? (rn <= bn ? rn : bn) : gn <= bn ? gn : bn;
      const l = (max + min) / 2;
      let s = 0;
      let h = 0;
      if (max !== min) {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
        else if (max === gn) h = ((bn - rn) / d + 2) / 6;
        else h = ((rn - gn) / d + 4) / 6;
      }
      let hn = h + hueShift;
      hn -= Math.floor(hn);
      const sn = Math.max(0, Math.min(1, s * satScale));
      const ln = Math.max(0, Math.min(1, l + lightAdd));
      if (sn <= 0 || ln <= 0 || ln >= 1) {
        const v = Math.round(ln * 255);
        pixels[i] = v;
        pixels[i + 1] = v;
        pixels[i + 2] = v;
        continue;
      }
      const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
      const p2 = 2 * ln - q;
      pixels[i] = Math.round(hueToRgb(p2, q, hn + 1 / 3) * 255);
      pixels[i + 1] = Math.round(hueToRgb(p2, q, hn) * 255);
      pixels[i + 2] = Math.round(hueToRgb(p2, q, hn - 1 / 3) * 255);
    }
    return;
  }
  const lut = kind === "curves" ? curvesLut(params as CurvesParams) : levelsLut(params as LevelsParams);
  for (let i = 0; i < pixels.length; i += 4) {
    if ((pixels[i + 3] ?? 0) === 0) continue;
    pixels[i] = lut[pixels[i] ?? 0]!;
    pixels[i + 1] = lut[pixels[i + 1] ?? 0]!;
    pixels[i + 2] = lut[pixels[i + 2] ?? 0]!;
  }
}

/**
 * Áp adjustment lên canvas hiện tại. `maskSource` (doc-size drawable) giới hạn vùng
 * ảnh hưởng theo alpha mask (0 = giữ nguyên, 255 = áp đầy đủ).
 */
export function applyAdjustmentToCanvas(
  ctx: CanvasRenderingContext2D,
  kind: AdjustmentKind,
  params: AdjustmentParams,
  maskSource?: CanvasImageSource | null,
) {
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  if (width <= 0 || height <= 0) return;
  let maskAlpha: Uint8ClampedArray | null = null;
  if (maskSource) {
    const maskCanvas = document.createElement("canvas");
    maskCanvas.width = width;
    maskCanvas.height = height;
    const mctx = maskCanvas.getContext("2d");
    if (mctx) {
      mctx.drawImage(maskSource, 0, 0, width, height);
      const maskData = mctx.getImageData(0, 0, width, height).data;
      maskAlpha = new Uint8ClampedArray(width * height);
      for (let i = 0; i < maskAlpha.length; i++) maskAlpha[i] = maskData[i * 4 + 3] ?? 0;
    }
  }
  const image = ctx.getImageData(0, 0, width, height);
  const original = maskAlpha ? new Uint8ClampedArray(image.data) : null;
  applyAdjustmentPixels(image.data, kind, params);
  if (maskAlpha && original) {
    for (let i = 0, p = 0; i < maskAlpha.length; i++, p += 4) {
      const a = (maskAlpha[i] ?? 0) / 255;
      if (a >= 0.999) continue;
      if (a <= 0.001) {
        image.data[p] = original[p]!;
        image.data[p + 1] = original[p + 1]!;
        image.data[p + 2] = original[p + 2]!;
        image.data[p + 3] = original[p + 3]!;
        continue;
      }
      for (let c = 0; c < 4; c++) {
        image.data[p + c] = Math.round(
          original[p + c]! + (image.data[p + c]! - original[p + c]!) * a,
        );
      }
    }
  }
  ctx.putImageData(image, 0, 0);
}

/** Parse file .cube (LUT_3D_SIZE) → LutParams (giá trị 0..255). */
export function parseCubeFile(text: string, name = ""): LutParams {
  let size = 0;
  const values: number[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const parts = line.split(/\s+/);
    const head = parts[0]?.toUpperCase();
    if (head === "LUT_3D_SIZE") {
      size = Number(parts[1]);
      continue;
    }
    if (head === "LUT_1D_SIZE") {
      throw new Error(wt("builtin.adjustments.errors.lut1dUnsupported"));
    }
    if (!/^[-+0-9.]/.test(parts[0] ?? "")) continue;
    if (parts.length < 3) continue;
    const r = Number(parts[0]);
    const g = Number(parts[1]);
    const b = Number(parts[2]);
    if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) continue;
    values.push(clamp255(r * 255), clamp255(g * 255), clamp255(b * 255));
  }
  if (!Number.isInteger(size) || size < 2 || size > 65) {
    throw new Error(wt("builtin.adjustments.errors.invalidSize"));
  }
  if (values.length < size * size * size * 3) {
    throw new Error(wt("builtin.adjustments.errors.missingData"));
  }
  return { size, data: values.slice(0, size * size * size * 3), name };
}

export interface AdjustmentPreset {
  id: string;
  name: string;
  adjustment: AdjustmentKind;
  params: AdjustmentParams;
  builtin?: boolean;
}

export const BUILTIN_PRESETS: AdjustmentPreset[] = [
  {
    id: "builtin-bright",
    get name() {
      return wt("builtin.adjustments.presets.bright");
    },
    adjustment: "levels",
    params: { inBlack: 0, inWhite: 250, gamma: 1.25, outBlack: 0, outWhite: 255 },
    builtin: true,
  },
  {
    id: "builtin-contrast",
    get name() {
      return wt("builtin.adjustments.presets.contrast");
    },
    adjustment: "levels",
    params: { inBlack: 24, inWhite: 232, gamma: 1.02, outBlack: 0, outWhite: 255 },
    builtin: true,
  },
  {
    id: "builtin-vintage",
    get name() {
      return wt("builtin.adjustments.presets.vintage");
    },
    adjustment: "hsl",
    params: { hue: -8, saturation: -28, lightness: 3 },
    builtin: true,
  },
  {
    id: "builtin-bw",
    get name() {
      return wt("builtin.adjustments.presets.bw");
    },
    adjustment: "hsl",
    params: { hue: 0, saturation: -100, lightness: 0 },
    builtin: true,
  },
  {
    id: "builtin-warm",
    get name() {
      return wt("builtin.adjustments.presets.warm");
    },
    adjustment: "hsl",
    params: { hue: 10, saturation: 12, lightness: 4 },
    builtin: true,
  },
  {
    id: "builtin-cool",
    get name() {
      return wt("builtin.adjustments.presets.cool");
    },
    adjustment: "hsl",
    params: { hue: -10, saturation: 4, lightness: 0 },
    builtin: true,
  },
];

const PRESET_KEY = "it_color_presets_v1";

export function loadUserPresets(): AdjustmentPreset[] {
  try {
    const raw = localStorage.getItem(PRESET_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AdjustmentPreset[];
    return Array.isArray(parsed) ? parsed.filter((p) => p && p.id && p.adjustment) : [];
  } catch {
    return [];
  }
}

export function saveUserPresets(presets: AdjustmentPreset[]) {
  try {
    localStorage.setItem(PRESET_KEY, JSON.stringify(presets));
  } catch {
    /* bỏ qua */
  }
}

export function addUserPreset(name: string, adjustment: AdjustmentKind, params: AdjustmentParams) {
  const list = loadUserPresets();
  const preset: AdjustmentPreset = {
    id: `user-${crypto.randomUUID()}`,
    name: name.trim() || wt("builtin.adjustments.defaultPresetName"),
    adjustment,
    params: JSON.parse(JSON.stringify(params)) as AdjustmentParams,
  };
  list.push(preset);
  saveUserPresets(list);
  return list;
}

export function removeUserPreset(id: string) {
  const list = loadUserPresets().filter((p) => p.id !== id);
  saveUserPresets(list);
  return list;
}
