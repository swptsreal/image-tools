/**
 * Engine Thay nền (Background Replace) cho v2.6:
 * - 0đ client: màu đơn sắc, gradient 2 điểm, làm mờ hậu cảnh (Bokeh), 6 nền studio, ảnh từ khay/máy.
 * - Tinh chỉnh viền chủ thể: khử viền thừa (defringe/choke), làm mềm biên (feather), bóng tiếp xúc.
 * - AI BYOK (Gemini): sinh bối cảnh mới khớp ánh sáng từ mô tả.
 */

import { ctx2d, makeCanvas } from "./canvas";
import { loadImage } from "./image-cache";
import { chooseImageModel, generateImage, imageCost } from "../agent/providers/gemini";
import type { GeminiConfig } from "../agent/types";
import { wt } from "../i18n/locale";

export type BgReplaceMode = "solid" | "gradient" | "bokeh" | "studio" | "image" | "ai";

export interface StudioPreset {
  id: string;
  label: string;
  preview: string;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
}

export const STUDIO_PRESETS: StudioPreset[] = [
  {
    id: "studio-light",
    get label() {
      return wt("builtin.bgReplace.studios.studio-light");
    },
    preview: "radial-gradient(circle at 50% 35%, #ffffff, #e2e8f0)",
    draw: (ctx, w, h) => {
      const g = ctx.createRadialGradient(w * 0.5, h * 0.35, w * 0.05, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
      g.addColorStop(0, "#ffffff");
      g.addColorStop(0.65, "#e2e8f0");
      g.addColorStop(1, "#cbd5e1");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    },
  },
  {
    id: "studio-dark",
    get label() {
      return wt("builtin.bgReplace.studios.studio-dark");
    },
    preview: "radial-gradient(circle at 50% 35%, #334155, #0f172a)",
    draw: (ctx, w, h) => {
      const g = ctx.createRadialGradient(w * 0.5, h * 0.35, w * 0.04, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
      g.addColorStop(0, "#334155");
      g.addColorStop(0.6, "#1e293b");
      g.addColorStop(1, "#090d16");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    },
  },
  {
    id: "warm-sunset",
    get label() {
      return wt("builtin.bgReplace.studios.warm-sunset");
    },
    preview: "linear-gradient(135deg, #fde68a, #fb7185)",
    draw: (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, "#fef3c7");
      g.addColorStop(0.5, "#fdba74");
      g.addColorStop(1, "#fb7185");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    },
  },
  {
    id: "pastel-sky",
    get label() {
      return wt("builtin.bgReplace.studios.pastel-sky");
    },
    preview: "linear-gradient(135deg, #e0f2fe, #c7d2fe)",
    draw: (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, "#e0f2fe");
      g.addColorStop(0.55, "#bae6fd");
      g.addColorStop(1, "#c7d2fe");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    },
  },
  {
    id: "wood-desk",
    get label() {
      return wt("builtin.bgReplace.studios.wood-desk");
    },
    preview: "linear-gradient(180deg, #f5e6d3 0%, #f5e6d3 68%, #b08968 68%, #7f5539 100%)",
    draw: (ctx, w, h) => {
      const wall = ctx.createLinearGradient(0, 0, 0, h * 0.68);
      wall.addColorStop(0, "#faf3eb");
      wall.addColorStop(1, "#edd8c2");
      ctx.fillStyle = wall;
      ctx.fillRect(0, 0, w, h * 0.68);

      const desk = ctx.createLinearGradient(0, h * 0.68, 0, h);
      desk.addColorStop(0, "#c89f7c");
      desk.addColorStop(1, "#8c5f3c");
      ctx.fillStyle = desk;
      ctx.fillRect(0, h * 0.68, w, h * 0.32);

      ctx.fillStyle = "rgba(0,0,0,0.08)";
      ctx.fillRect(0, h * 0.68, w, Math.max(2, Math.round(h * 0.008)));
    },
  },
  {
    id: "spotlight",
    get label() {
      return wt("builtin.bgReplace.studios.spotlight");
    },
    preview: "radial-gradient(circle at 50% 20%, #6366f1, #0f172a 70%)",
    draw: (ctx, w, h) => {
      ctx.fillStyle = "#090b12";
      ctx.fillRect(0, 0, w, h);
      const g = ctx.createRadialGradient(w * 0.5, h * 0.22, w * 0.03, w * 0.5, h * 0.4, Math.max(w, h) * 0.7);
      g.addColorStop(0, "rgba(129, 140, 248, 0.72)");
      g.addColorStop(0.45, "rgba(56, 189, 248, 0.22)");
      g.addColorStop(1, "rgba(9, 11, 18, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    },
  },
];

export interface BgReplaceOptions {
  mode: BgReplaceMode;
  color: string;
  color2: string;
  gradientAngle: number;
  blurPx: number;
  studioId: string;
  bgImage?: HTMLImageElement | HTMLCanvasElement | ImageBitmap | null;
  /** Làm mềm viền mask chủ thể (px). */
  featherPx: number;
  /** Co viền mask khử viền trắng/xám thừa (0..5 px). */
  chokePx: number;
  /** Độ mờ bóng đổ sau chủ thể (0..0.85). */
  shadowOpacity: number;
  /** Độ nhòe bóng đổ (px). */
  shadowBlur: number;
  /** Dịch dọc bóng đổ (px). */
  shadowOffsetY: number;
}

export const DEFAULT_BG_REPLACE: BgReplaceOptions = {
  mode: "bokeh",
  color: "#ffffff",
  color2: "#cbd5e1",
  gradientAngle: 135,
  blurPx: 14,
  studioId: "studio-light",
  bgImage: null,
  featherPx: 1,
  chokePx: 0,
  shadowOpacity: 0.28,
  shadowBlur: 18,
  shadowOffsetY: 8,
};

/** Áp mask lên ảnh gốc kèm co viền (choke/defringe) và làm mềm viền (feather). */
export function buildRefinedSubject(
  source: HTMLImageElement | HTMLCanvasElement | ImageBitmap,
  mask: HTMLImageElement | HTMLCanvasElement | ImageBitmap | null,
  width: number,
  height: number,
  featherPx: number,
  chokePx: number,
): HTMLCanvasElement {
  const subject = makeCanvas(width, height);
  const sCtx = ctx2d(subject);
  sCtx.drawImage(source, 0, 0, width, height);
  if (!mask) return subject;

  const maskCan = makeCanvas(width, height);
  const mCtx = ctx2d(maskCan);
  if (featherPx > 0) {
    mCtx.filter = `blur(${featherPx}px)`;
  }
  mCtx.drawImage(mask, 0, 0, width, height);
  mCtx.filter = "none";

  // Co viền nhẹ (morphological erosion trên kênh alpha) để khử viền sáng thừa.
  if (chokePx > 0) {
    const img = mCtx.getImageData(0, 0, width, height);
    const srcA = new Uint8Array(width * height);
    for (let i = 0; i < srcA.length; i++) srcA[i] = img.data[i * 4 + 3] ?? 0;
    const rad = Math.min(5, Math.max(1, Math.round(chokePx)));
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let minA = srcA[y * width + x]!;
        if (minA > 0) {
          for (let dy = -rad; dy <= rad && minA > 0; dy++) {
            const ny = y + dy;
            if (ny < 0 || ny >= height) {
              minA = 0;
              break;
            }
            const row = ny * width;
            for (let dx = -rad; dx <= rad; dx++) {
              if (dx * dx + dy * dy > rad * rad) continue;
              const nx = x + dx;
              if (nx < 0 || nx >= width) {
                minA = 0;
                break;
              }
              const val = srcA[row + nx]!;
              if (val < minA) minA = val;
            }
          }
        }
        img.data[(y * width + x) * 4 + 3] = minA;
      }
    }
    mCtx.putImageData(img, 0, 0);
  }

  sCtx.globalCompositeOperation = "destination-in";
  sCtx.drawImage(maskCan, 0, 0, width, height);
  sCtx.globalCompositeOperation = "source-over";
  return subject;
}

/** Vẽ nền mới + bóng đổ + chủ thể đã tinh chỉnh viền. */
export function renderReplacedBackground(
  source: HTMLImageElement | HTMLCanvasElement | ImageBitmap,
  mask: HTMLImageElement | HTMLCanvasElement | ImageBitmap | null,
  options: BgReplaceOptions,
  maxDim?: number,
): HTMLCanvasElement {
  const sw = "naturalWidth" in source ? source.naturalWidth : source.width;
  const sh = "naturalHeight" in source ? source.naturalHeight : source.height;
  const scale = maxDim && Math.max(sw, sh) > maxDim ? maxDim / Math.max(sw, sh) : 1;
  const w = Math.max(1, Math.round(sw * scale));
  const h = Math.max(1, Math.round(sh * scale));

  const out = makeCanvas(w, h);
  const ctx = ctx2d(out);

  // 1. Vẽ lớp nền.
  if (options.mode === "solid") {
    ctx.fillStyle = options.color || "#ffffff";
    ctx.fillRect(0, 0, w, h);
  } else if (options.mode === "gradient") {
    const rad = ((options.gradientAngle - 90) * Math.PI) / 180;
    const dx = Math.cos(rad) * w * 0.5;
    const dy = Math.sin(rad) * h * 0.5;
    const g = ctx.createLinearGradient(w / 2 - dx, h / 2 - dy, w / 2 + dx, h / 2 + dy);
    g.addColorStop(0, options.color || "#ffffff");
    g.addColorStop(1, options.color2 || "#cbd5e1");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  } else if (options.mode === "bokeh") {
    const blur = Math.max(1, Math.round(options.blurPx * scale));
    ctx.save();
    ctx.filter = `blur(${blur}px)`;
    // Phóng nhẹ 6% để không lộ viền mờ trong suốt ở mép ảnh.
    const padX = w * 0.04;
    const padY = h * 0.04;
    ctx.drawImage(source, -padX, -padY, w + padX * 2, h + padY * 2);
    ctx.restore();
  } else if (options.mode === "studio") {
    const preset =
      STUDIO_PRESETS.find((item) => item.id === options.studioId) ?? STUDIO_PRESETS[0]!;
    preset.draw(ctx, w, h);
  } else if ((options.mode === "image" || options.mode === "ai") && options.bgImage) {
    const bg = options.bgImage;
    const bw = "naturalWidth" in bg ? bg.naturalWidth : bg.width;
    const bh = "naturalHeight" in bg ? bg.naturalHeight : bg.height;
    const sc = Math.max(w / Math.max(1, bw), h / Math.max(1, bh));
    const dw = bw * sc;
    const dh = bh * sc;
    ctx.drawImage(bg, (w - dw) / 2, (h - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
  }

  // 2. Chủ thể đã tinh chỉnh viền.
  const subject = buildRefinedSubject(
    source,
    mask,
    w,
    h,
    options.featherPx * scale,
    options.chokePx * scale,
  );

  // 3. Bóng đổ mềm sau chủ thể (nếu bật).
  if (options.shadowOpacity > 0.01 && mask) {
    ctx.save();
    ctx.shadowColor = `rgba(0, 0, 0, ${Math.min(0.85, options.shadowOpacity)})`;
    ctx.shadowBlur = Math.max(0, options.shadowBlur * scale);
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = options.shadowOffsetY * scale;
    ctx.drawImage(subject, 0, 0);
    ctx.restore();
  }

  ctx.drawImage(subject, 0, 0);
  return out;
}

/** Sinh nền bằng Gemini BYOK phù hợp với chủ thể đã tách nền. */
export async function generateAiBackground(
  config: GeminiConfig,
  source: HTMLImageElement | HTMLCanvasElement | ImageBitmap,
  mask: HTMLImageElement | HTMLCanvasElement | ImageBitmap | null,
  prompt: string,
  signal: AbortSignal,
): Promise<{ dataUrl: string; model: string; cost: string }> {
  const sw = "naturalWidth" in source ? source.naturalWidth : source.width;
  const sh = "naturalHeight" in source ? source.naturalHeight : source.height;
  const scale = Math.min(1, 1024 / Math.max(sw, sh));
  const w = Math.max(1, Math.round(sw * scale));
  const h = Math.max(1, Math.round(sh * scale));

  const cut = buildRefinedSubject(source, mask, w, h, 0, 0);
  const canvas = makeCanvas(w, h);
  const ctx = ctx2d(canvas);
  ctx.fillStyle = "#e5e7eb";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(cut, 0, 0);

  const model = chooseImageModel(config, prompt);
  const size = model.includes("3.1") ? config.imageSize : "1K";
  const fullPrompt = [
    `Replace ONLY the grey background behind the foreground subject with: ${prompt.trim()}.`,
    "Keep the foreground subject in the exact same position, scale, pose, and appearance.",
    "Add natural lighting reflection and soft realistic shadow on the new background so the subject looks photographed on location.",
  ].join("\n");

  const res = await generateImage(config, {
    prompt: fullPrompt,
    imageDataUrl: canvas.toDataURL("image/png"),
    model,
    size: config.imageSize,
    signal,
  });
  await loadImage(res.dataUrl);
  return {
    dataUrl: res.dataUrl,
    model: res.model,
    cost: imageCost(res.model, size),
  };
}
