import { wt } from "../i18n/locale";

export async function loadBitmap(file: Blob): Promise<ImageBitmap> {
  return createImageBitmap(file);
}

export function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

export function ctx2d(
  canvas: HTMLCanvasElement,
  willReadFrequently = false,
): CanvasRenderingContext2D {
  const ctx = willReadFrequently
    ? canvas.getContext("2d", { willReadFrequently: true })
    : canvas.getContext("2d");
  if (!ctx) throw new Error(wt("builtin.canvas.unsupported"));
  return ctx;
}

export async function toBlob(
  canvas: HTMLCanvasElement,
  type = "image/png",
  quality?: number,
): Promise<Blob> {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((result) => resolve(result), type, quality),
  );
  if (!blob) throw new Error(wt("builtin.canvas.blobFailed"));
  return blob;
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Vẽ ảnh vừa khung (contain) vào canvas, nền trắng. */
export function drawContain(
  ctx: CanvasRenderingContext2D,
  bitmap: ImageBitmap,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  const scale = Math.min(width / bitmap.width, height / bitmap.height);
  const w = bitmap.width * scale;
  const h = bitmap.height * scale;
  ctx.drawImage(bitmap, x + (width - w) / 2, y + (height - h) / 2, w, h);
}

/** Vẽ ảnh phủ kín khung (cover), cắt phần thừa. */
export function drawCover(
  ctx: CanvasRenderingContext2D,
  bitmap: ImageBitmap,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  const scale = Math.max(width / bitmap.width, height / bitmap.height);
  const w = bitmap.width * scale;
  const h = bitmap.height * scale;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, width, height);
  ctx.clip();
  ctx.drawImage(bitmap, x + (width - w) / 2, y + (height - h) / 2, w, h);
  ctx.restore();
}

/** Dựng file ICO từ nhiều kích thước PNG (ICO cho phép nhúng PNG trực tiếp). */
export function buildIco(entries: { size: number; png: Uint8Array }[]): Uint8Array {
  const count = entries.length;
  const headerSize = 6;
  const dirSize = 16 * count;
  const dataSize = entries.reduce((sum, entry) => sum + entry.png.length, 0);

  const buffer = new Uint8Array(headerSize + dirSize + dataSize);
  const view = new DataView(buffer.buffer);

  view.setUint16(0, 0, true); // reserved
  view.setUint16(2, 1, true); // type = icon
  view.setUint16(4, count, true);

  let offset = headerSize + dirSize;
  entries.forEach((entry, index) => {
    const dir = headerSize + index * 16;
    buffer[dir] = entry.size >= 256 ? 0 : entry.size;
    buffer[dir + 1] = entry.size >= 256 ? 0 : entry.size;
    buffer[dir + 2] = 0; // palette
    buffer[dir + 3] = 0; // reserved
    view.setUint16(dir + 4, 1, true); // planes
    view.setUint16(dir + 6, 32, true); // bpp
    view.setUint32(dir + 8, entry.png.length, true);
    view.setUint32(dir + 12, offset, true);
    buffer.set(entry.png, offset);
    offset += entry.png.length;
  });

  return buffer;
}

/** BMP 24-bit không nén, gốc toạ độ dưới-trái. */
export function buildBmp(canvas: HTMLCanvasElement): Uint8Array {
  const ctx = ctx2d(canvas);
  const { width, height } = canvas;
  const image = ctx.getImageData(0, 0, width, height).data;

  const rowSize = Math.floor((24 * width + 31) / 32) * 4;
  const pixelSize = rowSize * height;
  const fileSize = 54 + pixelSize;

  const buffer = new Uint8Array(fileSize);
  const view = new DataView(buffer.buffer);

  buffer[0] = 0x42; // 'B'
  buffer[1] = 0x4d; // 'M'
  view.setUint32(2, fileSize, true);
  view.setUint32(10, 54, true); // pixel data offset
  view.setUint32(14, 40, true); // DIB header size
  view.setInt32(18, width, true);
  view.setInt32(22, height, true);
  view.setUint16(26, 1, true); // planes
  view.setUint16(28, 24, true); // bpp
  view.setUint32(34, pixelSize, true);

  for (let y = 0; y < height; y++) {
    const srcRow = (height - 1 - y) * width * 4;
    const dstRow = 54 + y * rowSize;
    for (let x = 0; x < width; x++) {
      const src = srcRow + x * 4;
      const dst = dstRow + x * 3;
      buffer[dst] = image[src + 2]!; // B
      buffer[dst + 1] = image[src + 1]!; // G
      buffer[dst + 2] = image[src]!; // R
    }
  }

  return buffer;
}
