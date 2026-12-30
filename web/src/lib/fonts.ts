/** Kho font cho text layer: font self-host + Google Fonts lazy + font người dùng tải lên. */

import { loadBlob, storeBlob } from "./blob-store";
import { wt } from "../i18n/locale";

export type FontSource = "local" | "google" | "custom";

export interface FontDef {
  id: string;
  label: string;
  family: string;
  weights: number[];
  source: FontSource;
  google?: string;
  hash?: string;
}

export const DEFAULT_FONT_ID = "be-vietnam-pro";

export const BUILTIN_FONTS: FontDef[] = [
  {
    id: "be-vietnam-pro",
    label: "Be Vietnam Pro",
    family: '"Be Vietnam Pro"',
    weights: [400, 700],
    source: "local",
  },
  {
    id: "inter",
    label: "Inter",
    family: '"Inter"',
    weights: [400, 600, 700, 800],
    source: "google",
    google: "Inter:wght@400;600;700;800",
  },
  {
    id: "roboto",
    label: "Roboto",
    family: '"Roboto"',
    weights: [400, 500, 700],
    source: "google",
    google: "Roboto:wght@400;500;700",
  },
  {
    id: "montserrat",
    label: "Montserrat",
    family: '"Montserrat"',
    weights: [400, 600, 700, 800],
    source: "google",
    google: "Montserrat:wght@400;600;700;800",
  },
  {
    id: "playfair-display",
    label: "Playfair Display",
    family: '"Playfair Display"',
    weights: [400, 600, 700],
    source: "google",
    google: "Playfair+Display:wght@400;600;700",
  },
  {
    id: "lora",
    label: "Lora",
    family: '"Lora"',
    weights: [400, 600, 700],
    source: "google",
    google: "Lora:wght@400;600;700",
  },
  {
    id: "oswald",
    label: "Oswald",
    family: '"Oswald"',
    weights: [400, 500, 700],
    source: "google",
    google: "Oswald:wght@400;500;700",
  },
  {
    id: "pacifico",
    label: "Pacifico",
    family: '"Pacifico"',
    weights: [400],
    source: "google",
    google: "Pacifico",
  },
  {
    id: "bebas-neue",
    label: "Bebas Neue",
    family: '"Bebas Neue"',
    weights: [400],
    source: "google",
    google: "Bebas+Neue",
  },
  {
    id: "merriweather",
    label: "Merriweather",
    family: '"Merriweather"',
    weights: [400, 700],
    source: "google",
    google: "Merriweather:wght@400;700",
  },
  {
    id: "nunito",
    label: "Nunito",
    family: '"Nunito"',
    weights: [400, 600, 700, 800],
    source: "google",
    google: "Nunito:wght@400;600;700;800",
  },
  {
    id: "dancing-script",
    label: "Dancing Script",
    family: '"Dancing Script"',
    weights: [400, 700],
    source: "google",
    google: "Dancing+Script:wght@400;700",
  },
  {
    id: "arial",
    label: "Arial",
    family: "Arial",
    weights: [400, 700],
    source: "local",
  },
  {
    id: "georgia",
    label: "Georgia",
    family: "Georgia",
    weights: [400, 700],
    source: "local",
  },
  {
    id: "courier-new",
    label: "Courier New",
    family: '"Courier New"',
    weights: [400, 700],
    source: "local",
  },
];

const CUSTOM_KEY = "it_custom_fonts_v1";
const loadedFonts = new Set<string>();
const pendingFonts = new Map<string, Promise<void>>();
const customFonts = new Map<string, FontDef>();
let customLoaded = false;
let customLoadPromise: Promise<void> | null = null;

function loadCustomMeta(): FontDef[] {
  try {
    const raw = localStorage.getItem(CUSTOM_KEY);
    if (!raw) return [];
    const data = JSON.parse(raw) as FontDef[];
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function saveCustomMeta(list: FontDef[]) {
  try {
    localStorage.setItem(CUSTOM_KEY, JSON.stringify(list));
  } catch {
    /* bỏ qua */
  }
}

export function listFonts(): FontDef[] {
  for (const def of loadCustomMeta()) {
    if (!customFonts.has(def.id)) customFonts.set(def.id, def);
  }
  return [...BUILTIN_FONTS, ...[...customFonts.values()]];
}

export function findFont(id: string | undefined | null): FontDef | undefined {
  if (!id) return undefined;
  if (customFonts.has(id)) return customFonts.get(id);
  const builtin = BUILTIN_FONTS.find((font) => font.id === id);
  if (builtin) return builtin;
  return loadCustomMeta().find((font) => font.id === id);
}

/** Nạp metadata + FontFace của font người dùng đã tải lên. */
export function ensureCustomFontsLoaded(): Promise<void> {
  if (customLoaded) return Promise.resolve();
  if (customLoadPromise) return customLoadPromise;
  customLoadPromise = (async () => {
    const list = loadCustomMeta();
    for (const def of list) {
      customFonts.set(def.id, def);
      if (loadedFonts.has(def.id) || !def.hash) continue;
      try {
        const blob = await loadBlob(def.hash);
        if (!blob) continue;
        const buffer = await blob.arrayBuffer();
        const face = new FontFace(def.family, buffer);
        await face.load();
        document.fonts.add(face);
        loadedFonts.add(def.id);
      } catch {
        /* font lỗi thì bỏ qua */
      }
    }
    customLoaded = true;
  })();
  return customLoadPromise;
}

function injectGoogleFont(def: FontDef): Promise<void> {
  return new Promise((resolve) => {
    if (typeof document === "undefined" || !def.google) {
      resolve();
      return;
    }
    const id = `it-font-${def.id}`;
    const waitFont = () => {
      const weight = def.weights[0] ?? 400;
      Promise.all(
        def.weights.map((w) =>
          document.fonts.load(`${w} 24px ${def.family}`).catch(() => undefined),
        ),
      )
        .then(() => {
          loadedFonts.add(def.id);
          resolve();
        })
        .catch(() => resolve());
      window.setTimeout(resolve, 4000);
      void weight;
    };
    if (document.getElementById(id)) {
      waitFont();
      return;
    }
    const link = document.createElement("link");
    link.id = id;
    link.rel = "stylesheet";
    link.href = `https://fonts.googleapis.com/css2?family=${def.google}&display=swap`;
    link.onload = waitFont;
    link.onerror = () => resolve();
    document.head.appendChild(link);
  });
}

/** Đảm bảo font đã sẵn sàng (nếu cần tải mạng có timeout an toàn). */
export function ensureFontLoaded(fontId: string | undefined | null): Promise<void> {
  const def = findFont(fontId);
  if (!def) return Promise.resolve();
  if (loadedFonts.has(def.id)) return Promise.resolve();
  if (pendingFonts.has(def.id)) return pendingFonts.get(def.id)!;
  const task = (async () => {
    if (def.source === "custom") {
      await ensureCustomFontsLoaded();
      return;
    }
    if (def.source === "google") {
      await injectGoogleFont(def);
      return;
    }
    try {
      if (typeof document !== "undefined" && document.fonts) {
        await Promise.race([
          document.fonts.load(`${def.weights[0] ?? 400} 24px ${def.family}`),
          new Promise((resolve) => window.setTimeout(resolve, 1200)),
        ]);
      }
    } catch {
      /* bỏ qua */
    }
    loadedFonts.add(def.id);
  })();
  pendingFonts.set(def.id, task);
  return task;
}

export function fontFamilyCss(fontId: string | undefined | null, fallback?: string): string {
  const def = findFont(fontId);
  if (def) return `${def.family}, "Be Vietnam Pro", "Segoe UI", sans-serif`;
  if (fallback) return `${fallback}, "Be Vietnam Pro", "Segoe UI", sans-serif`;
  return '"Be Vietnam Pro", "Segoe UI", sans-serif';
}

/** Đăng ký font người dùng tải lên (lưu blob dedupe + FontFace). */
export async function registerCustomFontFile(file: File): Promise<FontDef> {
  const lower = file.name.toLowerCase();
  if (!/\.(ttf|otf|woff2?|ttc)$/.test(lower)) {
    throw new Error(wt("builtin.fonts.unsupportedFormat"));
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error(wt("builtin.fonts.tooLarge"));
  }
  const rawName = file.name.replace(/\.[^.]+$/, "").trim() || "Font";
  const id = `custom-${crypto.randomUUID()}`;
  const family = `ITCustom_${id.replace(/[^a-z0-9]/gi, "_")}`;
  const buffer = await file.arrayBuffer();
  const label = rawName.slice(0, 40);
  const def: FontDef = { id, label, family, weights: [400, 700], source: "custom" };
  try {
    const face = new FontFace(family, buffer.slice(0));
    await face.load();
    document.fonts.add(face);
  } catch {
    throw new Error(wt("builtin.fonts.unreadable"));
  }
  const stored = await storeBlob(new File([buffer], file.name, { type: file.type || "font/ttf" }));
  def.hash = stored.hash;
  const list = loadCustomMeta().filter((item) => item.id !== id);
  list.push(def);
  saveCustomMeta(list);
  customFonts.set(id, def);
  loadedFonts.add(id);
  return def;
}

export function deleteCustomFont(id: string) {
  const def = customFonts.get(id) ?? loadCustomMeta().find((item) => item.id === id);
  const list = loadCustomMeta().filter((item) => item.id !== id);
  saveCustomMeta(list);
  customFonts.delete(id);
  loadedFonts.delete(id);
  void def;
}
