/** Sanitize SVG trước khi lưu/nhập: chống script, event, URL ngoài, DOCTYPE/ENTITY. */

import { wt } from "../i18n/locale";

const FORBIDDEN_TAGS = new Set([
  "script",
  "foreignobject",
  "iframe",
  "object",
  "embed",
  "audio",
  "video",
  "link",
  "meta",
  "base",
  "form",
  "input",
  "textarea",
  "select",
  "button",
  "animate",
  "set",
  "animatemotion",
  "animatetransform",
]);

function isSafeHref(value: string): boolean {
  const v = value.trim().toLowerCase();
  if (!v) return false;
  if (v.startsWith("#")) return true;
  if (/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(v)) return true;
  return false;
}

function sanitizeStyleText(css: string): { value: string; changed: boolean } {
  let changed = false;
  let value = css;
  if (/@import/i.test(value)) {
    value = value.replace(/@import[^;]*;?/gi, "");
    changed = true;
  }
  const before = value;
  value = value.replace(/url\(\s*(['"]?)(?:https?:|\/\/|file:|data:text\/html)[^)]*\)/gi, "none");
  if (value !== before) changed = true;
  if (/expression\s*\(|javascript:|behavior\s*:/i.test(value)) {
    value = value
      .replace(/expression\s*\([^)]*\)/gi, "")
      .replace(/javascript:[^;')"]*/gi, "")
      .replace(/behavior\s*:[^;]+;?/gi, "");
    changed = true;
  }
  return { value, changed };
}

function cleanElement(el: Element, warnings: string[]): void {
  for (const child of Array.from(el.children)) {
    const tag = child.localName.toLowerCase();
    if (FORBIDDEN_TAGS.has(tag)) {
      child.remove();
      if (warnings.length < 12) warnings.push(wt("builtin.svgSanitize.removedTag", { tag: child.localName }));
      continue;
    }
    cleanElement(child, warnings);
  }

  for (const attr of Array.from(el.attributes)) {
    const name = attr.name.toLowerCase();
    const local = attr.localName.toLowerCase();
    const value = attr.value;
    if (name.startsWith("on") || local.startsWith("on")) {
      el.removeAttribute(attr.name);
      if (warnings.length < 12) warnings.push(wt("builtin.svgSanitize.removedAttr", { attr: attr.name }));
      continue;
    }
    if (local === "href" || local === "src") {
      if (!isSafeHref(value)) {
        el.removeAttribute(attr.name);
        if (warnings.length < 12) warnings.push(wt("builtin.svgSanitize.removedExternalRef"));
      }
      continue;
    }
    if (local === "style") {
      const clean = sanitizeStyleText(value);
      if (clean.changed) {
        el.setAttribute(attr.name, clean.value);
        if (warnings.length < 12) warnings.push(wt("builtin.svgSanitize.cleanedStyle"));
      }
      continue;
    }
    if (/javascript:|vbscript:|data:text\/html/i.test(value)) {
      el.removeAttribute(attr.name);
      if (warnings.length < 12) warnings.push(wt("builtin.svgSanitize.removedUnsafeAttr"));
    }
  }

  if (el.localName.toLowerCase() === "style") {
    const clean = sanitizeStyleText(el.textContent ?? "");
    if (clean.changed) el.textContent = clean.value;
    if (!(el.textContent ?? "").trim()) el.remove();
  }
}

export interface SanitizedSvg {
  svg: string;
  warnings: string[];
}

export function sanitizeSvgText(raw: string): SanitizedSvg {
  if (typeof raw !== "string" || !raw.trim()) {
    throw new Error(wt("builtin.svgSanitize.empty"));
  }
  if (/<!DOCTYPE/i.test(raw) || /<!ENTITY/i.test(raw)) {
    throw new Error(wt("builtin.svgSanitize.doctypeForbidden"));
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(raw, "image/svg+xml");
  const parserError = doc.getElementsByTagName("parsererror")[0];
  if (parserError) {
    throw new Error(wt("builtin.svgSanitize.invalid"));
  }
  const root = doc.documentElement;
  if (!root || root.localName.toLowerCase() !== "svg") {
    throw new Error(wt("builtin.svgSanitize.notSvgRoot"));
  }
  const warnings: string[] = [];
  cleanElement(root, warnings);
  // Bỏ qua các thuộc tính xmlns thừa nhưng giữ namespace chuẩn.
  const svg = new XMLSerializer().serializeToString(root);
  if (/<script/i.test(svg) || /\son[a-z]+\s*=/i.test(svg) || /javascript:/i.test(svg)) {
    throw new Error(wt("builtin.svgSanitize.cleanFailed"));
  }
  return { svg, warnings };
}

export function parseSvgDimensions(svg: string): {
  width: number;
  height: number;
  viewBox: string;
} {
  try {
    const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
    const root = doc.documentElement;
    const vb = (root.getAttribute("viewBox") ?? "").trim().split(/[\s,]+/).map(Number);
    const hasVb = vb.length === 4 && vb.every((n) => Number.isFinite(n)) && vb[2]! > 0 && vb[3]! > 0;
    const parseLen = (value: string | null): number => {
      if (!value) return 0;
      if (value.trim().endsWith("%")) return 0;
      const n = parseFloat(value);
      return Number.isFinite(n) && n > 0 ? n : 0;
    };
    let width = parseLen(root.getAttribute("width"));
    let height = parseLen(root.getAttribute("height"));
    if (hasVb) {
      if (!width && height) width = (height * vb[2]!) / vb[3]!;
      if (!height && width) height = (width * vb[3]!) / vb[2]!;
      if (!width && !height) {
        width = vb[2]!;
        height = vb[3]!;
      }
    }
    if (!width || !height) {
      width = 512;
      height = 512;
    }
    const viewBox = hasVb
      ? vb.map((n) => Math.round(n * 100) / 100).join(" ")
      : `0 0 ${Math.round(width)} ${Math.round(height)}`;
    return { width, height, viewBox };
  } catch {
    return { width: 512, height: 512, viewBox: "0 0 512 512" };
  }
}
