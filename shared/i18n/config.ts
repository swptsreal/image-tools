export type Locale = "en" | "vi";

export const LOCALES: readonly Locale[] = ["en", "vi"];
export const DEFAULT_LOCALE: Locale = "en";

export interface LocalePathInfo {
  locale: Locale;
  /** Pathname without locale prefix, always starts with "/". */
  basePath: string;
  /** True when URL explicitly carried /vi or legacy /en. */
  hasLocalePrefix: boolean;
  /** Legacy English prefix /en — should 301 to the unprefixed default URL. */
  isLegacyEnglish: boolean;
  hadTrailingSlash: boolean;
}

function cleanPath(raw: string): { path: string; hadTrailingSlash: boolean } {
  let path = raw || "/";
  if (!path.startsWith("/")) path = `/${path}`;
  const hadTrailingSlash = path.length > 1 && path.endsWith("/");
  if (hadTrailingSlash) path = path.replace(/\/+$/, "") || "/";
  return { path, hadTrailingSlash };
}

export function parseLocalePath(rawPathname: string): LocalePathInfo {
  const { path, hadTrailingSlash } = cleanPath(rawPathname);

  if (path === "/vi") {
    return {
      locale: "vi",
      basePath: "/",
      hasLocalePrefix: true,
      isLegacyEnglish: false,
      hadTrailingSlash,
    };
  }
  if (path.startsWith("/vi/")) {
    return {
      locale: "vi",
      basePath: path.slice(3) || "/",
      hasLocalePrefix: true,
      isLegacyEnglish: false,
      hadTrailingSlash,
    };
  }
  if (path === "/en") {
    return {
      locale: "en",
      basePath: "/",
      hasLocalePrefix: true,
      isLegacyEnglish: true,
      hadTrailingSlash,
    };
  }
  if (path.startsWith("/en/")) {
    return {
      locale: "en",
      basePath: path.slice(3) || "/",
      hasLocalePrefix: true,
      isLegacyEnglish: true,
      hadTrailingSlash,
    };
  }
  return {
    locale: DEFAULT_LOCALE,
    basePath: path,
    hasLocalePrefix: false,
    isLegacyEnglish: false,
    hadTrailingSlash,
  };
}

export function stripLocalePrefix(pathname: string): string {
  return parseLocalePath(pathname).basePath;
}

export function localeFromPath(pathname: string): Locale {
  return parseLocalePath(pathname).locale;
}

export function localizePath(basePath: string, locale: Locale): string {
  let path = basePath || "/";
  if (!path.startsWith("/")) path = `/${path}`;
  // Paths might accidentally include a locale prefix; normalize first.
  if (path === "/vi" || path.startsWith("/vi/") || path === "/en" || path.startsWith("/en/")) {
    path = parseLocalePath(path).basePath;
  }
  if (locale === "vi") return path === "/" ? "/vi" : `/vi${path}`;
  return path;
}

export function switchLocalePath(pathname: string, next: Locale): string {
  return localizePath(parseLocalePath(pathname).basePath, next);
}

export function localizedAlternates(basePath: string, origin: string): {
  en: string;
  vi: string;
  xDefault: string;
} {
  const enPath = localizePath(basePath, "en");
  const viPath = localizePath(basePath, "vi");
  return {
    en: `${origin}${enPath}`,
    vi: `${origin}${viPath}`,
    xDefault: `${origin}${enPath}`,
  };
}
