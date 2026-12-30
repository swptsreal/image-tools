import { PDFDocument, rgb } from "pdf-lib";
import { wt } from "../i18n/locale";

const CM = 72 / 2.54; // points per cm
const A4 = { width: 21 * CM, height: 29.7 * CM };

/** Chuyển bất kỳ ảnh trình duyệt đọc được sang JPEG để nhúng vào PDF. */
async function toJpeg(file: File, maxSide = 2200): Promise<{ bytes: Uint8Array; width: number; height: number }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error(wt("builtin.canvas.unsupported"));

  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((result) => resolve(result), "image/jpeg", 0.92),
  );
  if (!blob) throw new Error(wt("builtin.pdf.compressFailed"));

  return { bytes: new Uint8Array(await blob.arrayBuffer()), width, height };
}

/** Ghép nhiều ảnh thành PDF A4, mỗi ảnh một trang. */
export async function imagesToPdf(files: File[]): Promise<Uint8Array> {
  if (files.length === 0) throw new Error(wt("builtin.pdf.noImages"));

  const doc = await PDFDocument.create();
  const margin = 1.2 * CM;

  for (const file of files) {
    const { bytes, width, height } = await toJpeg(file);
    const image = await doc.embedJpg(bytes);
    const page = doc.addPage([A4.width, A4.height]);

    const scale = Math.min(
      (A4.width - margin * 2) / width,
      (A4.height - margin * 2) / height,
    );
    const drawWidth = width * scale;
    const drawHeight = height * scale;

    page.drawImage(image, {
      x: (A4.width - drawWidth) / 2,
      y: (A4.height - drawHeight) / 2,
      width: drawWidth,
      height: drawHeight,
    });
  }

  return doc.save();
}

interface SheetOptions {
  photoWidthPx: number;
  photoHeightPx: number;
  dpi?: number;
  sheetWidthCm?: number;
  sheetHeightCm?: number;
  maxPhotos?: number;
}

/**
 * Ghép ảnh thẻ thành khổ in 10×15cm đúng tỉ lệ vật lý,
 * kèm đường cắt mảnh. Số ảnh tự tính theo kích thước thật.
 */
export async function photoSheet(
  file: File,
  options: SheetOptions,
): Promise<{ bytes: Uint8Array; count: number; cols: number; rows: number }> {
  const dpi = options.dpi ?? 300;
  const sheetWidth = (options.sheetWidthCm ?? 10) * CM;
  const sheetHeight = (options.sheetHeightCm ?? 15) * CM;
  const maxPhotos = options.maxPhotos ?? 8;

  const { bytes } = await toJpeg(file, 1600);
  const doc = await PDFDocument.create();
  const page = doc.addPage([sheetWidth, sheetHeight]);
  const image = await doc.embedJpg(bytes);

  // Kích thước vật lý thật của ảnh thẻ.
  const photoWidth = (options.photoWidthPx / dpi) * 72;
  const photoHeight = (options.photoHeightPx / dpi) * 72;

  const margin = 0.3 * CM;
  const gap = 0.2 * CM;

  const cols = Math.max(1, Math.floor((sheetWidth - margin * 2 + gap) / (photoWidth + gap)));
  const rows = Math.max(1, Math.floor((sheetHeight - margin * 2 + gap) / (photoHeight + gap)));
  const count = Math.min(maxPhotos, cols * rows);

  const gridWidth = cols * photoWidth + (cols - 1) * gap;
  const gridHeight = rows * photoHeight + (rows - 1) * gap;
  const originX = (sheetWidth - gridWidth) / 2;
  const originY = (sheetHeight - gridHeight) / 2;

  const lineColor = rgb(0.78, 0.8, 0.84);
  let drawn = 0;

  for (let row = 0; row < rows && drawn < count; row++) {
    for (let col = 0; col < cols && drawn < count; col++) {
      const x = originX + col * (photoWidth + gap);
      const y = originY + (rows - 1 - row) * (photoHeight + gap);

      page.drawImage(image, { x, y, width: photoWidth, height: photoHeight });

      // Đường cắt mảnh quanh mỗi ảnh.
      page.drawRectangle({
        x,
        y,
        width: photoWidth,
        height: photoHeight,
        borderColor: lineColor,
        borderWidth: 0.4,
      });

      drawn++;
    }
  }

  return { bytes: await doc.save(), count: drawn, cols, rows };
}
