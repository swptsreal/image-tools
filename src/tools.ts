import { isOutputFormat, type OutputFormat } from "./format";
import { translate, type Locale } from "../shared/i18n";

export class ToolError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

export type ToolId =
  | "compress"
  | "convert"
  | "resize"
  | "crop"
  | "remove-bg"
  | "upscale"
  | "rotate"
  | "trim"
  | "adjust"
  | "watermark"
  | "id-photo"
  | "product-photo";

export const TOOL_IDS: ToolId[] = [
  "compress",
  "convert",
  "resize",
  "crop",
  "remove-bg",
  "upscale",
  "rotate",
  "trim",
  "adjust",
  "watermark",
  "id-photo",
  "product-photo",
];

export function isToolId(value: unknown): value is ToolId {
  return typeof value === "string" && (TOOL_IDS as string[]).includes(value);
}

export type FitMode =
  | "scale-down"
  | "contain"
  | "cover"
  | "crop"
  | "pad"
  | "aspect-crop"
  | "scale-up"
  | "squeeze";

export interface FitOption {
  mode: FitMode;
  upscale?: "generate" | "interpolate";
}

export type TextPosition =
  | "top-left"
  | "top-right"
  | "bottom-left"
  | "bottom-right"
  | "center"
  | "tile";

export interface DrawTextSpec {
  text: string;
  color: string;
  size: number;
  opacity: number;
  position: TextPosition;
  padding: number;
  fontUrl?: string;
}

export type TrimOption = true | { mode: "color"; tolerance?: number; keep?: number };

export interface Spec {
  format: OutputFormat;
  quality?: number;
  width?: number;
  height?: number;
  fit?: FitMode | FitOption;
  gravity?: string;
  zoom?: number;
  background?: string;
  segment?: boolean;
  keepMetadata?: boolean;
  rotate?: 90 | 180 | 270;
  flip?: "h" | "v" | "hv";
  trim?: TrimOption;
  brightness?: number;
  contrast?: number;
  saturation?: number;
  gamma?: number;
  sharpen?: number;
  drawText?: DrawTextSpec;
}

export interface BuildContext {
  avifMaxDim: number;
  watermarkFontUrl?: string;
}

export interface BuildResult {
  spec: Spec;
  warnings: string[];
}

type Params = Record<string, unknown>;

function str(p: Params, key: string): string | undefined {
  const value = p[key];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function int(p: Params, key: string): number | undefined {
  const value = Number(p[key]);
  return Number.isFinite(value) ? Math.round(value) : undefined;
}

function flt(p: Params, key: string): number | undefined {
  const value = Number(p[key]);
  return Number.isFinite(value) ? value : undefined;
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function baseFormat(inputFormat: string): OutputFormat {
  return isOutputFormat(inputFormat) ? inputFormat : "jpeg";
}

const HEX = /^#?[0-9a-fA-F]{6}$/;

function normalizeColor(value: string | undefined): string | undefined {
  if (!value) return undefined;
  if (!HEX.test(value)) return undefined;
  return value.startsWith("#") ? value.toUpperCase() : `#${value.toUpperCase()}`;
}

function normalizeBackground(value: string | undefined): string | undefined {
  if (!value || value === "transparent") return undefined;
  if (value === "white") return "#FFFFFF";
  if (value === "blue") return "#2E5CFF";
  if (value === "lightblue") return "#B7D6F5";
  if (value === "red") return "#D92D20";
  return normalizeColor(value);
}

const FIT_MODES: FitMode[] = [
  "scale-down",
  "contain",
  "cover",
  "crop",
  "pad",
  "aspect-crop",
  "scale-up",
  "squeeze",
];

const GRAVITIES = ["auto", "face", "center", "left", "right", "top", "bottom"];

const TEXT_POSITIONS: TextPosition[] = [
  "top-left",
  "top-right",
  "bottom-left",
  "bottom-right",
  "center",
  "tile",
];

const ID_SIZES: Record<string, { width: number; height: number }> = {
  "3x4": { width: 354, height: 472 },
  "4x6": { width: 472, height: 709 },
  "2x3": { width: 236, height: 354 },
  passport: { width: 413, height: 531 },
};

const PLATFORMS: Record<string, number> = {
  shopee: 1000,
  lazada: 1000,
  tiki: 1000,
  tiktok: 1080,
};

export function buildSpec(
  tool: ToolId,
  params: Params,
  inputFormat: string,
  source: { width: number; height: number } | null,
  ctx: BuildContext,
  locale: Locale = "en",
): BuildResult {
  const warnings: string[] = [];
  const t = (key: string, values?: Record<string, string | number>) =>
    translate(locale, key, values);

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
        throw new ToolError("INVALID_PARAMS", t("api.tools.missingFormat"));
      }
      return { spec: { format: wanted, keepMetadata: params.keepExif === true }, warnings };
    }

    case "resize": {
      const width = int(params, "width");
      const height = int(params, "height");
      if (!width && !height) {
        throw new ToolError("INVALID_PARAMS", t("api.tools.resizeNeedDim"));
      }
      const fitRaw = str(params, "fit");
      const fit = FIT_MODES.find((mode) => mode === fitRaw) ?? "scale-down";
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
        throw new ToolError("INVALID_PARAMS", t("api.tools.cropNeedBoth"));
      }
      const gravityRaw = str(params, "gravity") ?? "auto";
      const gravity = GRAVITIES.includes(gravityRaw) ? gravityRaw : "auto";
      const zoom = int(params, "zoom");
      return {
        spec: {
          format: baseFormat(inputFormat),
          width: clamp(width, 1, 12_000),
          height: clamp(height, 1, 12_000),
          fit: "crop",
          gravity,
          zoom: zoom ? clamp(zoom, 0, 100) / 100 : undefined,
          keepMetadata: false,
        },
        warnings,
      };
    }

    case "remove-bg": {
      const background = normalizeBackground(str(params, "background"));
      return {
        spec: { format: "png", segment: true, background, keepMetadata: false },
        warnings,
      };
    }

    case "upscale": {
      const requestedFactor = int(params, "factor") === 4 ? 4 : 2;
      if (!source) {
        throw new ToolError("INVALID_PARAMS", t("api.tools.upscaleNoDims"), 422);
      }

      // Giới hạn thực tế của Cloudflare Images ESRGAN (9401 ở >2000px, 9529 timeout ở ảnh quá lớn).
      const MAX_SOURCE_DIM = 2000;
      const MAX_PIXELS_2X = 2_250_000; // ~1920×1080 hoặc 1500×1500
      const MAX_PIXELS_4X = 450_000;   // ~670×670

      if (source.width > MAX_SOURCE_DIM || source.height > MAX_SOURCE_DIM) {
        throw new ToolError(
          "IMAGE_TOO_LARGE",
          t("api.tools.upscaleMaxDim", {
            width: source.width,
            height: source.height,
            max: MAX_SOURCE_DIM,
          }),
          422,
        );
      }

      const pixels = source.width * source.height;
      let factor = requestedFactor;

      if (factor === 4 && pixels > MAX_PIXELS_4X) {
        if (pixels <= MAX_PIXELS_2X) {
          factor = 2;
          warnings.push(
            t("api.warnings.upscaleCapped2x", {
              width: source.width,
              height: source.height,
              outWidth: source.width * 2,
              outHeight: source.height * 2,
            }),
          );
        } else {
          throw new ToolError(
            "IMAGE_TOO_LARGE",
            t("api.tools.upscaleMaxPixels", {
              width: source.width,
              height: source.height,
              mp: (pixels / 1_000_000).toFixed(1),
            }),
            422,
          );
        }
      } else if (factor === 2 && pixels > MAX_PIXELS_2X) {
        throw new ToolError(
          "IMAGE_TOO_LARGE",
          t("api.tools.upscaleMaxPixels2x", {
            width: source.width,
            height: source.height,
            mp: (pixels / 1_000_000).toFixed(1),
          }),
          422,
        );
      }

      const width = Math.round(source.width * factor);
      const height = Math.round(source.height * factor);
      return {
        spec: {
          format: baseFormat(inputFormat),
          width,
          height,
          fit: { mode: "contain", upscale: "generate" },
          keepMetadata: false,
        },
        warnings,
      };
    }

    case "rotate": {
      const rotateRaw = int(params, "rotate") ?? 0;
      const rotate = ([90, 180, 270] as const).find((value) => value === rotateRaw);
      const flipRaw = str(params, "flip");
      const flip = (["h", "v", "hv"] as const).find((value) => value === flipRaw);
      if (!rotate && !flip) {
        throw new ToolError("INVALID_PARAMS", t("api.tools.rotateNeedOp"));
      }
      return {
        spec: { format: baseFormat(inputFormat), rotate, flip, keepMetadata: false },
        warnings,
      };
    }

    case "trim": {
      const tolerance = clamp(int(params, "tolerance") ?? 10, 0, 255);
      const keep = clamp(int(params, "keep") ?? 0, 0, 50);
      return {
        spec: {
          format: baseFormat(inputFormat),
          trim: { mode: "color", tolerance, keep },
          keepMetadata: false,
        },
        warnings,
      };
    }

    case "adjust": {
      const brightness = clamp(flt(params, "brightness") ?? 1, 0.2, 3);
      const contrast = clamp(flt(params, "contrast") ?? 1, 0.2, 3);
      const saturation = clamp(flt(params, "saturation") ?? 1, 0, 3);
      const gamma = clamp(flt(params, "gamma") ?? 1, 0.2, 3);
      const sharpen = clamp(flt(params, "sharpen") ?? 0, 0, 10);

      const spec: Spec = { format: baseFormat(inputFormat), keepMetadata: false };
      if (round2(brightness) !== 1) spec.brightness = round2(brightness);
      if (round2(contrast) !== 1) spec.contrast = round2(contrast);
      if (round2(saturation) !== 1) spec.saturation = round2(saturation);
      if (round2(gamma) !== 1) spec.gamma = round2(gamma);
      if (round2(sharpen) > 0) spec.sharpen = round2(sharpen);

      if (
        spec.brightness === undefined &&
        spec.contrast === undefined &&
        spec.saturation === undefined &&
        spec.gamma === undefined &&
        spec.sharpen === undefined
      ) {
        throw new ToolError("INVALID_PARAMS", t("api.tools.adjustNoChange"));
      }
      return { spec, warnings };
    }

    case "watermark": {
      const text = (str(params, "text") ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
      if (!text) throw new ToolError("INVALID_PARAMS", t("api.tools.watermarkNeedText"));

      const positionRaw = str(params, "position") ?? "bottom-right";
      const position = TEXT_POSITIONS.find((value) => value === positionRaw) ?? "bottom-right";
      const level = str(params, "size") ?? "medium";
      const factor = level === "small" ? 0.03 : level === "large" ? 0.08 : 0.05;

      const baseWidth = source?.width ?? 1000;
      const baseHeight = source?.height ?? 1000;
      const minSide = Math.min(baseWidth, baseHeight);

      const size = clamp(Math.round(minSide * factor), 10, 400);
      const padding = Math.max(4, Math.round(minSide * 0.02));

      return {
        spec: {
          format: baseFormat(inputFormat),
          keepMetadata: false,
          drawText: {
            text,
            color: normalizeColor(str(params, "color")) ?? "#FFFFFF",
            size,
            opacity: clamp(flt(params, "opacity") ?? 0.85, 0.05, 1),
            position,
            padding,
            fontUrl: ctx.watermarkFontUrl,
          },
        },
        warnings,
      };
    }

    case "id-photo": {
      const key = str(params, "size") ?? "3x4";
      const dims = ID_SIZES[key] ?? ID_SIZES["3x4"]!;
      const backgroundRaw = str(params, "background") ?? "white";
      const background = normalizeBackground(backgroundRaw);
      const transparent = backgroundRaw === "transparent";
      const zoom = clamp(int(params, "zoom") ?? 40, 0, 100) / 100;

      return {
        spec: {
          format: transparent ? "png" : "jpeg",
          quality: 92,
          width: dims.width,
          height: dims.height,
          fit: "cover",
          gravity: "face",
          zoom,
          segment: true,
          background: transparent ? undefined : (background ?? "#FFFFFF"),
          keepMetadata: false,
        },
        warnings: [
          t("api.warnings.idPhotoPrintTip", {
            width: dims.width,
            height: dims.height,
          }),
        ],
      };
    }

    case "product-photo": {
      const key = str(params, "platform") ?? "shopee";
      const size = PLATFORMS[key] ?? 1000;
      return {
        spec: {
          format: "jpeg",
          quality: 92,
          width: size,
          height: size,
          fit: "pad",
          background: "#FFFFFF",
          segment: true,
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
  locale: Locale = "en",
): string[] {
  if (spec.format !== "avif" || !source) return [];

  const width = spec.width ?? source.width;
  const height = spec.height ?? source.height;
  if (width <= avifMaxDim && height <= avifMaxDim) return [];

  const scale = Math.min(avifMaxDim / width, avifMaxDim / height);
  spec.width = Math.floor(width * scale);
  spec.height = Math.floor(height * scale);
  if (!spec.fit) spec.fit = "scale-down";

  return [
    translate(locale, "api.warnings.avifCapped", {
      maxDim: avifMaxDim,
      width: spec.width,
      height: spec.height,
    }),
  ];
}
