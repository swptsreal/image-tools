/** Vùng chọn pixel (mask 8-bit theo toạ độ document) dùng cho Edit v2.4. */

export interface SelectionMask {
  width: number;
  height: number;
  /** Alpha 0..255 theo từng pixel, kích thước width*height. */
  data: Uint8Array;
  /** Hộp bao các pixel khác 0. */
  x: number;
  y: number;
  w: number;
  h: number;
}

export type SelectionOp = "new" | "add" | "subtract" | "intersect";

function withBounds(mask: Omit<SelectionMask, "x" | "y" | "w" | "h">): SelectionMask {
  let minX = mask.width;
  let minY = mask.height;
  let maxX = -1;
  let maxY = -1;
  const { data, width, height } = mask;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      if (data[row + x]) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return { ...mask, x: 0, y: 0, w: 0, h: 0 };
  return {
    ...mask,
    x: minX,
    y: minY,
    w: maxX - minX + 1,
    h: maxY - minY + 1,
  };
}

export function emptySelection(width: number, height: number): SelectionMask {
  return { width, height, data: new Uint8Array(width * height), x: 0, y: 0, w: 0, h: 0 };
}

export function hasSelectionPixels(mask: SelectionMask | null | undefined): boolean {
  return Boolean(mask && mask.w > 0 && mask.h > 0);
}

/** Kiểm tra điểm (x, y) theo toạ độ document có nằm trong vùng chọn hay không. */
export function pointInSelection(
  mask: SelectionMask | null | undefined,
  x: number,
  y: number,
): boolean {
  if (!mask || mask.w <= 0 || mask.h <= 0) return false;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  if (ix < mask.x || ix >= mask.x + mask.w || iy < mask.y || iy >= mask.y + mask.h) {
    return false;
  }
  if (ix < 0 || iy < 0 || ix >= mask.width || iy >= mask.height) return false;
  return (mask.data[iy * mask.width + ix] ?? 0) > 0;
}

/** Kẹp độ dịch chuyển (dx, dy) để vùng chọn không bị cắt mất khi kéo sát mép canvas. */
export function clampSelectionDelta(
  mask: SelectionMask,
  dx: number,
  dy: number,
): { dx: number; dy: number } {
  if (mask.w <= 0 || mask.h <= 0) return { dx: 0, dy: 0 };
  const minDx = -mask.x;
  const maxDx = mask.width - (mask.x + mask.w);
  const minDy = -mask.y;
  const maxDy = mask.height - (mask.y + mask.h);
  return {
    dx: Math.max(minDx, Math.min(maxDx, Math.round(dx))),
    dy: Math.max(minDy, Math.min(maxDy, Math.round(dy))),
  };
}

/** Dịch chuyển mask vùng chọn theo vector (dx, dy) pixel. */
export function translateSelection(
  mask: SelectionMask,
  dx: number,
  dy: number,
): SelectionMask {
  const { dx: ox, dy: oy } = clampSelectionDelta(mask, dx, dy);
  if ((ox === 0 && oy === 0) || mask.w <= 0 || mask.h <= 0) return mask;
  const { width, height, data } = mask;
  const next = new Uint8Array(width * height);
  const xEnd = mask.x + mask.w;
  const yEnd = mask.y + mask.h;
  for (let y = mask.y; y < yEnd; y++) {
    const ny = y + oy;
    if (ny < 0 || ny >= height) continue;
    const srcRow = y * width;
    const dstRow = ny * width;
    for (let x = mask.x; x < xEnd; x++) {
      const v = data[srcRow + x] ?? 0;
      if (!v) continue;
      const nx = x + ox;
      if (nx < 0 || nx >= width) continue;
      next[dstRow + nx] = v;
    }
  }
  return {
    width,
    height,
    data: next,
    x: mask.x + ox,
    y: mask.y + oy,
    w: mask.w,
    h: mask.h,
  };
}

function drawMask(
  width: number,
  height: number,
  paint: (ctx: CanvasRenderingContext2D) => void,
): SelectionMask {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return emptySelection(width, height);
  ctx.fillStyle = "#ffffff";
  paint(ctx);
  const img = ctx.getImageData(0, 0, width, height).data;
  const data = new Uint8Array(width * height);
  for (let i = 0; i < data.length; i++) data[i] = img[i * 4 + 3] ?? 0;
  return withBounds({ width, height, data });
}

export function rectSelection(
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): SelectionMask {
  const x = Math.max(0, Math.min(width, Math.round(Math.min(x0, x1))));
  const y = Math.max(0, Math.min(height, Math.round(Math.min(y0, y1))));
  const w = Math.max(0, Math.min(width, Math.round(Math.max(x0, x1))) - x);
  const h = Math.max(0, Math.min(height, Math.round(Math.max(y0, y1))) - y);
  return drawMask(width, height, (ctx) => {
    if (w > 0 && h > 0) ctx.fillRect(x, y, w, h);
  });
}

export function ellipseSelection(
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): SelectionMask {
  const rx = Math.abs(x1 - x0) / 2;
  const ry = Math.abs(y1 - y0) / 2;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  return drawMask(width, height, (ctx) => {
    if (rx > 0 && ry > 0) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

export function lassoSelection(
  width: number,
  height: number,
  points: { x: number; y: number }[],
): SelectionMask {
  if (points.length < 3) return emptySelection(width, height);
  return drawMask(width, height, (ctx) => {
    ctx.beginPath();
    ctx.moveTo(points[0]!.x, points[0]!.y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i]!.x, points[i]!.y);
    ctx.closePath();
    ctx.fill();
  });
}

/** Magic wand: chọn vùng màu tương đồng quanh điểm (x,y) trong ảnh nguồn. */
export function wandSelection(
  image: ImageData,
  x: number,
  y: number,
  tolerance: number,
  contiguous = true,
): SelectionMask {
  const width = image.width;
  const height = image.height;
  const sx = Math.max(0, Math.min(width - 1, Math.floor(x)));
  const sy = Math.max(0, Math.min(height - 1, Math.floor(y)));
  const src = image.data;
  const data = new Uint8Array(width * height);
  const start = (sy * width + sx) * 4;
  const tr = src[start] ?? 0;
  const tg = src[start + 1] ?? 0;
  const tb = src[start + 2] ?? 0;
  const ta = src[start + 3] ?? 0;
  const limit = Math.max(0, tolerance);
  const match = (index: number) => {
    const i = index * 4;
    const dr = Math.abs((src[i] ?? 0) - tr);
    const dg = Math.abs((src[i + 1] ?? 0) - tg);
    const db = Math.abs((src[i + 2] ?? 0) - tb);
    const da = Math.abs((src[i + 3] ?? 0) - ta);
    return (dr + dg + db + da) / 4 <= limit;
  };
  if (!contiguous) {
    for (let i = 0; i < width * height; i++) if (match(i)) data[i] = 255;
    return withBounds({ width, height, data });
  }
  const seen = new Uint8Array(width * height);
  const stack: number[] = [sy * width + sx];
  while (stack.length > 0) {
    const index = stack.pop()!;
    if (seen[index]) continue;
    seen[index] = 1;
    if (!match(index)) continue;
    data[index] = 255;
    const px = index % width;
    const py = (index - px) / width;
    if (px > 0) stack.push(index - 1);
    if (px < width - 1) stack.push(index + 1);
    if (py > 0) stack.push(index - width);
    if (py < height - 1) stack.push(index + width);
  }
  return withBounds({ width, height, data });
}

export function combineSelection(
  base: SelectionMask | null,
  next: SelectionMask,
  op: SelectionOp,
): SelectionMask {
  if (!base || op === "new" || base.width !== next.width || base.height !== next.height) {
    if (op === "subtract") return next; // không có vùng gốc thì giữ vùng mới
    return next;
  }
  const data = new Uint8Array(next.data.length);
  for (let i = 0; i < data.length; i++) {
    const a = base.data[i] ?? 0;
    const b = next.data[i] ?? 0;
    if (op === "add") data[i] = Math.min(255, a + b);
    else if (op === "subtract") data[i] = Math.max(0, a - b);
    else data[i] = Math.min(a, b);
  }
  return withBounds({ width: next.width, height: next.height, data });
}

/** Làm mềm mép chọn bằng box blur 2 lượt (xấp xỉ Gaussian). */
export function featherSelection(mask: SelectionMask, radius: number): SelectionMask {
  const r = Math.max(0, Math.round(radius));
  if (r <= 0 || mask.w === 0) return mask;
  const { width, height } = mask;
  let src = mask.data.slice();
  let temp = new Uint8Array(src.length);
  const blurPass = (from: Uint8Array, to: Uint8Array, horizontal: boolean) => {
    const len = horizontal ? width : height;
    const outer = horizontal ? height : width;
    const window = r * 2 + 1;
    for (let o = 0; o < outer; o++) {
      const at = (k: number) => (horizontal ? o * width + k : k * width + o);
      let sum = 0;
      for (let k = -r; k <= r; k++) {
        const idx = Math.max(0, Math.min(len - 1, k));
        sum += from[at(idx)] ?? 0;
      }
      for (let k = 0; k < len; k++) {
        to[at(k)] = Math.round(sum / window);
        const outIdx = Math.max(0, Math.min(len - 1, k - r));
        const inIdx = Math.max(0, Math.min(len - 1, k + r + 1));
        sum += (from[at(inIdx)] ?? 0) - (from[at(outIdx)] ?? 0);
      }
    }
  };
  for (let pass = 0; pass < 2; pass++) {
    blurPass(src, temp, true);
    blurPass(temp, src, false);
  }
  return withBounds({ width, height, data: src });
}

/** Canvas trắng đục theo alpha vùng chọn (dùng làm mask). */
export function selectionToMaskCanvas(mask: SelectionMask, color = "255,255,255"): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = mask.width;
  canvas.height = mask.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  const img = ctx.createImageData(mask.width, mask.height);
  for (let i = 0; i < mask.data.length; i++) {
    img.data[i * 4] = 255;
    img.data[i * 4 + 1] = 255;
    img.data[i * 4 + 2] = 255;
    img.data[i * 4 + 3] = mask.data[i] ?? 0;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/** Tạo mask từ alpha của một canvas (dùng cho lock alpha / intersection). */
export function selectionFromCanvasAlpha(canvas: HTMLCanvasElement): SelectionMask {
  const ctx = canvas.getContext("2d");
  if (!ctx) return emptySelection(canvas.width, canvas.height);
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const data = new Uint8Array(canvas.width * canvas.height);
  for (let i = 0; i < data.length; i++) data[i] = img[i * 4 + 3] ?? 0;
  return withBounds({ width: canvas.width, height: canvas.height, data });
}

/** Viền vùng chọn cho "marching ants" (toạ độ document). */
export function selectionBoundaryPath(mask: SelectionMask): Path2D {
  const path = new Path2D();
  const { width, height, data, x: bx, y: by, w: bw, h: bh } = mask;
  if (bw === 0 || bh === 0) return path;
  const inside = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return false;
    return (data[y * width + x] ?? 0) >= 128;
  };
  const x0 = Math.max(0, bx - 1);
  const x1 = Math.min(width, bx + bw + 1);
  const y0 = Math.max(0, by - 1);
  const y1 = Math.min(height, by + bh + 1);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const here = inside(x, y);
      if (here !== inside(x, y - 1)) {
        path.moveTo(x, y);
        path.lineTo(x + 1, y);
      }
      if (here !== inside(x - 1, y)) {
        path.moveTo(x, y);
        path.lineTo(x, y + 1);
      }
    }
  }
  return path;
}

export interface VisualSelection {
  fill: HTMLCanvasElement;
  boundary: Path2D;
}

/** Canvas phủ màu xanh mờ + đường viền cho vùng chọn. */
export function buildSelectionVisual(mask: SelectionMask, tint = "91,140,255", alpha = 0.22): VisualSelection {
  const fill = document.createElement("canvas");
  fill.width = mask.width;
  fill.height = mask.height;
  const ctx = fill.getContext("2d");
  if (ctx) {
    const img = ctx.createImageData(mask.width, mask.height);
    const [r, g, b] = tint.split(",").map((v) => Number(v));
    for (let i = 0; i < mask.data.length; i++) {
      const a = (mask.data[i] ?? 0) / 255;
      if (a <= 0) continue;
      img.data[i * 4] = r ?? 91;
      img.data[i * 4 + 1] = g ?? 140;
      img.data[i * 4 + 2] = b ?? 255;
      img.data[i * 4 + 3] = Math.round(a * alpha * 255);
    }
    ctx.putImageData(img, 0, 0);
  }
  return { fill, boundary: selectionBoundaryPath(mask) };
}

export function clampSelectionPoint(mask: SelectionMask, x: number, y: number) {
  return {
    x: Math.max(0, Math.min(mask.width - 1, Math.round(x))),
    y: Math.max(0, Math.min(mask.height - 1, Math.round(y))),
  };
}
