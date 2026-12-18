/**
 * Engine Clone Stamp & Spot Healing Brush thuần client (0đ) trên ImageData.
 * Mọi nét vẽ được ghi vào layer Retouch riêng (non-destructive).
 */

export type RetouchBrushKind = "heal" | "clone";

export interface RetouchBrushOptions {
  radius: number;
  /** Độ cứng viền cọ: 0 (rất mềm) → 1 (sắc nét). */
  hardness: number;
  /** Độ mờ 0.05..1. */
  opacity: number;
  /** Clone Stamp: nguồn trượt cùng con trỏ (true) hay cố định tại điểm đặt (false). */
  aligned?: boolean;
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

/** Trọng số mượt theo khoảng cách chuẩn hoá d ∈ [0, 1] và hardness ∈ [0, 1]. */
function radialWeight(normDist: number, hardness: number): number {
  if (normDist >= 1) return 0;
  const h = Math.max(0, Math.min(0.98, hardness));
  if (normDist <= h) return 1;
  const t = 1 - (normDist - h) / (1 - h);
  return t * t * (3 - 2 * t);
}

/** Ghép 1 pixel (sr, sg, sb, sa ∈ 0..255) với hệ số weight ∈ [0, 1] vào dst theo source-over. */
function blendPixel(
  dst: Uint8ClampedArray,
  idx: number,
  sr: number,
  sg: number,
  sb: number,
  saNorm: number,
): void {
  if (saNorm <= 0.001) return;
  const da = (dst[idx + 3] ?? 0) / 255;
  const outA = saNorm + da * (1 - saNorm);
  if (outA <= 1e-4) return;
  const dr = dst[idx] ?? 0;
  const dg = dst[idx + 1] ?? 0;
  const db = dst[idx + 2] ?? 0;
  dst[idx] = clampByte((sr * saNorm + dr * da * (1 - saNorm)) / outA);
  dst[idx + 1] = clampByte((sg * saNorm + dg * da * (1 - saNorm)) / outA);
  dst[idx + 2] = clampByte((sb * saNorm + db * da * (1 - saNorm)) / outA);
  dst[idx + 3] = clampByte(outA * 255);
}

/** Chấm 1 điểm Clone Stamp từ (srcX, srcY) của nguồn vào (dstX, dstY) của layer Retouch. */
export function stampCloneDab(
  src: Uint8ClampedArray,
  dst: Uint8ClampedArray,
  width: number,
  height: number,
  dstX: number,
  dstY: number,
  srcX: number,
  srcY: number,
  opts: RetouchBrushOptions,
): void {
  const r = Math.max(2, opts.radius);
  const rCeil = Math.ceil(r);
  const minX = Math.max(0, Math.floor(dstX - rCeil));
  const maxX = Math.min(width - 1, Math.ceil(dstX + rCeil));
  const minY = Math.max(0, Math.floor(dstY - rCeil));
  const maxY = Math.min(height - 1, Math.ceil(dstY + rCeil));
  const opacity = Math.max(0.05, Math.min(1, opts.opacity));
  const hardness = Math.max(0, Math.min(1, opts.hardness));

  for (let y = minY; y <= maxY; y++) {
    const dy = y - dstY;
    const sy = Math.round(srcY + dy);
    if (sy < 0 || sy >= height) continue;
    for (let x = minX; x <= maxX; x++) {
      const dx = x - dstX;
      const dist = Math.hypot(dx, dy);
      if (dist >= r) continue;
      const sx = Math.round(srcX + dx);
      if (sx < 0 || sx >= width) continue;
      const w = radialWeight(dist / r, hardness) * opacity;
      if (w <= 0.001) continue;

      const sIdx = (sy * width + sx) * 4;
      const sAlpha = (src[sIdx + 3] ?? 255) / 255;
      if (sAlpha <= 0.01) continue;
      const dIdx = (y * width + x) * 4;
      blendPixel(
        dst,
        dIdx,
        src[sIdx]!,
        src[sIdx + 1]!,
        src[sIdx + 2]!,
        w * sAlpha,
      );
    }
  }
}

/** Vẽ 1 đoạn Clone Stamp từ `from` đến `to` với độ lệch nguồn `offset = src - dst`. */
export function stampCloneLine(
  src: Uint8ClampedArray,
  dst: Uint8ClampedArray,
  width: number,
  height: number,
  from: { x: number; y: number },
  to: { x: number; y: number },
  offset: { x: number; y: number },
  opts: RetouchBrushOptions,
): void {
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  const step = Math.max(1.5, opts.radius * 0.28);
  const count = Math.max(1, Math.ceil(dist / step));
  for (let i = 0; i <= count; i++) {
    const t = count === 0 ? 1 : i / count;
    const x = from.x + (to.x - from.x) * t;
    const y = from.y + (to.y - from.y) * t;
    stampCloneDab(src, dst, width, height, x, y, x + offset.x, y + offset.y, opts);
  }
}

/**
 * Spot Healing Brush (vá 1 chạm/kéo): lấy mẫu vành biên xung quanh vùng cọ,
 * khớp mặt phẳng màu cục bộ (màu trung bình + gradient X/Y) cộng chi tiết kết cấu nhẹ
 * từ vùng sạch lân cận, sau đó hoà mềm vào layer Retouch (và cập nhật working copy).
 */
export function applySpotHealDab(
  working: Uint8ClampedArray,
  dst: Uint8ClampedArray,
  width: number,
  height: number,
  cx: number,
  cy: number,
  opts: RetouchBrushOptions,
): void {
  const r = Math.max(3, opts.radius);
  const outer = r + Math.max(4, Math.round(r * 0.55));
  const minX = Math.max(0, Math.floor(cx - outer));
  const maxX = Math.min(width - 1, Math.ceil(cx + outer));
  const minY = Math.max(0, Math.floor(cy - outer));
  const maxY = Math.min(height - 1, Math.ceil(cy + outer));

  // Bước 1: thu mẫu trên vành biên r <= dist <= outer để fit mặt phẳng màu c(dx, dy) = m + gx*dx + gy*dy.
  let count = 0;
  let sumR = 0, sumG = 0, sumB = 0;
  let sumXX = 0, sumYY = 0;
  let sumRX = 0, sumRY = 0;
  let sumGX = 0, sumGY = 0;
  let sumBX = 0, sumBY = 0;

  // Thu thêm 4 góc vành biên để chọn nguồn texture sạch nhất (phương sai nhỏ nhất).
  const ringSamples: { dx: number; dy: number; r: number; g: number; b: number }[] = [];

  for (let y = minY; y <= maxY; y++) {
    const dy = y - cy;
    for (let x = minX; x <= maxX; x++) {
      const dx = x - cx;
      const dist = Math.hypot(dx, dy);
      if (dist < r || dist > outer) continue;
      const idx = (y * width + x) * 4;
      if ((working[idx + 3] ?? 0) < 32) continue;
      const pr = working[idx]!;
      const pg = working[idx + 1]!;
      const pb = working[idx + 2]!;
      sumR += pr;
      sumG += pg;
      sumB += pb;
      sumXX += dx * dx;
      sumYY += dy * dy;
      sumRX += pr * dx;
      sumRY += pr * dy;
      sumGX += pg * dx;
      sumGY += pg * dy;
      sumBX += pb * dx;
      sumBY += pb * dy;
      count++;
      ringSamples.push({ dx, dy, r: pr, g: pg, b: pb });
    }
  }
  if (count === 0) return;

  const meanR = sumR / count;
  const meanG = sumG / count;
  const meanB = sumB / count;

  // Loại bỏ outlier (pixel biên quá khác biệt như cạnh vật thể gần đó) và tính lại trung bình + gradient.
  let fCount = 0;
  let fR = 0, fG = 0, fB = 0;
  let fXX = 0, fYY = 0;
  let fRX = 0, fRY = 0, fGX = 0, fGY = 0, fBX = 0, fBY = 0;
  const tolSq = 95 * 95 * 3;
  for (const s of ringSamples) {
    const dSq =
      (s.r - meanR) * (s.r - meanR) +
      (s.g - meanG) * (s.g - meanG) +
      (s.b - meanB) * (s.b - meanB);
    if (dSq > tolSq) continue;
    fR += s.r;
    fG += s.g;
    fB += s.b;
    fXX += s.dx * s.dx;
    fYY += s.dy * s.dy;
    fRX += (s.r - meanR) * s.dx;
    fRY += (s.r - meanR) * s.dy;
    fGX += (s.g - meanG) * s.dx;
    fGY += (s.g - meanG) * s.dy;
    fBX += (s.b - meanB) * s.dx;
    fBY += (s.b - meanB) * s.dy;
    fCount++;
  }
  const baseR = fCount > 4 ? fR / fCount : meanR;
  const baseG = fCount > 4 ? fG / fCount : meanG;
  const baseB = fCount > 4 ? fB / fCount : meanB;
  const gradScale = 0.75;
  const rGx = fXX > 1 ? (fRX / fXX) * gradScale : 0;
  const rGy = fYY > 1 ? (fRY / fYY) * gradScale : 0;
  const gGx = fXX > 1 ? (fGX / fXX) * gradScale : 0;
  const gGy = fYY > 1 ? (fGY / fYY) * gradScale : 0;
  const bGx = fXX > 1 ? (fBX / fXX) * gradScale : 0;
  const bGy = fYY > 1 ? (fBY / fYY) * gradScale : 0;

  // Chọn offset lấy chi tiết hạt nhẹ từ phía bên sạch nhất (cách 1.5*r).
  const candidateOffsets = [
    { ox: Math.round(r * 1.45), oy: 0 },
    { ox: -Math.round(r * 1.45), oy: 0 },
    { ox: 0, oy: Math.round(r * 1.45) },
    { ox: 0, oy: -Math.round(r * 1.45) },
  ];
  let bestOff = candidateOffsets[0]!;
  let bestErr = Number.POSITIVE_INFINITY;
  for (const off of candidateOffsets) {
    const tx = Math.round(cx + off.ox);
    const ty = Math.round(cy + off.oy);
    if (tx < 2 || ty < 2 || tx >= width - 2 || ty >= height - 2) continue;
    const idx = (ty * width + tx) * 4;
    const err =
      Math.abs(working[idx]! - baseR) +
      Math.abs(working[idx + 1]! - baseG) +
      Math.abs(working[idx + 2]! - baseB);
    if (err < bestErr) {
      bestErr = err;
      bestOff = off;
    }
  }

  // Tính trung bình màu tại vùng texture mẫu để tách riêng phần high-frequency (hạt/chi tiết).
  const txBase = Math.round(cx + bestOff.ox);
  const tyBase = Math.round(cy + bestOff.oy);
  let tR = baseR, tG = baseG, tB = baseB;
  if (txBase >= 0 && tyBase >= 0 && txBase < width && tyBase < height) {
    const idx = (tyBase * width + txBase) * 4;
    tR = working[idx]!;
    tG = working[idx + 1]!;
    tB = working[idx + 2]!;
  }

  const opacity = Math.max(0.05, Math.min(1, opts.opacity));
  const hardness = Math.max(0, Math.min(0.85, opts.hardness));
  const inMinX = Math.max(0, Math.floor(cx - r));
  const inMaxX = Math.min(width - 1, Math.ceil(cx + r));
  const inMinY = Math.max(0, Math.floor(cy - r));
  const inMaxY = Math.min(height - 1, Math.ceil(cy + r));

  for (let y = inMinY; y <= inMaxY; y++) {
    const dy = y - cy;
    for (let x = inMinX; x <= inMaxX; x++) {
      const dx = x - cx;
      const dist = Math.hypot(dx, dy);
      if (dist >= r) continue;
      const w = radialWeight(dist / r, hardness) * opacity;
      if (w <= 0.001) continue;

      let nr = baseR + rGx * dx + rGy * dy;
      let ng = baseG + gGx * dx + gGy * dy;
      let nb = baseB + bGx * dx + bGy * dy;

      // Cộng chi tiết high-frequency nhẹ (30%) từ vùng sạch lân cận để không bị bệt nhựa.
      const sx = Math.round(x + bestOff.ox);
      const sy = Math.round(y + bestOff.oy);
      if (sx >= 0 && sy >= 0 && sx < width && sy < height) {
        const sIdx = (sy * width + sx) * 4;
        const hf = 0.28;
        nr += (working[sIdx]! - tR) * hf;
        ng += (working[sIdx + 1]! - tG) * hf;
        nb += (working[sIdx + 2]! - tB) * hf;
      }

      const dIdx = (y * width + x) * 4;
      const cr = clampByte(nr);
      const cg = clampByte(ng);
      const cb = clampByte(nb);
      blendPixel(dst, dIdx, cr, cg, cb, w);
      blendPixel(working, dIdx, cr, cg, cb, w);
    }
  }
}

/** Vá dọc theo chuỗi điểm (1 chạm hoặc kéo nét). */
export function applySpotHealLine(
  working: Uint8ClampedArray,
  dst: Uint8ClampedArray,
  width: number,
  height: number,
  from: { x: number; y: number },
  to: { x: number; y: number },
  opts: RetouchBrushOptions,
): void {
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  const step = Math.max(2, opts.radius * 0.45);
  const count = Math.max(1, Math.ceil(dist / step));
  for (let i = 0; i <= count; i++) {
    const t = count === 0 ? 1 : i / count;
    applySpotHealDab(
      working,
      dst,
      width,
      height,
      from.x + (to.x - from.x) * t,
      from.y + (to.y - from.y) * t,
      opts,
    );
  }
}
