import { useEffect } from "react";
import { resolveSeo, SITE_ORIGIN } from "../../src/seo";
import type { Locale } from "../../shared/i18n";

export { SITE_ORIGIN };
export const DEFAULT_ROBOTS = "index, follow, max-image-preview:large, max-snippet:-1";
export const NOINDEX_ROBOTS = "noindex, follow";

export interface ClientPageMeta {
  title: string;
  description: string;
  canonical: string;
  robots: string;
  alternates: { en: string; vi: string; xDefault: string };
  locale: Locale;
}

export function resolveClientMeta(pathname: string, _activeToolId?: string): ClientPageMeta {
  const seo = resolveSeo(pathname);
  return {
    title: seo.title,
    description: seo.description,
    canonical: seo.canonical,
    robots: seo.robots,
    alternates: seo.alternates,
    locale: seo.locale,
  };
}

function setMetaTag(selector: string, content: string) {
  const el = document.querySelector(selector);
  if (el) el.setAttribute("content", content);
}

/** Đồng bộ title, description, canonical, hreflang, robots và OG tags khi điều hướng SPA. */
export function usePageMeta(pathname: string, activeToolId?: string) {
  useEffect(() => {
    const meta = resolveClientMeta(pathname, activeToolId);
    document.title = meta.title;
    document.documentElement.lang = meta.locale;
    setMetaTag('meta[name="description"]', meta.description);
    setMetaTag('meta[name="robots"]', meta.robots);
    setMetaTag('meta[property="og:title"]', meta.title);
    setMetaTag('meta[property="og:description"]', meta.description);
    setMetaTag('meta[property="og:url"]', meta.canonical);
    setMetaTag('meta[property="og:locale"]', meta.locale === "vi" ? "vi_VN" : "en_US");
    setMetaTag(
      'meta[property="og:locale:alternate"]',
      meta.locale === "vi" ? "en_US" : "vi_VN",
    );
    setMetaTag('meta[name="twitter:title"]', meta.title);
    setMetaTag('meta[name="twitter:description"]', meta.description);
    const canonical = document.querySelector('link[rel="canonical"]');
    if (canonical) canonical.setAttribute("href", meta.canonical);
    const hreflangs: Record<string, string> = {
      en: meta.alternates.en,
      vi: meta.alternates.vi,
      "x-default": meta.alternates.xDefault,
    };
    for (const [lang, href] of Object.entries(hreflangs)) {
      const link = document.querySelector(`link[rel="alternate"][hreflang="${lang}"]`);
      if (link) link.setAttribute("href", href);
    }
  }, [pathname, activeToolId]);
}
