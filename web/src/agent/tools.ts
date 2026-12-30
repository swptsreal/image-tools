/** Tool schema + executor cho AI agent. Mọi mutation đều đi qua files.tsx. */

import { createElement } from "react";
import {
  Crown,
  Flame,
  Gift,
  Heart,
  MapPin,
  Sparkles as SparklesIcon,
  Star,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { ApiJob, Usage } from "../api";
import type { FilesContextValue, PendingFile } from "../files";
import { wt } from "../i18n/locale";
import { ctx2d, drawCover, loadBitmap, makeCanvas, toBlob } from "../lib/canvas";
import { fileToDataUrl } from "../lib/data-url";
import { loadImage } from "../lib/image-cache";
import {
  isBackground,
  isImageLayer,
  overlayName,
  type GuideLine,
  type Layer,
  type LayerStyle,
  type OverlayLayer,
} from "../lib/layers";
import { isClosedShape, type ShapeKind } from "../lib/shapes";
import { flattenDocument, renderLayers } from "../lib/render-layers";
import {
  ADJUSTMENT_LABELS,
  defaultAdjustmentParams,
  type AdjustmentKind,
  type AdjustmentParams,
  type CurvesParams,
  type HslParams,
  type LevelsParams,
} from "../lib/adjustments";
import { ensureMaskImage } from "../lib/layer-effects";
import { rotateDocument, type RotateKind } from "../lib/rotate";
import { runServerTool } from "../lib/run-tool";
import { extractPaletteFromSource } from "../lib/color-analysis";
import { applySpotHealDab } from "../lib/retouch-brush";
import {
  DEFAULT_BG_REPLACE,
  generateAiBackground,
  renderReplacedBackground,
  type BgReplaceMode,
} from "../lib/bg-replace";
import {
  DEFAULT_PORTRAIT,
  detectPortraitFaces,
  renderPortraitRetouch,
} from "../lib/portrait";
import { listAllRecipes, serverStepsCount } from "../lib/recipes";
import { runRecipeOnFile } from "../lib/batch-runner";
import {
  DEFAULT_QR_CONFIG,
  renderQrToDataUrl,
  type QrConfig,
  type QrEcc,
} from "../lib/qr";
import {
  isValidQuad,
  renderPerspective,
  renderStraighten,
  type QuadCorners,
} from "../lib/perspective";
import { docSize, fitImageFile, summarizeDoc, targetImageFile, targetKind } from "./context";
import { chooseImageModel, generateImage, imageCost } from "./providers/gemini";
import {
  BUILTIN_TEMPLATES,
  listAllTemplates,
  materializeTemplatePages,
  normalizeSearch,
} from "../lib/templates";
import { listFonts } from "../lib/fonts";
import {
  addBrandColor,
  addBrandFont,
  addBrandLogo,
  brandLogoUrl,
} from "../lib/brand-kit";
import { loadBrandKit, listUserTemplates, normalizeHex, saveBrandKit } from "../lib/library";
import { createBlankPageSeed, validatePageSize, type DocPage } from "../lib/pages";
import { magicResizePage, magicResizePages } from "../lib/magic-resize";
import { parseCsv } from "../lib/csv";
import { collectPlaceholders, mergeCsvPages } from "../lib/data-merge";
import { svgToImageLayer } from "../lib/svg-import";
import {
  AGENT_MAX_IMAGES,
  AGENT_MAX_SERVER_TOOLS,
  AGENT_TEXT_LIMIT,
  AgentError,
  type AgentToolSpec,
  type GeminiConfig,
  type ToolOutcome,
} from "./types";

type FilesApi = Pick<
  FilesContextValue,
  | "setLayers"
  | "setGroups"
  | "setActiveLayerId"
  | "replacePending"
  | "replaceLayer"
  | "setMask"
  | "beginBatch"
  | "endBatch"
  | "addDesignDocument"
  | "addPage"
  | "deletePage"
  | "setActivePage"
  | "renamePage"
  | "reorderPage"
  | "replacePages"
>;

export interface ToolContext {
  config: GeminiConfig;
  getDoc: () => PendingFile | null;
  film: PendingFile[];
  files: FilesApi;
  applyUsage: (usage: Usage) => void;
  signal: AbortSignal;
  refresh: () => Promise<void>;
  imageCount: { value: number };
  serverCount: { value: number };
  onInfo?: (text: string) => void;
}

/* ---------------------------------------------------------------- schema */

const TEXT_FIELDS = {
  text: { type: "STRING", description: "Text content" },
  x: { type: "NUMBER", description: "X coordinate in pixels (top-left origin)" },
  y: { type: "NUMBER", description: "Y coordinate in pixels (top-left origin)" },
  fontSize: { type: "NUMBER", description: "Font size in pixels (6–400)" },
  color: { type: "STRING", description: "CSS text color" },
  bold: { type: "BOOLEAN" },
  italic: { type: "BOOLEAN" },
  shadow: { type: "BOOLEAN" },
  background: { type: "STRING", description: "CSS text background color or empty" },
  outline: { type: "STRING", description: "CSS text outline color or empty" },
  outlineWidth: { type: "NUMBER" },
  rotation: { type: "NUMBER", description: "Rotation angle in degrees" },
  opacity: { type: "NUMBER", description: "Opacity from 0 to 1" },
  blendMode: { type: "STRING" },
};

const LAYER_PATCH_FIELDS = {
  x: { type: "NUMBER" },
  y: { type: "NUMBER" },
  width: { type: "NUMBER" },
  height: { type: "NUMBER" },
  rotation: { type: "NUMBER" },
  opacity: { type: "NUMBER" },
  hidden: { type: "BOOLEAN" },
  locked: { type: "BOOLEAN" },
  blendMode: { type: "STRING" },
  text: { type: "STRING" },
  fontSize: { type: "NUMBER" },
  color: { type: "STRING" },
  bold: { type: "BOOLEAN" },
  italic: { type: "BOOLEAN" },
  background: { type: "STRING" },
  outline: { type: "STRING" },
  outlineWidth: { type: "NUMBER" },
  fill: { type: "STRING" },
  stroke: { type: "STRING" },
  strokeWidth: { type: "NUMBER" },
  radius: { type: "NUMBER" },
  shadow: { type: "BOOLEAN" },
  shadowBlur: { type: "NUMBER" },
  shadowColor: { type: "STRING" },
  shadowOffsetY: { type: "NUMBER" },
  fontId: { type: "STRING", description: "Font ID from the font library" },
  fontWeight: { type: "NUMBER" },
  letterSpacing: { type: "NUMBER" },
  lineHeight: { type: "NUMBER" },
  boxWidth: { type: "NUMBER" },
  backgroundRadius: { type: "NUMBER" },
  autoFit: { type: "BOOLEAN" },
  fillOpacity: { type: "NUMBER", description: "0-1" },
  lockAlpha: { type: "BOOLEAN" },
  textAlign: { type: "STRING", description: "left/center/right" },
  colorTag: { type: "STRING", description: "red/orange/yellow/green/blue/purple/pink/gray" },
};

export const AGENT_TOOLS: AgentToolSpec[] = [
  {
    name: "get_document_state",
    description: "Read document dimensions, layers/groups list, and the currently selected layer.",
    parameters: { type: "OBJECT", properties: {} },
  },
  {
    name: "select_layer",
    description: "Select a layer as the target for subsequent operations.",
    parameters: {
      type: "OBJECT",
      properties: { layerId: { type: "STRING" } },
      required: ["layerId"],
    },
  },
  {
    name: "add_text_layer",
    description:
      "Add a text layer using pixel coordinates (top-left origin). Supports optional outline, background, and shadow.",
    parameters: {
      type: "OBJECT",
      properties: TEXT_FIELDS,
      required: ["text"],
    },
  },
  {
    name: "add_shape_layer",
    description:
      "Add a shape layer: rect, square, ellipse, circle, line, arrow, curve, triangle, or star.",
    parameters: {
      type: "OBJECT",
      properties: {
        shape: {
          type: "STRING",
          enum: [
            "rect",
            "square",
            "ellipse",
            "circle",
            "line",
            "arrow",
            "curve",
            "triangle",
            "star",
          ],
        },
        x: { type: "NUMBER" },
        y: { type: "NUMBER" },
        width: { type: "NUMBER" },
        height: { type: "NUMBER" },
        fill: { type: "STRING" },
        stroke: { type: "STRING" },
        strokeWidth: { type: "NUMBER" },
        radius: { type: "NUMBER" },
        rotation: { type: "NUMBER" },
        opacity: { type: "NUMBER" },
        shadow: { type: "BOOLEAN" },
      },
      required: ["shape"],
    },
  },
  {
    name: "add_sticker_layer",
    description: "Add an icon sticker layer (star/heart/sparkles/flame/crown/gift/zap/pin).",
    parameters: {
      type: "OBJECT",
      properties: {
        icon: { type: "STRING", enum: ["star", "heart", "sparkles", "flame", "crown", "gift", "zap", "pin"] },
        x: { type: "NUMBER" },
        y: { type: "NUMBER" },
        size: { type: "NUMBER" },
        color: { type: "STRING" },
        opacity: { type: "NUMBER" },
        rotation: { type: "NUMBER" },
      },
      required: ["icon"],
    },
  },
  {
    name: "add_image_from_filmstrip",
    description: "Insert an existing image from the filmstrip as an image layer.",
    parameters: {
      type: "OBJECT",
      properties: {
        key: { type: "STRING", description: "Image key in the filmstrip" },
        x: { type: "NUMBER" },
        y: { type: "NUMBER" },
        width: { type: "NUMBER" },
        height: { type: "NUMBER" },
        opacity: { type: "NUMBER" },
      },
      required: ["key"],
    },
  },
  {
    name: "update_layer",
    description: "Update properties of a layer (position, size, text, colors, opacity, typography, lock alpha, color tag, etc.).",
    parameters: {
      type: "OBJECT",
      properties: { layerId: { type: "STRING" }, ...LAYER_PATCH_FIELDS },
      required: ["layerId"],
    },
  },
  {
    name: "select_region",
    description:
      "Create a canvas selection (rect/ellipse/polygon) with op new/add/subtract/intersect and optional feather.",
    parameters: {
      type: "OBJECT",
      properties: {
        shape: { type: "STRING", enum: ["rect", "ellipse", "polygon"] },
        x: { type: "NUMBER" },
        y: { type: "NUMBER" },
        width: { type: "NUMBER" },
        height: { type: "NUMBER" },
        points: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: { x: { type: "NUMBER" }, y: { type: "NUMBER" } },
          },
        },
        op: { type: "STRING", enum: ["new", "add", "subtract", "intersect"] },
        feather: { type: "NUMBER", description: "Edge feather radius (px)" },
      },
    },
  },
  {
    name: "fill_selection",
    description: "Fill the current selection with a solid color or gradient as a new image layer.",
    parameters: {
      type: "OBJECT",
      properties: { mode: { type: "STRING", enum: ["solid", "gradient"] } },
    },
  },
  {
    name: "delete_selection",
    description:
      "Delete the current selection: applies a destructive cutout on Background, or a non-destructive layer mask on overlay layers.",
    parameters: { type: "OBJECT", properties: {} },
  },
  {
    name: "create_layer_mask",
    description: "Create a non-destructive rectangular or elliptical layer mask (defaults to full layer).",
    parameters: {
      type: "OBJECT",
      properties: {
        layerId: { type: "STRING", description: "Defaults to the selected layer" },
        shape: { type: "STRING", enum: ["rect", "ellipse"] },
        x: { type: "NUMBER" },
        y: { type: "NUMBER" },
        width: { type: "NUMBER" },
        height: { type: "NUMBER" },
        feather: { type: "NUMBER" },
      },
    },
  },
  {
    name: "toggle_clip",
    description: "Enable or disable a clipping mask for a layer (clips to the layer below or baseLayerId).",
    parameters: {
      type: "OBJECT",
      properties: {
        layerId: { type: "STRING", description: "Defaults to the selected layer" },
        baseLayerId: { type: "STRING" },
        enabled: { type: "BOOLEAN" },
      },
    },
  },
  {
    name: "add_adjustment_layer",
    description:
      "Add a non-destructive adjustment layer: curves, levels, or hsl (hue/saturation/lightness).",
    parameters: {
      type: "OBJECT",
      properties: {
        adjustment: { type: "STRING", enum: ["curves", "levels", "hsl"] },
        name: { type: "STRING" },
        hue: { type: "NUMBER", description: "HSL hue -180..180" },
        saturation: { type: "NUMBER", description: "HSL saturation -100..100" },
        lightness: { type: "NUMBER", description: "HSL lightness -100..100" },
        inBlack: { type: "NUMBER" },
        inWhite: { type: "NUMBER" },
        gamma: { type: "NUMBER" },
        outBlack: { type: "NUMBER" },
        outWhite: { type: "NUMBER" },
        pointsJson: { type: "STRING", description: "Curves points JSON [[x,y],...] 0..255" },
      },
      required: ["adjustment"],
    },
  },
  {
    name: "set_text_style",
    description:
      "Adjust advanced typography on a text layer (defaults to selected layer): font, weight, letter spacing, line height, wrap width, auto-fit, alignment.",
    parameters: {
      type: "OBJECT",
      properties: {
        layerId: { type: "STRING", description: "Defaults to the selected layer" },
        fontId: { type: "STRING" },
        fontWeight: { type: "NUMBER" },
        fontSize: { type: "NUMBER" },
        letterSpacing: { type: "NUMBER" },
        lineHeight: { type: "NUMBER" },
        boxWidth: { type: "NUMBER" },
        backgroundRadius: { type: "NUMBER" },
        autoFit: { type: "BOOLEAN" },
        textAlign: { type: "STRING", enum: ["left", "center", "right"] },
        color: { type: "STRING" },
        background: { type: "STRING" },
        outline: { type: "STRING" },
        outlineWidth: { type: "NUMBER" },
        bold: { type: "BOOLEAN" },
        italic: { type: "BOOLEAN" },
        shadow: { type: "BOOLEAN" },
      },
    },
  },
  {
    name: "set_layer_style",
    description:
      "Toggle or tune layer styles (defaults to selected layer): stroke, drop shadow, glow, gradient overlay.",
    parameters: {
      type: "OBJECT",
      properties: {
        layerId: { type: "STRING", description: "Defaults to the selected layer" },
        strokeEnabled: { type: "BOOLEAN" },
        strokeColor: { type: "STRING" },
        strokeWidth: { type: "NUMBER" },
        strokeOpacity: { type: "NUMBER" },
        shadowEnabled: { type: "BOOLEAN" },
        shadowColor: { type: "STRING" },
        shadowBlur: { type: "NUMBER" },
        shadowX: { type: "NUMBER" },
        shadowY: { type: "NUMBER" },
        shadowOpacity: { type: "NUMBER" },
        glowEnabled: { type: "BOOLEAN" },
        glowColor: { type: "STRING" },
        glowBlur: { type: "NUMBER" },
        glowOpacity: { type: "NUMBER" },
        gradientEnabled: { type: "BOOLEAN" },
        gradientFrom: { type: "STRING" },
        gradientTo: { type: "STRING" },
        gradientAngle: { type: "NUMBER" },
        gradientOpacity: { type: "NUMBER" },
      },
    },
  },
  {
    name: "merge_down",
    description: "Merge a layer (defaults to selected layer) down into the layer below as a raster image.",
    parameters: {
      type: "OBJECT",
      properties: { layerId: { type: "STRING" } },
    },
  },
  {
    name: "add_guide",
    description: "Add a vertical (axis x) or horizontal (axis y) guide at a document pixel coordinate.",
    parameters: {
      type: "OBJECT",
      properties: {
        axis: { type: "STRING", enum: ["x", "y"] },
        pos: { type: "NUMBER" },
      },
      required: ["axis", "pos"],
    },
  },
  {
    name: "clear_guides",
    description: "Remove all guides from the current document.",
    parameters: { type: "OBJECT", properties: {} },
  },
  {
    name: "delete_layers",
    description: "Delete one or more layers (cannot delete Background).",
    parameters: {
      type: "OBJECT",
      properties: { layerIds: { type: "ARRAY", items: { type: "STRING" } } },
      required: ["layerIds"],
    },
  },
  {
    name: "duplicate_layers",
    description: "Duplicate one or more layers, offset by 24px.",
    parameters: {
      type: "OBJECT",
      properties: { layerIds: { type: "ARRAY", items: { type: "STRING" } } },
      required: ["layerIds"],
    },
  },
  {
    name: "reorder_layer",
    description: "Change layer z-order: up, down, top, or bottom.",
    parameters: {
      type: "OBJECT",
      properties: {
        layerId: { type: "STRING" },
        direction: { type: "STRING", enum: ["up", "down", "top", "bottom"] },
      },
      required: ["layerId", "direction"],
    },
  },
  {
    name: "group_layers",
    description: "Group multiple layers into a new group.",
    parameters: {
      type: "OBJECT",
      properties: {
        layerIds: { type: "ARRAY", items: { type: "STRING" } },
        name: { type: "STRING" },
      },
      required: ["layerIds"],
    },
  },
  {
    name: "rotate_document",
    description: "Rotate 90° or flip the entire document while preserving layers.",
    parameters: {
      type: "OBJECT",
      properties: { direction: { type: "STRING", enum: ["left", "right", "flipH", "flipV"] } },
      required: ["direction"],
    },
  },
  {
    name: "crop",
    description: "Crop the document to pixel coordinates. Note: flattens layers.",
    parameters: {
      type: "OBJECT",
      properties: {
        x: { type: "NUMBER" },
        y: { type: "NUMBER" },
        width: { type: "NUMBER" },
        height: { type: "NUMBER" },
      },
      required: ["x", "y", "width", "height"],
    },
  },
  {
    name: "pad",
    description: "Add colored padding around the document. Note: flattens layers.",
    parameters: {
      type: "OBJECT",
      properties: {
        padding: { type: "NUMBER" },
        color: { type: "STRING" },
      },
      required: ["padding"],
    },
  },
  {
    name: "adjust",
    description: "Adjust brightness, contrast, and saturation. Note: flattens layers.",
    parameters: {
      type: "OBJECT",
      properties: {
        brightness: { type: "NUMBER", description: "-100…100" },
        contrast: { type: "NUMBER", description: "-100…100" },
        saturation: { type: "NUMBER", description: "-100…100" },
      },
    },
  },
  {
    name: "target_kb",
    description: "Compress document to a target file size (KB). Note: flattens layers.",
    parameters: {
      type: "OBJECT",
      properties: {
        targetKb: { type: "NUMBER" },
        format: { type: "STRING", enum: ["jpeg", "webp"] },
      },
      required: ["targetKb"],
    },
  },
  {
    name: "run_tool",
    description:
      "Run a Cloudflare server tool (uses quota): compress, convert, resize, trim, remove-bg, upscale, id-photo, product-photo, watermark. paramsJson is a JSON object string.",
    parameters: {
      type: "OBJECT",
      properties: {
        toolId: {
          type: "STRING",
          enum: [
            "compress",
            "convert",
            "resize",
            "trim",
            "remove-bg",
            "upscale",
            "id-photo",
            "product-photo",
            "watermark",
          ],
        },
        paramsJson: { type: "STRING", description: "JSON object of tool parameters" },
      },
      required: ["toolId"],
    },
  },
  {
    name: "add_qr_layer",
    description:
      "Generate a QR code (URL, text, phone, etc.) and insert it as a layer — free, client-side.",
    parameters: {
      type: "OBJECT",
      properties: {
        text: { type: "STRING", description: "QR code content (URL or text)" },
        x: { type: "NUMBER", description: "X coordinate (px)" },
        y: { type: "NUMBER", description: "Y coordinate (px)" },
        size: { type: "NUMBER", description: "QR code size in pixels (default ~25% of shorter side)" },
        fg: { type: "STRING", description: "QR foreground color (CSS hex, default #111827)" },
        bg: { type: "STRING", description: "QR background color (CSS hex, default #ffffff)" },
        transparentBg: { type: "BOOLEAN", description: "Use transparent background when true" },
        ecc: { type: "STRING", enum: ["L", "M", "Q", "H"] },
        rounded: { type: "BOOLEAN" },
      },
      required: ["text"],
    },
  },
  {
    name: "extract_palette",
    description:
      "Extract dominant colors from the image (HEX + percentage) for harmonious styling.",
    parameters: {
      type: "OBJECT",
      properties: {
        count: { type: "NUMBER", description: "Number of colors to extract (2–10, default 6)" },
      },
    },
  },
  {
    name: "straighten",
    description:
      "Straighten the image by a fine angle (-45° to +45°), with optional autoCrop to remove empty corners. Note: flattens layers.",
    parameters: {
      type: "OBJECT",
      properties: {
        angle: { type: "NUMBER", description: "Rotation angle in degrees (-45…45)" },
        autoCrop: { type: "BOOLEAN", description: "Auto-crop empty edges (default true)" },
        background: { type: "STRING", description: "Background fill color when autoCrop is false" },
      },
      required: ["angle"],
    },
  },
  {
    name: "perspective",
    description:
      "Correct 4-corner perspective (rectify a tilted document/frame into a rectangle). Note: flattens layers.",
    parameters: {
      type: "OBJECT",
      properties: {
        corners: {
          type: "ARRAY",
          description:
            "4 normalized points (0..1) in clockwise order: [top-left, top-right, bottom-right, bottom-left], each {x, y}",
          items: {
            type: "OBJECT",
            properties: {
              x: { type: "NUMBER" },
              y: { type: "NUMBER" },
            },
            required: ["x", "y"],
          },
        },
      },
      required: ["corners"],
    },
  },
  {
    name: "generative_fill",
    description:
      "AI-fill the current selection using Gemini BYOK (call select_region first). Preserves 100% outside the selection as a new layer.",
    parameters: {
      type: "OBJECT",
      properties: {
        prompt: { type: "STRING", description: "Description of content to generate inside the selection" },
        feather: { type: "NUMBER", description: "Edge blending feather (0..24 px, default 4)" },
      },
      required: ["prompt"],
    },
  },
  {
    name: "replace_background",
    description:
      "Replace the background of a cutout image (requires maskUrl): solid, gradient, bokeh, studio (free) or ai (Gemini BYOK).",
    parameters: {
      type: "OBJECT",
      properties: {
        mode: {
          type: "STRING",
          enum: ["solid", "gradient", "bokeh", "studio", "ai"],
          description: "New background mode",
        },
        color: { type: "STRING", description: "Primary CSS color (for solid/gradient)" },
        color2: { type: "STRING", description: "Secondary CSS color (for gradient)" },
        blur: { type: "NUMBER", description: "Background blur in px (for bokeh, default 14)" },
        studioId: {
          type: "STRING",
          enum: ["studio-light", "studio-dark", "warm-sunset", "pastel-sky", "wood-desk", "spotlight"],
        },
        prompt: { type: "STRING", description: "Scene description (when mode='ai')" },
        shadowOpacity: { type: "NUMBER", description: "Subject drop shadow opacity 0..0.8" },
      },
      required: ["mode"],
    },
  },
  {
    name: "spot_heal",
    description:
      "Free client-side spot healing at pixel coordinates (x, y) with given radius. Creates a non-destructive Retouch layer.",
    parameters: {
      type: "OBJECT",
      properties: {
        points: {
          type: "ARRAY",
          description: "List of {x, y} points in document pixels",
          items: {
            type: "OBJECT",
            properties: { x: { type: "NUMBER" }, y: { type: "NUMBER" } },
            required: ["x", "y"],
          },
        },
        radius: { type: "NUMBER", description: "Brush radius (4..120 px, default 18)" },
      },
      required: ["points"],
    },
  },
  {
    name: "retouch_portrait",
    description:
      "Free browser-side portrait retouching (skin smoothing, face brightening, eye brightening, teeth whitening, red-eye removal, background blur).",
    parameters: {
      type: "OBJECT",
      properties: {
        skinSmooth: { type: "NUMBER", description: "Skin smoothing 0..100" },
        faceBright: { type: "NUMBER", description: "Face brightness -30..50" },
        eyeBright: { type: "NUMBER", description: "Eye brightening 0..100" },
        teethWhiten: { type: "NUMBER", description: "Teeth whitening 0..100" },
        redEye: { type: "BOOLEAN", description: "Auto red-eye removal" },
        bgBlur: { type: "NUMBER", description: "Background blur 0..24 px" },
      },
    },
  },
  {
    name: "list_recipes",
    description: "List built-in and custom Batch Recipes with step counts and server call costs.",
    parameters: { type: "OBJECT", properties: {} },
  },
  {
    name: "run_recipe",
    description:
      "Run a Batch Recipe by recipeId on the active image (subject to per-command server call limits).",
    parameters: {
      type: "OBJECT",
      properties: {
        recipeId: { type: "STRING", description: "Recipe ID from list_recipes" },
      },
      required: ["recipeId"],
    },
  },
  {
    name: "generate_edit",
    description:
      "Edit image pixels with Gemini image model (paid). Only use when image content must be altered; do not use for routine crop/text/color edits.",
    parameters: {
      type: "OBJECT",
      properties: {
        prompt: { type: "STRING", description: "Describe the desired changes while preserving unrelated areas" },
      },
      required: ["prompt"],
    },
  },
  {
    name: "list_templates",
    description: "List available design templates (built-in + custom), optionally filtered by query or category.",
    parameters: {
      type: "OBJECT",
      properties: {
        query: { type: "STRING", description: "Search keywords (diacritic-insensitive)" },
        category: { type: "STRING", description: "Template category" },
      },
    },
  },
  {
    name: "create_from_template",
    description: "Create a new design from a template (templateId from list_templates), with optional target dimensions.",
    parameters: {
      type: "OBJECT",
      properties: {
        templateId: { type: "STRING" },
        width: { type: "NUMBER" },
        height: { type: "NUMBER" },
      },
      required: ["templateId"],
    },
  },
  {
    name: "create_blank_design",
    description: "Create a new blank design with given dimensions and background (client-side, no source image required).",
    parameters: {
      type: "OBJECT",
      properties: {
        width: { type: "NUMBER" },
        height: { type: "NUMBER" },
        background: { type: "STRING", description: "white | transparent | #hex" },
        name: { type: "STRING" },
      },
      required: ["width", "height"],
    },
  },
  {
    name: "add_page",
    description: "Add a blank page or duplicate an existing page (duplicateOfIndex).",
    parameters: {
      type: "OBJECT",
      properties: {
        duplicateOfIndex: { type: "NUMBER", description: "0-based page index to duplicate" },
        name: { type: "STRING" },
        atIndex: { type: "NUMBER" },
      },
    },
  },
  {
    name: "delete_page",
    description: "Delete a page in the design (cannot delete the last remaining page).",
    parameters: {
      type: "OBJECT",
      properties: {
        pageId: { type: "STRING" },
        index: { type: "NUMBER" },
      },
    },
  },
  {
    name: "set_active_page",
    description: "Switch to another page by pageId or 0-based index.",
    parameters: {
      type: "OBJECT",
      properties: {
        pageId: { type: "STRING" },
        index: { type: "NUMBER" },
      },
    },
  },
  {
    name: "update_page",
    description: "Rename and/or reorder a page (0-based newIndex).",
    parameters: {
      type: "OBJECT",
      properties: {
        pageId: { type: "STRING" },
        index: { type: "NUMBER", description: "Current 0-based page index if pageId is omitted" },
        name: { type: "STRING", description: "New page name" },
        newIndex: { type: "NUMBER", description: "New 0-based position" },
      },
    },
  },
  {
    name: "magic_resize",
    description: "Magic Resize the active page or all pages using smart/uniform/stretch anchoring.",
    parameters: {
      type: "OBJECT",
      properties: {
        width: { type: "NUMBER" },
        height: { type: "NUMBER" },
        scope: { type: "STRING", enum: ["page", "all"] },
        layout: { type: "STRING", enum: ["smart", "uniform", "stretch"] },
        backgroundMode: { type: "STRING", enum: ["cover", "contain", "stretch"] },
        fillColor: { type: "STRING" },
      },
      required: ["width", "height"],
    },
  },
  {
    name: "apply_brand",
    description: "Manage or apply Brand Kit: add_color, add_font, add_logo, apply_color, apply_font, insert_logo.",
    parameters: {
      type: "OBJECT",
      properties: {
        action: {
          type: "STRING",
          enum: ["add_color", "add_font", "add_logo", "apply_color", "apply_font", "insert_logo"],
        },
        name: { type: "STRING" },
        color: { type: "STRING", description: "Hex code or color name" },
        fontId: { type: "STRING" },
        role: { type: "STRING", enum: ["heading", "body"] },
        layerId: { type: "STRING" },
        logoId: { type: "STRING" },
        dataUrl: { type: "STRING", description: "Logo image as a data URL" },
      },
      required: ["action"],
    },
  },
  {
    name: "set_text_path",
    description: "Attach or remove curved text path (circle/arc/curve/none) on a text layer.",
    parameters: {
      type: "OBJECT",
      properties: {
        layerId: { type: "STRING", description: "Defaults to the selected layer" },
        kind: { type: "STRING", enum: ["none", "circle", "arc", "curve"] },
        radius: { type: "NUMBER" },
        startAngle: { type: "NUMBER" },
        sweep: { type: "NUMBER" },
        bend: { type: "NUMBER" },
        offset: { type: "NUMBER" },
        flip: { type: "BOOLEAN" },
      },
      required: ["kind"],
    },
  },
  {
    name: "import_svg",
    description: "Import a sanitized SVG as an image layer; accepts raw svg string or svgBase64.",
    parameters: {
      type: "OBJECT",
      properties: {
        svg: { type: "STRING", description: "SVG markup (<= 200KB in tool call)" },
        svgBase64: { type: "STRING", description: "Base64-encoded SVG (<= 2MB)" },
        name: { type: "STRING" },
      },
    },
  },
  {
    name: "merge_csv",
    description: "Merge CSV rows into the active template page ({{Column}} placeholders) to create a multi-page design.",
    parameters: {
      type: "OBJECT",
      properties: {
        csv: { type: "STRING", description: "CSV content (up to 200KB, 100 rows via Agent)" },
        name: { type: "STRING" },
      },
      required: ["csv"],
    },
  },
];

/* --------------------------------------------------------------- helpers */

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value.slice(0, AGENT_TEXT_LIMIT) : fallback;
}

function asNumber(value: unknown, fallback: number, min?: number, max?: number): number {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max ?? Number.POSITIVE_INFINITY, Math.max(min ?? Number.NEGATIVE_INFINITY, number));
}

function asBool(value: unknown, fallback = false): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function asIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string").slice(0, 50);
}

function overlaysOf(doc: PendingFile): OverlayLayer[] {
  return doc.layers.filter((layer): layer is OverlayLayer => !isBackground(layer));
}

async function setOverlays(
  ctx: ToolContext,
  doc: PendingFile,
  overlays: OverlayLayer[],
  activeLayerId: string | null = doc.activeLayerId,
) {
  ctx.files.setLayers(doc.key, overlays);
  ctx.files.setActiveLayerId(doc.key, activeLayerId);
  await ctx.refresh();
}

async function dataUrlToFile(dataUrl: string, name: string): Promise<File> {
  const blob = await (await fetch(dataUrl)).blob();
  return new File([blob], name, { type: blob.type || "image/png", lastModified: Date.now() });
}

/* -------------------------------------------------------------- stickers */

const STICKERS: Record<string, LucideIcon> = {
  star: Star,
  heart: Heart,
  sparkles: SparklesIcon,
  flame: Flame,
  crown: Crown,
  gift: Gift,
  zap: Zap,
  pin: MapPin,
};

const stickerCache = new Map<string, string>();

async function stickerUrl(icon: string, color: string): Promise<string> {
  const key = `${icon}|${color}`;
  const cached = stickerCache.get(key);
  if (cached) return cached;
  const Icon = STICKERS[icon] ?? Star;
  const { renderToStaticMarkup } = await import("react-dom/server");
  const svg = renderToStaticMarkup(
    createElement(Icon, { size: 128, color, strokeWidth: 1.9 }),
  );
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  stickerCache.set(key, url);
  return url;
}

/* --------------------------------------------------------------- flatten */

async function replaceWithFlat(
  ctx: ToolContext,
  doc: PendingFile,
  file: File,
  label: string,
) {
  ctx.files.setLayers(doc.key, []);
  ctx.files.setGroups(doc.key, []);
  ctx.files.replacePending(doc.key, file, false, label);
  const background = doc.layers.find(isBackground);
  ctx.files.setActiveLayerId(doc.key, background?.id ?? null);
  await ctx.refresh();
}

async function flattenAndDraw(doc: PendingFile): Promise<ImageBitmap> {
  return loadBitmap(await flattenDocument(doc));
}

/* -------------------------------------------------------- v2.4 helpers */

function buildLayerPatch(
  args: Record<string, unknown>,
  current: OverlayLayer,
): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  for (const key of Object.keys(LAYER_PATCH_FIELDS)) {
    if (!(key in args)) continue;
    const value = args[key];
    if (
      key === "text" ||
      key === "color" ||
      key === "background" ||
      key === "outline" ||
      key === "fill" ||
      key === "stroke" ||
      key === "blendMode" ||
      key === "shadowColor" ||
      key === "fontId" ||
      key === "colorTag" ||
      key === "textAlign"
    ) {
      patch[key] = asString(value);
    } else if (
      key === "bold" ||
      key === "italic" ||
      key === "hidden" ||
      key === "locked" ||
      key === "shadow" ||
      key === "autoFit" ||
      key === "lockAlpha"
    ) {
      patch[key] = asBool(value);
    } else if (key === "fontSize") {
      patch[key] = asNumber(value, Number(current.fontSize ?? 24), 6, 400);
    } else if (key === "fontWeight") {
      patch[key] = asNumber(value, Number(current.fontWeight ?? 700), 100, 900);
    } else if (key === "letterSpacing") {
      patch[key] = asNumber(value, Number(current.letterSpacing ?? 0), -20, 100);
    } else if (key === "lineHeight") {
      patch[key] = asNumber(value, Number(current.lineHeight ?? 1.2), 0.6, 5);
    } else if (key === "boxWidth") {
      patch[key] = asNumber(value, Number(current.boxWidth ?? 0), 0, 10000);
    } else if (key === "backgroundRadius") {
      patch[key] = asNumber(value, Number(current.backgroundRadius ?? 0), 0, 1000);
    } else if (key === "opacity" || key === "fillOpacity") {
      patch[key] = asNumber(value, 1, 0, 1);
    } else if (key === "width" || key === "height") {
      patch[key] = asNumber(value, Number(current[key] ?? 1), 1, 100000);
    } else if (key === "rotation") {
      patch[key] = asNumber(value, 0, -360, 360);
    } else if (key === "radius") {
      patch[key] = asNumber(value, 0, 0, 500);
    } else if (key === "strokeWidth" || key === "outlineWidth" || key === "shadowBlur" || key === "shadowOffsetY") {
      patch[key] = asNumber(value, 0, 0, 200);
    } else {
      patch[key] = asNumber(value, 0, -100000, 100000);
    }
  }
  return patch;
}

async function patchLayerFields(
  ctx: ToolContext,
  doc: PendingFile,
  layerId: string,
  args: Record<string, unknown>,
): Promise<ToolOutcome> {
  const overlays = overlaysOf(doc);
  const index = overlays.findIndex((layer) => layer.id === layerId);
  if (index < 0) return { ok: false, error: wt("agent.tools.layerNotFound") };
  const current = overlays[index]!;
  const patch = buildLayerPatch(args, current);
  if (Object.keys(patch).length === 0) {
    return { ok: false, error: wt("agent.tools.noPatchFields") };
  }
  const next = overlays.map((layer, layerIndex) =>
    layerIndex === index ? ({ ...layer, ...patch } as OverlayLayer) : layer,
  );
  await setOverlays(ctx, doc, next, layerId);
  return { ok: true, data: { layerId, patched: Object.keys(patch) } };
}

/** Cầu nối tới các thao tác vùng chọn đang sống trong ComposePanel (Edit). */
function composeCommand(
  action: string,
  payload: Record<string, unknown> = {},
  timeoutMs = 5000,
): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined") {
      reject(new Error(wt("agent.tools.noBrowserEnv")));
      return;
    }
    const id = crypto.randomUUID();
    let timer = 0;
    let onResponse: (event: Event) => void = () => undefined;
    const cleanup = () => {
      window.clearTimeout(timer);
      window.removeEventListener("it:agent-response", onResponse);
    };
    onResponse = (event: Event) => {
      const detail = (event as CustomEvent<Record<string, unknown>>).detail;
      if (!detail || detail.id !== id) return;
      cleanup();
      if (detail.ok === false) {
        reject(new Error(String(detail.error ?? wt("agent.tools.selectionActionFailed"))));
      } else {
        resolve(detail);
      }
    };
    window.addEventListener("it:agent-response", onResponse);
    timer = window.setTimeout(() => {
      cleanup();
      reject(new Error(wt("agent.tools.editorNotReady")));
    }, timeoutMs);
    window.dispatchEvent(
      new CustomEvent("it:agent-command", { detail: { id, action, payload } }),
    );
  });
}

interface StoredDocView {
  guides: GuideLine[];
  rulers: boolean;
  gridVisible: boolean;
  gridSize: number;
}

function readDocView(key: string): StoredDocView {
  const fallback: StoredDocView = {
    guides: [],
    rulers: false,
    gridVisible: false,
    gridSize: 24,
  };
  try {
    const raw = localStorage.getItem(`it_docview_${key}`);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<StoredDocView>;
    return {
      guides: Array.isArray(parsed.guides) ? parsed.guides : [],
      rulers: Boolean(parsed.rulers),
      gridVisible: Boolean(parsed.gridVisible),
      gridSize: Number(parsed.gridSize) > 0 ? Number(parsed.gridSize) : 24,
    };
  } catch {
    return fallback;
  }
}

function writeDocView(key: string, view: StoredDocView) {
  try {
    localStorage.setItem(`it_docview_${key}`, JSON.stringify(view));
  } catch {
    /* bỏ qua */
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("it:docview-changed", { detail: { key, view } }),
    );
  }
}

/* ---------------------------------------------------------------- execute */

export async function executeTool(
  name: string,
  args: Record<string, unknown>,
  ctx: ToolContext,
): Promise<ToolOutcome> {
  try {
    const doc = ctx.getDoc();

    if (name === "list_templates") {
      const query = normalizeSearch(asString(args.query, ""));
      const category = asString(args.category, "");
      const userTemplates = await listUserTemplates();
      const all = listAllTemplates(userTemplates);
      const tokens = query.split(/\s+/).filter(Boolean);
      const filtered = all.filter((template) => {
        if (category && template.category !== category) return false;
        if (tokens.length === 0) return true;
        const hay = normalizeSearch(
          `${template.name} ${template.category} ${(template.tags ?? []).join(" ")}`,
        );
        return tokens.every((token) => hay.includes(token));
      });
      return {
        ok: true,
        data: {
          count: filtered.length,
          templates: filtered.slice(0, 20).map((template) => ({
            id: template.id,
            name: template.name,
            category: template.category,
            width: template.size.width,
            height: template.size.height,
            placeholders: template.placeholders.map((p) => p.key),
            source: template.source,
          })),
        },
      };
    }

    if (name === "create_blank_design") {
      const width = Math.round(asNumber(args.width, 1080, 16, 8192));
      const height = Math.round(asNumber(args.height, 1080, 16, 8192));
      const sizeError = validatePageSize(width, height);
      if (sizeError) return { ok: false, error: sizeError };
      const rawBg = asString(args.background, "white").trim();
      const kind = rawBg.toLowerCase() === "transparent" ? "transparent" : "solid";
      const color = rawBg.startsWith("#") ? rawBg : "#ffffff";
      const displayName = asString(args.name, "").trim();
      const seed = await createBlankPageSeed({
        name: wt("agent.tools.defaultPage1"),
        width,
        height,
        kind,
        color,
      });
      const key = ctx.files.addDesignDocument({
        name: displayName || wt("agent.tools.defaultDesignSlug", { width, height }),
        title: displayName || wt("agent.tools.defaultDesignTitle"),
        pages: [seed],
      });
      await ctx.refresh();
      return {
        ok: true,
        data: {
          key,
          width,
          height,
          background: kind === "solid" ? color : "transparent",
          pages: 1,
        },
      };
    }

    if (name === "create_from_template") {
      const templateId = asString(args.templateId);
      const userTemplates = await listUserTemplates();
      const template = listAllTemplates(userTemplates).find((item) => item.id === templateId);
      if (!template) return { ok: false, error: wt("agent.tools.templateNotFound") };
      const pages = await materializeTemplatePages(template);
      const key = ctx.files.addDesignDocument({
        name: template.name,
        title: template.name,
        pages,
        activePageId: pages[0]?.id,
      });
      await ctx.refresh();
      let outW = template.size.width;
      let outH = template.size.height;
      if (args.width !== undefined || args.height !== undefined) {
        outW = Math.round(asNumber(args.width, outW, 16, 8192));
        outH = Math.round(asNumber(args.height, outH, 16, 8192));
        if (outW !== template.size.width || outH !== template.size.height) {
          const fresh = ctx.getDoc();
          if (fresh && fresh.key === key) {
            const resized = await magicResizePages(fresh.pages, outW, outH, {
              layout: "smart",
              backgroundMode: "cover",
              fillColor: "#ffffff",
            });
            ctx.files.replacePages(key, resized, fresh.activePageId, "Magic Resize");
            await ctx.refresh();
          }
        }
      }
      return {
        ok: true,
        data: {
          key,
          templateId: template.id,
          name: template.name,
          pages: template.pages.length,
          width: outW,
          height: outH,
        },
      };
    }

    if (!doc) throw new AgentError("NO_DOC", wt("agent.tools.noOpenImage"));

    switch (name) {
      case "get_document_state": {
        const { summary } = await summarizeDoc(doc);
        return { ok: true, data: { summary } };
      }

      case "select_layer": {
        const id = asString(args.layerId);
        if (!doc.layers.some((layer) => layer.id === id)) {
          return { ok: false, error: wt("agent.tools.layerNotFound") };
        }
        ctx.files.setActiveLayerId(doc.key, id);
        await ctx.refresh();
        return { ok: true, data: { layerId: id, name: overlayName(doc.layers.find((l) => l.id === id)!) } };
      }

      case "add_text_layer": {
        const size = await docSize(doc);
        const text = asString(args.text).trim();
        if (!text) return { ok: false, error: wt("agent.tools.missingText") };
        const fontSize = asNumber(args.fontSize, Math.max(18, Math.round(size.width * 0.06)), 6, 400);
        const layer = {
          id: crypto.randomUUID(),
          type: "text",
          text,
          x: asNumber(args.x, Math.round(size.width * 0.1), -size.width, size.width * 2),
          y: asNumber(args.y, Math.round(size.height * 0.1), -size.height, size.height * 2),
          fontSize,
          color: asString(args.color, "#FFFFFF") || "#FFFFFF",
          bold: asBool(args.bold, true),
          italic: asBool(args.italic, false),
          shadow: asBool(args.shadow, true),
          background: asString(args.background) || null,
          outline: asString(args.outline) || null,
          outlineWidth: asNumber(args.outlineWidth, 2, 0, 40),
          rotation: asNumber(args.rotation, 0, -180, 180),
          opacity: asNumber(args.opacity, 1, 0, 1),
          blendMode: asString(args.blendMode, "normal") || "normal",
          hidden: false,
          locked: false,
          groupId: null,
        } as OverlayLayer;
        await setOverlays(ctx, doc, [...overlaysOf(doc), layer], layer.id);
        return { ok: true, data: { layerId: layer.id, text } };
      }

      case "add_shape_layer": {
        const size = await docSize(doc);
        const shape = asString(args.shape, "rect") as ShapeKind;
        if (
          ![
            "rect",
            "square",
            "ellipse",
            "circle",
            "line",
            "arrow",
            "curve",
            "triangle",
            "star",
          ].includes(shape)
        ) {
          return { ok: false, error: wt("agent.tools.invalidShape") };
        }
        const closed = isClosedShape(shape);
        const width = asNumber(args.width, Math.round(size.width * 0.28), 1, size.width * 2);
        const height =
          shape === "square" || shape === "circle"
            ? width
            : asNumber(args.height, Math.round(size.height * 0.2), 1, size.height * 2);
        const layer = {
          id: crypto.randomUUID(),
          type: "shape",
          shape,
          x: asNumber(args.x, Math.round((size.width - width) / 2), -size.width, size.width * 2),
          y: asNumber(args.y, Math.round((size.height - height) / 2), -size.height, size.height * 2),
          width,
          height,
          fill: closed ? asString(args.fill, "#5b8cff") : null,
          stroke: closed
            ? asString(args.stroke) || null
            : asString(args.stroke, "#ffffff"),
          strokeWidth: asNumber(args.strokeWidth, Math.max(2, Math.round(size.width * 0.006)), 0, 100),
          radius: asNumber(args.radius, shape === "rect" ? Math.round(size.width * 0.02) : 0, 0, 500),
          rotation: asNumber(args.rotation, 0, -180, 180),
          opacity: asNumber(args.opacity, 1, 0, 1),
          shadow: asBool(args.shadow, false),
          hidden: false,
          locked: false,
          groupId: null,
        } as OverlayLayer;
        await setOverlays(ctx, doc, [...overlaysOf(doc), layer], layer.id);
        return { ok: true, data: { layerId: layer.id, shape } };
      }

      case "add_sticker_layer": {
        const size = await docSize(doc);
        const icon = asString(args.icon, "star");
        const color = asString(args.color, "#FFD166") || "#FFD166";
        const width = asNumber(args.size, Math.round(size.width * 0.16), 24, size.width);
        const url = await stickerUrl(icon, color);
        const layer = {
          id: crypto.randomUUID(),
          type: "sticker",
          icon,
          color,
          url,
          x: asNumber(args.x, Math.round((size.width - width) / 2), -size.width, size.width * 2),
          y: asNumber(args.y, Math.round((size.height - width) / 2), -size.height, size.height * 2),
          width,
          height: width,
          rotation: asNumber(args.rotation, 0, -180, 180),
          opacity: asNumber(args.opacity, 1, 0, 1),
          hidden: false,
          locked: false,
          groupId: null,
        } as OverlayLayer;
        await setOverlays(ctx, doc, [...overlaysOf(doc), layer], layer.id);
        return { ok: true, data: { layerId: layer.id, icon } };
      }

      case "add_image_from_filmstrip": {
        const key = asString(args.key);
        const source = ctx.film.find((item) => item.key === key);
        if (!source) return { ok: false, error: wt("agent.tools.filmstripNotFound") };
        const size = await docSize(doc);
        const url = await fileToDataUrl(source.file);
        const image = await loadImage(url);
        const maxW = size.width * 0.6;
        const maxH = size.height * 0.6;
        const scale = Math.min(maxW / image.naturalWidth, maxH / image.naturalHeight, 1);
        const width = Math.max(24, Math.round(image.naturalWidth * scale));
        const height = Math.max(24, Math.round(image.naturalHeight * scale));
        const layer = {
          id: crypto.randomUUID(),
          type: "image",
          name: source.file.name,
          url,
          x: asNumber(args.x, Math.round((size.width - width) / 2), -size.width, size.width * 2),
          y: asNumber(args.y, Math.round((size.height - height) / 2), -size.height, size.height * 2),
          width: asNumber(args.width, width, 1, size.width * 4),
          height: asNumber(args.height, height, 1, size.height * 4),
          opacity: asNumber(args.opacity, 1, 0, 1),
          hidden: false,
          locked: false,
          groupId: null,
        } as OverlayLayer;
        await setOverlays(ctx, doc, [...overlaysOf(doc), layer], layer.id);
        return { ok: true, data: { layerId: layer.id, name: source.file.name } };
      }

      case "update_layer": {
        return await patchLayerFields(ctx, doc, asString(args.layerId), args);
      }

      case "select_region": {
        const payload: Record<string, unknown> = {};
        for (const key of ["shape", "x", "y", "width", "height", "points", "op", "feather"]) {
          if (key in args) payload[key] = args[key];
        }
        const result = await composeCommand("select-region", payload);
        await ctx.refresh();
        return {
          ok: true,
          data: {
            bounds: result.bounds ?? null,
            op: result.op ?? payload.op ?? "new",
            shape: payload.shape ?? "rect",
          },
        };
      }

      case "fill_selection": {
        const mode = asString(args.mode, "solid") === "gradient" ? "gradient" : "solid";
        const result = await composeCommand("fill-selection", { mode });
        await ctx.refresh();
        return { ok: true, data: { mode, ...result } };
      }

      case "delete_selection": {
        const result = await composeCommand("delete-selection", {});
        await ctx.refresh();
        return { ok: true, data: result };
      }

      case "create_layer_mask": {
        const layerId = asString(args.layerId, doc.activeLayerId ?? "");
        const overlays = overlaysOf(doc);
        const current = overlays.find((layer) => layer.id === layerId);
        if (!current) return { ok: false, error: wt("agent.tools.layerNotFound") };
        const size = await docSize(doc);
        const x = Math.round(asNumber(args.x, 0, 0, size.width));
        const y = Math.round(asNumber(args.y, 0, 0, size.height));
        const width = Math.round(asNumber(args.width, size.width, 1, size.width));
        const height = Math.round(asNumber(args.height, size.height, 1, size.height));
        const shape = asString(args.shape, "rect") === "ellipse" ? "ellipse" : "rect";
        const feather = asNumber(args.feather, 0, 0, 100);
        const canvas = makeCanvas(size.width, size.height);
        const mctx = ctx2d(canvas);
        mctx.fillStyle = "#ffffff";
        if (shape === "ellipse") {
          mctx.beginPath();
          mctx.ellipse(x + width / 2, y + height / 2, width / 2, height / 2, 0, 0, Math.PI * 2);
          mctx.fill();
        } else {
          mctx.fillRect(x, y, width, height);
        }
        if (feather > 0) {
          const blurred = makeCanvas(size.width, size.height);
          const bctx = ctx2d(blurred);
          bctx.filter = `blur(${feather}px)`;
          bctx.drawImage(canvas, 0, 0);
          mctx.clearRect(0, 0, size.width, size.height);
          mctx.drawImage(blurred, 0, 0);
        }
        const ref = canvas.toDataURL("image/png");
        void ensureMaskImage(ref);
        const next = overlays.map((layer) =>
          layer.id === layerId
            ? ({
                ...layer,
                mask: {
                  ...((layer.mask as Record<string, unknown> | undefined) ?? {}),
                  ref,
                  enabled: true,
                  feather,
                },
              } as OverlayLayer)
            : layer,
        );
        await setOverlays(ctx, doc, next, layerId);
        return { ok: true, data: { layerId, shape, x, y, width, height, feather } };
      }

      case "toggle_clip": {
        const layerId = asString(args.layerId, doc.activeLayerId ?? "");
        const overlays = overlaysOf(doc);
        const index = overlays.findIndex((layer) => layer.id === layerId);
        if (index < 0) return { ok: false, error: wt("agent.tools.layerNotFound") };
        const current = overlays[index]!;
        const enabled =
          args.enabled === undefined ? !current.clippedTo : asBool(args.enabled, true);
        let baseId: string | null = null;
        if (enabled) {
          const requestedBase = asString(args.baseLayerId);
          const base = requestedBase
            ? overlays.find((layer) => layer.id === requestedBase)
            : overlays[index - 1];
          if (!base || base.id === current.id) {
            return { ok: false, error: wt("agent.tools.noLayerBelowClip") };
          }
          if (base.type === "adjust") {
            return { ok: false, error: wt("agent.tools.cannotClipAdjustment") };
          }
          baseId = base.id;
        }
        const next = overlays.map((layer) =>
          layer.id === layerId ? ({ ...layer, clippedTo: baseId } as OverlayLayer) : layer,
        );
        await setOverlays(ctx, doc, next, layerId);
        return { ok: true, data: { layerId, clippedTo: baseId } };
      }

      case "add_adjustment_layer": {
        const kind = asString(args.adjustment, "hsl") as AdjustmentKind;
        if (!["curves", "levels", "hsl"].includes(kind)) {
          return { ok: false, error: wt("agent.tools.invalidAdjustment") };
        }
        const defaults = defaultAdjustmentParams(kind);
        let params: AdjustmentParams;
        if (kind === "hsl") {
          const base = defaults as HslParams;
          params = {
            hue: asNumber(args.hue, base.hue, -180, 180),
            saturation: asNumber(args.saturation, base.saturation, -100, 100),
            lightness: asNumber(args.lightness, base.lightness, -100, 100),
          };
        } else if (kind === "levels") {
          const base = defaults as LevelsParams;
          params = {
            inBlack: asNumber(args.inBlack, base.inBlack, 0, 254),
            inWhite: asNumber(args.inWhite, base.inWhite, 1, 255),
            gamma: asNumber(args.gamma, base.gamma, 0.1, 9.99),
            outBlack: asNumber(args.outBlack, base.outBlack, 0, 255),
            outWhite: asNumber(args.outWhite, base.outWhite, 0, 255),
          };
        } else {
          const base = defaults as CurvesParams;
          let points = base.points;
          if (typeof args.pointsJson === "string" && args.pointsJson.trim()) {
            try {
              const parsed = JSON.parse(args.pointsJson) as unknown;
              if (!Array.isArray(parsed) || parsed.length < 2) throw new Error("invalid");
              points = parsed.map((pair) => {
                if (!Array.isArray(pair) || pair.length < 2) throw new Error("invalid");
                return [
                  asNumber(pair[0], 0, 0, 255),
                  asNumber(pair[1], 0, 0, 255),
                ] as [number, number];
              });
            } catch {
              return { ok: false, error: wt("agent.tools.invalidCurvesPoints") };
            }
          }
          params = { points };
        }
        const overlay = {
          id: crypto.randomUUID(),
          type: "adjust",
          adjustment: kind,
          params,
          name: asString(args.name) || ADJUSTMENT_LABELS[kind],
          x: 0,
          y: 0,
          opacity: 1,
          hidden: false,
          locked: false,
          groupId: null,
        } as OverlayLayer;
        await setOverlays(ctx, doc, [...overlaysOf(doc), overlay], overlay.id);
        return { ok: true, data: { layerId: overlay.id, adjustment: kind, params } };
      }

      case "set_text_style": {
        const layerId = asString(args.layerId, doc.activeLayerId ?? "");
        const layer = overlaysOf(doc).find((item) => item.id === layerId);
        if (!layer) return { ok: false, error: wt("agent.tools.layerNotFound") };
        if (layer.type !== "text") return { ok: false, error: wt("agent.tools.notTextLayer") };
        return await patchLayerFields(ctx, doc, layerId, args);
      }

      case "set_layer_style": {
        const layerId = asString(args.layerId, doc.activeLayerId ?? "");
        const overlays = overlaysOf(doc);
        const index = overlays.findIndex((layer) => layer.id === layerId);
        if (index < 0) return { ok: false, error: wt("agent.tools.layerNotFound") };
        const current = overlays[index]!;
        if (current.type === "adjust") {
          return { ok: false, error: wt("agent.tools.adjustmentNoStyle") };
        }
        const style: LayerStyle = { ...((current.style as LayerStyle | undefined) ?? {}) };
        const has = (key: string) => Object.prototype.hasOwnProperty.call(args, key);
        if (has("strokeEnabled") && !asBool(args.strokeEnabled, true)) {
          delete style.stroke;
        } else if (
          has("strokeEnabled") ||
          has("strokeColor") ||
          has("strokeWidth") ||
          has("strokeOpacity")
        ) {
          const prev = style.stroke;
          style.stroke = {
            color: asString(args.strokeColor, prev?.color ?? "#ffffff") || "#ffffff",
            width: asNumber(args.strokeWidth, prev?.width ?? 4, 0, 100),
            opacity: asNumber(args.strokeOpacity, prev?.opacity ?? 1, 0, 1),
          };
        }
        if (has("shadowEnabled") && !asBool(args.shadowEnabled, true)) {
          delete style.dropShadow;
        } else if (
          has("shadowEnabled") ||
          has("shadowColor") ||
          has("shadowBlur") ||
          has("shadowX") ||
          has("shadowY") ||
          has("shadowOpacity")
        ) {
          const prev = style.dropShadow;
          style.dropShadow = {
            color: asString(args.shadowColor, prev?.color ?? "#000000") || "#000000",
            blur: asNumber(args.shadowBlur, prev?.blur ?? 12, 0, 200),
            x: asNumber(args.shadowX, prev?.x ?? 0, -200, 200),
            y: asNumber(args.shadowY, prev?.y ?? 4, -200, 200),
            opacity: asNumber(args.shadowOpacity, prev?.opacity ?? 0.55, 0, 1),
          };
        }
        if (has("glowEnabled") && !asBool(args.glowEnabled, true)) {
          delete style.glow;
        } else if (
          has("glowEnabled") ||
          has("glowColor") ||
          has("glowBlur") ||
          has("glowOpacity")
        ) {
          const prev = style.glow;
          style.glow = {
            color: asString(args.glowColor, prev?.color ?? "#60a5fa") || "#60a5fa",
            blur: asNumber(args.glowBlur, prev?.blur ?? 18, 0, 200),
            opacity: asNumber(args.glowOpacity, prev?.opacity ?? 0.85, 0, 1),
          };
        }
        if (has("gradientEnabled") && !asBool(args.gradientEnabled, true)) {
          delete style.gradientOverlay;
        } else if (
          has("gradientEnabled") ||
          has("gradientFrom") ||
          has("gradientTo") ||
          has("gradientAngle") ||
          has("gradientOpacity")
        ) {
          const prev = style.gradientOverlay;
          style.gradientOverlay = {
            from: asString(args.gradientFrom, prev?.from ?? "#5b8cff") || "#5b8cff",
            to: asString(args.gradientTo, prev?.to ?? "#a855f7") || "#a855f7",
            angle: asNumber(args.gradientAngle, prev?.angle ?? 90, -360, 360),
            opacity: asNumber(args.gradientOpacity, prev?.opacity ?? 0.85, 0, 1),
          };
        }
        const next = overlays.map((layer) =>
          layer.id === layerId
            ? ({
                ...layer,
                style: Object.keys(style).length > 0 ? style : undefined,
              } as OverlayLayer)
            : layer,
        );
        await setOverlays(ctx, doc, next, layerId);
        return {
          ok: true,
          data: {
            layerId,
            style: Object.fromEntries(
              Object.entries(style).filter(([, value]) => Boolean(value)),
            ) as Record<string, unknown>,
          },
        };
      }

      case "merge_down": {
        const layerId = asString(args.layerId, doc.activeLayerId ?? "");
        const overlays = overlaysOf(doc);
        const index = overlays.findIndex((layer) => layer.id === layerId);
        if (index <= 0) return { ok: false, error: wt("agent.tools.noLayerBelowMerge") };
        const layer = overlays[index]!;
        const below = overlays[index - 1]!;
        if (layer.type === "adjust" || below.type === "adjust") {
          return { ok: false, error: wt("agent.tools.cannotMergeAdjustment") };
        }
        const size = await docSize(doc);
        const canvas = makeCanvas(size.width, size.height);
        const context = ctx2d(canvas);
        await renderLayers(
          context,
          [below as unknown as Layer, layer as unknown as Layer],
          doc.groups,
          1,
          false,
        );
        const merged = {
          id: crypto.randomUUID(),
          type: "image",
          name: overlayName(below),
          url: canvas.toDataURL("image/png"),
          x: 0,
          y: 0,
          width: size.width,
          height: size.height,
          opacity: 1,
          hidden: false,
          locked: false,
          groupId: below.groupId ?? null,
        } as OverlayLayer;
        const next = [...overlays];
        next.splice(index - 1, 2, merged);
        await setOverlays(ctx, doc, next, merged.id);
        return { ok: true, data: { layerId: merged.id, name: merged.name } };
      }

      case "add_guide": {
        const axis = asString(args.axis, "x") === "y" ? "y" : "x";
        const size = await docSize(doc);
        const limit = axis === "x" ? size.width : size.height;
        const pos = asNumber(args.pos, 0, -1, limit + 1);
        if (pos < 0 || pos > limit) {
          return { ok: false, error: wt("agent.tools.guideOutOfBounds") };
        }
        const view = readDocView(doc.key);
        const guide: GuideLine = {
          id: crypto.randomUUID(),
          axis,
          pos: Math.round(pos * 10) / 10,
        };
        view.guides = [...view.guides, guide];
        writeDocView(doc.key, view);
        return { ok: true, data: { guide, count: view.guides.length } };
      }

      case "clear_guides": {
        const view = readDocView(doc.key);
        const cleared = view.guides.length;
        view.guides = [];
        writeDocView(doc.key, view);
        return { ok: true, data: { cleared } };
      }

      case "delete_layers": {
        const ids = asIds(args.layerIds);
        if (ids.length === 0) return { ok: false, error: wt("agent.tools.missingLayerIds") };
        const next = overlaysOf(doc).filter((layer) => !ids.includes(layer.id));
        const active = ids.includes(doc.activeLayerId ?? "") ? null : doc.activeLayerId;
        await setOverlays(ctx, doc, next, active);
        return { ok: true, data: { deleted: ids.length } };
      }

      case "duplicate_layers": {
        const ids = asIds(args.layerIds);
        if (ids.length === 0) return { ok: false, error: wt("agent.tools.missingLayerIds") };
        const overlays = overlaysOf(doc);
        const copies = overlays
          .filter((layer) => ids.includes(layer.id))
          .map((layer) => ({
            ...layer,
            id: crypto.randomUUID(),
            x: Number(layer.x ?? 0) + 24,
            y: Number(layer.y ?? 0) + 24,
            groupId: layer.groupId ?? null,
          })) as OverlayLayer[];
        if (copies.length === 0) return { ok: false, error: wt("agent.tools.noLayersToDuplicate") };
        await setOverlays(ctx, doc, [...overlays, ...copies], copies[copies.length - 1]!.id);
        return { ok: true, data: { created: copies.length } };
      }

      case "reorder_layer": {
        const layerId = asString(args.layerId);
        const direction = asString(args.direction, "up");
        const overlays = overlaysOf(doc);
        const index = overlays.findIndex((layer) => layer.id === layerId);
        if (index < 0) return { ok: false, error: wt("agent.tools.layerNotFound") };
        const [layer] = overlays.splice(index, 1);
        if (!layer) return { ok: false, error: wt("agent.tools.layerNotFound") };
        if (direction === "top") overlays.push(layer);
        else if (direction === "bottom") overlays.unshift(layer);
        else if (direction === "down") overlays.splice(Math.min(overlays.length, index + 1), 0, layer);
        else overlays.splice(Math.max(0, index - 1), 0, layer);
        await setOverlays(ctx, doc, overlays, layerId);
        return { ok: true, data: { layerId, direction } };
      }

      case "group_layers": {
        const ids = asIds(args.layerIds);
        if (ids.length === 0) return { ok: false, error: wt("agent.tools.missingLayerIds") };
        const group = {
          id: crypto.randomUUID(),
          name: asString(args.name) || wt("agent.tools.defaultGroupName"),
          collapsed: false,
          hidden: false,
          locked: false,
        };
        const overlays = overlaysOf(doc).map((layer) =>
          ids.includes(layer.id) ? { ...layer, groupId: group.id } : layer,
        );
        ctx.files.setGroups(doc.key, [...doc.groups, group]);
        await setOverlays(ctx, doc, overlays, null);
        return { ok: true, data: { groupId: group.id, layers: ids.length } };
      }

      case "rotate_document": {
        const raw = asString(args.direction, "right");
        const kind: RotateKind = raw === "left" ? "rotL" : raw === "flipH" ? "flipH" : raw === "flipV" ? "flipV" : "rotR";
        const { file, transform } = await rotateDocument(doc, kind);
        ctx.files.replacePending(doc.key, file, false, wt("agent.tools.historyRotate"), transform);
        await ctx.refresh();
        return { ok: true, data: { direction: raw } };
      }

      case "crop": {
        const size = await docSize(doc);
        const x = Math.round(asNumber(args.x, 0, 0, size.width - 1));
        const y = Math.round(asNumber(args.y, 0, 0, size.height - 1));
        const width = Math.round(asNumber(args.width, size.width - x, 1, size.width - x));
        const height = Math.round(asNumber(args.height, size.height - y, 1, size.height - y));
        const bitmap = await flattenAndDraw(doc);
        const canvas = makeCanvas(width, height);
        ctx2d(canvas).drawImage(bitmap, -x, -y);
        bitmap.close();
        const blob = await toBlob(canvas, "image/png");
        const file = new File([blob], `${doc.file.name.replace(/\.[^.]+$/, "")}-crop.png`, {
          type: "image/png",
          lastModified: Date.now(),
        });
        await replaceWithFlat(ctx, doc, file, wt("agent.tools.historyCrop"));
        return { ok: true, data: { width, height } };
      }

      case "pad": {
        const size = await docSize(doc);
        const padding = Math.round(asNumber(args.padding, 32, 0, 2000));
        const color = asString(args.color, "#FFFFFF") || "#FFFFFF";
        const bitmap = await flattenAndDraw(doc);
        const canvas = makeCanvas(size.width + padding * 2, size.height + padding * 2);
        const context = ctx2d(canvas);
        context.fillStyle = color;
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(bitmap, padding, padding);
        bitmap.close();
        const blob = await toBlob(canvas, "image/png");
        const file = new File([blob], `${doc.file.name.replace(/\.[^.]+$/, "")}-pad.png`, {
          type: "image/png",
          lastModified: Date.now(),
        });
        await replaceWithFlat(ctx, doc, file, wt("agent.tools.historyPad"));
        return { ok: true, data: { padding, width: canvas.width, height: canvas.height } };
      }

      case "adjust": {
        const brightness = asNumber(args.brightness, 0, -100, 100);
        const contrast = asNumber(args.contrast, 0, -100, 100);
        const saturation = asNumber(args.saturation, 0, -100, 100);
        const size = await docSize(doc);
        const bitmap = await flattenAndDraw(doc);
        const canvas = makeCanvas(size.width, size.height);
        const context = ctx2d(canvas);
        context.filter = `brightness(${100 + brightness}%) contrast(${100 + contrast}%) saturate(${100 + saturation}%)`;
        context.drawImage(bitmap, 0, 0, size.width, size.height);
        bitmap.close();
        const blob = await toBlob(canvas, "image/png");
        const file = new File([blob], `${doc.file.name.replace(/\.[^.]+$/, "")}-adjust.png`, {
          type: "image/png",
          lastModified: Date.now(),
        });
        await replaceWithFlat(ctx, doc, file, wt("agent.tools.historyAdjust"));
        return { ok: true, data: { brightness, contrast, saturation } };
      }

      case "target_kb": {
        const targetKb = Math.max(10, Math.round(asNumber(args.targetKb, 500, 10, 50000)));
        const format = asString(args.format, "jpeg") === "webp" ? "webp" : "jpeg";
        const size = await docSize(doc);
        const bitmap = await flattenAndDraw(doc);
        let width = size.width;
        let height = size.height;
        let blob: Blob | null = null;
        for (let round = 0; round < 6; round++) {
          const canvas = makeCanvas(width, height);
          const context = ctx2d(canvas);
          drawCover(context, bitmap, 0, 0, width, height);
          for (let quality = 0.92; quality >= 0.25; quality -= 0.08) {
            const candidate = await toBlob(canvas, `image/${format}`, quality);
            blob = candidate;
            if (candidate.size <= targetKb * 1024) break;
          }
          if (blob && blob.size <= targetKb * 1024) break;
          width = Math.round(width * 0.85);
          height = Math.round(height * 0.85);
        }
        bitmap.close();
        if (!blob) throw new AgentError("TARGET_KB", wt("agent.tools.compressFailed"));
        const file = new File([blob], `${doc.file.name.replace(/\.[^.]+$/, "")}-${targetKb}kb.${format === "webp" ? "webp" : "jpg"}`, {
          type: blob.type || `image/${format}`,
          lastModified: Date.now(),
        });
        await replaceWithFlat(ctx, doc, file, wt("agent.tools.historyTargetKb", { kb: targetKb }));
        return { ok: true, data: { targetKb, bytes: file.size, width, height } };
      }

      case "run_tool": {
        if (ctx.serverCount.value >= AGENT_MAX_SERVER_TOOLS) {
          return { ok: false, error: wt("agent.tools.maxServerTools", { max: AGENT_MAX_SERVER_TOOLS }) };
        }
        const toolId = asString(args.toolId);
        const allowed = ["compress", "convert", "resize", "trim", "remove-bg", "upscale", "id-photo", "product-photo", "watermark"];
        if (!allowed.includes(toolId)) return { ok: false, error: wt("agent.tools.toolNotAllowed") };
        let params: Record<string, unknown> = {};
        const raw = asString(args.paramsJson, "").trim();
        if (raw) {
          try {
            const parsed = JSON.parse(raw) as unknown;
            if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
              params = parsed as Record<string, unknown>;
            }
          } catch {
            return { ok: false, error: wt("agent.tools.invalidParamsJson") };
          }
        } else if (args.params && typeof args.params === "object" && !Array.isArray(args.params)) {
          params = args.params as Record<string, unknown>;
        }
        ctx.serverCount.value += 1;
        const job: ApiJob = await runServerTool({
          item: doc,
          toolId,
          params,
          applyUsage: ctx.applyUsage,
          setMask: ctx.files.setMask,
          replacePending: ctx.files.replacePending,
          replaceLayer: ctx.files.replaceLayer,
        });
        await ctx.refresh();
        return {
          ok: true,
          data: {
            toolId,
            status: job.status,
            outBytes: job.outBytes,
            width: job.width,
            height: job.height,
            fileName: job.fileName,
          },
        };
      }

      case "add_qr_layer": {
        const text = asString(args.text).trim();
        if (!text) return { ok: false, error: wt("agent.tools.missingQrText") };
        const size = await docSize(doc);
        const side = Math.round(
          asNumber(
            args.size,
            Math.max(96, Math.min(360, Math.min(size.width, size.height) * 0.25)),
            48,
            Math.max(size.width, size.height),
          ),
        );
        const eccRaw = asString(args.ecc, "M").toUpperCase();
        const ecc: QrEcc =
          eccRaw === "L" || eccRaw === "Q" || eccRaw === "H" ? eccRaw : "M";
        const qrConfig: QrConfig = {
          ...DEFAULT_QR_CONFIG,
          text,
          ecc,
          fg: asString(args.fg, "#111827") || "#111827",
          bg: asString(args.bg, "#ffffff") || "#ffffff",
          transparentBg: asBool(args.transparentBg, false),
          rounded: asBool(args.rounded, false),
          renderSize: 512,
        };
        const dataUrl = renderQrToDataUrl(qrConfig);
        const cleanText = text.replace(/^https?:\/\//i, "");
        const layer = {
          id: crypto.randomUUID(),
          type: "image",
          name: `QR: ${cleanText.slice(0, 24) || wt("agent.tools.qrFallbackName")}`,
          url: dataUrl,
          x: Math.round(asNumber(args.x, (size.width - side) / 2)),
          y: Math.round(asNumber(args.y, (size.height - side) / 2)),
          width: side,
          height: side,
          opacity: 1,
          hidden: false,
          locked: false,
          groupId: null,
          qrConfig,
        } as OverlayLayer;
        await setOverlays(ctx, doc, [...overlaysOf(doc), layer], layer.id);
        return {
          ok: true,
          data: { layerId: layer.id, x: layer.x, y: layer.y, size: side, text },
        };
      }

      case "extract_palette": {
        const count = Math.round(asNumber(args.count, 6, 2, 10));
        const flat = await flattenDocument(doc);
        const bitmap = await loadBitmap(flat);
        const swatches = extractPaletteFromSource(bitmap, count);
        bitmap.close();
        return {
          ok: true,
          data: {
            colors: swatches.map((s) => ({ hex: s.hex, percent: s.percent })),
          },
        };
      }

      case "straighten": {
        const angle = asNumber(args.angle, 0, -45, 45);
        const autoCrop = args.autoCrop === undefined ? true : asBool(args.autoCrop, true);
        const background = asString(args.background, "");
        const flat = await flattenDocument(doc);
        const bitmap = await loadBitmap(flat);
        const canvas = renderStraighten(bitmap, {
          angleDeg: angle,
          autoCrop,
          background: !autoCrop && background ? background : undefined,
        });
        bitmap.close();
        const blob = await toBlob(canvas, "image/png");
        const file = new File([blob], "straighten.png", {
          type: "image/png",
          lastModified: Date.now(),
        });
        ctx.files.replacePending(
          doc.key,
          file,
          true,
          wt("agent.tools.historyStraighten", { angle: angle.toFixed(1) }),
        );
        await ctx.refresh();
        return {
          ok: true,
          data: { angle, autoCrop, width: canvas.width, height: canvas.height },
        };
      }

      case "perspective": {
        const raw = args.corners;
        if (!Array.isArray(raw) || raw.length !== 4) {
          return { ok: false, error: wt("agent.tools.needFourCorners") };
        }
        const parsed = raw.map((pt) => {
          const r = (pt && typeof pt === "object" ? pt : {}) as Record<string, unknown>;
          return {
            x: asNumber(r.x, 0, 0, 1),
            y: asNumber(r.y, 0, 0, 1),
          };
        }) as QuadCorners;
        if (!isValidQuad(parsed)) {
          return { ok: false, error: wt("agent.tools.invalidQuad") };
        }
        const flat = await flattenDocument(doc);
        const bitmap = await loadBitmap(flat);
        const canvas = renderPerspective(bitmap, parsed);
        bitmap.close();
        const blob = await toBlob(canvas, "image/png");
        const file = new File([blob], "perspective.png", {
          type: "image/png",
          lastModified: Date.now(),
        });
        ctx.files.replacePending(doc.key, file, true, wt("agent.tools.historyPerspective"));
        await ctx.refresh();
        return {
          ok: true,
          data: { width: canvas.width, height: canvas.height },
        };
      }

      case "generative_fill": {
        if (ctx.imageCount.value >= AGENT_MAX_IMAGES) {
          return { ok: false, error: wt("agent.tools.maxImageEdits", { max: AGENT_MAX_IMAGES }) };
        }
        const prompt = asString(args.prompt).trim();
        if (!prompt) return { ok: false, error: wt("agent.tools.missingGenFillPrompt") };
        const feather = asNumber(args.feather, 4, 0, 24);
        ctx.imageCount.value += 1;
        const result = await composeCommand(
          "generative-fill",
          { prompt, feather },
          60000,
        );
        await ctx.refresh();
        return { ok: true, data: result };
      }

      case "replace_background": {
        const modeRaw = asString(args.mode, "bokeh") as BgReplaceMode;
        const bgLayer = doc.layers.find(isBackground);
        const maskUrl = bgLayer?.maskUrl;
        const [srcImg, maskImg] = await Promise.all([
          loadImage(doc.url),
          maskUrl ? loadImage(maskUrl) : Promise.resolve(null),
        ]);
        if (modeRaw === "ai") {
          if (ctx.imageCount.value >= AGENT_MAX_IMAGES) {
            return { ok: false, error: wt("agent.tools.maxImageEdits", { max: AGENT_MAX_IMAGES }) };
          }
          const prompt = asString(args.prompt).trim();
          if (!prompt) return { ok: false, error: wt("agent.tools.missingBgPrompt") };
          ctx.imageCount.value += 1;
          const res = await generateAiBackground(
            ctx.config,
            srcImg,
            maskImg,
            prompt,
            ctx.signal,
          );
          const file = await dataUrlToFile(res.dataUrl, "replace-bg-ai.png");
          ctx.files.replacePending(doc.key, file, false, wt("agent.tools.historyReplaceBgAi"));
          await ctx.refresh();
          return { ok: true, data: { mode: "ai", model: res.model, cost: res.cost } };
        }
        if (!maskImg) {
          return {
            ok: false,
            error: wt("agent.tools.missingBgMask"),
          };
        }
        const canvas = renderReplacedBackground(srcImg, maskImg, {
          ...DEFAULT_BG_REPLACE,
          mode: modeRaw,
          color: asString(args.color, DEFAULT_BG_REPLACE.color),
          color2: asString(args.color2, DEFAULT_BG_REPLACE.color2),
          blurPx: asNumber(args.blur, DEFAULT_BG_REPLACE.blurPx, 2, 40),
          studioId: asString(args.studioId, DEFAULT_BG_REPLACE.studioId),
          shadowOpacity: asNumber(
            args.shadowOpacity,
            DEFAULT_BG_REPLACE.shadowOpacity,
            0,
            0.8,
          ),
        });
        const blob = await toBlob(canvas, "image/png");
        const file = new File([blob], "replace-bg.png", {
          type: "image/png",
          lastModified: Date.now(),
        });
        ctx.files.replacePending(doc.key, file, false, wt("agent.tools.historyReplaceBg"));
        await ctx.refresh();
        return { ok: true, data: { mode: modeRaw, width: canvas.width, height: canvas.height } };
      }

      case "spot_heal": {
        const rawPts = args.points;
        if (!Array.isArray(rawPts) || rawPts.length === 0) {
          return { ok: false, error: wt("agent.tools.missingSpotHealPoints") };
        }
        const radius = asNumber(args.radius, 18, 4, 120);
        const flat = await flattenDocument(doc);
        const bmp = await loadBitmap(flat);
        const w = bmp.width;
        const h = bmp.height;
        const workCan = makeCanvas(w, h);
        const workCtx = ctx2d(workCan);
        workCtx.drawImage(bmp, 0, 0);
        bmp.close();
        const working = new Uint8ClampedArray(workCtx.getImageData(0, 0, w, h).data);
        const dstImg = workCtx.createImageData(w, h);
        let applied = 0;
        for (const item of rawPts.slice(0, 40)) {
          const rec = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
          const px = asNumber(rec.x, -1, 0, w - 1);
          const py = asNumber(rec.y, -1, 0, h - 1);
          if (px < 0 || py < 0) continue;
          applySpotHealDab(working, dstImg.data, w, h, px, py, {
            radius,
            hardness: 0.45,
            opacity: 1,
          });
          applied++;
        }
        const outCan = makeCanvas(w, h);
        ctx2d(outCan).putImageData(dstImg, 0, 0);
        const layer = {
          id: crypto.randomUUID(),
          type: "image",
          name: "Retouch",
          url: outCan.toDataURL("image/png"),
          x: 0,
          y: 0,
          width: w,
          height: h,
          opacity: 1,
          hidden: false,
          locked: false,
          groupId: null,
          isRetouch: true,
        } as OverlayLayer;
        await setOverlays(ctx, doc, [...overlaysOf(doc), layer], layer.id);
        return { ok: true, data: { layerId: layer.id, healedPoints: applied, radius } };
      }

      case "retouch_portrait": {
        const flat = await flattenDocument(doc);
        const bmp = await loadBitmap(flat);
        const detected = await detectPortraitFaces(bmp);
        const out = renderPortraitRetouch(bmp, detected.faces, {
          ...DEFAULT_PORTRAIT,
          skinSmooth: asNumber(args.skinSmooth, 35, 0, 100),
          faceBright: asNumber(args.faceBright, 8, -30, 50),
          eyeBright: asNumber(args.eyeBright, 20, 0, 100),
          teethWhiten: asNumber(args.teethWhiten, 0, 0, 100),
          redEyeAuto: asBool(args.redEye, false),
          bgBlur: asNumber(args.bgBlur, 0, 0, 24),
        });
        bmp.close();
        const blob = await toBlob(out, "image/png");
        const file = new File([blob], "portrait-retouch.png", {
          type: "image/png",
          lastModified: Date.now(),
        });
        ctx.files.replacePending(doc.key, file, false, wt("agent.tools.historyRetouchPortrait"));
        await ctx.refresh();
        return {
          ok: true,
          data: {
            facesDetected: detected.faces.length,
            engine: detected.engine,
            width: out.width,
            height: out.height,
          },
        };
      }

      case "list_recipes": {
        const recipes = await listAllRecipes();
        return {
          ok: true,
          data: {
            recipes: recipes.map((r) => ({
              id: r.id,
              name: r.name,
              steps: r.steps.length,
              serverSteps: serverStepsCount(r),
              builtin: Boolean(r.builtin),
            })),
          },
        };
      }

      case "run_recipe": {
        const recipeId = asString(args.recipeId).trim();
        const recipes = await listAllRecipes();
        const recipe = recipes.find((r) => r.id === recipeId);
        if (!recipe) return { ok: false, error: wt("agent.tools.recipeNotFound", { id: recipeId }) };
        const srv = serverStepsCount(recipe);
        if (ctx.serverCount.value + srv > AGENT_MAX_SERVER_TOOLS) {
          return {
            ok: false,
            error: wt("agent.tools.recipeExceedsLimit", { count: srv }),
          };
        }
        ctx.serverCount.value += srv;
        const res = await runRecipeOnFile(doc.file, recipe, {
          applyUsage: ctx.applyUsage,
          signal: ctx.signal,
        });
        ctx.files.replacePending(doc.key, res.file, false, `Recipe: ${recipe.name}`);
        await ctx.refresh();
        return {
          ok: true,
          data: {
            recipeId: recipe.id,
            name: recipe.name,
            inBytes: res.inBytes,
            outBytes: res.outBytes,
            serverCalls: res.serverCalls,
          },
        };
      }

      case "generate_edit": {
        if (ctx.imageCount.value >= AGENT_MAX_IMAGES) {
          return { ok: false, error: wt("agent.tools.maxImageEdits", { max: AGENT_MAX_IMAGES }) };
        }
        const prompt = asString(args.prompt).trim();
        if (!prompt) return { ok: false, error: wt("agent.tools.missingEditPrompt") };
        const target = targetKind(doc);
        const size = await docSize(doc);
        let width = size.width;
        let height = size.height;
        if (target.kind === "image-layer") {
          const layer = doc.layers.find((item) => item.id === target.layerId);
          if (layer && isImageLayer(layer)) {
            width = Math.max(1, Math.round(Number(layer.width ?? width)));
            height = Math.max(1, Math.round(Number(layer.height ?? height)));
          }
        }
        const targetFile = await targetImageFile(doc);
        const imageDataUrl = await fileToDataUrl(targetFile);
        const model = chooseImageModel(ctx.config, prompt);
        const modelSize = model.includes("3.1") ? ctx.config.imageSize : "1K";
        ctx.imageCount.value += 1;
        ctx.onInfo?.(
          wt("agent.tools.generatingEditInfo", {
            model,
            cost: imageCost(model, modelSize),
          }),
        );
        const result = await generateImage(ctx.config, {
          prompt,
          imageDataUrl,
          model,
          size: ctx.config.imageSize,
          signal: ctx.signal,
        });
        const raw = await dataUrlToFile(result.dataUrl, "ai-edit.png");
        const fitted = await fitImageFile(raw, width, height);

        if (target.kind === "background") {
          ctx.files.replacePending(doc.key, fitted, false, `AI: ${prompt.slice(0, 40)}`);
        } else if (target.kind === "image-layer") {
          await ctx.files.replaceLayer(doc.key, target.layerId, fitted, `AI: ${prompt.slice(0, 40)}`);
        } else {
          const url = await fileToDataUrl(fitted);
          const layer = {
            id: crypto.randomUUID(),
            type: "image",
            name: "AI edit",
            url,
            x: 0,
            y: 0,
            width,
            height,
            opacity: 1,
            hidden: false,
            locked: false,
            groupId: null,
          } as OverlayLayer;
          await setOverlays(ctx, doc, [...overlaysOf(doc), layer], layer.id);
        }
        await ctx.refresh();
        return {
          ok: true,
          image: { model: result.model, size: result.size },
          data: {
            model: result.model,
            size: result.size,
            cost: imageCost(result.model, result.size),
            tokens: result.usage?.totalTokenCount ?? null,
          },
        };
      }

      case "add_page": {
        const dupIndex =
          args.duplicateOfIndex !== undefined
            ? Math.round(asNumber(args.duplicateOfIndex, -1, -1, doc.pages.length - 1))
            : -1;
        const duplicateOf = dupIndex >= 0 ? doc.pages[dupIndex]?.id : undefined;
        if (args.duplicateOfIndex !== undefined && !duplicateOf) {
          return { ok: false, error: wt("agent.tools.duplicatePageNotFound") };
        }
        const at =
          args.atIndex !== undefined
            ? Math.round(asNumber(args.atIndex, doc.pages.length, 0, doc.pages.length))
            : undefined;
        const pageId = ctx.files.addPage(doc.key, {
          duplicateOf,
          name: asString(args.name) || undefined,
          at,
        });
        if (!pageId) return { ok: false, error: wt("agent.tools.addPageLimit") };
        await ctx.refresh();
        return {
          ok: true,
          data: { pageId, pages: doc.pages.length + 1, activePageId: pageId },
        };
      }

      case "delete_page": {
        if (doc.pages.length <= 1) return { ok: false, error: wt("agent.tools.cannotDeleteLastPage") };
        const pageId =
          asString(args.pageId) ||
          (args.index !== undefined
            ? doc.pages[Math.round(asNumber(args.index, -1))]?.id
            : doc.activePageId);
        if (!pageId || !doc.pages.some((page) => page.id === pageId)) {
          return { ok: false, error: wt("agent.tools.pageNotFound") };
        }
        ctx.files.deletePage(doc.key, pageId);
        await ctx.refresh();
        return { ok: true, data: { deletedPageId: pageId, pages: doc.pages.length - 1 } };
      }

      case "set_active_page": {
        const pageId =
          asString(args.pageId) ||
          (args.index !== undefined ? doc.pages[Math.round(asNumber(args.index, -1))]?.id : "");
        if (!pageId || !doc.pages.some((page) => page.id === pageId)) {
          return { ok: false, error: wt("agent.tools.pageNotFound") };
        }
        ctx.files.setActivePage(doc.key, pageId);
        await ctx.refresh();
        return { ok: true, data: { activePageId: pageId } };
      }

      case "update_page": {
        const pageId =
          asString(args.pageId) ||
          (args.index !== undefined
            ? doc.pages[Math.round(asNumber(args.index, -1))]?.id
            : doc.activePageId);
        if (!pageId || !doc.pages.some((page) => page.id === pageId)) {
          return { ok: false, error: wt("agent.tools.pageNotFound") };
        }
        const name = asString(args.name).trim();
        let renamed = false;
        if (name) {
          ctx.files.renamePage(doc.key, pageId, name);
          renamed = true;
        }
        let moved = false;
        if (args.newIndex !== undefined) {
          const target = Math.round(asNumber(args.newIndex, 0, 0, doc.pages.length - 1));
          ctx.files.reorderPage(doc.key, pageId, target);
          moved = true;
        }
        if (!renamed && !moved) return { ok: false, error: wt("agent.tools.updatePageNeedField") };
        await ctx.refresh();
        return { ok: true, data: { pageId, name: name || undefined, moved } };
      }

      case "magic_resize": {
        const width = Math.round(asNumber(args.width, 1080, 16, 8192));
        const height = Math.round(asNumber(args.height, 1080, 16, 8192));
        const sizeError = validatePageSize(width, height);
        if (sizeError) return { ok: false, error: sizeError };
        const scope = asString(args.scope, "page") === "all" ? "all" : "page";
        const layoutRaw = asString(args.layout, "smart");
        const layout =
          layoutRaw === "uniform" || layoutRaw === "stretch" ? layoutRaw : "smart";
        const bgRaw = asString(args.backgroundMode, "cover");
        const backgroundMode =
          bgRaw === "contain" || bgRaw === "stretch" ? bgRaw : "cover";
        const fillColor = asString(args.fillColor, "#ffffff") || "#ffffff";
        const nextPages: DocPage[] = [];
        for (const page of doc.pages) {
          if (scope === "all" || page.id === doc.activePageId) {
            nextPages.push(
              await magicResizePage(page, width, height, {
                layout,
                backgroundMode,
                fillColor,
              }),
            );
          } else {
            nextPages.push(page);
          }
        }
        ctx.files.replacePages(doc.key, nextPages, doc.activePageId, "AI: Magic Resize");
        await ctx.refresh();
        return {
          ok: true,
          data: {
            width,
            height,
            scope,
            layout,
            backgroundMode,
            resizedPages: scope === "all" ? doc.pages.length : 1,
          },
        };
      }

      case "apply_brand": {
        const action = asString(args.action);
        const kit = await loadBrandKit();
        if (action === "add_color") {
          const color = asString(args.color, "#F97316") || "#F97316";
          const next = addBrandColor(kit, asString(args.name) || color, color);
          await saveBrandKit(next);
          return { ok: true, data: { colors: next.colors.length, added: next.colors[next.colors.length - 1] } };
        }
        if (action === "add_font") {
          const fontId = asString(args.fontId, "be-vietnam-pro") || "be-vietnam-pro";
          const roleRaw = asString(args.role, "");
          const role = roleRaw === "body" ? "body" : roleRaw === "heading" ? "heading" : undefined;
          const def = listFonts().find((font) => font.id === fontId);
          const next = addBrandFont(kit, asString(args.name) || def?.label || fontId, fontId, role);
          await saveBrandKit(next);
          return { ok: true, data: { fonts: next.fonts.length, added: next.fonts[next.fonts.length - 1] } };
        }
        if (action === "add_logo") {
          const dataUrl = asString(args.dataUrl, "");
          if (!dataUrl.startsWith("data:image/")) {
            return { ok: false, error: wt("agent.tools.invalidLogoDataUrl") };
          }
          const file = await dataUrlToFile(dataUrl, `${asString(args.name, "logo") || "logo"}.png`);
          const next = await addBrandLogo(kit, file, asString(args.name) || undefined);
          await saveBrandKit(next);
          return { ok: true, data: { logos: next.logos.length, added: next.logos[next.logos.length - 1] } };
        }
        if (action === "apply_color") {
          const hex = normalizeHex(asString(args.color, ""));
          if (!hex) return { ok: false, error: wt("agent.tools.invalidColorHex") };
          const layerId = asString(args.layerId) || doc.activeLayerId || "";
          const overlays = overlaysOf(doc);
          const index = overlays.findIndex((layer) => layer.id === layerId);
          if (index < 0) return { ok: false, error: wt("agent.tools.layerNotFound") };
          const layer = { ...(overlays[index] as unknown as Record<string, unknown>) };
          if (layer.type === "text" || layer.type === "sticker") layer.color = hex;
          else if (layer.type === "shape") {
            if (layer.fill) layer.fill = hex;
            else layer.stroke = hex;
          } else if (layer.type === "image" && layer.qrConfig) {
            const qrConfig = { ...(layer.qrConfig as QrConfig), fg: hex };
            layer.qrConfig = qrConfig;
            layer.url = renderQrToDataUrl(qrConfig);
          } else {
            return { ok: false, error: wt("agent.tools.layerColorUnsupported") };
          }
          const next = overlays.map((item, i) =>
            i === index ? (layer as unknown as OverlayLayer) : item,
          );
          await setOverlays(ctx, doc, next, layerId);
          return { ok: true, data: { layerId, color: hex } };
        }
        if (action === "apply_font") {
          const fontId = asString(args.fontId, "");
          if (!fontId) return { ok: false, error: wt("agent.tools.missingFontId") };
          const layerId = asString(args.layerId) || doc.activeLayerId || "";
          const overlays = overlaysOf(doc);
          const index = overlays.findIndex((layer) => layer.id === layerId);
          if (index < 0) return { ok: false, error: wt("agent.tools.layerNotFound") };
          const layer = overlays[index] as unknown as Record<string, unknown>;
          if (layer.type !== "text") return { ok: false, error: wt("agent.tools.fontOnlyTextLayer") };
          const def = listFonts().find((font) => font.id === fontId);
          const next = overlays.map((item, i) =>
            i === index
              ? ({ ...item, fontId, fontFamily: def?.label ?? fontId } as OverlayLayer)
              : item,
          );
          await setOverlays(ctx, doc, next, layerId);
          return { ok: true, data: { layerId, fontId } };
        }
        if (action === "insert_logo") {
          const logo = kit.logos.find(
            (item) =>
              (asString(args.logoId) && item.id === asString(args.logoId)) ||
              (asString(args.name) && item.name === asString(args.name)),
          ) ?? kit.logos[0];
          if (!logo) return { ok: false, error: wt("agent.tools.noBrandLogo") };
          const url = await brandLogoUrl(logo);
          if (!url) return { ok: false, error: wt("agent.tools.cannotReadLogo") };
          const image = await loadImage(url);
          const size = await docSize(doc);
          const width = Math.max(24, Math.round(size.width * 0.25));
          const height = Math.max(
            1,
            Math.round(width * ((image.naturalHeight || 1) / Math.max(1, image.naturalWidth))),
          );
          const layerId = crypto.randomUUID();
          const layer: OverlayLayer = {
            id: layerId,
            type: "logo",
            url,
            name: logo.name,
            x: Math.round((size.width - width) / 2),
            y: Math.round((size.height - height) / 2),
            width,
            height,
            opacity: 1,
            hidden: false,
            locked: false,
            groupId: null,
          } as OverlayLayer;
          await setOverlays(ctx, doc, [...overlaysOf(doc), layer], layerId);
          return { ok: true, data: { layerId, logoId: logo.id, width, height } };
        }
        return { ok: false, error: wt("agent.tools.invalidBrandAction") };
      }

      case "set_text_path": {
        const layerId = asString(args.layerId) || doc.activeLayerId || "";
        const overlays = overlaysOf(doc);
        const index = overlays.findIndex((layer) => layer.id === layerId);
        if (index < 0) return { ok: false, error: wt("agent.tools.layerNotFound") };
        const current = overlays[index] as unknown as Record<string, unknown>;
        if (current.type !== "text") return { ok: false, error: wt("agent.tools.onlyTextLayer") };
        const kindRaw = asString(args.kind, "none");
        let textPath: Record<string, unknown> | undefined;
        if (kindRaw !== "none") {
          const kind = kindRaw === "circle" || kindRaw === "curve" || kindRaw === "arc" ? kindRaw : "arc";
          textPath = { kind };
          if (args.radius !== undefined) textPath.radius = Math.round(asNumber(args.radius, 200, 20, 5000));
          if (args.startAngle !== undefined) textPath.startAngle = asNumber(args.startAngle, -90, -180, 180);
          if (args.sweep !== undefined) textPath.sweep = asNumber(args.sweep, 120, 10, 350);
          if (args.bend !== undefined) textPath.bend = asNumber(args.bend, 0.5, -1, 1);
          if (args.offset !== undefined) textPath.offset = asNumber(args.offset, 0, -100, 100);
          if (args.flip !== undefined) textPath.flip = asBool(args.flip, false);
        }
        const next = overlays.map((item, i) =>
          i === index ? ({ ...item, textPath } as OverlayLayer) : item,
        );
        await setOverlays(ctx, doc, next, layerId);
        return { ok: true, data: { layerId, textPath: textPath ?? null } };
      }

      case "import_svg": {
        const svgBase64 = asString(args.svgBase64, "");
        let svg = typeof args.svg === "string" ? args.svg : "";
        if (!svg && svgBase64) {
          try {
            const binary = atob(svgBase64);
            const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
            if (bytes.length > 2 * 1024 * 1024) return { ok: false, error: wt("agent.tools.svgTooLarge") };
            svg = new TextDecoder().decode(bytes);
          } catch {
            return { ok: false, error: wt("agent.tools.invalidSvgBase64") };
          }
        }
        if (!svg.trim()) return { ok: false, error: wt("agent.tools.missingSvg") };
        if (svg.length > 2 * 1024 * 1024) return { ok: false, error: wt("agent.tools.svgTooLarge") };
        const size = await docSize(doc);
        const imported = await svgToImageLayer({
          svg,
          name: asString(args.name, "SVG") || "SVG",
          pageWidth: size.width,
          pageHeight: size.height,
        });
        const layer = imported.layer as unknown as OverlayLayer;
        await setOverlays(ctx, doc, [...overlaysOf(doc), layer], layer.id);
        return {
          ok: true,
          data: {
            layerId: layer.id,
            width: imported.width,
            height: imported.height,
            displayWidth: imported.displayWidth,
            displayHeight: imported.displayHeight,
            warnings: imported.warnings,
          },
        };
      }

      case "merge_csv": {
        const csv = typeof args.csv === "string" ? args.csv : "";
        if (!csv.trim()) return { ok: false, error: wt("agent.tools.missingCsv") };
        if (csv.length > 200 * 1024) return { ok: false, error: wt("agent.tools.csvTooLarge") };
        const parsed = parseCsv(csv, { maxRows: 100, maxCols: 100 });
        const page = doc.pages.find((item) => item.id === doc.activePageId) ?? doc.pages[0];
        if (!page) return { ok: false, error: wt("agent.tools.pageNotFound") };
        const bgLayer = page.layers.find(isBackground);
        const bgFile = bgLayer?.file ?? page.background.file ?? doc.file;
        const natural = page.width && page.height ? { width: page.width, height: page.height } : await docSize(doc);
        const templateLayers = page.layers.filter(
          (layer) => !isBackground(layer),
        ) as Layer[];
        if (collectPlaceholders(templateLayers).length === 0) {
          return { ok: false, error: wt("agent.tools.missingCsvPlaceholders") };
        }
        const result = await mergeCsvPages(
          {
            width: natural.width,
            height: natural.height,
            file: bgFile,
            background: page.background,
            layers: templateLayers,
            groups: page.groups,
            guides: page.guides,
            grid: page.grid,
          },
          parsed,
          { limit: 100 },
        );
        const baseName = asString(args.name, "").trim() || `${doc.title ?? doc.file.name.replace(/\.[^.]+$/, "")} (CSV)`;
        const key = ctx.files.addDesignDocument({
          name: baseName,
          title: baseName,
          pages: result.pages,
          activePageId: result.pages[0]?.id,
        });
        await ctx.refresh();
        return {
          ok: true,
          data: {
            key,
            name: baseName,
            pages: result.rowCount,
            usedPlaceholders: result.usedPlaceholders,
            missingPlaceholders: result.missingPlaceholders,
          },
        };
      }

      default:
        return { ok: false, error: wt("agent.tools.unknownTool", { name }) };
    }
  } catch (error) {
    if (error instanceof AgentError) {
      return { ok: false, error: error.hint ? `${error.message} ${error.hint}` : error.message };
    }
    return { ok: false, error: error instanceof Error ? error.message : wt("agent.errors.toolFailed") };
  }
}
