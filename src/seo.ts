import {
  DEFAULT_LOCALE,
  localizePath,
  localizedAlternates,
  parseLocalePath,
  translate,
  type Locale,
} from "../shared/i18n";
import { EN_FAQ, EN_TOOL_SEO } from "../shared/i18n/data-en";
import { VI_FAQ, VI_TOOL_SEO } from "../shared/i18n/data-vi";

export const SITE_ORIGIN = "https://image-tools.sonpt.dev";
export const SITE_NAME = "Image Tools";
export const OG_IMAGE_URL = `${SITE_ORIGIN}/og-image.png`;
export const DEFAULT_ROBOTS = "index, follow, max-image-preview:large, max-snippet:-1";
export const NOINDEX_ROBOTS = "noindex, follow";
export const SEO_LAST_MODIFIED = "2026-12-29";

export interface PageSeo {
  path: string;
  locale: Locale;
  heading: string;
  title: string;
  description: string;
  robots: string;
  canonical: string;
  alternates: { en: string; vi: string; xDefault: string };
  ogType: "website" | "article";
  jsonLd: Record<string, unknown>;
}

interface ToolSeoEntry {
  path: string;
  name: string;
  title: string;
  description: string;
  category: string;
}

export const FAQ_ITEMS = VI_FAQ;
export const TOOL_SEO_ENTRIES = VI_TOOL_SEO as unknown as ToolSeoEntry[];
const FAQ_EN = EN_FAQ;
const TOOL_SEO_ENTRIES_EN = EN_TOOL_SEO as unknown as ToolSeoEntry[];

function toolsFor(locale: Locale): ToolSeoEntry[] {
  return locale === "en" ? TOOL_SEO_ENTRIES_EN : TOOL_SEO_ENTRIES;
}

function faqFor(locale: Locale) {
  return locale === "en" ? FAQ_EN : FAQ_ITEMS;
}

function toolMapFor(locale: Locale): Map<string, ToolSeoEntry> {
  return new Map(toolsFor(locale).map((entry) => [entry.path, entry]));
}

export const ALIAS_REDIRECTS: Record<string, string> = {
  "/watermark": "/edit",
  "/watermark-logo": "/edit",
  "/compose": "/edit",
  "/rotate-image": "/edit",
  "/pipeline": "/id-photo",
  "/transform": "/resize-image",
  "/utilities": "/image-to-pdf",
};

const HOME_TEXT = {
  en: {
    heading: "27 free image tools & design studio in your browser",
    title: "Image Tools — 27 free image tools & design studio in your browser",
    description:
      "27 free image tools with no sign-up and no watermark: AI background removal, target-KB compression, ID photos 3×4, Vietnamese OCR, images to PDF, LUT color grading and multi-layer design right in your browser.",
    fallbackDescription:
      "27 free image tools and multi-layer design studio right in your browser — no sign up, no watermark.",
    siteDescription:
      "27 free image editing and design tools right in your browser, no sign-in required.",
    appDescription:
      "27 free browser-based image and design tools: target-KB compression, AI background removal, AI upscaling, ID photos 3×4/4×6, e-commerce product photos, Vietnamese OCR, images to PDF, LUT color grading, multi-layer editor and multi-page templates.",
    featureList: [
      "Compress JPG, PNG, WebP, AVIF and hit exact KB targets",
      "AI background removal and background replacement without watermarks",
      "AI upscaling 2× and 4× to restore detail",
      "ID photos 3×4, 4×6 and passport with 300 DPI print PDF",
      "White 1:1 product photos for Shopee, Lazada, Tiki and TikTok Shop",
      "Multi-layer studio: Layer Mask, Curves, Levels, HSL, LUT .cube, multi-page, Brand Kit, CSV data merge",
      "Vietnamese OCR, images to PDF, favicon ICO, Instagram grid split and Batch Recipes",
      "Client-first processing for maximum privacy",
    ],
  },
  vi: {
    heading: "27 công cụ xử lý & thiết kế ảnh miễn phí trên trình duyệt",
    title: "Image Tools — 27 công cụ xử lý & thiết kế ảnh miễn phí trên trình duyệt",
    description:
      "27 công cụ xử lý ảnh miễn phí, không cần đăng nhập, không watermark: xoá nền AI, nén ảnh theo KB, ảnh thẻ 3×4, OCR tiếng Việt, ghép ảnh PDF, chỉnh màu LUT và thiết kế đa lớp ngay trên trình duyệt.",
    fallbackDescription:
      "27 công cụ xử lý ảnh và thiết kế đa lớp miễn phí ngay trên trình duyệt, không cần đăng nhập, không watermark.",
    siteDescription:
      "27 công cụ xử lý ảnh và studio thiết kế đa lớp miễn phí ngay trên trình duyệt, không cần đăng nhập.",
    appDescription:
      "Bộ 27 công cụ xử lý & thiết kế ảnh miễn phí trên trình duyệt: nén ảnh theo KB, xoá nền AI, tăng độ nét AI, ảnh thẻ 3×4/4×6, ảnh sản phẩm TMĐT, OCR tiếng Việt, ghép ảnh PDF, chỉnh màu LUT, lớp layer & mẫu thiết kế đa trang.",
    featureList: [
      "Nén ảnh JPG, PNG, WebP, AVIF và nén chính xác theo dung lượng KB",
      "Xoá nền và thay nền ảnh bằng AI không watermark",
      "Tăng độ nét ảnh 2× và 4× bằng AI",
      "Tạo ảnh thẻ 3×4, 4×6, hộ chiếu kèm khổ in PDF 300 DPI",
      "Tạo ảnh sản phẩm nền trắng 1:1 chuẩn Shopee, Lazada, Tiki, TikTok Shop",
      "Studio chỉnh sửa đa lớp: Layer Mask, Curves, Levels, HSL, LUT .cube, Multi-page, Brand Kit, CSV Data Merge",
      "OCR tiếng Việt, ghép ảnh thành PDF, tạo Favicon ICO, tách lưới Instagram và xử lý hàng loạt Batch Recipe",
      "Ưu tiên xử lý 100% cục bộ trên trình duyệt để bảo vệ quyền riêng tư",
    ],
  },
} as const;

const PAGE_TEXT = {
  en: {
    privacy: {
      heading: "Data & Privacy Policy",
      title: "Data & Privacy Policy | Image Tools",
      description:
        "Image Tools data and privacy policy: local browser processing by default, Cloudflare GPU images deleted within 24 hours, no accounts and no tracking.",
    },
    licenses: {
      heading: "Open-source & third-party licenses",
      title: "Open-source & third-party licenses | Image Tools",
      description:
        "Libraries, fonts and AI models used by Image Tools with full license information.",
    },
    history: {
      heading: "Image processing history",
      title: "Image history | Image Tools",
      description:
        "View and re-download recent image results in your browser. Server files are kept for up to 24 hours and then deleted automatically.",
    },
  },
  vi: {
    privacy: {
      heading: "Chính sách dữ liệu & quyền riêng tư",
      title: "Chính sách dữ liệu & quyền riêng tư | Image Tools",
      description:
        "Chính sách dữ liệu và quyền riêng tư của Image Tools: xử lý cục bộ trên trình duyệt là mặc định, ảnh gửi tới Cloudflare GPU tự động xoá sau 24 giờ, không tài khoản, không theo dõi.",
    },
    licenses: {
      heading: "Giấy phép mã nguồn mở & bên thứ ba",
      title: "Giấy phép mã nguồn mở & bên thứ ba | Image Tools",
      description:
        "Danh sách thư viện, font chữ và mô hình AI mã nguồn mở được sử dụng trong Image Tools cùng thông tin giấy phép đầy đủ.",
    },
    history: {
      heading: "Lịch sử xử lý ảnh",
      title: "Lịch sử xử lý ảnh | Image Tools",
      description:
        "Xem và tải lại các kết quả xử lý ảnh gần đây trên trình duyệt của bạn. Tệp trên máy chủ được giữ tối đa 24 giờ rồi tự xoá.",
    },
  },
} as const;

function buildHomeJsonLd(locale: Locale): Record<string, unknown> {
  const text = HOME_TEXT[locale];
  const tools = toolsFor(locale).filter((tool) => tool.path !== "/utilities");
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${SITE_ORIGIN}/#website`,
        url: `${SITE_ORIGIN}/`,
        name: SITE_NAME,
        inLanguage: locale === "en" ? "en" : "vi",
        description: text.siteDescription,
      },
      {
        "@type": "WebApplication",
        "@id": `${SITE_ORIGIN}/#app`,
        name: SITE_NAME,
        url: `${SITE_ORIGIN}/`,
        applicationCategory: "MultimediaApplication",
        applicationSubCategory: "Photo Editing & Graphic Design",
        operatingSystem: "Web Browser",
        browserRequirements: "Modern browser with HTML5 Canvas, WebAssembly and WebGL support",
        inLanguage: locale === "en" ? "en" : "vi",
        isAccessibleForFree: true,
        image: OG_IMAGE_URL,
        description: text.appDescription,
        offers: { "@type": "Offer", price: "0", priceCurrency: locale === "en" ? "USD" : "VND" },
        featureList: text.featureList,
      },
      {
        "@type": "ItemList",
        "@id": `${SITE_ORIGIN}/#tools`,
        name: locale === "en" ? "Image Tools tool list" : "Danh sách công cụ xử lý ảnh của Image Tools",
        numberOfItems: tools.length,
        itemListElement: tools.map((tool, index) => ({
          "@type": "ListItem",
          position: index + 1,
          name: tool.name,
          url: `${SITE_ORIGIN}${tool.path}`,
        })),
      },
      {
        "@type": "FAQPage",
        "@id": `${SITE_ORIGIN}/#faq`,
        mainEntity: faqFor(locale).map((item) => ({
          "@type": "Question",
          name: item.question,
          acceptedAnswer: { "@type": "Answer", text: item.answer },
        })),
      },
    ],
  };
}

function buildToolJsonLd(tool: ToolSeoEntry, locale: Locale): Record<string, unknown> {
  const basePath = tool.path;
  const url = `${SITE_ORIGIN}${localizePath(basePath, locale)}`;
  const homeUrl = `${SITE_ORIGIN}${localizePath("/", locale)}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "SoftwareApplication",
        name: `${tool.name} — ${SITE_NAME}`,
        url,
        applicationCategory: "MultimediaApplication",
        operatingSystem: "Web Browser",
        inLanguage: locale === "en" ? "en" : "vi",
        isAccessibleForFree: true,
        image: OG_IMAGE_URL,
        description: tool.description,
        offers: { "@type": "Offer", price: "0", priceCurrency: locale === "en" ? "USD" : "VND" },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: SITE_NAME, item: homeUrl },
          { "@type": "ListItem", position: 2, name: tool.name, item: url },
        ],
      },
    ],
  };
}

function buildStaticPageJsonLd(
  path: string,
  name: string,
  description: string,
  locale: Locale,
): Record<string, unknown> {
  const url = `${SITE_ORIGIN}${localizePath(path, locale)}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        name,
        url,
        description,
        inLanguage: locale === "en" ? "en" : "vi",
        isPartOf: { "@id": `${SITE_ORIGIN}/#website` },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: SITE_NAME, item: `${SITE_ORIGIN}/` },
          { "@type": "ListItem", position: 2, name, item: url },
        ],
      },
    ],
  };
}

export function normalizePathname(pathname: string): string {
  if (!pathname || pathname === "/index.html") return "/";
  if (pathname.length > 1 && pathname.endsWith("/")) return pathname.slice(0, -1);
  return pathname;
}

function pageSeo(
  locale: Locale,
  basePath: string,
  data: {
    heading: string;
    title: string;
    description: string;
    robots: string;
    ogType: "website" | "article";
    jsonLd: Record<string, unknown>;
  },
): PageSeo {
  const canonicalPath = localizePath(basePath, locale);
  return {
    path: canonicalPath,
    locale,
    heading: data.heading,
    title: data.title,
    description: data.description,
    robots: data.robots,
    canonical: `${SITE_ORIGIN}${canonicalPath}`,
    alternates: localizedAlternates(basePath, SITE_ORIGIN),
    ogType: data.ogType,
    jsonLd: data.jsonLd,
  };
}

export function resolveSeo(rawPathname: string): PageSeo {
  const info = parseLocalePath(rawPathname);
  const locale = info.locale;
  const path = normalizePathname(info.basePath);
  const homeText = HOME_TEXT[locale];

  if (path === "/") {
    return pageSeo(locale, "/", {
      heading: homeText.heading,
      title: homeText.title,
      description: homeText.description,
      robots: DEFAULT_ROBOTS,
      ogType: "website",
      jsonLd: buildHomeJsonLd(locale),
    });
  }

  if (path === "/editor" || path === "/edit") {
    const editTool = toolMapFor(locale).get("/edit");
    if (editTool) {
      return pageSeo(locale, "/edit", {
        heading: editTool.name,
        title: editTool.title,
        description: editTool.description,
        robots: DEFAULT_ROBOTS,
        ogType: "website",
        jsonLd: buildToolJsonLd(editTool, locale),
      });
    }
  }

  if (path === "/utilities") {
    const pdfTool = toolMapFor(locale).get("/image-to-pdf");
    if (pdfTool) {
      return pageSeo(locale, "/image-to-pdf", {
        heading: pdfTool.name,
        title: pdfTool.title,
        description: pdfTool.description,
        robots: DEFAULT_ROBOTS,
        ogType: "website",
        jsonLd: buildToolJsonLd(pdfTool, locale),
      });
    }
  }

  if (path === "/privacy" || path === "/licenses" || path === "/history") {
    const key = path.slice(1) as "privacy" | "licenses" | "history";
    const text = PAGE_TEXT[locale][key];
    return pageSeo(locale, path, {
      heading: text.heading,
      title: text.title,
      description: text.description,
      robots: path === "/history" ? NOINDEX_ROBOTS : DEFAULT_ROBOTS,
      ogType: path === "/privacy" || path === "/licenses" ? "article" : "website",
      jsonLd: buildStaticPageJsonLd(path, text.heading, text.description, locale),
    });
  }

  const tool = toolMapFor(locale).get(path);
  if (tool) {
    return pageSeo(locale, tool.path, {
      heading: tool.name,
      title: tool.title,
      description: tool.description,
      robots: DEFAULT_ROBOTS,
      ogType: "website",
      jsonLd: buildToolJsonLd(tool, locale),
    });
  }

  return pageSeo(locale, "/", {
    heading: "Image Tools",
    title: homeText.title,
    description: homeText.fallbackDescription,
    robots: NOINDEX_ROBOTS,
    ogType: "website",
    jsonLd: buildHomeJsonLd(locale),
  });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Static SEO content rendered before React mounts (for crawlers and no-JS browsers). */
export function buildPrerenderHtml(seo: PageSeo): string {
  const locale = seo.locale;
  const groups = new Map<string, ToolSeoEntry[]>();
  for (const tool of toolsFor(locale)) {
    if (tool.path === "/utilities") continue;
    const list = groups.get(tool.category) ?? [];
    list.push(tool);
    groups.set(tool.category, list);
  }
  const nav = [...groups.entries()]
    .map(
      ([category, tools]) =>
        `<div><h2>${escapeHtml(category)}</h2><ul>${tools
          .map(
            (tool) =>
              `<li><a href="${localizePath(tool.path, locale)}">${escapeHtml(tool.name)}</a></li>`,
          )
          .join("")}</ul></div>`,
    )
    .join("");
  const labels =
    locale === "en"
      ? {
          brand: "Image Tools",
          meta: "Free · No sign-up · No watermark · Client-first processing in your browser",
          nav: "Image tools",
          links: "More links",
          home: "Home",
          edit: "Edit & Design Studio",
          privacy: "Privacy",
          licenses: "Licenses",
        }
      : {
          brand: "Image Tools",
          meta: "Miễn phí · Không cần đăng nhập · Không watermark · Ưu tiên xử lý trực tiếp trên trình duyệt",
          nav: "Danh sách công cụ xử lý ảnh",
          links: "Liên kết khác",
          home: "Trang chủ",
          edit: "Chỉnh sửa & thiết kế ảnh",
          privacy: "Chính sách dữ liệu",
          licenses: "Giấy phép",
        };
  return `<main id="seo-prerender" class="seo-prerender">
  <p class="seo-prerender-brand"><a href="${localizePath("/", locale)}">${labels.brand}</a></p>
  <h1>${escapeHtml(seo.heading)}</h1>
  <p class="seo-prerender-desc">${escapeHtml(seo.description)}</p>
  <p class="seo-prerender-meta">${labels.meta}</p>
  <nav aria-label="${labels.nav}">${nav}</nav>
  <nav aria-label="${labels.links}">
    <a href="${localizePath("/", locale)}">${labels.home}</a> ·
    <a href="${localizePath("/edit", locale)}">${labels.edit}</a> ·
    <a href="${localizePath("/privacy", locale)}">${labels.privacy}</a> ·
    <a href="${localizePath("/licenses", locale)}">${labels.licenses}</a>
  </nav>
</main>`;
}

export function buildSitemapXml(): string {
  const baseEntries: { path: string; priority: string; changefreq: string }[] = [
    { path: "/", priority: "1.0", changefreq: "weekly" },
    ...TOOL_SEO_ENTRIES.filter((tool) => tool.path !== "/utilities").map((tool) => ({
      path: tool.path,
      priority:
        tool.path === "/edit" ||
        tool.path === "/remove-background" ||
        tool.path === "/compress-image" ||
        tool.path === "/id-photo"
          ? "0.9"
          : "0.8",
      changefreq: "monthly",
    })),
    { path: "/privacy", priority: "0.4", changefreq: "yearly" },
    { path: "/licenses", priority: "0.3", changefreq: "yearly" },
  ];

  const urls: string[] = [];
  for (const entry of baseEntries) {
    const alternates = localizedAlternates(entry.path, SITE_ORIGIN);
    for (const locale of ["en", "vi"] as const) {
      const loc = `${SITE_ORIGIN}${localizePath(entry.path, locale)}`;
      urls.push(
        `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${SEO_LAST_MODIFIED}</lastmod>\n    <xhtml:link rel="alternate" hreflang="en" href="${alternates.en}"/>\n    <xhtml:link rel="alternate" hreflang="vi" href="${alternates.vi}"/>\n    <xhtml:link rel="alternate" hreflang="x-default" href="${alternates.xDefault}"/>\n    <changefreq>${entry.changefreq}</changefreq>\n    <priority>${entry.priority}</priority>\n  </url>`,
      );
    }
  }

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join("\n")}\n</urlset>\n`;
}

export function serializeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export function defaultLocale(): Locale {
  return DEFAULT_LOCALE;
}

export function toolListFor(locale: Locale): ToolSeoEntry[] {
  return toolsFor(locale);
}
