import { isOutputFormat, type OutputFormat } from "./format";

export class ToolError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

export type ToolId = "compress" | "convert" | "resize" | "crop" | "remove-bg";

export const TOOL_IDS: ToolId[] = ["compress", "convert", "resize", "crop", "remove-bg"];

export function isToolId(value: unknown): value is ToolId {
  return typeof value === "string" && (TOOL_IDS as string[]).includes(value);
}

export interface Spec {
  format: OutputFormat;
  quality?: number;
  width?: number;
  height?: number;
  fit?: "scale-down" | "contain" | "cover" | "crop" | "pad";
  gravity?: string;
  zoom?: number;
  background?: string;
  segment?: boolean;
  keepMetadata?: boolean;
}

export interface BuildResult {
  spec: Spec;
  warnings: string[];
}

type Params = Record<string, unknown>;

function str(p: Params, key: string): string | undefined {
  const v = p[key];
  return typeof v === "string" && v.length > 0 ? v : undefined;
}

function int(p: Params, key: string): number | undefined {
  const v = Number(p[key]);
  if (!Number.isFinite(v)) return undefined;
  return Math.round(v);
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function baseFormat(inputFormat: string): OutputFormat {
  return isOutputFormat(inputFormat) ? inputFormat : "jpeg";
}

const HEX = /^#?[0-9a-fA-F]{6}$/;

function normalizeBackground(value: string | undefined): string | undefined {
  if (!value || value === "transparent") return undefined;
  if (value === "white") return "#FFFFFF";
  if (value === "blue") return "#2E5CFF";
  if (value === "lightblue") return "#B7D6F5";
  if (value === "red") return "#D92D20";
  if (HEX.test(value)) return value.startsWith("#") ? value.toUpperCase() : `#${value.toUpperCase()}`;
  return undefined;
}

export function buildSpec(
  tool: ToolId,
  params: Params,
  inputFormat: string,
  source: { width: number; height: number } | null,
  avifMaxDim: number,
): BuildResult {
  const warnings: string[] = [];

  switch (tool) {
    case "compress": {
      const preset = str(params, "quality") ?? "balanced";
      const quality = preset === "high" ? 85 : preset === "max" ? 55 : 72;
      const wanted = str(params, "format");
      const format: OutputFormat =
        wanted && wanted !== "auto" && isOutputFormat(wanted) ? wanted : baseFormat(inputFormat);
      return { spec: { format, quality, keepMetadata: false }, warnings };
    }

    case "convert": {
      const wanted = str(params, "format");
      if (!wanted || !isOutputFormat(wanted)) {
        throw new ToolError("INVALID_PARAMS", "Thiếu định dạng đích hợp lệ (jpeg/png/webp/avif).");
      }
      const keepMetadata = params.keepExif === true;
      return { spec: { format: wanted, keepMetadata }, warnings };
    }

    case "resize": {
      const width = int(params, "width");
      const height = int(params, "height");
      if (!width && !height) {
        throw new ToolError("INVALID_PARAMS", "Cần ít nhất một trong hai: width hoặc height.");
      }
      const fitRaw = str(params, "fit");
      const fit = (["scale-down", "contain", "cover", "crop", "pad"] as const).find(
        (f) => f === fitRaw,
      ) ?? "scale-down";
      return {
        spec: {
          format: baseFormat(inputFormat),
          width: width ? clamp(width, 1, 12_000) : undefined,
          height: height ? clamp(height, 1, 12_000) : undefined,
          fit,
          keepMetadata: false,
        },
        warnings,
      };
    }

    case "crop": {
      const width = int(params, "width");
      const height = int(params, "height");
      if (!width || !height) {
        throw new ToolError("INVALID_PARAMS", "Crop cần cả width và height.");
      }
      const gravityRaw = str(params, "gravity") ?? "auto";
      const gravity = ["auto", "face", "center", "left", "right", "top", "bottom"].includes(gravityRaw)
        ? gravityRaw
        : "auto";
      const zoom = int(params, "zoom");
      return {
        spec: {
          format: baseFormat(inputFormat),
          width: clamp(width, 1, 12_000),
          height: clamp(height, 1, 12_000),
          fit: "crop",
          gravity,
          zoom: zoom ? clamp(zoom, 10, 100) / 100 : undefined,
          keepMetadata: false,
        },
        warnings,
      };
    }

    case "remove-bg": {
      const background = normalizeBackground(str(params, "background"));
      return {
        spec: {
          format: "png",
          segment: true,
          background,
          keepMetadata: false,
        },
        warnings,
      };
    }
  }
}

/**
 * Cloudflare Images giới hạn AVIF ở 1200px mỗi chiều.
 * Tự hạ kích thước thay vì để request thất bại khó hiểu.
 */
export function applyAvifLimit(
  spec: Spec,
  source: { width: number; height: number } | null,
  avifMaxDim: number,
): string[] {
  if (spec.format !== "avif" || !source) return [];

  const w = spec.width ?? source.width;
  const h = spec.height ?? source.height;
  if (w <= avifMaxDim && h <= avifMaxDim) return [];

  const scale = Math.min(avifMaxDim / w, avifMaxDim / h);
  spec.width = Math.floor(w * scale);
  spec.height = Math.floor(h * scale);
  if (!spec.fit) spec.fit = "scale-down";

  return [
    `AVIF bị giới hạn ${avifMaxDim}px mỗi chiều, ảnh được thu về ${spec.width}×${spec.height}.`,
  ];
}
