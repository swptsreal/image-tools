import { ctx2d, makeCanvas, toBlob } from "./canvas";
import { loadImage } from "./image-cache";
import { isBackground, type Layer } from "./layers";
import { renderLayers } from "./render-layers";
import type { PendingFile } from "../files";

/** Xuất riêng một layer thành PNG trong suốt, cùng kích thước document. */
export async function exportLayerFile(
  doc: PendingFile,
  layer: Layer,
): Promise<File> {
  const background = doc.layers.find(isBackground);
  const base = background
    ? await loadImage(background.url)
    : { naturalWidth: 1200, naturalHeight: 1200 };
  const canvas = makeCanvas(base.naturalWidth, base.naturalHeight);
  const ctx = ctx2d(canvas);
  await renderLayers(ctx, [layer], doc.groups, 1, true);
  const blob = await toBlob(canvas, "image/png");
  const safeName = String((layer as Record<string, unknown>).name ?? layer.type)
    .replace(/[^\w.-]+/g, "-")
    .slice(0, 40);
  return new File([blob], `${safeName || "layer"}.png`, { type: "image/png" });
}
