/**
 * Engine Retouch chân dung thuần client (0đ):
 * - Nhận diện 2 tầng: MediaPipe Face Landmarker (lazy CDN, 478 landmarks, Apache-2.0)
 *   → fallback BlazeFace self-host (225 KB) + lọc da YCbCr khi offline.
 * - Mịn da giữ nét (surface-blur/bilateral), sáng mặt, sáng mắt, trắng răng, xoá mắt đỏ, mờ nền nhẹ.
 */

import { ctx2d, makeCanvas } from "./canvas";
import { wt } from "../i18n/locale";

export interface Pt {
  x: number;
  y: number;
}

export interface DetectedFace {
  box: { x: number; y: number; w: number; h: number };
  oval: Pt[];
  leftEye: Pt[];
  rightEye: Pt[];
  leftBrow: Pt[];
  rightBrow: Pt[];
  mouthOuter: Pt[];
  mouthInner: Pt[];
  pupils: { x: number; y: number; r: number }[];
  source: "landmarker" | "blazeface";
}

export interface PortraitOptions {
  /** Mịn da giữ nét: 0..100 */
  skinSmooth: number;
  /** Sáng khuôn mặt: -30..50 */
  faceBright: number;
  /** Sáng mắt: 0..100 */
  eyeBright: number;
  /** Trắng răng: 0..100 */
  teethWhiten: number;
  /** Tự động xoá mắt đỏ theo điểm đồng tử */
  redEyeAuto: boolean;
  /** Điểm click tay để xoá mắt đỏ (toạ độ chuẩn hoá 0..1) */
  redEyePoints: { x: number; y: number; r: number }[];
  /** Làm mờ nền chân dung: 0..24 px */
  bgBlur: number;
}

export const DEFAULT_PORTRAIT: PortraitOptions = {
  skinSmooth: 0,
  faceBright: 0,
  eyeBright: 0,
  teethWhiten: 0,
  redEyeAuto: false,
  redEyePoints: [],
  bgBlur: 0,
};

const WASM_CDN = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm";
const LANDMARKER_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

const OVAL_IDX = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378,
  400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21,
  54, 103, 67, 109,
];
const LEFT_EYE_IDX = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246];
const RIGHT_EYE_IDX = [263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466];
const LEFT_BROW_IDX = [70, 63, 105, 66, 107, 55, 65, 52, 53, 46];
const RIGHT_BROW_IDX = [300, 293, 334, 296, 336, 285, 295, 282, 283, 276];
const MOUTH_OUTER_IDX = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185];
const MOUTH_INNER_IDX = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191];

let landmarkerCache: Promise<unknown> | null = null;
let blazefaceCache: Promise<unknown> | null = null;

function ellipsePoly(cx: number, cy: number, rx: number, ry: number, steps = 20): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    pts.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry });
  }
  return pts;
}

function centerOf(pts: Pt[]): { x: number; y: number; r: number } | null {
  if (pts.length === 0) return null;
  let sx = 0, sy = 0;
  let minX = Infinity, maxX = -Infinity;
  for (const p of pts) {
    sx += p.x;
    sy += p.y;
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
  }
  return {
    x: sx / pts.length,
    y: sy / pts.length,
    r: Math.max(0.008, (maxX - minX) * 0.32),
  };
}

/**
 * Phát hiện khuôn mặt bằng Face Landmarker (lazy CDN); nếu lỗi/offline tự chuyển sang BlazeFace self-host.
 * Trả về danh sách khuôn mặt theo toạ độ chuẩn hoá 0..1 và tên engine đã dùng.
 */
export async function detectPortraitFaces(
  source: HTMLImageElement | HTMLCanvasElement | ImageBitmap,
  onStatus?: (msg: string) => void,
): Promise<{ faces: DetectedFace[]; engine: "landmarker" | "blazeface" | "none" }> {
  const sw = "naturalWidth" in source ? source.naturalWidth : source.width;
  const sh = "naturalHeight" in source ? source.naturalHeight : source.height;
  if (!sw || !sh) return { faces: [], engine: "none" };

  // Downscale ảnh phân tích về <= 800px để nhanh và nhẹ RAM.
  const scale = Math.min(1, 800 / Math.max(sw, sh));
  const can = makeCanvas(Math.max(1, Math.round(sw * scale)), Math.max(1, Math.round(sh * scale)));
  ctx2d(can).drawImage(source, 0, 0, can.width, can.height);

  try {
    onStatus?.(wt("builtin.portrait.loadingLandmarker"));
    const mp = await import("@mediapipe/tasks-vision");
    if (!landmarkerCache) {
      landmarkerCache = (async () => {
        const fileset = await mp.FilesetResolver.forVisionTasks(WASM_CDN);
        return mp.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: LANDMARKER_URL },
          runningMode: "IMAGE",
          numFaces: 4,
          outputFaceBlendshapes: false,
          outputFacialTransformationMatrixes: false,
        });
      })().catch((err) => {
        landmarkerCache = null;
        throw err;
      });
    }
    const landmarker = (await landmarkerCache) as {
      detect(img: HTMLCanvasElement): { faceLandmarks?: Array<Array<{ x: number; y: number }>> };
    };
    onStatus?.(wt("builtin.portrait.analyzingLandmarks"));
    const res = landmarker.detect(can);
    const list = res.faceLandmarks ?? [];
    const faces: DetectedFace[] = list.map((lm) => {
      const pick = (indices: number[]) =>
        indices
          .map((i) => lm[i])
          .filter((p): p is { x: number; y: number } => Boolean(p))
          .map((p) => ({ x: p.x, y: p.y }));
      const oval = pick(OVAL_IDX);
      let minX = 1, minY = 1, maxX = 0, maxY = 0;
      for (const p of oval) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      const leftEye = pick(LEFT_EYE_IDX);
      const rightEye = pick(RIGHT_EYE_IDX);
      const pupils = [centerOf(leftEye), centerOf(rightEye)].filter(
        (p): p is NonNullable<typeof p> => Boolean(p),
      );
      return {
        box: { x: minX, y: minY, w: Math.max(0.01, maxX - minX), h: Math.max(0.01, maxY - minY) },
        oval,
        leftEye,
        rightEye,
        leftBrow: pick(LEFT_BROW_IDX),
        rightBrow: pick(RIGHT_BROW_IDX),
        mouthOuter: pick(MOUTH_OUTER_IDX),
        mouthInner: pick(MOUTH_INNER_IDX),
        pupils,
        source: "landmarker",
      };
    });
    return { faces, engine: "landmarker" };
  } catch {
    // Fallback sang BlazeFace self-host (225 KB).
    try {
      onStatus?.(wt("builtin.portrait.fallbackBlazeFace"));
      const mp = await import("@mediapipe/tasks-vision");
      if (!blazefaceCache) {
        blazefaceCache = (async () => {
          const fileset = await mp.FilesetResolver.forVisionTasks(WASM_CDN);
          return mp.FaceDetector.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: "/models/blaze_face_short_range.tflite" },
            runningMode: "IMAGE",
            minDetectionConfidence: 0.45,
          });
        })().catch((err) => {
          blazefaceCache = null;
          throw err;
        });
      }
      const detector = (await blazefaceCache) as {
        detect(img: HTMLCanvasElement): {
          detections?: Array<{
            boundingBox?: { originX: number; originY: number; width: number; height: number };
            keypoints?: Array<{ x: number; y: number }>;
          }>;
        };
      };
      const res = detector.detect(can);
      const faces: DetectedFace[] = (res.detections ?? [])
        .filter((d) => Boolean(d.boundingBox))
        .map((d) => {
          const b = d.boundingBox!;
          const x = b.originX / can.width;
          const y = b.originY / can.height;
          const w = b.width / can.width;
          const h = b.height / can.height;
          const kp = d.keypoints ?? [];
          const rEye = kp[0] ? { x: kp[0].x, y: kp[0].y } : { x: x + w * 0.32, y: y + h * 0.38 };
          const lEye = kp[1] ? { x: kp[1].x, y: kp[1].y } : { x: x + w * 0.68, y: y + h * 0.38 };
          const mouth = kp[3] ? { x: kp[3].x, y: kp[3].y } : { x: x + w * 0.5, y: y + h * 0.74 };
          return {
            box: { x, y, w, h },
            oval: ellipsePoly(x + w / 2, y + h / 2, w * 0.48, h * 0.55),
            leftEye: ellipsePoly(lEye.x, lEye.y, w * 0.12, h * 0.06, 12),
            rightEye: ellipsePoly(rEye.x, rEye.y, w * 0.12, h * 0.06, 12),
            leftBrow: [],
            rightBrow: [],
            mouthOuter: ellipsePoly(mouth.x, mouth.y, w * 0.18, h * 0.08, 12),
            mouthInner: ellipsePoly(mouth.x, mouth.y, w * 0.13, h * 0.05, 12),
            pupils: [
              { x: lEye.x, y: lEye.y, r: Math.max(0.01, w * 0.07) },
              { x: rEye.x, y: rEye.y, r: Math.max(0.01, w * 0.07) },
            ],
            source: "blazeface",
          };
        });
      return { faces, engine: "blazeface" };
    } catch {
      return { faces: [], engine: "none" };
    }
  }
}

function tracePoly(ctx: CanvasRenderingContext2D, pts: Pt[], w: number, h: number): void {
  if (pts.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(pts[0]!.x * w, pts[0]!.y * h);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i]!.x * w, pts[i]!.y * h);
  ctx.closePath();
}

function buildMask(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
  blurPx = 0,
): Uint8Array {
  const can = makeCanvas(w, h);
  const ctx = ctx2d(can);
  if (blurPx > 0) ctx.filter = `blur(${blurPx}px)`;
  draw(ctx);
  ctx.filter = "none";
  const img = ctx.getImageData(0, 0, w, h).data;
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = img[i * 4 + 3] ?? 0;
  return out;
}

/** Xác suất màu da theo không gian YCbCr (0..1), hoạt động cho nhiều tông da. */
function skinFactor(r: number, g: number, b: number): number {
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  const inCb = cb >= 72 && cb <= 132;
  const inCr = cr >= 128 && cr <= 180;
  if (!inCb || !inCr) return 0;
  const dCb = Math.abs(cb - 102) / 30;
  const dCr = Math.abs(cr - 154) / 26;
  return Math.max(0, Math.min(1, 1 - Math.max(dCb, dCr) * 0.45));
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

/** Render ảnh đã retouch chân dung (hỗ trợ maxDim cho preview mượt). */
export function renderPortraitRetouch(
  source: HTMLImageElement | HTMLCanvasElement | ImageBitmap,
  faces: DetectedFace[],
  options: PortraitOptions,
  maxDim?: number,
): HTMLCanvasElement {
  const sw = "naturalWidth" in source ? source.naturalWidth : source.width;
  const sh = "naturalHeight" in source ? source.naturalHeight : source.height;
  const scale = maxDim && Math.max(sw, sh) > maxDim ? maxDim / Math.max(sw, sh) : 1;
  const w = Math.max(1, Math.round(sw * scale));
  const h = Math.max(1, Math.round(sh * scale));

  const out = makeCanvas(w, h);
  const ctx = ctx2d(out);
  ctx.drawImage(source, 0, 0, w, h);

  // 1. Làm mờ hậu cảnh nhẹ quanh khuôn mặt (nếu bật).
  if (options.bgBlur > 0 && faces.length > 0) {
    const blurCan = makeCanvas(w, h);
    const bCtx = ctx2d(blurCan);
    bCtx.filter = `blur(${Math.max(1, Math.round(options.bgBlur * scale))}px)`;
    bCtx.drawImage(source, -w * 0.03, -h * 0.03, w * 1.06, h * 1.06);
    bCtx.filter = "none";

    const keepMask = makeCanvas(w, h);
    const kCtx = ctx2d(keepMask);
    kCtx.filter = `blur(${Math.max(12, Math.round(Math.min(w, h) * 0.05))}px)`;
    kCtx.fillStyle = "#ffffff";
    for (const f of faces) {
      // Giữ mặt + vai phía dưới.
      const cx = (f.box.x + f.box.w / 2) * w;
      const cy = (f.box.y + f.box.h * 0.65) * h;
      kCtx.beginPath();
      kCtx.ellipse(cx, cy, f.box.w * w * 1.15, f.box.h * h * 1.45, 0, 0, Math.PI * 2);
      kCtx.fill();
    }
    kCtx.filter = "none";

    const sharp = makeCanvas(w, h);
    const shCtx = ctx2d(sharp);
    shCtx.drawImage(out, 0, 0);
    shCtx.globalCompositeOperation = "destination-in";
    shCtx.drawImage(keepMask, 0, 0);

    ctx.drawImage(blurCan, 0, 0);
    ctx.drawImage(sharp, 0, 0);
  }

  const hasPixelOps =
    options.skinSmooth > 0 ||
    options.faceBright !== 0 ||
    options.eyeBright > 0 ||
    options.teethWhiten > 0 ||
    options.redEyeAuto ||
    options.redEyePoints.length > 0;

  if (!hasPixelOps) return out;

  const img = ctx.getImageData(0, 0, w, h);
  const data = img.data;

  // 2. Mịn da giữ nét (surface-blur: chỉ trộn pixel gần tông màu để giữ nét mắt/tóc/viền).
  if (options.skinSmooth > 0) {
    const strength = Math.min(1, options.skinSmooth / 100);
    const blurRadius = Math.max(2, Math.round((2 + strength * 5) * scale));
    const blurCan = makeCanvas(w, h);
    const bCtx = ctx2d(blurCan);
    bCtx.filter = `blur(${blurRadius}px)`;
    bCtx.drawImage(out, 0, 0);
    bCtx.filter = "none";
    const blurData = bCtx.getImageData(0, 0, w, h).data;

    const skinMask =
      faces.length > 0
        ? buildMask(
            w,
            h,
            (mCtx) => {
              mCtx.fillStyle = "#ffffff";
              for (const f of faces) {
                tracePoly(mCtx, f.oval, w, h);
                mCtx.fill();
              }
              // Trừ mắt, lông mày, miệng để giữ nét sắc tuyệt đối.
              mCtx.globalCompositeOperation = "destination-out";
              for (const f of faces) {
                for (const poly of [f.leftEye, f.rightEye, f.leftBrow, f.rightBrow, f.mouthOuter]) {
                  if (poly.length >= 3) {
                    tracePoly(mCtx, poly, w, h);
                    mCtx.fill();
                  }
                }
              }
            },
            Math.max(2, Math.round(4 * scale)),
          )
        : null;

    const edgeTol = 26 + strength * 24;
    for (let i = 0; i < w * h; i++) {
      const o = i * 4;
      const r = data[o]!;
      const g = data[o + 1]!;
      const b = data[o + 2]!;
      const regionW = skinMask ? skinMask[i]! / 255 : 1;
      if (regionW <= 0.01) continue;
      // Khi có mặt nạ từ Face Landmarker vẫn nhân nhẹ skinFactor để tránh làm mờ tóc/kính.
      const sf = skinFactor(r, g, b);
      const maskW = skinMask ? regionW * (0.35 + 0.65 * sf) : sf;
      if (maskW <= 0.01) continue;

      const br = blurData[o]!;
      const bg = blurData[o + 1]!;
      const bb = blurData[o + 2]!;
      const diff = (Math.abs(r - br) + Math.abs(g - bg) + Math.abs(b - bb)) / 3;
      const edgeKeep = Math.max(0, 1 - diff / edgeTol);
      const alpha = strength * 0.78 * maskW * edgeKeep;
      if (alpha <= 0.005) continue;

      data[o] = clampByte(r + (br - r) * alpha);
      data[o + 1] = clampByte(g + (bg - g) * alpha);
      data[o + 2] = clampByte(b + (bb - b) * alpha);
    }
  }

  // 3. Sáng khuôn mặt.
  if (options.faceBright !== 0) {
    const faceMask =
      faces.length > 0
        ? buildMask(
            w,
            h,
            (mCtx) => {
              mCtx.fillStyle = "#ffffff";
              for (const f of faces) {
                tracePoly(mCtx, f.oval, w, h);
                mCtx.fill();
              }
            },
            Math.max(6, Math.round(14 * scale)),
          )
        : null;
    const lift = (options.faceBright / 100) * 0.55;
    for (let i = 0; i < w * h; i++) {
      const m = faceMask ? faceMask[i]! / 255 : 1;
      if (m <= 0.01) continue;
      const factor = 1 + lift * m;
      const o = i * 4;
      data[o] = clampByte(data[o]! * factor);
      data[o + 1] = clampByte(data[o + 1]! * factor);
      data[o + 2] = clampByte(data[o + 2]! * factor);
    }
  }

  // 4. Sáng mắt.
  if (options.eyeBright > 0 && faces.length > 0) {
    const eyeMask = buildMask(
      w,
      h,
      (mCtx) => {
        mCtx.fillStyle = "#ffffff";
        for (const f of faces) {
          tracePoly(mCtx, f.leftEye, w, h);
          mCtx.fill();
          tracePoly(mCtx, f.rightEye, w, h);
          mCtx.fill();
        }
      },
      Math.max(1, Math.round(2 * scale)),
    );
    const amount = (options.eyeBright / 100) * 0.35;
    for (let i = 0; i < w * h; i++) {
      const m = eyeMask[i]! / 255;
      if (m <= 0.01) continue;
      const o = i * 4;
      const f = 1 + amount * m;
      // Nâng nhẹ tương phản + sáng vùng tròng mắt.
      data[o] = clampByte((data[o]! - 110) * (1 + amount * 0.35 * m) + 110 * f);
      data[o + 1] = clampByte((data[o + 1]! - 110) * (1 + amount * 0.35 * m) + 110 * f);
      data[o + 2] = clampByte((data[o + 2]! - 110) * (1 + amount * 0.35 * m) + 110 * f);
    }
  }

  // 5. Trắng răng (giảm vàng & sáng nhẹ bên trong vùng miệng).
  if (options.teethWhiten > 0 && faces.length > 0) {
    const mouthMask = buildMask(
      w,
      h,
      (mCtx) => {
        mCtx.fillStyle = "#ffffff";
        for (const f of faces) {
          const poly = f.mouthInner.length >= 3 ? f.mouthInner : f.mouthOuter;
          tracePoly(mCtx, poly, w, h);
          mCtx.fill();
        }
      },
      Math.max(1, Math.round(2 * scale)),
    );
    const amt = options.teethWhiten / 100;
    for (let i = 0; i < w * h; i++) {
      const m = mouthMask[i]! / 255;
      if (m <= 0.02) continue;
      const o = i * 4;
      const r = data[o]!;
      const g = data[o + 1]!;
      const b = data[o + 2]!;
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      // Chỉ tác động lên pixel sáng (răng), bỏ qua vùng tối/môi đỏ đậm.
      if (lum < 95 || r - g > 48) continue;
      const gray = lum;
      const desat = 0.55 * amt * m;
      const boost = 1 + 0.14 * amt * m;
      data[o] = clampByte((r + (gray - r) * desat) * boost);
      data[o + 1] = clampByte((g + (gray - g) * desat) * boost);
      data[o + 2] = clampByte((b + (gray - b) * desat) * boost + 8 * amt * m);
    }
  }

  // 6. Xoá mắt đỏ (auto từ đồng tử + điểm click tay).
  const redTargets: { x: number; y: number; r: number }[] = [
    ...options.redEyePoints,
    ...(options.redEyeAuto ? faces.flatMap((f) => f.pupils) : []),
  ];
  for (const pt of redTargets) {
    const cx = pt.x * w;
    const cy = pt.y * h;
    const rad = Math.max(4, pt.r * Math.max(w, h));
    const minX = Math.max(0, Math.floor(cx - rad));
    const maxX = Math.min(w - 1, Math.ceil(cx + rad));
    const minY = Math.max(0, Math.floor(cy - rad));
    const maxY = Math.min(h - 1, Math.ceil(cy + rad));
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d > rad) continue;
        const o = (y * w + x) * 4;
        const r = data[o]!;
        const g = data[o + 1]!;
        const b = data[o + 2]!;
        const gb = (g + b) / 2;
        if (r > 85 && r > gb * 1.48) {
          const wFalloff = Math.max(0, Math.min(1, 1 - (d / rad) * 0.45));
          const targetR = gb * 0.9;
          data[o] = clampByte(r + (targetR - r) * wFalloff);
        }
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  return out;
}
