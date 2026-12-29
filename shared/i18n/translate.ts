import { DEFAULT_LOCALE, type Locale } from "./config";
import { en } from "./messages/en";
import { vi } from "./messages/vi";

export type Messages = typeof en;

export const MESSAGES: Record<Locale, Messages> = { en, vi };

function getValue(source: unknown, key: string): unknown {
  let current: unknown = source;
  for (const part of key.split(".")) {
    if (!current || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

export function translate(
  locale: Locale,
  key: string,
  params?: Record<string, string | number>,
): string {
  const value =
    getValue(MESSAGES[locale], key) ??
    getValue(MESSAGES[DEFAULT_LOCALE], key);
  if (typeof value !== "string") return key;
  if (!params) return value;
  return value.replace(/\{(\w+)\}/g, (_, name: string) =>
    params[name] !== undefined ? String(params[name]) : `{${name}}`,
  );
}

export function hasMessage(locale: Locale, key: string): boolean {
  return typeof getValue(MESSAGES[locale], key) === "string";
}

export function formatNumber(locale: Locale, value: number, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US", options).format(value);
}

export function formatDate(
  locale: Locale,
  value: number | Date,
  options?: Intl.DateTimeFormatOptions,
): string {
  return new Intl.DateTimeFormat(locale === "vi" ? "vi-VN" : "en-US", options).format(value);
}
