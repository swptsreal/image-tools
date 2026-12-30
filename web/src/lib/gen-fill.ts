/**
 * Generative Fill theo vùng chọn (SelectionMask):
 * - Đường AI: crop ngữ cảnh + gửi Gemini BYOK (2.5 / 3.1), chỉ ghép ngược pixel trong vùng mask có feather.
 * - Đường 0đ: fallback MI-GAN ONNX (CDN) xoá vật thể trong vùng chọn, 100% client.
 */

import { ctx2d, makeCanvas } from "./canvas";
import { loadImage } from "./image-cache";
import { featherSelection, type SelectionMask } from "./selection";
import { chooseImageModel, generateImage, imageCost } from "../agent/providers/gemini";
import type { GeminiConfig } from "../agent/types";
import { wt } from "../i18n/locale";

export interface GenFillResult {
  dataUrl: string;
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  model?: string;
  cost?: string;
}

const MAX_CONTEXT_DIM = 1024;
const MIGAN_URL =
  "https://huggingface.co/andraniksargsyan/migan/resolve/main/migan_pipeline_v2.onnx";
const ORT_CDN = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/";

interface ContextCrop {
  bx: number;
  by: number;
  bw: number;
  bh: number;
  contextDataUrl: string;
  highlightDataUrl: string;
}

/** Cắt vùng ngữ cảnh xung quanh vùng chọn và tạo ảnh mask highlight gửi cho Gemini. */
export function prepareGenFillContext(
  composite: HTMLCanvasElement,
  mask: SelectionMask,
): ContextCrop {
  const docW = composite.width;
  const docH = composite.height;
  const pad = Math.max(48, Math.round(Math.max(mask.w, mask.h) * 0.45));
  const bx = Math.max(0, mask.x - pad);
  const by = Math.max(0, mask.y - pad);
  const bx2 = Math.min(docW, mask.x + mask.w + pad);
  const by2 = Math.min(docH, mask.y + mask.h + pad);
  const bw = Math.max(16, bx2 - bx);
  const bh = Math.max(16, by2 - by);

  const scale = Math.min(1, MAX_CONTEXT_DIM / Math.max(bw, bh));
  const sw = Math.max(16, Math.round(bw * scale));
  const sh = Math.max(16, Math.round(bh * scale));

  const ctxCanvas = makeCanvas(sw, sh);
  ctx2d(ctxCanvas).drawImage(composite, bx, by, bw, bh, 0, 0, sw, sh);

  // Ảnh thứ 2 đánh dấu rõ vùng cần điền bằng màu hồng tươi (#ff00ff).
  const hiCanvas = makeCanvas(sw, sh);
  const hiCtx = ctx2d(hiCanvas);
  hiCtx.drawImage(ctxCanvas, 0, 0);

  const maskFull = makeCanvas(bw, bh);
  const mCtx = ctx2d(maskFull);
  const mImg = mCtx.createImageData(bw, bh);
  for (let y = 0; y < bh; y++) {
    const sy = by + y;
    for (let x = 0; x < bw; x++) {
      const sx = bx + x;
      const a = mask.data[sy * mask.width + sx] ?? 0;
      if (a > 0) {
        const o = (y * bw + x) * 4;
        mImg.data[o] = 255;
        mImg.data[o + 1] = 0;
        mImg.data[o + 2] = 255;
        mImg.data[o + 3] = Math.round(a * 0.85);
      }
    }
  }
  mCtx.putImageData(mImg, 0, 0);
  hiCtx.drawImage(maskFull, 0, 0, bw, bh, 0, 0, sw, sh);

  return {
    bx,
    by,
    bw,
    bh,
    contextDataUrl: ctxCanvas.toDataURL("image/png"),
    highlightDataUrl: hiCanvas.toDataURL("image/png"),
  };
}

/**
 * Cắt kết quả đã sinh theo đúng hộp bao vùng chọn (có feather) và giữ alpha = 0 ngoài vùng chọn,
 * đảm bảo 100% pixel ngoài vùng chọn của ảnh gốc không bị thay đổi.
 */
export function compositeMaskedPatch(
  resultSource: HTMLImageElement | HTMLCanvasElement,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  mask: SelectionMask,
  featherPx: number,
): { dataUrl: string; x: number; y: number; width: number; height: number } {
  const feathered = featherPx > 0 ? featherSelection(mask, featherPx) : mask;
  const rx = Math.max(bx, feathered.x);
  const ry = Math.max(by, feathered.y);
  const rx2 = Math.min(bx + bw, feathered.x + feathered.w);
  const ry2 = Math.min(by + bh, feathered.y + feathered.h);
  const rw = Math.max(1, rx2 - rx);
  const rh = Math.max(1, ry2 - ry);

  // Vẽ toàn bộ result vào đúng kích thước ngữ cảnh (bw × bh), rồi lấy vùng (rx-bx, ry-by, rw, rh).
  const scaled = makeCanvas(bw, bh);
  const sCtx = ctx2d(scaled);
  sCtx.imageSmoothingEnabled = true;
  sCtx.imageSmoothingQuality = "high";
  sCtx.drawImage(resultSource, 0, 0, bw, bh);

  const patch = makeCanvas(rw, rh);
  const pCtx = ctx2d(patch);
  pCtx.drawImage(scaled, rx - bx, ry - by, rw, rh, 0, 0, rw, rh);

  const pImg = pCtx.getImageData(0, 0, rw, rh);
  const d = pImg.data;
  for (let y = 0; y < rh; y++) {
    const sy = ry + y;
    const row = sy * feathered.width;
    for (let x = 0; x < rw; x++) {
      const sx = rx + x;
      const mAlpha = feathered.data[row + sx] ?? 0;
      const o = (y * rw + x) * 4;
      d[o + 3] = Math.round(((d[o + 3] ?? 255) * mAlpha) / 255);
    }
  }
  pCtx.putImageData(pImg, 0, 0);

  return {
    dataUrl: patch.toDataURL("image/png"),
    x: rx,
    y: ry,
    width: rw,
    height: rh,
  };
}

/** Chạy Generative Fill bằng Gemini BYOK cho vùng chọn hiện tại. */
export async function runGeminiGenFill(
  config: GeminiConfig,
  composite: HTMLCanvasElement,
  mask: SelectionMask,
  prompt: string,
  featherPx: number,
  signal: AbortSignal,
): Promise<GenFillResult> {
  const ctxCrop = prepareGenFillContext(composite, mask);
  const model = chooseImageModel(config, prompt);
  const modelSize = model.includes("3.1") ? config.imageSize : "1K";
  const fullPrompt = [
    "Image 1 is the original photograph crop. Image 2 shows the exact region to edit highlighted in bright magenta (#ff00ff).",
    `Edit ONLY inside the magenta-highlighted region according to this instruction: ${prompt.trim()}.`,
    "Keep everything outside the highlighted region identical in lighting, color, perspective, and sharpness. Blend the boundary seamlessly with no magenta residue.",
  ].join("\n");

  const res = await generateImage(config, {
    prompt: fullPrompt,
    imageDataUrl: ctxCrop.contextDataUrl,
    extraImages: [ctxCrop.highlightDataUrl],
    model,
    size: config.imageSize,
    signal,
  });

  const img = await loadImage(res.dataUrl);
  const patch = compositeMaskedPatch(
    img,
    ctxCrop.bx,
    ctxCrop.by,
    ctxCrop.bw,
    ctxCrop.bh,
    mask,
    featherPx,
  );
  return {
    ...patch,
    label: `Gen Fill: ${prompt.trim().slice(0, 22) || "AI"}`,
    model: res.model,
    cost: imageCost(res.model, modelSize),
  };
}

interface OrtLike {
  env: { wasm: { wasmPaths: string; numThreads: number } };
  InferenceSession: {
    create(
      url: string,
      options: unknown,
    ): Promise<{
      inputNames: string[];
      outputNames: string[];
      run(feeds: Record<string, unknown>): Promise<Record<string, { data: Uint8Array | Float32Array; dims?: number[] }>>;
    }>;
  };
  Tensor: new (type: string, data: Uint8Array | Float32Array, dims: number[]) => unknown;
}

let miganSessionPromise: Promise<Awaited<ReturnType<OrtLike["InferenceSession"]["create"]>>> | null = null;

async function loadOrt(): Promise<OrtLike> {
  const existing = (globalThis as { ort?: OrtLike }).ort;
  if (existing) return existing;
  await new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `${ORT_CDN}ort.min.js`;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(wt("builtin.genFill.ortLoadFailed")));
    document.head.appendChild(script);
  });
  const ort = (globalThis as { ort?: OrtLike }).ort;
  if (!ort) throw new Error(wt("builtin.genFill.ortInitFailed"));
  ort.env.wasm.wasmPaths = ORT_CDN;
  ort.env.wasm.numThreads = 1;
  return ort;
}

/** Fallback 0đ: xoá vật thể trong vùng chọn bằng MI-GAN ONNX chạy ngay tại trình duyệt. */
export async function runMiganSelectionRemove(
  composite: HTMLCanvasElement,
  mask: SelectionMask,
  featherPx: number,
  onStatus?: (msg: string) => void,
): Promise<GenFillResult> {
  onStatus?.(wt("builtin.genFill.loadingEngine"));
  const ort = await loadOrt();
  if (!miganSessionPromise) {
    onStatus?.(wt("builtin.genFill.loadingModel"));
    miganSessionPromise = ort.InferenceSession.create(MIGAN_URL, {
      executionProviders: ["wasm"],
    }).catch((err) => {
      miganSessionPromise = null;
      throw err;
    });
  }
  const session = await miganSessionPromise;
  onStatus?.(wt("builtin.genFill.removingObject"));

  const docW = composite.width;
  const docH = composite.height;
  const pad = Math.max(48, Math.round(Math.max(mask.w, mask.h) * 0.5));
  const bx = Math.max(0, mask.x - pad);
  const by = Math.max(0, mask.y - pad);
  const bw = Math.min(docW - bx, mask.w + pad * 2);
  const bh = Math.min(docH - by, mask.h + pad * 2);

  // MI-GAN pipeline v2 nhận ảnh [1,3,H,W] uint8 và mask [1,1,H,W] uint8 (0 = cần xoá, 255 = giữ).
  const size = 512;
  const srcCan = makeCanvas(size, size);
  ctx2d(srcCan).drawImage(composite, bx, by, bw, bh, 0, 0, size, size);
  const srcPix = ctx2d(srcCan).getImageData(0, 0, size, size).data;

  const maskCan = makeCanvas(bw, bh);
  const mCtx = ctx2d(maskCan);
  const mImg = mCtx.createImageData(bw, bh);
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const a = mask.data[(by + y) * mask.width + (bx + x)] ?? 0;
      const o = (y * bw + x) * 4;
      mImg.data[o] = 255;
      mImg.data[o + 1] = 255;
      mImg.data[o + 2] = 255;
      mImg.data[o + 3] = a;
    }
  }
  mCtx.putImageData(mImg, 0, 0);
  const mask512 = makeCanvas(size, size);
  ctx2d(mask512).drawImage(maskCan, 0, 0, bw, bh, 0, 0, size, size);
  const mPix = ctx2d(mask512).getImageData(0, 0, size, size).data;

  const plane = size * size;
  const imgData = new Uint8Array(3 * plane);
  const mData = new Uint8Array(plane);
  for (let i = 0; i < plane; i++) {
    imgData[i] = srcPix[i * 4]!;
    imgData[plane + i] = srcPix[i * 4 + 1]!;
    imgData[plane * 2 + i] = srcPix[i * 4 + 2]!;
    mData[i] = mPix[i * 4 + 3]! > 24 ? 0 : 255;
  }

  const feeds: Record<string, unknown> = {
    [session.inputNames[0]!]: new ort.Tensor("uint8", imgData, [1, 3, size, size]),
    [session.inputNames[1]!]: new ort.Tensor("uint8", mData, [1, 1, size, size]),
  };
  const out = await session.run(feeds);
  const tensor = out[session.outputNames[0]!]!;
  const outCan = makeCanvas(size, size);
  const outCtx = ctx2d(outCan);
  const outImg = outCtx.createImageData(size, size);
  for (let i = 0; i < plane; i++) {
    outImg.data[i * 4] = Number(tensor.data[i] ?? 0);
    outImg.data[i * 4 + 1] = Number(tensor.data[plane + i] ?? 0);
    outImg.data[i * 4 + 2] = Number(tensor.data[plane * 2 + i] ?? 0);
    outImg.data[i * 4 + 3] = 255;
  }
  outCtx.putImageData(outImg, 0, 0);

  const patch = compositeMaskedPatch(outCan, bx, by, bw, bh, mask, Math.max(2, featherPx));
  return {
    ...patch,
    label: wt("builtin.genFill.miganLabel"),
    model: wt("builtin.genFill.miganModel"),
    cost: wt("builtin.genFill.freeCost"),
  };
}
