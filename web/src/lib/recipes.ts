/**
 * Kho lưu trữ Batch Recipe (IndexedDB riêng `image-tools-recipes` v1)
 * + 5 recipe mẫu built-in cho xử lý hàng loạt Client 0đ và Server Cloudflare.
 */

import { wt } from "../i18n/locale";

export type RecipeStep =
  | { id: string; kind: "resize"; maxWidth: number; maxHeight: number }
  | {
      id: string;
      kind: "crop-aspect";
      ratio: "1:1" | "4:5" | "16:9" | "9:16" | "4:3" | "3:4";
    }
  | { id: string; kind: "straighten"; angle: number; autoCrop: boolean }
  | {
      id: string;
      kind: "adjust";
      preset: "auto" | "clear" | "warm" | "cool" | "mono" | "doc";
    }
  | {
      id: string;
      kind: "pad-frame";
      ratio: "1:1" | "4:5" | "9:16" | "original";
      padding: number;
      color: string;
    }
  | {
      id: string;
      kind: "watermark-text";
      text: string;
      position: "bottom-right" | "bottom-left" | "top-right" | "center";
      color: string;
      opacity: number;
    }
  | {
      id: string;
      kind: "watermark-qr";
      text: string;
      sizeRatio: number;
      position: "bottom-right" | "bottom-left" | "top-right";
    }
  | { id: string; kind: "target-kb"; targetKb: number; format: "jpeg" | "webp" }
  | { id: string; kind: "convert"; format: "jpeg" | "png" | "webp"; quality: number }
  | { id: string; kind: "remove-bg"; background?: string }
  | { id: string; kind: "upscale" };

export interface BatchRecipe {
  id: string;
  name: string;
  description: string;
  builtin?: boolean;
  updatedAt: number;
  steps: RecipeStep[];
}

export const STEP_LABELS: Record<RecipeStep["kind"], string> = {
  get resize() {
    return wt("builtin.recipes.steps.resize");
  },
  get "crop-aspect"() {
    return wt("builtin.recipes.steps.crop-aspect");
  },
  get straighten() {
    return wt("builtin.recipes.steps.straighten");
  },
  get adjust() {
    return wt("builtin.recipes.steps.adjust");
  },
  get "pad-frame"() {
    return wt("builtin.recipes.steps.pad-frame");
  },
  get "watermark-text"() {
    return wt("builtin.recipes.steps.watermark-text");
  },
  get "watermark-qr"() {
    return wt("builtin.recipes.steps.watermark-qr");
  },
  get "target-kb"() {
    return wt("builtin.recipes.steps.target-kb");
  },
  get convert() {
    return wt("builtin.recipes.steps.convert");
  },
  get "remove-bg"() {
    return wt("builtin.recipes.steps.remove-bg");
  },
  get upscale() {
    return wt("builtin.recipes.steps.upscale");
  },
};

export function isServerStep(step: RecipeStep): boolean {
  return step.kind === "remove-bg" || step.kind === "upscale";
}

export function serverStepsCount(recipe: BatchRecipe): number {
  return recipe.steps.filter(isServerStep).length;
}

export function defaultStep(kind: RecipeStep["kind"]): RecipeStep {
  const id =
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `st-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  switch (kind) {
    case "resize":
      return { id, kind, maxWidth: 1600, maxHeight: 1600 };
    case "crop-aspect":
      return { id, kind, ratio: "1:1" };
    case "straighten":
      return { id, kind, angle: 0, autoCrop: true };
    case "adjust":
      return { id, kind, preset: "auto" };
    case "pad-frame":
      return { id, kind, ratio: "1:1", padding: 40, color: "#ffffff" };
    case "watermark-text":
      return {
        id,
        kind,
        text: "© Image Tools",
        position: "bottom-right",
        color: "#ffffff",
        opacity: 0.8,
      };
    case "watermark-qr":
      return {
        id,
        kind,
        text: "https://image-tools.sonpt.dev",
        sizeRatio: 0.16,
        position: "bottom-right",
      };
    case "target-kb":
      return { id, kind, targetKb: 300, format: "webp" };
    case "convert":
      return { id, kind, format: "jpeg", quality: 90 };
    case "remove-bg":
      return { id, kind, background: "#ffffff" };
    case "upscale":
      return { id, kind };
  }
}

export const BUILTIN_RECIPES: BatchRecipe[] = [
  {
    id: "builtin:web-light",
    get name() {
      return wt("builtin.recipes.items.web-light.name");
    },
    get description() {
      return wt("builtin.recipes.items.web-light.description");
    },
    builtin: true,
    updatedAt: 0,
    steps: [
      { id: "w1", kind: "resize", maxWidth: 1600, maxHeight: 1600 },
      { id: "w2", kind: "adjust", preset: "auto" },
      { id: "w3", kind: "target-kb", targetKb: 280, format: "webp" },
    ],
  },
  {
    id: "builtin:shopee",
    get name() {
      return wt("builtin.recipes.items.shopee.name");
    },
    get description() {
      return wt("builtin.recipes.items.shopee.description");
    },
    builtin: true,
    updatedAt: 0,
    steps: [
      { id: "s1", kind: "remove-bg", background: "#ffffff" },
      { id: "s2", kind: "pad-frame", ratio: "1:1", padding: 40, color: "#ffffff" },
      { id: "s3", kind: "resize", maxWidth: 1000, maxHeight: 1000 },
      { id: "s4", kind: "target-kb", targetKb: 450, format: "jpeg" },
    ],
  },
  {
    id: "builtin:story",
    get name() {
      return wt("builtin.recipes.items.story.name");
    },
    get description() {
      return wt("builtin.recipes.items.story.description");
    },
    builtin: true,
    updatedAt: 0,
    steps: [
      { id: "r1", kind: "crop-aspect", ratio: "9:16" },
      { id: "r2", kind: "resize", maxWidth: 1080, maxHeight: 1920 },
      { id: "r3", kind: "adjust", preset: "clear" },
      { id: "r4", kind: "convert", format: "jpeg", quality: 90 },
    ],
  },
  {
    id: "builtin:watermark",
    get name() {
      return wt("builtin.recipes.items.watermark.name");
    },
    get description() {
      return wt("builtin.recipes.items.watermark.description");
    },
    builtin: true,
    updatedAt: 0,
    steps: [
      { id: "m1", kind: "resize", maxWidth: 1920, maxHeight: 1920 },
      {
        id: "m2",
        kind: "watermark-text",
        text: "© Image Tools",
        position: "bottom-right",
        color: "#ffffff",
        opacity: 0.8,
      },
      { id: "m3", kind: "convert", format: "jpeg", quality: 92 },
    ],
  },
  {
    id: "builtin:doc-scan",
    get name() {
      return wt("builtin.recipes.items.doc-scan.name");
    },
    get description() {
      return wt("builtin.recipes.items.doc-scan.description");
    },
    builtin: true,
    updatedAt: 0,
    steps: [
      { id: "d1", kind: "adjust", preset: "doc" },
      { id: "d2", kind: "convert", format: "png", quality: 95 },
    ],
  },
];

/* ----------------------------------------------------- IndexedDB storage */

const RECIPE_DB = "image-tools-recipes";
const RECIPE_STORE = "recipes";
const RECIPE_VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(RECIPE_DB, RECIPE_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(RECIPE_STORE)) {
          db.createObjectStore(RECIPE_STORE, { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        reject(req.error);
      };
    });
  }
  return dbPromise;
}

export async function listCustomRecipes(): Promise<BatchRecipe[]> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(RECIPE_STORE, "readonly");
      const req = tx.objectStore(RECIPE_STORE).getAll();
      req.onsuccess = () =>
        resolve(
          ((req.result as BatchRecipe[]) ?? []).sort(
            (a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0),
          ),
        );
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function listAllRecipes(): Promise<BatchRecipe[]> {
  const custom = await listCustomRecipes();
  return [...custom, ...BUILTIN_RECIPES];
}

export async function saveCustomRecipe(recipe: BatchRecipe): Promise<void> {
  const db = await openDb();
  const clean: BatchRecipe = {
    ...recipe,
    builtin: false,
    updatedAt: Date.now(),
  };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(RECIPE_STORE, "readwrite");
    tx.objectStore(RECIPE_STORE).put(clean);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteCustomRecipe(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(RECIPE_STORE, "readwrite");
    tx.objectStore(RECIPE_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
