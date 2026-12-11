import { ctx2d, loadBitmap, makeCanvas, toBlob } from "./canvas";
import { isBackground, type LayerTransform } from "./layers";
import { backgroundFile } from "./render-layers";
import type { PendingFile } from "../files";

export type RotateKind = "rotL" | "rotR" | "flipH" | "flipV";

/**
 * Xoay/lật ảnh nền và biến đổi toạ độ mọi layer còn lại.
 * Mask xoá nền được bake vào ảnh nền trước khi xoay.
 */
export async function rotateDocument(
  active: PendingFile,
  kind: RotateKind,
): Promise<{ file: File; transform: LayerTransform }> {
  const background = active.layers.find(isBackground);
  const source = await backgroundFile(active);
  const bitmap = await loadBitmap(source);
  const width = bitmap.width;
  const height = bitmap.height;
  const swap = kind === "rotL" || kind === "rotR";
  const canvas = makeCanvas(
    swap ? bitmap.height : bitmap.width,
    swap ? bitmap.width : bitmap.height,
  );
  const ctx = ctx2d(canvas);

  ctx.save();
  if (kind === "rotR") {
    ctx.translate(canvas.width, 0);
    ctx.rotate(Math.PI / 2);
  } else if (kind === "rotL") {
    ctx.translate(0, canvas.height);
    ctx.rotate(-Math.PI / 2);
  } else if (kind === "flipH") {
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
  } else {
    ctx.translate(0, canvas.height);
    ctx.scale(1, -1);
  }
  ctx.drawImage(bitmap, 0, 0);
  ctx.restore();
  bitmap.close();

  const keepAlpha = Boolean(background?.maskUrl) || active.file.type === "image/png";
  const type = keepAlpha ? "image/png" : "image/jpeg";
  const blob = await toBlob(canvas, type, keepAlpha ? undefined : 0.95);
  const base = active.file.name.replace(/\.[^.]+$/, "");
  const file = new File([blob], `${base}.${keepAlpha ? "png" : "jpg"}`, {
    type,
    lastModified: Date.now(),
  });

  return {
    file,
    transform: {
      width,
      height,
      rotate: kind === "rotR" ? 90 : kind === "rotL" ? -90 : 0,
      flipX: kind === "flipH",
      flipY: kind === "flipV",
    },
  };
}
