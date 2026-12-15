/**
 * Engine nắn thẳng (Straighten) và chỉnh phối cảnh 4 góc (Perspective Homography)
 * chạy 100% client bằng Canvas 2D + biến đổi song tuyến tính (bilinear).
 */

import { ctx2d, makeCanvas } from "./canvas";

export interface NormPoint {
  x: number;
  y: number;
}

/** 4 góc theo thứ tự kim đồng hồ: trên-trái, trên-phải, dưới-phải, dưới-trái (0..1). */
export type QuadCorners = [NormPoint, NormPoint, NormPoint, NormPoint];

export const DEFAULT_CORNERS: QuadCorners = [
  { x: 0.08, y: 0.08 },
  { x: 0.92, y: 0.08 },
  { x: 0.92, y: 0.92 },
  { x: 0.08, y: 0.92 },
];

export interface StraightenOptions {
  /** Góc xoay từ -45° đến +45°. */
  angleDeg: number;
  /** Tự cắt khung nội tiếp để không lộ viền trống 4 góc. */
  autoCrop: boolean;
  /** Màu nền khi tắt autoCrop (rỗng = trong suốt). */
  background?: string;
}

/** Tính kích thước khung cắt nội tiếp sau khi xoay góc `angleDeg`. */
export function straightenDimensions(
  width: number,
  height: number,
  angleDeg: number,
  autoCrop: boolean,
): { width: number; height: number } {
  const rad = (Math.abs(angleDeg) * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  if (autoCrop) {
    const scale = Math.min(
      width / Math.max(1e-6, width * c + height * s),
      height / Math.max(1e-6, height * c + width * s),
    );
    return {
      width: Math.max(1, Math.round(width * scale)),
      height: Math.max(1, Math.round(height * scale)),
    };
  }
  return {
    width: Math.max(1, Math.ceil(width * c + height * s)),
    height: Math.max(1, Math.ceil(height * c + width * s)),
  };
}

/** Nắn thẳng ảnh theo góc xoay mịn. */
export function renderStraighten(
  source: HTMLImageElement | HTMLCanvasElement | ImageBitmap,
  options: StraightenOptions,
): HTMLCanvasElement {
  const sw = "naturalWidth" in source ? source.naturalWidth : source.width;
  const sh = "naturalHeight" in source ? source.naturalHeight : source.height;
  const angle = Math.max(-45, Math.min(45, options.angleDeg));
  const dims = straightenDimensions(sw, sh, angle, options.autoCrop);
  const canvas = makeCanvas(dims.width, dims.height);
  const ctx = ctx2d(canvas);

  if (!options.autoCrop && options.background) {
    ctx.fillStyle = options.background;
    ctx.fillRect(0, 0, dims.width, dims.height);
  }

  ctx.save();
  ctx.translate(dims.width / 2, dims.height / 2);
  ctx.rotate((angle * Math.PI) / 180);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, -sw / 2, -sh / 2, sw, sh);
  ctx.restore();
  return canvas;
}

/** Giải hệ phương trình tuyến tính A·x = b bằng khử Gauss chọn phần tử trụ. */
function solveLinear8(A: number[][], b: number[]): number[] | null {
  const n = 8;
  const M = A.map((row, i) => [...row, b[i]!]);

  for (let col = 0; col < n; col++) {
    let pivot = col;
    let best = Math.abs(M[col]![col]!);
    for (let r = col + 1; r < n; r++) {
      const val = Math.abs(M[r]![col]!);
      if (val > best) {
        best = val;
        pivot = r;
      }
    }
    if (best < 1e-10) return null;
    if (pivot !== col) {
      const tmp = M[col]!;
      M[col] = M[pivot]!;
      M[pivot] = tmp;
    }

    const div = M[col]![col]!;
    for (let j = col; j <= n; j++) M[col]![j] = M[col]![j]! / div;

    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r]![col]!;
      if (factor === 0) continue;
      for (let j = col; j <= n; j++) {
        M[r]![j] = M[r]![j]! - factor * M[col]![j]!;
      }
    }
  }
  return M.map((row) => row[n]!);
}

/** Ma trận Homography 3×3 (dạng mảng 9 phần tử) ánh xạ 4 điểm dst → 4 điểm src. */
function computeHomography(
  dst: [NormPoint, NormPoint, NormPoint, NormPoint],
  src: [NormPoint, NormPoint, NormPoint, NormPoint],
): number[] | null {
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const x = dst[i]!.x;
    const y = dst[i]!.y;
    const u = src[i]!.x;
    const v = src[i]!.y;
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  const h = solveLinear8(A, b);
  if (!h) return null;
  return [...h, 1];
}

/** Ước lượng kích thước đầu ra (px) từ chiều dài các cạnh của tứ giác 4 góc. */
export function perspectiveDimensions(
  width: number,
  height: number,
  corners: QuadCorners,
): { width: number; height: number } {
  const pts = corners.map((p) => ({ x: p.x * width, y: p.y * height }));
  const dist = (a: NormPoint, b: NormPoint) => Math.hypot(b.x - a.x, b.y - a.y);
  const topW = dist(pts[0]!, pts[1]!);
  const botW = dist(pts[3]!, pts[2]!);
  const leftH = dist(pts[0]!, pts[3]!);
  const rightH = dist(pts[1]!, pts[2]!);
  return {
    width: Math.max(16, Math.min(4096, Math.round(Math.max(topW, botW)))),
    height: Math.max(16, Math.min(4096, Math.round(Math.max(leftH, rightH)))),
  };
}

/** Kiểm tra 4 góc có tạo thành tứ giác lồi hợp lệ (không cắt chéo). */
export function isValidQuad(corners: QuadCorners): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = corners[i]!;
    const b = corners[(i + 1) % 4]!;
    const c = corners[(i + 2) % 4]!;
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-5) return false;
    const s = cross > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (sign !== s) return false;
  }
  return true;
}

/**
 * Biến đổi phối cảnh tứ giác `corners` (0..1) thành ảnh chữ nhật phẳng.
 * Có thể giới hạn `maxDim` khi vẽ preview để kéo 4 góc mượt 60fps.
 */
export function renderPerspective(
  source: HTMLImageElement | HTMLCanvasElement | ImageBitmap,
  corners: QuadCorners,
  maxDim?: number,
): HTMLCanvasElement {
  const sw = "naturalWidth" in source ? source.naturalWidth : source.width;
  const sh = "naturalHeight" in source ? source.naturalHeight : source.height;
  const base = perspectiveDimensions(sw, sh, corners);
  const scale =
    maxDim && Math.max(base.width, base.height) > maxDim
      ? maxDim / Math.max(base.width, base.height)
      : 1;
  const outW = Math.max(16, Math.round(base.width * scale));
  const outH = Math.max(16, Math.round(base.height * scale));

  // Đọc pixel nguồn.
  const srcCanvas = makeCanvas(sw, sh);
  const srcCtx = ctx2d(srcCanvas);
  srcCtx.drawImage(source, 0, 0, sw, sh);
  const srcData = srcCtx.getImageData(0, 0, sw, sh).data;

  const srcPts: [NormPoint, NormPoint, NormPoint, NormPoint] = [
    { x: corners[0].x * (sw - 1), y: corners[0].y * (sh - 1) },
    { x: corners[1].x * (sw - 1), y: corners[1].y * (sh - 1) },
    { x: corners[2].x * (sw - 1), y: corners[2].y * (sh - 1) },
    { x: corners[3].x * (sw - 1), y: corners[3].y * (sh - 1) },
  ];
  const dstPts: [NormPoint, NormPoint, NormPoint, NormPoint] = [
    { x: 0, y: 0 },
    { x: outW - 1, y: 0 },
    { x: outW - 1, y: outH - 1 },
    { x: 0, y: outH - 1 },
  ];

  const H = computeHomography(dstPts, srcPts);
  const outCanvas = makeCanvas(outW, outH);
  const outCtx = ctx2d(outCanvas);
  if (!H) return outCanvas;

  const outImg = outCtx.createImageData(outW, outH);
  const dst = outImg.data;
  const [h0, h1, h2, h3, h4, h5, h6, h7, h8] = H as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const maxX = sw - 1;
  const maxY = sh - 1;

  for (let dy = 0; dy < outH; dy++) {
    const rowOff = dy * outW * 4;
    const h1y = h1 * dy + h2;
    const h4y = h4 * dy + h5;
    const h7y = h7 * dy + h8;

    for (let dx = 0; dx < outW; dx++) {
      const denom = h6 * dx + h7y;
      if (Math.abs(denom) < 1e-8) continue;
      const sx = (h0 * dx + h1y) / denom;
      const sy = (h3 * dx + h4y) / denom;
      if (sx < 0 || sy < 0 || sx > maxX || sy > maxY) continue;

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const x1 = x0 < maxX ? x0 + 1 : maxX;
      const y1 = y0 < maxY ? y0 + 1 : maxY;
      const fx = sx - x0;
      const fy = sy - y0;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const i00 = (y0 * sw + x0) * 4;
      const i10 = (y0 * sw + x1) * 4;
      const i01 = (y1 * sw + x0) * 4;
      const i11 = (y1 * sw + x1) * 4;
      const o = rowOff + dx * 4;

      dst[o] = Math.round(
        srcData[i00]! * w00 +
          srcData[i10]! * w10 +
          srcData[i01]! * w01 +
          srcData[i11]! * w11,
      );
      dst[o + 1] = Math.round(
        srcData[i00 + 1]! * w00 +
          srcData[i10 + 1]! * w10 +
          srcData[i01 + 1]! * w01 +
          srcData[i11 + 1]! * w11,
      );
      dst[o + 2] = Math.round(
        srcData[i00 + 2]! * w00 +
          srcData[i10 + 2]! * w10 +
          srcData[i01 + 2]! * w01 +
          srcData[i11 + 2]! * w11,
      );
      dst[o + 3] = Math.round(
        srcData[i00 + 3]! * w00 +
          srcData[i10 + 3]! * w10 +
          srcData[i01 + 3]! * w01 +
          srcData[i11 + 3]! * w11,
      );
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  return outCanvas;
}
