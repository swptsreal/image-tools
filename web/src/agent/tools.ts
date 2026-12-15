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
import { ctx2d, drawCover, loadBitmap, makeCanvas, toBlob } from "../lib/canvas";
import { fileToDataUrl } from "../lib/data-url";
import { loadImage } from "../lib/image-cache";
import { isBackground, isImageLayer, overlayName, type OverlayLayer } from "../lib/layers";
import { isClosedShape, type ShapeKind } from "../lib/shapes";
import { flattenDocument } from "../lib/render-layers";
import { rotateDocument, type RotateKind } from "../lib/rotate";
import { runServerTool } from "../lib/run-tool";
import { extractPaletteFromSource } from "../lib/color-analysis";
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
  text: { type: "STRING", description: "Nội dung chữ" },
  x: { type: "NUMBER", description: "Toạ độ X (pixel, gốc trên-trái)" },
  y: { type: "NUMBER", description: "Toạ độ Y (pixel, gốc trên-trái)" },
  fontSize: { type: "NUMBER", description: "Cỡ chữ pixel (6–400)" },
  color: { type: "STRING", description: "Màu chữ CSS" },
  bold: { type: "BOOLEAN" },
  italic: { type: "BOOLEAN" },
  shadow: { type: "BOOLEAN" },
  background: { type: "STRING", description: "Màu nền chữ CSS hoặc rỗng" },
  outline: { type: "STRING", description: "Màu viền chữ hoặc rỗng" },
  outlineWidth: { type: "NUMBER" },
  rotation: { type: "NUMBER", description: "Góc xoay (độ)" },
  opacity: { type: "NUMBER", description: "Độ mờ 0–1" },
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
};

export const AGENT_TOOLS: AgentToolSpec[] = [
  {
    name: "get_document_state",
    description: "Đọc kích thước, danh sách layer/nhóm và layer đang chọn.",
    parameters: { type: "OBJECT", properties: {} },
  },
  {
    name: "select_layer",
    description: "Chọn một layer làm target cho các bước sau.",
    parameters: {
      type: "OBJECT",
      properties: { layerId: { type: "STRING" } },
      required: ["layerId"],
    },
  },
  {
    name: "add_text_layer",
    description:
      "Thêm một layer chữ. Toạ độ pixel, gốc trên-trái. Có thể thêm viền/nền/bóng.",
    parameters: {
      type: "OBJECT",
      properties: TEXT_FIELDS,
      required: ["text"],
    },
  },
  {
    name: "add_shape_layer",
    description:
      "Thêm hình: chữ nhật/vuông/ellipse/tròn/đường thẳng/đường cong/mũi tên/tam giác/ngôi sao.",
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
    description: "Thêm sticker icon (star/heart/sparkles/flame/crown/gift/zap/pin).",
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
    description: "Thêm một ảnh đang có trong filmstrip thành layer ảnh.",
    parameters: {
      type: "OBJECT",
      properties: {
        key: { type: "STRING", description: "Key ảnh trong filmstrip" },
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
    description: "Sửa thuộc tính của một layer (vị trí, cỡ, chữ, màu, opacity…).",
    parameters: {
      type: "OBJECT",
      properties: { layerId: { type: "STRING" }, ...LAYER_PATCH_FIELDS },
      required: ["layerId"],
    },
  },
  {
    name: "delete_layers",
    description: "Xoá một hoặc nhiều layer (không xoá Background).",
    parameters: {
      type: "OBJECT",
      properties: { layerIds: { type: "ARRAY", items: { type: "STRING" } } },
      required: ["layerIds"],
    },
  },
  {
    name: "duplicate_layers",
    description: "Nhân bản một hoặc nhiều layer, lệch 24px.",
    parameters: {
      type: "OBJECT",
      properties: { layerIds: { type: "ARRAY", items: { type: "STRING" } } },
      required: ["layerIds"],
    },
  },
  {
    name: "reorder_layer",
    description: "Đổi thứ tự layer: up/down/top/bottom.",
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
    description: "Gom nhiều layer vào một nhóm mới.",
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
    description: "Xoay 90° hoặc lật toàn document (giữ layer).",
    parameters: {
      type: "OBJECT",
      properties: { direction: { type: "STRING", enum: ["left", "right", "flipH", "flipV"] } },
      required: ["direction"],
    },
  },
  {
    name: "crop",
    description: "Cắt document theo toạ độ pixel. Lưu ý: làm phẳng layer.",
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
    description: "Thêm lề màu quanh document. Lưu ý: làm phẳng layer.",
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
    description: "Tăng/giảm sáng, tương phản, bão hoà. Lưu ý: làm phẳng layer.",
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
    description: "Nén document về dung lượng mục tiêu (KB). Lưu ý: làm phẳng layer.",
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
      "Chạy tool server Cloudflare (tốn quota): compress, convert, resize, trim, remove-bg, upscale, id-photo, product-photo, watermark. paramsJson là JSON object.",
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
        paramsJson: { type: "STRING", description: "JSON object tham số của tool" },
      },
      required: ["toolId"],
    },
  },
  {
    name: "add_qr_layer",
    description:
      "Tạo mã QR (URL, văn bản, SĐT…) và chèn thành layer lên ảnh — 0đ, chạy client.",
    parameters: {
      type: "OBJECT",
      properties: {
        text: { type: "STRING", description: "Nội dung mã QR (URL hoặc văn bản)" },
        x: { type: "NUMBER", description: "Toạ độ X (pixel)" },
        y: { type: "NUMBER", description: "Toạ độ Y (pixel)" },
        size: { type: "NUMBER", description: "Cạnh mã QR (pixel, mặc định ~25% cạnh nhỏ ảnh)" },
        fg: { type: "STRING", description: "Màu chấm QR (CSS hex, mặc định #111827)" },
        bg: { type: "STRING", description: "Màu nền QR (CSS hex, mặc định #ffffff)" },
        transparentBg: { type: "BOOLEAN", description: "Nền trong suốt nếu true" },
        ecc: { type: "STRING", enum: ["L", "M", "Q", "H"] },
        rounded: { type: "BOOLEAN" },
      },
      required: ["text"],
    },
  },
  {
    name: "extract_palette",
    description:
      "Trích bảng màu chủ đạo của ảnh (HEX + %) để phối màu chữ/shape hài hoà.",
    parameters: {
      type: "OBJECT",
      properties: {
        count: { type: "NUMBER", description: "Số màu cần trích (2–10, mặc định 6)" },
      },
    },
  },
  {
    name: "straighten",
    description:
      "Nắn thẳng ảnh theo góc xoay mịn (-45° đến +45°), có autoCrop bỏ viền trống. Lưu ý: làm phẳng layer.",
    parameters: {
      type: "OBJECT",
      properties: {
        angle: { type: "NUMBER", description: "Góc xoay theo độ (-45…45)" },
        autoCrop: { type: "BOOLEAN", description: "Tự cắt bỏ viền trống 4 góc (mặc định true)" },
        background: { type: "STRING", description: "Màu nền khi tắt autoCrop" },
      },
      required: ["angle"],
    },
  },
  {
    name: "perspective",
    description:
      "Chỉnh phối cảnh 4 góc (duỗi tài liệu/khung nghiêng thành hình chữ nhật). Lưu ý: làm phẳng layer.",
    parameters: {
      type: "OBJECT",
      properties: {
        corners: {
          type: "ARRAY",
          description:
            "4 điểm chuẩn hoá 0..1 theo thứ tự kim đồng hồ: [trên-trái, trên-phải, dưới-phải, dưới-trái], mỗi điểm {x, y}",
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
    name: "generate_edit",
    description:
      "Sửa pixel bằng Gemini image model (tốn phí). Chỉ dùng khi cần đổi nội dung ảnh; không dùng cho crop/chữ/màu thông thường.",
    parameters: {
      type: "OBJECT",
      properties: {
        prompt: { type: "STRING", description: "Mô tả thay đổi, giữ nguyên phần không liên quan" },
      },
      required: ["prompt"],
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

/* ---------------------------------------------------------------- execute */

export async function executeTool(
  name: string,
  args: Record<string, unknown>,
  ctx: ToolContext,
): Promise<ToolOutcome> {
  try {
    const doc = ctx.getDoc();
    if (!doc) throw new AgentError("NO_DOC", "Chưa có ảnh đang mở.");

    switch (name) {
      case "get_document_state": {
        const { summary } = await summarizeDoc(doc);
        return { ok: true, data: { summary } };
      }

      case "select_layer": {
        const id = asString(args.layerId);
        if (!doc.layers.some((layer) => layer.id === id)) {
          return { ok: false, error: "Không tìm thấy layer." };
        }
        ctx.files.setActiveLayerId(doc.key, id);
        await ctx.refresh();
        return { ok: true, data: { layerId: id, name: overlayName(doc.layers.find((l) => l.id === id)!) } };
      }

      case "add_text_layer": {
        const size = await docSize(doc);
        const text = asString(args.text).trim();
        if (!text) return { ok: false, error: "Thiếu nội dung chữ." };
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
          return { ok: false, error: "Shape không hợp lệ." };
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
        if (!source) return { ok: false, error: "Không tìm thấy ảnh trong filmstrip." };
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
        const layerId = asString(args.layerId);
        const overlays = overlaysOf(doc);
        const index = overlays.findIndex((layer) => layer.id === layerId);
        if (index < 0) return { ok: false, error: "Không tìm thấy layer." };
        const current = overlays[index]!;
        const patch: Record<string, unknown> = {};
        for (const key of Object.keys(LAYER_PATCH_FIELDS)) {
          if (!(key in args)) continue;
          const value = args[key];
          if (key === "text" || key === "color" || key === "background" || key === "outline" || key === "fill" || key === "stroke" || key === "blendMode" || key === "shadowColor") {
            patch[key] = asString(value);
          } else if (key === "bold" || key === "italic" || key === "hidden" || key === "locked" || key === "shadow") {
            patch[key] = asBool(value);
          } else if (key === "fontSize") {
            patch[key] = asNumber(value, Number(current.fontSize ?? 24), 6, 400);
          } else if (key === "opacity") {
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
        if (Object.keys(patch).length === 0) return { ok: false, error: "Không có thuộc tính nào để sửa." };
        const next = overlays.map((layer, layerIndex) =>
          layerIndex === index ? ({ ...layer, ...patch } as OverlayLayer) : layer,
        );
        await setOverlays(ctx, doc, next, layerId);
        return { ok: true, data: { layerId, patched: Object.keys(patch) } };
      }

      case "delete_layers": {
        const ids = asIds(args.layerIds);
        if (ids.length === 0) return { ok: false, error: "Thiếu layerIds." };
        const next = overlaysOf(doc).filter((layer) => !ids.includes(layer.id));
        const active = ids.includes(doc.activeLayerId ?? "") ? null : doc.activeLayerId;
        await setOverlays(ctx, doc, next, active);
        return { ok: true, data: { deleted: ids.length } };
      }

      case "duplicate_layers": {
        const ids = asIds(args.layerIds);
        if (ids.length === 0) return { ok: false, error: "Thiếu layerIds." };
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
        if (copies.length === 0) return { ok: false, error: "Không tìm thấy layer để nhân bản." };
        await setOverlays(ctx, doc, [...overlays, ...copies], copies[copies.length - 1]!.id);
        return { ok: true, data: { created: copies.length } };
      }

      case "reorder_layer": {
        const layerId = asString(args.layerId);
        const direction = asString(args.direction, "up");
        const overlays = overlaysOf(doc);
        const index = overlays.findIndex((layer) => layer.id === layerId);
        if (index < 0) return { ok: false, error: "Không tìm thấy layer." };
        const [layer] = overlays.splice(index, 1);
        if (!layer) return { ok: false, error: "Không tìm thấy layer." };
        if (direction === "top") overlays.push(layer);
        else if (direction === "bottom") overlays.unshift(layer);
        else if (direction === "down") overlays.splice(Math.min(overlays.length, index + 1), 0, layer);
        else overlays.splice(Math.max(0, index - 1), 0, layer);
        await setOverlays(ctx, doc, overlays, layerId);
        return { ok: true, data: { layerId, direction } };
      }

      case "group_layers": {
        const ids = asIds(args.layerIds);
        if (ids.length === 0) return { ok: false, error: "Thiếu layerIds." };
        const group = {
          id: crypto.randomUUID(),
          name: asString(args.name, "Nhóm AI") || "Nhóm AI",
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
        ctx.files.replacePending(doc.key, file, false, "AI: Xoay/Lật", transform);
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
        await replaceWithFlat(ctx, doc, file, "AI: Cắt");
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
        await replaceWithFlat(ctx, doc, file, "AI: Thêm lề");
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
        await replaceWithFlat(ctx, doc, file, "AI: Chỉnh màu");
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
        if (!blob) throw new AgentError("TARGET_KB", "Không nén được ảnh.");
        const file = new File([blob], `${doc.file.name.replace(/\.[^.]+$/, "")}-${targetKb}kb.${format === "webp" ? "webp" : "jpg"}`, {
          type: blob.type || `image/${format}`,
          lastModified: Date.now(),
        });
        await replaceWithFlat(ctx, doc, file, `AI: Nén ${targetKb}KB`);
        return { ok: true, data: { targetKb, bytes: file.size, width, height } };
      }

      case "run_tool": {
        if (ctx.serverCount.value >= AGENT_MAX_SERVER_TOOLS) {
          return { ok: false, error: `Tối đa ${AGENT_MAX_SERVER_TOOLS} tool server mỗi lệnh.` };
        }
        const toolId = asString(args.toolId);
        const allowed = ["compress", "convert", "resize", "trim", "remove-bg", "upscale", "id-photo", "product-photo", "watermark"];
        if (!allowed.includes(toolId)) return { ok: false, error: "Tool không được phép." };
        let params: Record<string, unknown> = {};
        const raw = asString(args.paramsJson, "").trim();
        if (raw) {
          try {
            const parsed = JSON.parse(raw) as unknown;
            if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
              params = parsed as Record<string, unknown>;
            }
          } catch {
            return { ok: false, error: "paramsJson không phải JSON hợp lệ." };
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
        if (!text) return { ok: false, error: "Thiếu nội dung mã QR." };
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
          name: `QR: ${cleanText.slice(0, 24) || "mã QR"}`,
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
        ctx.files.replacePending(doc.key, file, true, `Nắn thẳng ${angle.toFixed(1)}°`);
        await ctx.refresh();
        return {
          ok: true,
          data: { angle, autoCrop, width: canvas.width, height: canvas.height },
        };
      }

      case "perspective": {
        const raw = args.corners;
        if (!Array.isArray(raw) || raw.length !== 4) {
          return { ok: false, error: "Cần đúng 4 điểm góc chuẩn hoá (0..1)." };
        }
        const parsed = raw.map((pt) => {
          const r = (pt && typeof pt === "object" ? pt : {}) as Record<string, unknown>;
          return {
            x: asNumber(r.x, 0, 0, 1),
            y: asNumber(r.y, 0, 0, 1),
          };
        }) as QuadCorners;
        if (!isValidQuad(parsed)) {
          return { ok: false, error: "4 góc không tạo thành tứ giác lồi hợp lệ." };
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
        ctx.files.replacePending(doc.key, file, true, "Chỉnh phối cảnh");
        await ctx.refresh();
        return {
          ok: true,
          data: { width: canvas.width, height: canvas.height },
        };
      }

      case "generate_edit": {
        if (ctx.imageCount.value >= AGENT_MAX_IMAGES) {
          return { ok: false, error: `Tối đa ${AGENT_MAX_IMAGES} lần sinh/sửa ảnh mỗi lệnh.` };
        }
        const prompt = asString(args.prompt).trim();
        if (!prompt) return { ok: false, error: "Thiếu prompt sửa ảnh." };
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
        ctx.onInfo?.(`Đang sửa ảnh bằng ${model} (${imageCost(model, modelSize)})…`);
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

      default:
        return { ok: false, error: `Tool không tồn tại: ${name}` };
    }
  } catch (error) {
    if (error instanceof AgentError) {
      return { ok: false, error: error.hint ? `${error.message} ${error.hint}` : error.message };
    }
    return { ok: false, error: error instanceof Error ? error.message : "Tool thất bại." };
  }
}
