import { useMemo } from "react";
import { TOOLS, type ToolDef } from "../tools";
import { EN_TOOL_UI } from "../../../shared/i18n/data-en";
import type { Locale } from "../../../shared/i18n";
import { useI18n } from "./I18nProvider";

type EnToolId = keyof typeof EN_TOOL_UI;

/** Map TOOLS ids whose EN_TOOL_UI keys use the route slug instead of tool.id. */
const TOOL_ID_TO_EN_KEY: Record<string, EnToolId> = {
  portrait: "portrait-retouch",
  batch: "batch-recipe",
};

const BADGE_TEXT_EN: Record<string, string> = {
  inpaint: "Beta",
};

const CONTROL_TEXT_EN: Record<string, Record<string, string>> = {
  compress: {
    quality: "Compression level",
    format: "Output format",
  },
  convert: {
    format: "Target format",
    keepExif: "Keep EXIF metadata",
  },
  resize: {
    width: "Width",
    height: "Height",
    fit: "Fit mode",
  },
  trim: {
    tolerance: "Border color sensitivity",
    keep: "Keep border",
  },
  "remove-bg": {
    background: "Background",
  },
  upscale: {
    factor: "Upscale factor",
  },
  "id-photo": {
    size: "Photo size",
    background: "Background",
    zoom: "Face alignment",
  },
  "product-photo": {
    platform: "Marketplace",
  },
};

const OPTION_TEXT_EN: Record<string, Record<string, Record<string, string>>> = {
  compress: {
    quality: {
      high: "Light — high quality",
      balanced: "Balanced — recommended",
      max: "Maximum — smallest file",
    },
    format: {
      auto: "Keep original",
      jpeg: "JPEG",
      webp: "WebP",
      avif: "AVIF (≤ 1200px)",
    },
  },
  convert: {
    format: {
      jpeg: "JPEG",
      png: "PNG",
      webp: "WebP",
      avif: "AVIF (≤ 1200px)",
    },
  },
  resize: {
    fit: {
      "scale-down": "Scale down, keep aspect ratio",
      contain: "Fit inside, keep aspect ratio",
      cover: "Cover frame (crop edges)",
      pad: "Fit inside, add background",
    },
  },
  "remove-bg": {
    background: {
      transparent: "Transparent (PNG)",
      white: "White",
      blue: "Blue",
      lightblue: "Light blue",
      red: "Red",
    },
  },
  "id-photo": {
    size: {
      "3x4": "3×4 cm (354×472 px)",
      "4x6": "4×6 cm (472×709 px)",
      "2x3": "2×3 cm (236×354 px)",
      passport: "Passport (413×531 px)",
    },
    background: {
      white: "White",
      blue: "Blue",
      lightblue: "Light blue",
      red: "Red",
      transparent: "Transparent (PNG)",
    },
  },
  "product-photo": {
    platform: {
      shopee: "Shopee — 1000×1000",
      lazada: "Lazada — 1000×1000",
      tiki: "Tiki — 1000×1000",
      tiktok: "TikTok Shop — 1080×1080",
    },
  },
};

const PLACEHOLDER_BY_CONTROL_EN: Record<string, Record<string, string>> = {
  resize: {
    width: "Auto",
    height: "Auto",
  },
};

function localizeControl(toolId: string, control: ToolDef["controls"][number], locale: Locale) {
  if (locale !== "en") return control;
  const next = { ...control } as ToolDef["controls"][number];
  const label = CONTROL_TEXT_EN[toolId]?.[control.name];
  if (label) next.label = label;
  if (next.kind === "select") {
    const options = OPTION_TEXT_EN[toolId]?.[control.name];
    if (options) {
      next.options = next.options.map((option) => ({
        ...option,
        label: options[option.value] ?? option.label,
      }));
    }
  }
  if (next.kind === "toggle") {
    const hint = next.hint;
    if (hint) {
      next.hint =
        toolId === "convert"
          ? "Includes GPS location — enable only when you really need it."
          : hint;
    }
  }
  const placeholder = PLACEHOLDER_BY_CONTROL_EN[toolId]?.[control.name];
  if ((next.kind === "text" || next.kind === "number") && placeholder) {
    next.placeholder = placeholder;
  }
  return next;
}

export function localizeTools(locale: Locale): ToolDef[] {
  if (locale === "vi") return TOOLS;
  return TOOLS.map((tool) => {
    const enKey = TOOL_ID_TO_EN_KEY[tool.id] ?? (tool.id as EnToolId);
    const en = EN_TOOL_UI[enKey];
    if (!en) return tool;
    return {
      ...tool,
      title: en.title,
      short: en.short,
      blurb: en.blurb,
      note: en.note,
      badge: BADGE_TEXT_EN[tool.id] ?? tool.badge,
      controls: tool.controls.map((control) => localizeControl(tool.id, control, locale)),
    };
  });
}

export function localizeTool(locale: Locale, toolId: string): ToolDef | undefined {
  return localizeTools(locale).find((tool) => tool.id === toolId);
}

export function localizeToolLabel(locale: Locale, toolId: string): string {
  return localizeTool(locale, toolId)?.short ?? toolId;
}

export function useTools(): ToolDef[] {
  const { locale } = useI18n();
  return useMemo(() => localizeTools(locale), [locale]);
}

export function useLocalizedTool(toolId: string): ToolDef | undefined {
  const { locale } = useI18n();
  return useMemo(() => localizeTool(locale, toolId), [locale, toolId]);
}
