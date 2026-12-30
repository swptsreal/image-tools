/**
 * Engine thực thi Batch Recipe tuần tự trên 1 ảnh hoặc danh sách ảnh (Client 0đ + Server Cloudflare).
 */

import { api, type Usage } from "../api";
import { ctx2d, loadBitmap, makeCanvas, toBlob } from "./canvas";
import { encodeToTarget } from "./encode";
import { renderStraighten } from "./perspective";
import { DEFAULT_QR_CONFIG, renderQrToCanvas } from "./qr";
import { type BatchRecipe, type RecipeStep } from "./recipes";
import { wt } from "../i18n/locale";

export interface BatchItemResult {
  key: string;
  originalName: string;
  file: File;
  inBytes: number;
  outBytes: number;
  serverCalls: number;
}

const RATIO_VALUES: Record<string, number> = {
  "1:1": 1,
  "4:5": 4 / 5,
  "16:9": 16 / 9,
  "9:16": 9 / 16,
  "4:3": 4 / 3,
  "3:4": 3 / 4,
};

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function swapExt(name: string, ext: string): string {
  const base = name.replace(/\.[^.]+$/, "");
  return `${base}.${ext}`;
}

async function applyCanvasStep(
  canvas: HTMLCanvasElement,
  step: Exclude<RecipeStep, { kind: "target-kb" | "convert" | "remove-bg" | "upscale" }>,
): Promise<HTMLCanvasElement> {
  const w = canvas.width;
  const h = canvas.height;

  if (step.kind === "resize") {
    const maxW = Math.max(16, step.maxWidth);
    const maxH = Math.max(16, step.maxHeight);
    const scale = Math.min(1, maxW / w, maxH / h);
    if (scale >= 0.999) return canvas;
    const out = makeCanvas(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)));
    const ctx = ctx2d(out);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(canvas, 0, 0, out.width, out.height);
    return out;
  }

  if (step.kind === "crop-aspect") {
    const target = RATIO_VALUES[step.ratio] ?? 1;
    const cur = w / h;
    let cw = w;
    let ch = h;
    if (cur > target) cw = Math.max(1, Math.round(h * target));
    else ch = Math.max(1, Math.round(w / target));
    const sx = Math.round((w - cw) / 2);
    const sy = Math.round((h - ch) / 2);
    const out = makeCanvas(cw, ch);
    ctx2d(out).drawImage(canvas, sx, sy, cw, ch, 0, 0, cw, ch);
    return out;
  }

  if (step.kind === "straighten") {
    if (Math.abs(step.angle) < 0.01) return canvas;
    return renderStraighten(canvas, { angleDeg: step.angle, autoCrop: step.autoCrop });
  }

  if (step.kind === "adjust") {
    const out = makeCanvas(w, h);
    const ctx = ctx2d(out);
    ctx.drawImage(canvas, 0, 0);
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    let bright = 1;
    let contrast = 1;
    let sat = 1;
    let temp = 0;

    if (step.preset === "auto") {
      let sum = 0;
      let n = 0;
      for (let i = 0; i < d.length; i += 16) {
        sum += 0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!;
        n++;
      }
      const mean = n > 0 ? sum / n : 128;
      bright = Math.min(1.2, Math.max(0.92, 132 / Math.max(1, mean)));
      contrast = 1.06;
      sat = 1.05;
    } else if (step.preset === "clear") {
      bright = 1.05;
      contrast = 1.09;
      sat = 1.08;
    } else if (step.preset === "warm") {
      bright = 1.02;
      sat = 1.06;
      temp = 12;
    } else if (step.preset === "cool") {
      bright = 1.01;
      sat = 1.04;
      temp = -12;
    } else if (step.preset === "mono") {
      contrast = 1.14;
      sat = 0;
    } else if (step.preset === "doc") {
      bright = 1.08;
      contrast = 1.38;
      sat = 0;
    }

    for (let i = 0; i < d.length; i += 4) {
      let r = d[i]! * bright;
      let g = d[i + 1]! * bright;
      let b = d[i + 2]! * bright;
      r = (r - 128) * contrast + 128;
      g = (g - 128) * contrast + 128;
      b = (b - 128) * contrast + 128;
      const gray = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = gray + (r - gray) * sat + temp;
      g = gray + (g - gray) * sat;
      b = gray + (b - gray) * sat - temp;
      d[i] = clampByte(r);
      d[i + 1] = clampByte(g);
      d[i + 2] = clampByte(b);
    }
    ctx.putImageData(img, 0, 0);
    return out;
  }

  if (step.kind === "pad-frame") {
    const pad = Math.max(0, Math.round(step.padding));
    let outW = w + pad * 2;
    let outH = h + pad * 2;
    if (step.ratio !== "original") {
      const target = RATIO_VALUES[step.ratio] ?? 1;
      if (outW / outH > target) outH = Math.ceil(outW / target);
      else outW = Math.ceil(outH * target);
    }
    const out = makeCanvas(outW, outH);
    const ctx = ctx2d(out);
    ctx.fillStyle = step.color || "#ffffff";
    ctx.fillRect(0, 0, outW, outH);
    ctx.drawImage(canvas, Math.round((outW - w) / 2), Math.round((outH - h) / 2));
    return out;
  }

  if (step.kind === "watermark-text") {
    const text = step.text.trim();
    if (!text) return canvas;
    const out = makeCanvas(w, h);
    const ctx = ctx2d(out);
    ctx.drawImage(canvas, 0, 0);
    const fontSize = Math.max(14, Math.round(Math.min(w, h) * 0.045));
    const margin = Math.max(12, Math.round(fontSize * 0.75));
    ctx.save();
    ctx.globalAlpha = Math.max(0.1, Math.min(1, step.opacity));
    ctx.font = `600 ${fontSize}px "Be Vietnam Pro", sans-serif`;
    ctx.fillStyle = step.color || "#ffffff";
    ctx.shadowColor = "rgba(0,0,0,0.55)";
    ctx.shadowBlur = Math.max(3, fontSize * 0.2);
    ctx.textBaseline = "bottom";
    const tw = ctx.measureText(text).width;
    let x = w - tw - margin;
    let y = h - margin;
    if (step.position === "bottom-left") {
      x = margin;
    } else if (step.position === "top-right") {
      y = margin + fontSize;
    } else if (step.position === "center") {
      x = (w - tw) / 2;
      y = (h + fontSize) / 2;
    }
    ctx.fillText(text, x, y);
    ctx.restore();
    return out;
  }

  if (step.kind === "watermark-qr") {
    const text = step.text.trim();
    if (!text) return canvas;
    const out = makeCanvas(w, h);
    const ctx = ctx2d(out);
    ctx.drawImage(canvas, 0, 0);
    const side = Math.max(48, Math.round(Math.min(w, h) * Math.max(0.08, Math.min(0.4, step.sizeRatio))));
    const margin = Math.max(10, Math.round(side * 0.12));
    const qrCan = renderQrToCanvas({ ...DEFAULT_QR_CONFIG, text, renderSize: side });
    let x = w - side - margin;
    let y = h - side - margin;
    if (step.position === "bottom-left") x = margin;
    else if (step.position === "top-right") y = margin;
    ctx.drawImage(qrCan, x, y, side, side);
    return out;
  }

  return canvas;
}

/** Chạy 1 recipe lên 1 file (hỗ trợ trộn bước client 0đ và bước server Cloudflare). */
export async function runRecipeOnFile(
  file: File,
  recipe: BatchRecipe,
  opts: { applyUsage?: (usage: Usage) => void; signal?: AbortSignal } = {},
): Promise<{ file: File; inBytes: number; outBytes: number; serverCalls: number }> {
  let currentFile = file;
  let serverCalls = 0;

  // Khởi tạo canvas chỉ khi gặp bước client.
  let canvas: HTMLCanvasElement | null = null;
  let outType: "image/jpeg" | "image/png" | "image/webp" =
    file.type === "image/jpeg" || file.type === "image/webp" ? file.type : "image/png";
  let outQuality: number | undefined = outType === "image/png" ? undefined : 0.92;
  let finalFileOverride: File | null = null;

  const ensureCanvas = async (): Promise<HTMLCanvasElement> => {
    if (canvas) return canvas;
    const bmp = await loadBitmap(currentFile);
    const c = makeCanvas(bmp.width, bmp.height);
    ctx2d(c).drawImage(bmp, 0, 0);
    bmp.close();
    canvas = c;
    return c;
  };

  const flushCanvasToFile = async () => {
    if (!canvas) return;
    const blob = await toBlob(canvas, outType, outQuality);
    const ext = outType === "image/jpeg" ? "jpg" : outType === "image/webp" ? "webp" : "png";
    currentFile = new File([blob], swapExt(currentFile.name, ext), {
      type: outType,
      lastModified: Date.now(),
    });
    canvas = null;
  };

  for (const step of recipe.steps) {
    if (opts.signal?.aborted) throw new DOMException("Aborted", "AbortError");
    finalFileOverride = null;

    if (step.kind === "remove-bg" || step.kind === "upscale") {
      await flushCanvasToFile();
      const params: Record<string, unknown> =
        step.kind === "remove-bg"
          ? { background: step.background || "transparent" }
          : { scale: 2 };
      const res = await api.createJob(currentFile, step.kind, params);
      opts.applyUsage?.(res.usage);
      serverCalls++;
      const downloaded = await fetch(res.job.fileUrl, { signal: opts.signal });
      if (!downloaded.ok) throw new Error(wt("builtin.batchRunner.downloadFailed", { kind: step.kind }));
      const blob = await downloaded.blob();
      currentFile = new File([blob], res.job.fileName || currentFile.name, {
        type: blob.type || "image/png",
        lastModified: Date.now(),
      });
      outType =
        currentFile.type === "image/jpeg" || currentFile.type === "image/webp"
          ? currentFile.type
          : "image/png";
      continue;
    }

    const curCanvas = await ensureCanvas();
    if (step.kind === "target-kb") {
      const encoded = await encodeToTarget(
        curCanvas,
        step.format === "jpeg" ? "image/jpeg" : "image/webp",
        Math.max(20, step.targetKb) * 1024,
      );
      const ext = step.format === "jpeg" ? "jpg" : "webp";
      finalFileOverride = new File([encoded.blob], swapExt(file.name, ext), {
        type: encoded.blob.type || (step.format === "jpeg" ? "image/jpeg" : "image/webp"),
        lastModified: Date.now(),
      });
      currentFile = finalFileOverride;
      canvas = null;
      continue;
    }

    if (step.kind === "convert") {
      outType =
        step.format === "jpeg"
          ? "image/jpeg"
          : step.format === "webp"
            ? "image/webp"
            : "image/png";
      outQuality = outType === "image/png" ? undefined : Math.max(0.1, Math.min(1, step.quality / 100));
      continue;
    }

    canvas = await applyCanvasStep(curCanvas, step);
  }

  let outputFile = finalFileOverride ?? currentFile;
  if (canvas) {
    const blob = await toBlob(canvas, outType, outQuality);
    const ext = outType === "image/jpeg" ? "jpg" : outType === "image/webp" ? "webp" : "png";
    outputFile = new File([blob], swapExt(file.name, ext), {
      type: outType,
      lastModified: Date.now(),
    });
  }

  return {
    file: outputFile,
    inBytes: file.size,
    outBytes: outputFile.size,
    serverCalls,
  };
}
