/** Thư viện local (IndexedDB `image-tools-library` v1): mẫu, Brand Kit, tài nguyên. */

import type { TemplateDef } from "./templates";
import { wt } from "../i18n/locale";

const LIB_DB = "image-tools-library";
const LIB_VERSION = 1;
export const STORE_TEMPLATES = "templates";
export const STORE_BRANDS = "brandKits";
export const STORE_RESOURCES = "resources";

export interface BrandColor {
  id: string;
  name: string;
  hex: string;
}

export interface BrandFont {
  id: string;
  name: string;
  fontId: string;
  role?: "heading" | "body";
}

export interface BrandLogo {
  id: string;
  name: string;
  ref: string;
  width: number;
  height: number;
}

export interface BrandKit {
  id: string;
  name: string;
  isDefault?: boolean;
  updatedAt: number;
  colors: BrandColor[];
  fonts: BrandFont[];
  logos: BrandLogo[];
}

export interface ResourceRecord {
  id: string;
  name: string;
  category: "icon" | "shape" | "frame" | "background";
  tags: string[];
  svg: string;
  blobRef?: string;
  builtin: boolean;
  tintable?: boolean;
  createdAt?: number;
}

export const DEFAULT_BRAND_KIT: BrandKit = {
  id: "default",
  get name() {
    return wt("builtin.brandKit.defaultName");
  },
  isDefault: true,
  updatedAt: 0,
  colors: [],
  fonts: [],
  logos: [],
};

export function newLibId(prefix = "id"): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function normalizeHex(value: string): string | null {
  const raw = value.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(raw)) {
    return `#${raw
      .split("")
      .map((ch) => ch + ch)
      .join("")
      .toUpperCase()}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(raw)) return `#${raw.toUpperCase()}`;
  return null;
}

let libPromise: Promise<IDBDatabase> | null = null;

function openLibraryDb(): Promise<IDBDatabase> {
  if (libPromise) return libPromise;
  libPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(LIB_DB, LIB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const store of [STORE_TEMPLATES, STORE_BRANDS, STORE_RESOURCES]) {
        if (!db.objectStoreNames.contains(store)) {
          db.createObjectStore(store, { keyPath: "id" });
        }
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      libPromise = null;
      reject(request.error);
    };
  });
  return libPromise;
}

async function withStore<T>(
  storeName: string,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openLibraryDb();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const request = run(tx.objectStore(storeName));
    let result: T;
    request.onsuccess = () => {
      result = request.result as T;
    };
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function libGetAll<T>(storeName: string): Promise<T[]> {
  try {
    if (typeof indexedDB === "undefined") return [];
    return await withStore<T[]>(storeName, "readonly", (store) => store.getAll());
  } catch {
    return [];
  }
}

async function libGet<T>(storeName: string, key: string): Promise<T | null> {
  try {
    if (typeof indexedDB === "undefined") return null;
    const value = await withStore<T | undefined>(storeName, "readonly", (store) => store.get(key));
    return value ?? null;
  } catch {
    return null;
  }
}

async function libPut<T>(storeName: string, record: T): Promise<void> {
  await withStore<IDBValidKey>(storeName, "readwrite", (store) => store.put(record));
}

async function libDelete(storeName: string, key: string): Promise<void> {
  await withStore<undefined>(storeName, "readwrite", (store) => store.delete(key));
}

/* ------------------------------------------------------------- templates */

export async function listUserTemplates(): Promise<TemplateDef[]> {
  const rows = await libGetAll<TemplateDef>(STORE_TEMPLATES);
  return rows
    .filter((row) => row && row.format === "image-tools-template")
    .map((row) => ({ ...row, source: "user" as const }))
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
}

export async function saveUserTemplate(template: TemplateDef): Promise<void> {
  await libPut(STORE_TEMPLATES, { ...template, source: "user" });
}

export async function deleteUserTemplate(id: string): Promise<void> {
  await libDelete(STORE_TEMPLATES, id);
}

/* -------------------------------------------------------------- brand kit */

export async function loadBrandKit(): Promise<BrandKit> {
  const stored = await libGet<BrandKit>(STORE_BRANDS, DEFAULT_BRAND_KIT.id);
  const base = stored ?? { ...DEFAULT_BRAND_KIT, colors: [], fonts: [], logos: [] };
  return {
    ...base,
    colors: Array.isArray(base.colors) ? base.colors : [],
    fonts: Array.isArray(base.fonts) ? base.fonts : [],
    logos: Array.isArray(base.logos) ? base.logos : [],
  };
}

export async function saveBrandKit(kit: BrandKit): Promise<void> {
  const next: BrandKit = {
    ...kit,
    id: kit.id || DEFAULT_BRAND_KIT.id,
    name: kit.name || DEFAULT_BRAND_KIT.name,
    isDefault: true,
    updatedAt: Date.now(),
  };
  await libPut(STORE_BRANDS, next);
}

/* -------------------------------------------------------------- resources */

export async function listUserResources(): Promise<ResourceRecord[]> {
  const rows = await libGetAll<ResourceRecord>(STORE_RESOURCES);
  return rows.map((row) => ({ ...row, builtin: false }));
}

export async function saveUserResource(resource: ResourceRecord): Promise<void> {
  await libPut(STORE_RESOURCES, { ...resource, builtin: false });
}

export async function deleteUserResource(id: string): Promise<void> {
  await libDelete(STORE_RESOURCES, id);
}

/** Toàn bộ record trong thư viện (dùng cho GC blob roots). */
export async function allLibraryRecordsJson(): Promise<string[]> {
  if (typeof indexedDB === "undefined") return [];
  const out: string[] = [];
  for (const store of [STORE_TEMPLATES, STORE_BRANDS, STORE_RESOURCES]) {
    const rows = await libGetAll<unknown>(store);
    for (const row of rows) {
      try {
        out.push(JSON.stringify(row));
      } catch {
        /* bỏ qua record lỗi */
      }
    }
  }
  return out;
}
