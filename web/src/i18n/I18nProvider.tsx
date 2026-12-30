import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  EN_FAQ,
  formatDate,
  formatNumber,
  isMessagesLoaded,
  localizePath,
  parseLocalePath,
  registerMessages,
  switchLocalePath,
  translate,
  type Locale,
} from "../../../shared/i18n";
import { setCurrentLocale } from "./locale";

export interface FaqItem {
  question: string;
  answer: string;
}

export interface I18nValue {
  locale: Locale;
  basePath: string;
  t: (key: string, params?: Record<string, string | number>) => string;
  faq: readonly FaqItem[];
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string;
  formatDate: (value: number | Date, options?: Intl.DateTimeFormatOptions) => string;
  path: (basePath: string) => string;
  switchLocale: (locale: Locale) => void;
}

let cachedViFaq: readonly FaqItem[] | null = null;
let viLoadPromise: Promise<void> | null = null;

function loadViBundle(): Promise<void> {
  if (isMessagesLoaded("vi") && cachedViFaq) return Promise.resolve();
  if (!viLoadPromise) {
    viLoadPromise = Promise.all([
      import("../../../shared/i18n/messages/vi/index"),
      import("../../../shared/i18n/data-vi"),
    ]).then(([messagesMod, dataMod]) => {
      registerMessages("vi", messagesMod.vi);
      cachedViFaq = dataMod.VI_FAQ;
    });
  }
  return viLoadPromise;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const info = useMemo(() => parseLocalePath(location.pathname), [location.pathname]);
  const locale = info.locale;
  setCurrentLocale(locale);

  const [readyVersion, setReadyVersion] = useState(() =>
    locale === "vi" && !isMessagesLoaded("vi") ? 0 : 1,
  );
  const loaded = locale !== "vi" || (isMessagesLoaded("vi") && cachedViFaq !== null);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  useEffect(() => {
    if (locale !== "vi") return;
    if (isMessagesLoaded("vi") && cachedViFaq) return;
    let cancelled = false;
    void loadViBundle().then(() => {
      if (!cancelled) setReadyVersion((v) => v + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [locale]);

  const t = useCallback(
    (key: string, params?: Record<string, string | number>) => {
      void readyVersion;
      return translate(locale, key, params);
    },
    [locale, readyVersion],
  );

  const faq = locale === "vi" && cachedViFaq ? cachedViFaq : EN_FAQ;

  const value = useMemo<I18nValue>(
    () => ({
      locale,
      basePath: info.basePath,
      t,
      faq,
      formatNumber: (number, options) => formatNumber(locale, number, options),
      formatDate: (date, options) => formatDate(locale, date, options),
      path: (basePath: string) => localizePath(basePath, locale),
      switchLocale: (next: Locale) => {
        if (next === locale) return;
        const target = switchLocalePath(location.pathname, next);
        const go = () => navigate(`${target}${location.search}${location.hash}`);
        if (next === "vi" && !isMessagesLoaded("vi")) {
          void loadViBundle().then(go);
          return;
        }
        go();
      },
    }),
    [locale, info.basePath, t, faq, location.pathname, location.search, location.hash, navigate],
  );

  if (!loaded) return null;
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n must be used within I18nProvider");
  return value;
}
