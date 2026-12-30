/** Parser CSV thuần client (RFC4180-like): BOM, delimiter tự nhận, quotes, newline. */

import { formatNumber } from "../../../shared/i18n";
import { getCurrentLocale, wt } from "../i18n/locale";

export interface ParsedCsv {
  headers: string[];
  rows: string[][];
  delimiter: string;
  warnings: string[];
}

export interface CsvLimits {
  maxRows?: number;
  maxCols?: number;
  maxCellLength?: number;
}

export function normalizeCsvText(input: string): string {
  return input.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

function detectDelimiter(text: string): string {
  const line = text.split("\n")[0] ?? "";
  const candidates = [",", ";", "\t", "|"];
  let best = ",";
  let bestCount = 0;
  for (const candidate of candidates) {
    let count = 0;
    let inQuotes = false;
    for (const ch of line) {
      if (ch === '"') inQuotes = !inQuotes;
      else if (!inQuotes && ch === candidate) count++;
    }
    if (count > bestCount) {
      best = candidate;
      bestCount = count;
    }
  }
  return best;
}

export function parseCsv(input: string, limits: CsvLimits = {}): ParsedCsv {
  const maxRows = limits.maxRows ?? 500;
  const maxCols = limits.maxCols ?? 100;
  const maxCellLength = limits.maxCellLength ?? 10_000;
  const text = normalizeCsvText(input);
  if (!text.trim()) throw new Error(wt("builtin.csv.empty"));
  const delimiter = detectDelimiter(text);

  const records: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let fieldStarted = false;
  let line = 1;
  let quoteStartLine = 1;
  let warnings = 0;

  const finishField = () => {
    if (field.length > maxCellLength) {
      throw new Error(
        wt("builtin.csv.cellTooLong", {
          max: formatNumber(getCurrentLocale(), maxCellLength),
          line,
        }),
      );
    }
    row.push(field);
    field = "";
    fieldStarted = false;
  };
  const finishRow = () => {
    finishField();
    if (row.some((cell) => cell.trim() !== "")) {
      records.push(row);
      if (records.length > maxRows + 1) {
        throw new Error(wt("builtin.csv.tooManyRows", { max: maxRows }));
      }
    }
    row = [];
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
        if (ch === "\n") line++;
      }
      continue;
    }
    if (ch === '"' && !fieldStarted && field.length === 0) {
      inQuotes = true;
      fieldStarted = true;
      quoteStartLine = line;
      continue;
    }
    if (ch === delimiter) {
      finishField();
      continue;
    }
    if (ch === "\n") {
      finishRow();
      line++;
      continue;
    }
    field += ch;
    fieldStarted = true;
  }
  if (inQuotes) {
    throw new Error(wt("builtin.csv.unclosedQuote", { line: quoteStartLine }));
  }
  if (field.length > 0 || row.length > 0) finishRow();
  if (records.length === 0) throw new Error(wt("builtin.csv.noData"));
  if (records.length === 1) throw new Error(wt("builtin.csv.headerOnly"));

  const rawHeaders = records[0]!;
  if (rawHeaders.length > maxCols) throw new Error(wt("builtin.csv.tooManyCols", { max: maxCols }));
  const seen = new Map<string, number>();
  const headers = rawHeaders.map((raw, index) => {
    let name = raw.trim() || wt("builtin.csv.columnFallback", { n: index + 1 });
    const count = seen.get(name) ?? 0;
    if (count > 0) {
      const suffix = count + 1;
      const unique = `${name}_${suffix}`;
      seen.set(name, count + 1);
      name = unique;
    } else {
      seen.set(name, 1);
    }
    return name;
  });
  if (new Set(headers.map((h) => h.trim())).size !== headers.length) {
    warnings++;
  }

  const rows = records.slice(1).map((cells, rowIndex) => {
    if (cells.length > maxCols) {
      throw new Error(wt("builtin.csv.rowTooManyCols", { row: rowIndex + 2, max: maxCols }));
    }
    if (cells.length > headers.length) {
      // Giữ dữ liệu thừa bằng cột ẩn để không mất dữ liệu; cảnh báo nhẹ.
      warnings++;
    }
    return headers.map((_, index) => cells[index] ?? "");
  });
  return {
    headers,
    rows,
    delimiter,
    warnings: warnings > 0 ? [wt("builtin.csv.extraCellsWarning")] : [],
  };
}

/** Trích tên placeholder {{...}} trong text (bỏ qua \{{). */
export function extractPlaceholderKeys(text: string): string[] {
  const keys: string[] = [];
  const re = /(\\?)\{\{\s*([^}]+?)\s*\}\}/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    if (match[1] === "\\") continue;
    const key = match[2]!.trim();
    if (key && !keys.includes(key)) keys.push(key);
  }
  return keys;
}

export function replacePlaceholders(
  text: string,
  values: Record<string, string>,
): { text: string; missing: string[] } {
  const missing: string[] = [];
  const out = text.replace(/(\\?)\{\{\s*([^}]+?)\s*\}\}/g, (_full, slash: string, rawKey: string) => {
    const key = String(rawKey).trim();
    if (slash === "\\") return `{{${key}}}`;
    if (Object.prototype.hasOwnProperty.call(values, key)) return values[key]!;
    if (!missing.includes(key)) missing.push(key);
    return "";
  });
  return { text: out, missing };
}

export function rowToValues(headers: string[], row: string[]): Record<string, string> {
  const values: Record<string, string> = {};
  headers.forEach((header, index) => {
    values[header] = row[index] ?? "";
  });
  return values;
}
