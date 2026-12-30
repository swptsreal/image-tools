/** Trộn CSV vào trang mẫu thành nhiều trang mới (client-side, chunk + cancel). */

import type { GuideLine, Layer, LayerGroup } from "./layers";
import { cloneLayersWithNewIds, type DesignPageSeed, type PageBackground } from "./pages";
import { extractPlaceholderKeys, replacePlaceholders, rowToValues, type ParsedCsv } from "./csv";
import { wt } from "../i18n/locale";

export interface MergeTemplatePage {
  width: number;
  height: number;
  file: File;
  background: PageBackground;
  /** Overlay layers (không gồm Background raster). */
  layers: Layer[];
  groups: LayerGroup[];
  guides: GuideLine[];
  grid: { visible: boolean; size: number };
}

export interface MergeOptions {
  signal?: AbortSignal;
  onProgress?: (done: number, total: number) => void;
  limit?: number;
}

export interface MergeResult {
  pages: DesignPageSeed[];
  usedPlaceholders: string[];
  missingPlaceholders: string[];
  rowCount: number;
}

export function collectPlaceholders(layers: Layer[]): string[] {
  const keys: string[] = [];
  for (const layer of layers) {
    const rec = layer as unknown as Record<string, unknown>;
    if (rec.type !== "text") continue;
    for (const key of extractPlaceholderKeys(String(rec.text ?? ""))) {
      if (!keys.includes(key)) keys.push(key);
    }
  }
  return keys;
}

export function missingPlaceholderHeaders(parsed: ParsedCsv, placeholders: string[]): string[] {
  const headerSet = new Set(parsed.headers);
  return placeholders.filter((key) => !headerSet.has(key));
}

function pageNameForRow(headers: string[], row: string[], index: number): string {
  const first = (row[0] ?? "").trim();
  if (first) return first.slice(0, 40);
  const firstPlaceholder = headers.find((_, i) => (row[i] ?? "").trim());
  if (firstPlaceholder) {
    const idx = headers.indexOf(firstPlaceholder);
    const value = (row[idx] ?? "").trim();
    if (value) return value.slice(0, 40);
  }
  return wt("builtin.files.pageName", { n: index + 1 });
}

export async function mergeCsvPages(
  template: MergeTemplatePage,
  parsed: ParsedCsv,
  options: MergeOptions = {},
): Promise<MergeResult> {
  const limit = options.limit ?? 500;
  if (parsed.rows.length === 0) throw new Error(wt("builtin.dataMerge.noRows"));
  if (parsed.rows.length > limit) {
    throw new Error(wt("builtin.dataMerge.exceedsLimit", { count: parsed.rows.length, limit }));
  }
  const placeholders = collectPlaceholders(template.layers);
  const headerSet = new Set(parsed.headers);
  const missing = placeholders.filter((key) => !headerSet.has(key));
  const used = placeholders.filter((key) => headerSet.has(key));
  const pages: DesignPageSeed[] = [];
  let missingFound = false;

  for (let index = 0; index < parsed.rows.length; index++) {
    if (options.signal?.aborted) throw new Error(wt("builtin.dataMerge.cancelled"));
    const row = parsed.rows[index]!;
    const values = rowToValues(parsed.headers, row);
    const cloned = cloneLayersWithNewIds(template.layers, template.groups, true);
    for (const layer of cloned.layers) {
      const rec = layer as unknown as Record<string, unknown>;
      if (rec.type !== "text") continue;
      const result = replacePlaceholders(String(rec.text ?? ""), values);
      rec.text = result.text;
      // Đo lại auto-fit/khung chữ sẽ do renderer đảm nhiệm theo nội dung mới.
      if (result.missing.length > 0) missingFound = true;
    }
    pages.push({
      name: pageNameForRow(parsed.headers, row, index),
      width: template.width,
      height: template.height,
      file: template.file,
      background: { ...template.background, file: template.file },
      layers: cloned.layers,
      groups: cloned.groups,
      activeLayerId: null,
      guides: template.guides.map((guide) => ({ ...guide })),
      grid: { ...template.grid },
    });
    options.onProgress?.(index + 1, parsed.rows.length);
    if (index % 5 === 4) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  }

  return {
    pages,
    usedPlaceholders: used,
    missingPlaceholders: missingFound ? missing : [],
    rowCount: parsed.rows.length,
  };
}
