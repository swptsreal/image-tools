/** Thư viện mẫu built-in + schema template dùng chung cho user template/CSV. */

import type { GuideLine, Layer, LayerGroup } from "./layers";
import {
  createBackgroundFile,
  type DesignPageSeed,
} from "./pages";
import { externalizeLayersJson, hydrateLayersJson, loadBlob, storeBlob } from "./blob-store";
import { isBackground, serializeLayers } from "./layers";
import { wt } from "../i18n/locale";

export const TEMPLATE_FORMAT = "image-tools-template";

const TEMPLATE_CATEGORY_KEYS = [
  "social",
  "sales",
  "events",
  "education",
  "business",
  "video",
] as const;

export type TemplateCategoryKey = (typeof TEMPLATE_CATEGORY_KEYS)[number];
export type TemplateCategory = string;

function categoryLabel(key: TemplateCategoryKey): string {
  return wt(`builtin.templates.categories.${key}`);
}

export const TEMPLATE_CATEGORIES: TemplateCategory[] = new Proxy(
  [...TEMPLATE_CATEGORY_KEYS] as string[],
  {
    get(target, prop, receiver) {
      if (typeof prop === "string" && /^\d+$/.test(prop)) {
        const key = target[Number(prop)] as TemplateCategoryKey | undefined;
        return key ? categoryLabel(key) : undefined;
      }
      return Reflect.get(target, prop, receiver);
    },
  },
);

export interface TemplatePlaceholder {
  key: string;
  kind: "text" | "image";
  label: string;
  sample?: string;
}

export interface TemplatePage {
  name?: string;
  width: number;
  height: number;
  background:
    | { kind: "solid"; color: string }
    | { kind: "gradient"; colors: string[]; angle?: number }
    | { kind: "transparent" }
    | { kind: "image"; ref: string };
  layersJson: string;
  groupsJson?: string;
  guides?: GuideLine[];
}

export interface TemplateDef {
  format: typeof TEMPLATE_FORMAT;
  version: 1;
  id: string;
  name: string;
  category: TemplateCategory | string;
  tags: string[];
  size: { width: number; height: number };
  pages: TemplatePage[];
  placeholders: TemplatePlaceholder[];
  source: "builtin" | "user";
  thumbnail?: string;
  createdAt?: number;
  updatedAt?: number;
}

type Palette = {
  bg1: string;
  bg2: string;
  accent: string;
  ink: string;
  paper: string;
};

type Variant =
  | "post"
  | "story"
  | "banner"
  | "quote"
  | "menu"
  | "product"
  | "poster"
  | "invitation"
  | "card"
  | "flyer"
  | "report"
  | "summary"
  | "certificate"
  | "thumb";

interface Seed {
  id: string;
  categoryKey: TemplateCategoryKey;
  tags: string[];
  width: number;
  height: number;
  variant: Variant;
  palette: Palette;
  placeholderKeys: string[];
}

const PALETTES: Palette[] = [
  { bg1: "#0f172a", bg2: "#1d4ed8", accent: "#f97316", ink: "#0f172a", paper: "#ffffff" },
  { bg1: "#fdf2f8", bg2: "#fbcfe8", accent: "#db2777", ink: "#3b0764", paper: "#ffffff" },
  { bg1: "#052e16", bg2: "#15803d", accent: "#facc15", ink: "#052e16", paper: "#ffffff" },
  { bg1: "#fff7ed", bg2: "#fed7aa", accent: "#ea580c", ink: "#431407", paper: "#ffffff" },
  { bg1: "#111827", bg2: "#374151", accent: "#38bdf8", ink: "#f9fafb", paper: "#111827" },
  { bg1: "#eff6ff", bg2: "#bfdbfe", accent: "#1d4ed8", ink: "#1e3a8a", paper: "#ffffff" },
  { bg1: "#2e1065", bg2: "#7c3aed", accent: "#f0abfc", ink: "#ffffff", paper: "#ffffff" },
  { bg1: "#fffbeb", bg2: "#fde68a", accent: "#b45309", ink: "#451a03", paper: "#ffffff" },
];

const SEEDS: Seed[] = [
  // Mạng xã hội
  {
    id: "ig-post",
    categoryKey: "social",
    tags: ["instagram", "post", "square", "vuong", "social", "1:1"],
    width: 1080,
    height: 1080,
    variant: "post",
    palette: PALETTES[0]!,
    placeholderKeys: ["title", "description", "handle"],
  },
  {
    id: "ig-story",
    categoryKey: "social",
    tags: ["instagram", "story", "reel", "9:16", "social"],
    width: 1080,
    height: 1920,
    variant: "story",
    palette: PALETTES[1]!,
    placeholderKeys: ["title", "description", "cta"],
  },
  {
    id: "fb-banner",
    categoryKey: "social",
    tags: ["facebook", "banner", "cover", "social"],
    width: 1200,
    height: 630,
    variant: "banner",
    palette: PALETTES[5]!,
    placeholderKeys: ["title", "description"],
  },
  {
    id: "quote-noi-bat",
    categoryKey: "social",
    tags: ["quote", "featured", "trich dan", "cau noi", "social"],
    width: 1080,
    height: 1080,
    variant: "quote",
    palette: PALETTES[2]!,
    placeholderKeys: ["content", "author"],
  },
  // Bán hàng
  {
    id: "sale-50",
    categoryKey: "sales",
    tags: ["sale", "discount", "promo", "giam gia", "khuyen mai", "ban hang"],
    width: 1080,
    height: 1080,
    variant: "post",
    palette: PALETTES[3]!,
    placeholderKeys: ["title", "description", "handle"],
  },
  {
    id: "san-pham-moi",
    categoryKey: "sales",
    tags: ["product", "new", "ecommerce", "san pham", "ban hang", "shopee"],
    width: 1080,
    height: 1350,
    variant: "product",
    palette: PALETTES[1]!,
    placeholderKeys: ["productName", "price", "description"],
  },
  {
    id: "bang-gia",
    categoryKey: "sales",
    tags: ["price", "list", "bang gia", "menu", "ban hang"],
    width: 1080,
    height: 1350,
    variant: "menu",
    palette: PALETTES[7]!,
    placeholderKeys: ["title", "item1", "price1", "item2", "price2", "item3", "price3"],
  },
  {
    id: "menu-quan",
    categoryKey: "sales",
    tags: ["menu", "cafe", "restaurant", "quan an", "do uong", "ban hang"],
    width: 1080,
    height: 1350,
    variant: "menu",
    palette: PALETTES[2]!,
    placeholderKeys: ["shopName", "item1", "price1", "item2", "price2"],
  },
  // Sự kiện
  {
    id: "thiep-moi",
    categoryKey: "events",
    tags: ["invitation", "card", "event", "thiep moi", "su kien", "wedding"],
    width: 1080,
    height: 1350,
    variant: "invitation",
    palette: PALETTES[4]!,
    placeholderKeys: ["event", "time", "location", "guestName"],
  },
  {
    id: "poster-su-kien",
    categoryKey: "events",
    tags: ["poster", "event", "su kien", "9:16"],
    width: 1080,
    height: 1920,
    variant: "poster",
    palette: PALETTES[6]!,
    placeholderKeys: ["event", "time", "location"],
  },
  {
    id: "khai-truong",
    categoryKey: "events",
    tags: ["opening", "grand opening", "khai truong", "su kien", "giam gia"],
    width: 1080,
    height: 1080,
    variant: "post",
    palette: PALETTES[3]!,
    placeholderKeys: ["storeName", "dateTime", "address"],
  },
  {
    id: "workshop",
    categoryKey: "events",
    tags: ["workshop", "event", "su kien", "chia se", "poster"],
    width: 1080,
    height: 1080,
    variant: "poster",
    palette: PALETTES[5]!,
    placeholderKeys: ["topic", "speaker", "time"],
  },
  // Giáo dục
  {
    id: "thong-bao-lop",
    categoryKey: "education",
    tags: ["announcement", "class", "education", "thong bao", "lop hoc", "giao duc", "school"],
    width: 1080,
    height: 1350,
    variant: "flyer",
    palette: PALETTES[5]!,
    placeholderKeys: ["title", "content", "time"],
  },
  {
    id: "tuyen-sinh",
    categoryKey: "education",
    tags: ["admissions", "enrollment", "education", "tuyen sinh", "giao duc", "truong hoc"],
    width: 1080,
    height: 1350,
    variant: "poster",
    palette: PALETTES[3]!,
    placeholderKeys: ["school", "course", "deadline"],
  },
  {
    id: "tom-tat-bai-hoc",
    categoryKey: "education",
    tags: ["summary", "lesson", "education", "tom tat", "bai hoc", "giao duc"],
    width: 1080,
    height: 1350,
    variant: "summary",
    palette: PALETTES[7]!,
    placeholderKeys: ["title", "point1", "point2", "point3"],
  },
  {
    id: "chung-nhan",
    categoryKey: "education",
    tags: ["certificate", "award", "education", "chung nhan", "giao duc", "khen thuong"],
    width: 1600,
    height: 1200,
    variant: "certificate",
    palette: PALETTES[4]!,
    placeholderKeys: ["fullName", "achievement", "date"],
  },
  // Doanh nghiệp
  {
    id: "danh-thiep",
    categoryKey: "business",
    tags: ["business card", "card", "business", "danh thiep", "doanh nghiep"],
    width: 1050,
    height: 600,
    variant: "card",
    palette: PALETTES[0]!,
    placeholderKeys: ["fullName", "jobTitle", "phone", "email"],
  },
  {
    id: "to-roi-dich-vu",
    categoryKey: "business",
    tags: ["flyer", "service", "business", "to roi", "dich vu", "doanh nghiep"],
    width: 1080,
    height: 1350,
    variant: "flyer",
    palette: PALETTES[5]!,
    placeholderKeys: ["serviceName", "description", "contact"],
  },
  {
    id: "bia-bao-cao",
    categoryKey: "business",
    tags: ["report", "cover", "business", "bia bao cao", "doanh nghiep"],
    width: 1240,
    height: 1754,
    variant: "report",
    palette: PALETTES[4]!,
    placeholderKeys: ["reportTitle", "team", "year"],
  },
  {
    id: "tuyen-dung",
    categoryKey: "business",
    tags: ["hiring", "recruitment", "jobs", "business", "tuyen dung", "doanh nghiep"],
    width: 1080,
    height: 1350,
    variant: "poster",
    palette: PALETTES[2]!,
    placeholderKeys: ["role", "description", "contact"],
  },
  // Video
  {
    id: "youtube-thumbnail",
    categoryKey: "video",
    tags: ["youtube", "thumbnail", "video", "16:9"],
    width: 1280,
    height: 720,
    variant: "thumb",
    palette: PALETTES[0]!,
    placeholderKeys: ["title", "episode"],
  },
  {
    id: "tiktok-cover",
    categoryKey: "video",
    tags: ["tiktok", "cover", "video", "9:16"],
    width: 1080,
    height: 1920,
    variant: "story",
    palette: PALETTES[6]!,
    placeholderKeys: ["title", "channelName"],
  },
  {
    id: "podcast-cover",
    categoryKey: "video",
    tags: ["podcast", "cover", "video", "audio", "am thanh"],
    width: 1080,
    height: 1080,
    variant: "quote",
    palette: PALETTES[0]!,
    placeholderKeys: ["episode", "podcastName"],
  },
  {
    id: "livestream",
    categoryKey: "video",
    tags: ["livestream", "live", "video", "truc tiep", "social"],
    width: 1080,
    height: 1920,
    variant: "story",
    palette: PALETTES[3]!,
    placeholderKeys: ["title", "airTime", "channel"],
  },
];

function textLayer(
  id: string,
  text: string,
  x: number,
  y: number,
  fontSize: number,
  color: string,
  opts: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id,
    type: "text",
    text,
    x: Math.round(x),
    y: Math.round(y),
    fontSize: Math.round(fontSize),
    color,
    opacity: 1,
    bold: false,
    italic: false,
    shadow: false,
    background: null,
    fontId: "be-vietnam-pro",
    fontWeight: 700,
    letterSpacing: 0,
    lineHeight: 1.2,
    textAlign: "left",
    hidden: false,
    locked: false,
    ...opts,
  };
}

function shapeLayer(
  id: string,
  shape: string,
  x: number,
  y: number,
  width: number,
  height: number,
  fill: string | null,
  opts: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id,
    type: "shape",
    shape,
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(width),
    height: Math.round(height),
    fill,
    stroke: null,
    strokeWidth: 0,
    radius: 0,
    opacity: 1,
    hidden: false,
    locked: false,
    ...opts,
  };
}

function ph(key: string): string {
  return `{{${wt(`builtin.templates.placeholders.${key}`)}}}`;
}

function buildLayers(seed: Seed): Record<string, unknown>[] {
  const { width: W, height: H, palette: p, variant, id } = seed;
  const prefix = `tpl-${id}`;
  const texts = seed.placeholderKeys.map(ph);
  const layers: Record<string, unknown>[] = [];
  const push = (layer: Record<string, unknown>) => layers.push(layer);
  const text = (index: number, value: string, x: number, y: number, size: number, color: string, opts = {}) =>
    push(textLayer(`${prefix}-t${index}`, value, x, y, size, color, opts));
  const rect = (index: number, x: number, y: number, w: number, h: number, fill: string | null, opts: Record<string, unknown> = {}) =>
    push(shapeLayer(`${prefix}-s${index}`, opts.shape as string ?? "rect", x, y, w, h, fill, opts));

  switch (variant) {
    case "post": {
      rect(1, W * 0.72, -H * 0.1, W * 0.42, W * 0.42, p.accent, { shape: "circle", opacity: 0.9 });
      rect(2, W * 0.06, H * 0.08, W * 0.42, H * 0.095, p.accent, { radius: W * 0.012 });
      text(0, wt("builtin.templates.copy.promoBadge"), W * 0.085, H * 0.103, W * 0.034, p.ink, { bold: true });
      text(1, texts[0] ?? ph("title"), W * 0.06, H * 0.24, W * 0.085, p.paper, {
        bold: true,
        boxWidth: W * 0.86,
        lineHeight: 1.1,
      });
      text(2, texts[1] ?? ph("description"), W * 0.06, H * 0.48, W * 0.034, p.paper, {
        boxWidth: W * 0.76,
        fontWeight: 400,
        lineHeight: 1.35,
      });
      rect(3, W * 0.06, H * 0.8, W * 0.3, H * 0.018, p.accent, { radius: 99 });
      text(3, texts[2] ?? ph("handle"), W * 0.06, H * 0.85, W * 0.03, p.paper, {
        fontWeight: 600,
      });
      break;
    }
    case "story": {
      rect(1, W * 0.08, H * 0.06, W * 0.84, H * 0.88, null, {
        stroke: p.paper,
        strokeWidth: W * 0.006,
        radius: W * 0.05,
        opacity: 0.35,
      });
      rect(2, W * 0.1, H * 0.78, W * 0.8, H * 0.11, p.accent, { radius: W * 0.05 });
      text(0, texts[0] ?? ph("title"), W * 0.1, H * 0.16, W * 0.095, p.ink, {
        bold: true,
        boxWidth: W * 0.8,
        lineHeight: 1.08,
      });
      text(1, texts[1] ?? ph("description"), W * 0.1, H * 0.44, W * 0.04, p.ink, {
        boxWidth: W * 0.78,
        fontWeight: 400,
        lineHeight: 1.35,
      });
      text(2, texts[2] ?? ph("cta"), W * 0.14, H * 0.81, W * 0.04, p.ink, {
        bold: true,
      });
      break;
    }
    case "banner": {
      rect(1, 0, 0, W * 0.34, H, p.accent, { opacity: 0.95 });
      rect(2, W * 0.1, H * 0.28, W * 0.14, H * 0.045, p.paper, { radius: 99 });
      rect(3, W * 0.1, H * 0.36, W * 0.14, H * 0.045, p.paper, { radius: 99, opacity: 0.7 });
      rect(4, W * 0.1, H * 0.44, W * 0.1, H * 0.045, p.paper, { radius: 99, opacity: 0.45 });
      text(0, texts[0] ?? ph("title"), W * 0.4, H * 0.24, W * 0.052, p.ink, {
        bold: true,
        boxWidth: W * 0.54,
        lineHeight: 1.1,
      });
      text(1, texts[1] ?? ph("description"), W * 0.4, H * 0.48, W * 0.024, p.ink, {
        boxWidth: W * 0.5,
        fontWeight: 400,
        lineHeight: 1.35,
      });
      break;
    }
    case "quote": {
      text(0, "“", W * 0.07, H * 0.08, W * 0.18, p.accent, { bold: true });
      text(1, texts[0] ?? ph("content"), W * 0.12, H * 0.3, W * 0.07, p.paper, {
        bold: true,
        textAlign: "center",
        boxWidth: W * 0.76,
        lineHeight: 1.22,
      });
      text(2, `— ${texts[1] ?? ph("author")}`, W * 0.12, H * 0.72, W * 0.036, p.accent, {
        fontWeight: 600,
        textAlign: "center",
        boxWidth: W * 0.76,
      });
      break;
    }
    case "menu": {
      rect(1, 0, 0, W, H * 0.2, p.accent, { opacity: 0.9 });
      text(0, texts[0] ?? ph("title"), W * 0.07, H * 0.065, W * 0.07, p.ink, {
        bold: true,
        boxWidth: W * 0.86,
      });
      const rows = 3;
      const itemFallbacks = ["item1", "item2", "item3"];
      const priceFallbacks = ["price1", "price2", "price3"];
      for (let i = 0; i < rows; i++) {
        const y = H * (0.27 + i * 0.18);
        const item = texts[1 + i * 2] ?? ph(itemFallbacks[i]!);
        const price = texts[2 + i * 2] ?? ph(priceFallbacks[i]!);
        rect(4 + i, W * 0.07, y + H * 0.05, W * 0.86, 2, p.ink, { opacity: 0.18 });
        text(3 + i * 2, item, W * 0.08, y, W * 0.04, p.ink, { bold: true });
        text(4 + i * 2, price, W * 0.62, y, W * 0.038, p.accent, {
          bold: true,
          textAlign: "right",
          boxWidth: W * 0.28,
        });
      }
      break;
    }
    case "product": {
      rect(1, W * 0.08, H * 0.09, W * 0.84, H * 0.5, p.paper, {
        radius: W * 0.04,
        stroke: p.accent,
        strokeWidth: W * 0.008,
        strokeDash: [W * 0.025, W * 0.02],
      });
      text(0, texts[0] ?? ph("productName"), W * 0.13, H * 0.29, W * 0.07, p.ink, {
        bold: true,
        textAlign: "center",
        boxWidth: W * 0.74,
      });
      text(1, texts[2] ?? ph("description"), W * 0.1, H * 0.61, W * 0.034, p.ink, {
        fontWeight: 400,
        boxWidth: W * 0.8,
        lineHeight: 1.35,
      });
      rect(2, W * 0.08, H * 0.79, W * 0.46, H * 0.11, p.accent, { radius: W * 0.04 });
      text(2, texts[1] ?? ph("price"), W * 0.13, H * 0.815, W * 0.05, p.paper, { bold: true });
      break;
    }
    case "poster": {
      rect(1, W * 0.05, H * 0.04, W * 0.9, H * 0.92, null, {
        stroke: p.accent,
        strokeWidth: W * 0.008,
        radius: W * 0.04,
        opacity: 0.7,
      });
      rect(2, W * 0.08, H * 0.78, W * 0.84, H * 0.13, p.accent, { radius: W * 0.035 });
      text(0, texts[0] ?? ph("event"), W * 0.09, H * 0.16, Math.min(W * 0.095, H * 0.055), p.ink, {
        bold: true,
        boxWidth: W * 0.82,
        lineHeight: 1.08,
      });
      text(1, texts[1] ?? ph("time"), W * 0.13, H * 0.81, W * 0.04, p.paper, { bold: true });
      text(2, texts[2] ?? ph("location"), W * 0.13, H * 0.855, W * 0.032, p.paper, {
        fontWeight: 400,
      });
      break;
    }
    case "invitation": {
      rect(1, W * 0.06, H * 0.05, W * 0.88, H * 0.9, null, {
        stroke: p.accent,
        strokeWidth: W * 0.006,
        radius: W * 0.02,
      });
      rect(2, W * 0.12, H * 0.11, W * 0.76, H * 0.12, p.accent, { radius: W * 0.03 });
      text(0, texts[0] ?? ph("event"), W * 0.14, H * 0.13, W * 0.05, p.ink, {
        bold: true,
        boxWidth: W * 0.72,
        textAlign: "center",
      });
      text(1, texts[1] ?? ph("time"), W * 0.15, H * 0.36, W * 0.05, p.paper, {
        bold: true,
        boxWidth: W * 0.7,
        textAlign: "center",
      });
      text(2, texts[2] ?? ph("location"), W * 0.15, H * 0.52, W * 0.036, p.paper, {
        fontWeight: 400,
        boxWidth: W * 0.7,
        textAlign: "center",
      });
      text(
        3,
        wt("builtin.templates.copy.invitedPrefix", { guest: texts[3] ?? ph("guestName") }),
        W * 0.15,
        H * 0.75,
        W * 0.038,
        p.accent,
        {
          bold: true,
          boxWidth: W * 0.7,
          textAlign: "center",
        },
      );
      break;
    }
    case "card": {
      rect(1, W * 0.68, 0, W * 0.32, H, p.accent, { opacity: 0.95 });
      rect(2, W * 0.72, H * 0.2, W * 0.06, W * 0.06, p.paper, { shape: "circle" });
      rect(3, W * 0.72, H * 0.36, W * 0.18, H * 0.05, p.paper, { radius: 99, opacity: 0.8 });
      text(0, texts[0] ?? ph("fullName"), W * 0.07, H * 0.2, W * 0.05, p.paper, { bold: true });
      text(1, texts[1] ?? ph("jobTitle"), W * 0.07, H * 0.34, W * 0.026, p.accent, {
        fontWeight: 600,
      });
      text(2, texts[2] ?? ph("phone"), W * 0.07, H * 0.62, W * 0.024, p.paper, {
        fontWeight: 400,
      });
      text(3, texts[3] ?? ph("email"), W * 0.07, H * 0.72, W * 0.024, p.paper, {
        fontWeight: 400,
      });
      break;
    }
    case "flyer": {
      rect(1, 0, 0, W, H * 0.28, p.accent, { opacity: 0.92 });
      text(0, texts[0] ?? ph("title"), W * 0.07, H * 0.085, W * 0.075, p.ink, {
        bold: true,
        boxWidth: W * 0.86,
        lineHeight: 1.08,
      });
      text(1, texts[1] ?? ph("description"), W * 0.07, H * 0.36, W * 0.04, p.ink, {
        fontWeight: 400,
        boxWidth: W * 0.82,
        lineHeight: 1.4,
      });
      rect(2, W * 0.07, H * 0.84, W * 0.86, H * 0.09, p.ink, { radius: W * 0.03 });
      text(2, texts[2] ?? ph("contact"), W * 0.11, H * 0.855, W * 0.036, p.paper, {
        bold: true,
      });
      break;
    }
    case "report": {
      rect(1, 0, 0, W * 0.055, H, p.accent);
      rect(2, W * 0.12, H * 0.1, W * 0.2, H * 0.012, p.accent);
      text(0, texts[0] ?? ph("reportTitle"), W * 0.12, H * 0.24, W * 0.075, p.ink, {
        bold: true,
        boxWidth: W * 0.76,
        lineHeight: 1.12,
      });
      text(1, texts[1] ?? ph("team"), W * 0.12, H * 0.68, W * 0.036, p.ink, { fontWeight: 600 });
      text(2, texts[2] ?? ph("year"), W * 0.12, H * 0.75, W * 0.032, p.accent, {
        fontWeight: 600,
      });
      break;
    }
    case "summary": {
      rect(1, W * 0.07, H * 0.07, W * 0.86, H * 0.13, p.accent, { radius: W * 0.03 });
      text(0, texts[0] ?? ph("title"), W * 0.1, H * 0.095, W * 0.06, p.ink, { bold: true });
      const pointFallbacks = ["point1", "point2", "point3"];
      for (let i = 0; i < 3; i++) {
        const y = H * (0.26 + i * 0.19);
        rect(2 + i, W * 0.07, y, W * 0.1, W * 0.1, p.accent, { shape: "circle", opacity: 0.92 });
        text(1 + i, String(i + 1), W * 0.108, y + W * 0.025, W * 0.05, p.paper, { bold: true });
        text(4 + i, texts[1 + i] ?? ph(pointFallbacks[i]!), W * 0.21, y + W * 0.022, W * 0.038, p.ink, {
          fontWeight: 400,
          boxWidth: W * 0.7,
        });
      }
      break;
    }
    case "certificate": {
      rect(1, W * 0.04, H * 0.05, W * 0.92, H * 0.9, null, {
        stroke: p.accent,
        strokeWidth: W * 0.01,
        radius: W * 0.015,
      });
      rect(2, W * 0.065, H * 0.08, W * 0.87, H * 0.84, null, {
        stroke: p.accent,
        strokeWidth: 2,
        opacity: 0.5,
      });
      text(0, wt("builtin.templates.copy.certificateHeading"), W * 0.1, H * 0.2, W * 0.05, p.accent, {
        bold: true,
        textAlign: "center",
        boxWidth: W * 0.8,
      });
      text(1, texts[0] ?? ph("fullName"), W * 0.1, H * 0.34, W * 0.065, p.paper, {
        bold: true,
        textAlign: "center",
        boxWidth: W * 0.8,
      });
      text(2, texts[1] ?? ph("achievement"), W * 0.15, H * 0.52, W * 0.034, p.paper, {
        fontWeight: 400,
        textAlign: "center",
        boxWidth: W * 0.7,
        lineHeight: 1.35,
      });
      text(3, texts[2] ?? ph("date"), W * 0.1, H * 0.78, W * 0.028, p.accent, {
        fontWeight: 600,
        textAlign: "center",
        boxWidth: W * 0.8,
      });
      break;
    }
    case "thumb": {
      rect(1, -W * 0.05, H * 0.56, W * 1.1, H * 0.1, p.accent, { opacity: 0.95 });
      rect(2, W * 0.75, -H * 0.2, W * 0.45, W * 0.45, p.accent, { shape: "circle", opacity: 0.3 });
      text(0, texts[0] ?? ph("title"), W * 0.06, H * 0.18, W * 0.078, p.paper, {
        bold: true,
        outline: p.ink,
        outlineWidth: W * 0.008,
        boxWidth: W * 0.82,
        lineHeight: 1.06,
      });
      rect(3, W * 0.06, H * 0.82, W * 0.22, H * 0.09, p.paper, { radius: W * 0.02 });
      text(1, texts[1] ?? ph("episode"), W * 0.09, H * 0.842, W * 0.032, p.ink, { bold: true });
      break;
    }
  }
  return layers;
}

function extractPlaceholders(layers: Record<string, unknown>[]): TemplatePlaceholder[] {
  const found = new Map<string, TemplatePlaceholder>();
  for (const layer of layers) {
    if (layer.type !== "text") continue;
    const text = String(layer.text ?? "");
    for (const match of text.matchAll(/\{\{\s*([^}]+?)\s*\}\}/g)) {
      const key = match[1]!.trim();
      if (key && !found.has(key)) {
        found.set(key, { key, kind: "text", label: key, sample: key });
      }
    }
  }
  return [...found.values()];
}

function buildBuiltin(seed: Seed): TemplateDef {
  const palette = seed.palette;
  const buildPages = (): TemplatePage[] => {
    const layers = buildLayers(seed);
    return [
      {
        name: wt("builtin.files.pageName", { n: 1 }),
        width: seed.width,
        height: seed.height,
        background: {
          kind: "gradient",
          colors: [palette.bg1, palette.bg2],
          angle: seed.variant === "story" || seed.variant === "poster" ? 160 : 135,
        },
        layersJson: JSON.stringify(layers),
        groupsJson: "[]",
      },
    ];
  };
  return {
    format: TEMPLATE_FORMAT,
    version: 1,
    id: `builtin-${seed.id}`,
    get name() {
      return wt(`builtin.templates.items.${seed.id}`);
    },
    get category() {
      return categoryLabel(seed.categoryKey);
    },
    tags: seed.tags,
    size: { width: seed.width, height: seed.height },
    get pages() {
      return buildPages();
    },
    get placeholders() {
      return extractPlaceholders(buildLayers(seed));
    },
    source: "builtin",
  };
}

export const BUILTIN_TEMPLATES: TemplateDef[] = SEEDS.map(buildBuiltin);

export function normalizeSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\u0111/g, "d")
    .replace(/\u0110/g, "D")
    .toLowerCase()
    .trim();
}

export function listAllTemplates(userTemplates: TemplateDef[]): TemplateDef[] {
  return [...BUILTIN_TEMPLATES, ...userTemplates.map((tpl) => ({ ...tpl, source: "user" as const }))];
}

export interface TemplatePageSeed {
  name: string;
  width: number;
  height: number;
  background: TemplatePage["background"];
  layers: Layer[];
  groups: LayerGroup[];
  guides: GuideLine[];
}

/** Sinh layer runtime (id mới, giữ placeholder) từ template; chưa tạo File nền. */
export async function instantiateTemplatePages(
  template: TemplateDef,
): Promise<TemplatePageSeed[]> {
  const out: TemplatePageSeed[] = [];
  for (let index = 0; index < template.pages.length; index++) {
    const page = template.pages[index]!;
    const hydrated = await hydrateLayersJson(page.layersJson);
    let rawLayers: Layer[] = [];
    try {
      const parsed = JSON.parse(hydrated || "[]");
      rawLayers = Array.isArray(parsed) ? (parsed as Layer[]) : [];
    } catch {
      rawLayers = [];
    }
    let groups: LayerGroup[] = [];
    try {
      const parsed = JSON.parse(page.groupsJson || "[]");
      groups = Array.isArray(parsed) ? (parsed as LayerGroup[]) : [];
    } catch {
      groups = [];
    }
    const { cloneLayersWithNewIds } = await import("./pages");
    const cloned = cloneLayersWithNewIds(rawLayers, groups, true);
    out.push({
      name: page.name ?? wt("builtin.files.pageName", { n: index + 1 }),
      width: page.width || template.size.width,
      height: page.height || template.size.height,
      background: page.background,
      layers: cloned.layers,
      groups: cloned.groups,
      guides: page.guides ?? [],
    });
  }
  return out;
}

/** Tạo DesignPageSeed đầy đủ file nền cho từng trang template. */
export async function materializeTemplatePages(
  template: TemplateDef,
  options: { name?: string } = {},
): Promise<DesignPageSeed[]> {
  const seeds = await instantiateTemplatePages(template);
  const out: DesignPageSeed[] = [];
  for (const page of seeds) {
    let file: File;
    let kind: "image" | "solid" | "transparent" = "solid";
    let color: string | undefined;
    const bg = page.background;
    if (bg.kind === "image") {
      const hash = bg.ref.startsWith("blob-ref://") ? bg.ref.slice("blob-ref://".length) : bg.ref;
      const blob = await loadBlob(hash);
      if (!blob) throw new Error(wt("builtin.templates.missingBg"));
      file = new File([blob], `${template.name}-${options.name ?? "page"}.png`, {
        type: blob.type || "image/png",
      });
      kind = "image";
    } else if (bg.kind === "gradient") {
      file = await createBackgroundFile({
        width: page.width,
        height: page.height,
        kind: "solid",
        gradient: { colors: bg.colors, angle: bg.angle ?? 135 },
      });
      kind = "image";
    } else if (bg.kind === "transparent") {
      file = await createBackgroundFile({ width: page.width, height: page.height, kind: "transparent" });
      kind = "transparent";
    } else {
      color = bg.color;
      file = await createBackgroundFile({
        width: page.width,
        height: page.height,
        kind: "solid",
        color,
      });
      kind = "solid";
    }
    out.push({
      name: page.name,
      width: page.width,
      height: page.height,
      file,
      background: { kind, color },
      layers: page.layers,
      groups: page.groups,
      guides: page.guides,
      activeLayerId: null,
    });
  }
  return out;
}

/** Tạo TemplateDef từ các trang runtime (lưu thành mẫu). */
export async function templateFromPages(
  pages: {
    name: string;
    width: number;
    height: number;
    background: { kind: string; color?: string };
    layers: Layer[];
    groups: LayerGroup[];
    guides?: GuideLine[];
  }[],
  meta: { name: string; category?: string; tags?: string[]; id?: string },
  options: { thumbnail?: string } = {},
): Promise<TemplateDef> {
  const templatePages: TemplatePage[] = [];
  const allPlaceholders = new Map<string, TemplatePlaceholder>();
  for (const page of pages) {
    const bgLayer = page.layers.find(isBackground);
    const bgFile = bgLayer?.file ?? null;
    let background: TemplatePage["background"] = { kind: "transparent" };
    if (bgFile) {
      const stored = await storeBlob(bgFile);
      background = { kind: "image", ref: `blob-ref://${stored.hash}` };
    } else if (page.background.kind === "solid" && page.background.color) {
      background = { kind: "solid", color: page.background.color };
    }
    const overlays = page.layers.filter((layer) => !isBackground(layer));
    const ext = await externalizeLayersJson(serializeLayers(overlays));
    try {
      const layers = JSON.parse(ext.json || "[]") as Record<string, unknown>[];
      for (const placeholder of extractPlaceholders(layers)) {
        if (!allPlaceholders.has(placeholder.key)) allPlaceholders.set(placeholder.key, placeholder);
      }
    } catch {
      /* bỏ qua */
    }
    templatePages.push({
      name: page.name,
      width: page.width,
      height: page.height,
      background,
      layersJson: ext.json,
      groupsJson: JSON.stringify(page.groups),
      guides: page.guides ?? [],
    });
  }
  const now = Date.now();
  return {
    format: TEMPLATE_FORMAT,
    version: 1,
    id: meta.id ?? `user-${now}-${Math.random().toString(36).slice(2, 8)}`,
    name: meta.name.trim().slice(0, 80) || wt("builtin.templates.defaultName"),
    category: meta.category || categoryLabel("social"),
    tags: meta.tags ?? [],
    size: { width: pages[0]?.width ?? 1080, height: pages[0]?.height ?? 1080 },
    pages: templatePages,
    placeholders: [...allPlaceholders.values()],
    source: "user",
    thumbnail: options.thumbnail,
    createdAt: now,
    updatedAt: now,
  };
}

/** Vẽ preview template lên canvas nhỏ (cho gallery). */
export async function paintTemplatePreview(
  canvas: HTMLCanvasElement,
  template: TemplateDef,
  maxSize = 320,
): Promise<void> {
  if (template.thumbnail) {
    // Thumbnail data URL của user template được component tự render bằng <img>.
    return;
  }
  const page = template.pages[0];
  if (!page) return;
  const scale = Math.min(maxSize / page.width, maxSize / page.height);
  canvas.width = Math.max(1, Math.round(page.width * scale));
  canvas.height = Math.max(1, Math.round(page.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const bg = page.background;
  if (bg.kind === "gradient") {
    const angle = ((bg.angle ?? 135) * Math.PI) / 180;
    const grad = ctx.createLinearGradient(
      0,
      0,
      Math.cos(angle) * canvas.width,
      Math.sin(angle) * canvas.height,
    );
    bg.colors.forEach((color, index) =>
      grad.addColorStop(index / Math.max(1, bg.colors.length - 1), color),
    );
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  } else if (bg.kind === "solid") {
    ctx.fillStyle = bg.color;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  try {
    const hydrated = await hydrateLayersJson(page.layersJson);
    const layers = JSON.parse(hydrated || "[]") as Layer[];
    const { renderLayers } = await import("./render-layers");
    await renderLayers(ctx, layers, [], scale, false);
  } catch {
    /* preview lỗi: giữ nền */
  }
}

/** Lưu ảnh thu nhỏ cho mẫu người dùng (data URL JPEG nhẹ). */
export async function makeTemplateThumbnail(template: TemplateDef): Promise<string | undefined> {
  try {
    const canvas = document.createElement("canvas");
    await paintTemplatePreview(canvas, { ...template, thumbnail: undefined }, 320);
    return canvas.toDataURL("image/jpeg", 0.78);
  } catch {
    return undefined;
  }
}

export { storeBlob };
