/** Preset xuất theo kênh + xuất PNG/JPG/WebP/PDF nhiều trang/ZIP (client-only). */

import { zipSync } from "fflate";
import { ctx2d, makeCanvas, toBlob } from "./canvas";
import type { DocPage } from "./pages";
import { magicResizePage } from "./magic-resize";
import { renderPageCanvas } from "./render-layers";
import { isBackground } from "./layers";
import { wt } from "../i18n/locale";

export type ExportFormat = "png" | "jpeg" | "webp";

export interface ExportPreset {
  id: string;
  label: string;
  platform: string;
  width: number;
  height: number;
  format: ExportFormat | "pdf";
  quality?: number;
  dpi?: number;
  print?: boolean;
  note?: string;
}

export const EXPORT_PRESETS: ExportPreset[] = [
  {
    id: "instagram-square",
    get label() {
      return wt("builtin.exportPresets.instagramSquare");
    },
    platform: "Instagram",
    width: 1080,
    height: 1080,
    format: "jpeg",
    quality: 0.92,
    note: "1:1 · sRGB",
  },
  {
    id: "instagram-story",
    label: "Instagram Story / Reel",
    platform: "Instagram",
    width: 1080,
    height: 1920,
    format: "jpeg",
    quality: 0.92,
    note: "9:16",
  },
  {
    id: "tiktok",
    label: "TikTok",
    platform: "TikTok",
    width: 1080,
    height: 1920,
    format: "jpeg",
    quality: 0.92,
    note: "9:16",
  },
  {
    id: "youtube",
    label: "YouTube Thumbnail",
    platform: "YouTube",
    width: 1280,
    height: 720,
    format: "jpeg",
    quality: 0.92,
    note: "16:9",
  },
  {
    id: "facebook",
    label: "Facebook Post",
    platform: "Facebook",
    width: 1200,
    height: 630,
    format: "jpeg",
    quality: 0.92,
    note: "1.91:1",
  },
  {
    id: "shopee",
    label: "Shopee / Lazada",
    platform: "Shopee",
    width: 1000,
    height: 1000,
    format: "jpeg",
    quality: 0.9,
    get note() {
      return wt("builtin.exportPresets.shopeeNote");
    },
  },
  {
    id: "avatar",
    get label() {
      return wt("builtin.exportPresets.avatar");
    },
    platform: "Avatar",
    width: 512,
    height: 512,
    format: "png",
    note: "1:1",
  },
  {
    id: "a4-print",
    get label() {
      return wt("builtin.exportPresets.a4Print");
    },
    get platform() {
      return wt("builtin.exportPresets.printPlatform");
    },
    width: 2480,
    height: 3508,
    format: "pdf",
    dpi: 300,
    print: true,
    note: "PDF/PNG · bleed 0/3mm",
  },
];

export function getExportPreset(id: string): ExportPreset | undefined {
  return EXPORT_PRESETS.find((preset) => preset.id === id);
}

export interface ExportRenderOptions {
  width: number;
  height: number;
  format: ExportFormat;
  quality?: number;
  bleedMm?: number;
  dpi?: number;
  layout?: "smart" | "uniform" | "stretch";
  backgroundMode?: "cover" | "contain" | "stretch";
  fillColor?: string;
  forceWhiteBackground?: boolean;
}

function safeBase(name: string): string {
  return (
    name
      .normalize("NFC")
      .replace(/\.[^.]+$/, "")
      .replace(/[\\/:*?"<>|]+/g, "-")
      .replace(/\s+/g, "-")
      .slice(0, 60) || "design"
  );
}

export function presetOutputSize(
  preset: ExportPreset,
  bleedMm = 0,
): { width: number; height: number } {
  if (!bleedMm) return { width: preset.width, height: preset.height };
  const dpi = preset.dpi ?? 300;
  const add = Math.round((bleedMm * 2 * dpi) / 25.4);
  return { width: preset.width + add, height: preset.height + add };
}

export async function renderExportCanvas(
  page: DocPage,
  options: ExportRenderOptions,
): Promise<HTMLCanvasElement> {
  const dpi = options.dpi ?? 300;
  const bleedAdd = options.bleedMm ? Math.round((options.bleedMm * 2 * dpi) / 25.4) : 0;
  const totalW = Math.round(options.width + bleedAdd);
  const totalH = Math.round(options.height + bleedAdd);
  const resized = await magicResizePage(page, totalW, totalH, {
    layout: options.layout ?? "smart",
    backgroundMode: options.backgroundMode ?? "cover",
    fillColor: options.fillColor ?? "#ffffff",
  });
  try {
    const rendered = await renderPageCanvas(resized, 1);
    const needsFlat =
      options.format === "jpeg" || options.forceWhiteBackground || Boolean(options.fillColor);
    if (!needsFlat) return rendered;
    const canvas = makeCanvas(totalW, totalH);
    const ctx = ctx2d(canvas);
    const flatTransparent = resized.background.kind === "transparent";
    if (options.forceWhiteBackground || flatTransparent || options.format === "jpeg") {
      ctx.fillStyle = options.fillColor ?? "#ffffff";
      ctx.fillRect(0, 0, totalW, totalH);
    }
    ctx.drawImage(rendered, 0, 0, totalW, totalH);
    return canvas;
  } finally {
    for (const layer of resized.layers) {
      if (isBackground(layer) && layer.url && layer.url !== page.background.url) {
        URL.revokeObjectURL(layer.url);
      }
    }
  }
}

export async function exportPageBlob(
  page: DocPage,
  options: ExportRenderOptions & { name?: string; pageLabel?: string },
): Promise<{ file: File; width: number; height: number }> {
  const dpi = options.dpi ?? 300;
  const bleedAdd = options.bleedMm ? Math.round((options.bleedMm * 2 * dpi) / 25.4) : 0;
  const width = Math.round(options.width + bleedAdd);
  const height = Math.round(options.height + bleedAdd);
  const canvas = await renderExportCanvas(page, options);
  const mime =
    options.format === "jpeg" ? "image/jpeg" : options.format === "webp" ? "image/webp" : "image/png";
  const blob = await toBlob(canvas, mime, options.format === "png" ? undefined : options.quality ?? 0.92);
  const ext = options.format === "jpeg" ? "jpg" : options.format;
  const base = safeBase(options.name ?? "design");
  const label = options.pageLabel ? `-${safeBase(options.pageLabel)}` : "";
  return {
    file: new File([blob], `${base}${label}.${ext}`, { type: mime }),
    width,
    height,
  };
}

export async function exportPagesZip(
  pages: DocPage[],
  options: {
    name?: string;
    width: number;
    height: number;
    format: ExportFormat;
    quality?: number;
    bleedMm?: number;
    dpi?: number;
    layout?: "smart" | "uniform" | "stretch";
    backgroundMode?: "cover" | "contain" | "stretch";
    fillColor?: string;
    onProgress?: (done: number, total: number) => void;
  },
): Promise<{ bytes: Uint8Array; count: number }> {
  const files: Record<string, Uint8Array> = {};
  const taken = new Set<string>();
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i]!;
    const exported = await exportPageBlob(page, {
      width: options.width,
      height: options.height,
      format: options.format,
      quality: options.quality,
      bleedMm: options.bleedMm,
      dpi: options.dpi,
      layout: options.layout,
      backgroundMode: options.backgroundMode,
      fillColor: options.fillColor,
      name: options.name ?? "design",
      pageLabel: page.name || wt("builtin.exportPresets.pageSlug", { n: i + 1 }),
    });
    let name = exported.file.name;
    let index = 2;
    while (taken.has(name)) {
      const dot = name.lastIndexOf(".");
      name = `${name.slice(0, dot)}-${index++}${name.slice(dot)}`;
    }
    taken.add(name);
    files[name] = new Uint8Array(await exported.file.arrayBuffer());
    options.onProgress?.(i + 1, pages.length);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  return { bytes: zipSync(files, { level: 0 }), count: pages.length };
}

export async function exportPdf(
  pages: DocPage[],
  options: {
    name?: string;
    width: number;
    height: number;
    dpi?: number;
    bleedMm?: number;
    layout?: "smart" | "uniform" | "stretch";
    backgroundMode?: "cover" | "contain" | "stretch";
    fillColor?: string;
    quality?: number;
    onProgress?: (done: number, total: number) => void;
  },
): Promise<Uint8Array> {
  const { PDFDocument } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  pdf.setTitle(options.name ?? "Image Tools Design");
  pdf.setProducer("Image Tools v2.5 (client-side)");
  const dpi = options.dpi ?? 300;
  const bleedAdd = options.bleedMm ? Math.round((options.bleedMm * 2 * dpi) / 25.4) : 0;
  const pxW = Math.round(options.width + bleedAdd);
  const pxH = Math.round(options.height + bleedAdd);
  const ptW = (pxW / dpi) * 72;
  const ptH = (pxH / dpi) * 72;
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i]!;
    const canvas = await renderExportCanvas(page, {
      width: options.width,
      height: options.height,
      format: "jpeg",
      quality: options.quality ?? 0.92,
      bleedMm: options.bleedMm,
      dpi,
      layout: options.layout,
      backgroundMode: options.backgroundMode,
      fillColor: options.fillColor,
      forceWhiteBackground: true,
    });
    const blob = await toBlob(canvas, "image/jpeg", options.quality ?? 0.92);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const image = await pdf.embedJpg(bytes);
    const pdfPage = pdf.addPage([ptW, ptH]);
    pdfPage.drawImage(image, { x: 0, y: 0, width: ptW, height: ptH });
    options.onProgress?.(i + 1, pages.length);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  return pdf.save();
}
