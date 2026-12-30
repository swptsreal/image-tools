import {
  DEFAULT_LOCALE,
  parseLocalePath,
  translate,
  type Locale,
} from "../../../shared/i18n";

let currentLocale: Locale =
  typeof window !== "undefined"
    ? parseLocalePath(window.location.pathname).locale
    : DEFAULT_LOCALE;

export function getCurrentLocale(): Locale {
  return currentLocale;
}

export function setCurrentLocale(locale: Locale): void {
  currentLocale = locale;
}

/** Translate using the active browser locale (for non-React helpers/lib/agent). */
export function wt(key: string, params?: Record<string, string | number>): string {
  return translate(currentLocale, key, params);
}
