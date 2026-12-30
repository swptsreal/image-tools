/** Nhập SVG: sanitize → raster hóa thành layer ảnh + giữ nguồn vector sạch. */

import { loadImage } from "./image-cache";
import { ctx2d, makeCanvas } from "./canvas";
import { parseSvgDimensions, sanitizeSvgText } from "./svg-sanitize";
import { wt } from "../i18n/locale";

const MAX_SOURCE_BYTES = 2 * 1024 * 1024;
const MAX_RENDER_SIDE = 4096;
const MAX_RENDER_PIXELS = 40_000_000;

export interface SvgImportResult {
  layer: Record<string, unknown>;
  sanitizedSvg: string;
  width: number;
  height: number;
  displayWidth: number;
  displayHeight: number;
  warnings: string[];
}

export async function svgToImageLayer(input: {
  svg: string;
  name: string;
  pageWidth: number;
  pageHeight: number;
}): Promise<SvgImportResult> {
  if (input.svg.length > MAX_SOURCE_BYTES) {
    throw new Error(wt("builtin.svgImport.tooLarge"));
  }
  const { svg: sanitized, warnings } = sanitizeSvgText(input.svg);
  const dims = parseSvgDimensions(sanitized);
  const scaleDown = Math.min(
    1,
    MAX_RENDER_SIDE / Math.max(dims.width, dims.height, 1),
    Math.sqrt(MAX_RENDER_PIXELS / Math.max(1, dims.width * dims.height)),
  );
  const renderW = Math.max(1, Math.round(dims.width * scaleDown));
  const renderH = Math.max(1, Math.round(dims.height * scaleDown));
  const blob = new Blob([sanitized], { type: "image/svg+xml" });
  const url = URL.createObjectURL(blob);
  try {
    let image: HTMLImageElement;
    try {
      image = await loadImage(url);
    } catch {
      throw new Error(wt("builtin.svgImport.unreadable"));
    }
    const canvas = makeCanvas(renderW, renderH);
    const ctx = ctx2d(canvas);
    ctx.drawImage(image, 0, 0, renderW, renderH);
    const dataUrl = canvas.toDataURL("image/png");
    if (!dataUrl.startsWith("data:image/png")) {
      throw new Error(wt("builtin.svgImport.rasterizeFailed"));
    }
    const pageW = input.pageWidth > 0 ? input.pageWidth : 1080;
    const pageH = input.pageHeight > 0 ? input.pageHeight : 1080;
    // Không phóng to quá kích thước gốc; tối đa 60% trang.
    const fit = Math.min((pageW * 0.6) / dims.width, (pageH * 0.6) / dims.height, 1);
    const displayW = Math.max(1, Math.round(dims.width * fit));
    const displayH = Math.max(1, Math.round(dims.height * fit));
    const x = Math.round((pageW - displayW) / 2);
    const y = Math.round((pageH - displayH) / 2);
    const safeSvgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sanitized)}`;
    const layer: Record<string, unknown> = {
      id:
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `svg-${Date.now()}`,
      type: "image",
      name: input.name.replace(/\.svg$/i, "") || "SVG",
      url: dataUrl,
      x,
      y,
      width: displayW,
      height: displayH,
      opacity: 1,
      hidden: false,
      locked: false,
      svgSource: safeSvgDataUrl,
      svgMeta: { viewBox: dims.viewBox, width: dims.width, height: dims.height },
    };
    return {
      layer,
      sanitizedSvg: sanitized,
      width: renderW,
      height: renderH,
      displayWidth: displayW,
      displayHeight: displayH,
      warnings,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Nhập file SVG từ File (đọc text, giới hạn 2MB). */
export async function importSvgFile(
  file: File,
  pageWidth: number,
  pageHeight: number,
): Promise<SvgImportResult> {
  if (file.size > MAX_SOURCE_BYTES) throw new Error(wt("builtin.svgImport.tooLarge"));
  const text = await file.text();
  return svgToImageLayer({ svg: text, name: file.name || "svg", pageWidth, pageHeight });
}
