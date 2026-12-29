import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  type ReactNode,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  formatDate,
  formatNumber,
  localizePath,
  parseLocalePath,
  switchLocalePath,
  translate,
  type Locale,
} from "../../../shared/i18n";

export interface I18nValue {
  locale: Locale;
  basePath: string;
  t: (key: string, params?: Record<string, string | number>) => string;
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string;
  formatDate: (value: number | Date, options?: Intl.DateTimeFormatOptions) => string;
  path: (basePath: string) => string;
  switchLocale: (locale: Locale) => void;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const info = useMemo(() => parseLocalePath(location.pathname), [location.pathname]);
  const locale = info.locale;

  const t = useCallback(
    (key: string, params?: Record<string, string | number>) => translate(locale, key, params),
    [locale],
  );

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const value = useMemo<I18nValue>(
    () => ({
      locale,
      basePath: info.basePath,
      t,
      formatNumber: (number, options) => formatNumber(locale, number, options),
      formatDate: (date, options) => formatDate(locale, date, options),
      path: (basePath: string) => localizePath(basePath, locale),
      switchLocale: (next: Locale) => {
        if (next === locale) return;
        const target = switchLocalePath(location.pathname, next);
        navigate(`${target}${location.search}${location.hash}`);
      },
    }),
    [locale, info.basePath, t, location.pathname, location.search, location.hash, navigate],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n must be used within I18nProvider");
  return value;
}
