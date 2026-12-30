/** Xuất/nhập `.itdesign` (ZIP: design.json + assets/<hash>.<ext>) — thuần client. */

import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import {
  externalizeLayersJson,
  hydrateLayersJson,
  loadBlob,
  storeBlob,
} from "./blob-store";
import {
  isBackground,
  parseGroups,
  parseLayers,
  serializeLayers,
  type Layer,
} from "./layers";
import type { DocPage, DesignPageSeed, PageBackground } from "./pages";
import type { TemplateDef, TemplatePage } from "./templates";
import { wt } from "../i18n/locale";

export const DESIGN_FORMAT = "image-tools-design";
export const DESIGN_VERSION = 1;
const MAX_ZIP_BYTES = 100 * 1024 * 1024;
const MAX_UNZIPPED_BYTES = 200 * 1024 * 1024;
const MAX_ASSETS = 1000;
const MAX_PAGES = 100;

function extForMime(mime: string): string {
  const map: Record<string, string> = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/jpg": "jpg",
    "image/webp": "webp",
    "image/gif": "gif",
    "image/svg+xml": "svg",
    "font/ttf": "ttf",
    "font/otf": "otf",
    "font/woff2": "woff2",
    "application/octet-stream": "bin",
  };
  return map[mime.split(";")[0]!.trim().toLowerCase()] ?? "bin";
}

function mimeForExt(ext: string): string {
  const e = ext.toLowerCase();
  if (e === "png") return "image/png";
  if (e === "jpg" || e === "jpeg") return "image/jpeg";
  if (e === "webp") return "image/webp";
  if (e === "gif") return "image/gif";
  if (e === "svg") return "image/svg+xml";
  return "application/octet-stream";
}

interface DesignAssetMeta {
  path: string;
  mime: string;
  size: number;
}

interface StoredPageExport {
  id: string;
  name: string;
  width: number;
  height: number;
  background: { kind: PageBackground["kind"]; color?: string; hash?: string; type?: string };
  layersJson: string;
  groupsJson: string;
  activeLayerId: string | null;
  guides: unknown[];
  grid: { visible: boolean; size: number };
}

interface DesignFileJson {
  format: typeof DESIGN_FORMAT;
  version: number;
  kind: "design" | "template";
  name: string;
  exportedAt: string;
  appVersion: string;
  document?: {
    activePageId: string | null;
    title?: string;
    pages: StoredPageExport[];
  };
  template?: TemplateDef;
  assets: Record<string, DesignAssetMeta>;
}

export interface ImportedDesignFile {
  kind: "design" | "template";
  name: string;
  pages?: DesignPageSeed[];
  activePageId?: string;
  template?: TemplateDef;
  missingAssets: number;
}

async function collectTemplateRefs(template: TemplateDef): Promise<Set<string>> {
  const refs = new Set<string>();
  const re = /blob-ref:\/\/([a-z0-9-]+)/gi;
  const collect = (text: string) => {
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) if (m[1]) refs.add(m[1]);
  };
  for (const page of template.pages) {
    collect(page.layersJson);
    if (page.background.kind === "image") collect(page.background.ref);
  }
  if (template.thumbnail?.startsWith("blob-ref://")) {
    collect(template.thumbnail);
  }
  return refs;
}

async function buildDesignZip(options: {
  kind: "design" | "template";
  name: string;
  pages?: DocPage[];
  template?: TemplateDef;
  activePageId?: string;
}): Promise<Uint8Array> {
  const assets: Record<string, DesignAssetMeta> = {};
  const assetBytes: Record<string, Uint8Array> = {};
  const addAsset = async (hash: string): Promise<void> => {
    if (assets[hash]) return;
    const blob = await loadBlob(hash);
    if (!blob) throw new Error(wt("builtin.designFile.missingAsset", { hash: hash.slice(0, 8) }));
    const mime = blob.type || "application/octet-stream";
    const path = `assets/${hash}.${extForMime(mime)}`;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    assets[hash] = { path, mime, size: bytes.length };
    assetBytes[path] = bytes;
  };

  const payload: DesignFileJson = {
    format: DESIGN_FORMAT,
    version: DESIGN_VERSION,
    kind: options.kind,
    name: options.name,
    exportedAt: new Date().toISOString(),
    appVersion: "2.5.0",
    assets,
  };

  if (options.kind === "design") {
    const pages = options.pages ?? [];
    if (pages.length === 0) throw new Error(wt("builtin.designFile.noPagesToExport"));
    if (pages.length > MAX_PAGES) throw new Error(wt("builtin.designFile.tooManyPagesExport"));
    const exportedPages: StoredPageExport[] = [];
    for (const page of pages) {
      const bgLayer = page.layers.find(isBackground);
      const bgFile = bgLayer?.file ?? page.background.file;
      let bgStored: { hash: string; size: number; type: string } | null = null;
      if (bgFile) {
        bgStored = await storeBlob(bgFile);
        await addAsset(bgStored.hash);
      }
      const ext = await externalizeLayersJson(serializeLayers(page.layers));
      for (const hash of ext.refs.keys()) await addAsset(hash);
      exportedPages.push({
        id: page.id,
        name: page.name,
        width: page.width,
        height: page.height,
        background: {
          kind: page.background.kind,
          color: page.background.color,
          hash: bgStored?.hash,
          type: bgStored?.type ?? bgFile?.type,
        },
        layersJson: ext.json,
        groupsJson: JSON.stringify(page.groups),
        activeLayerId: page.activeLayerId,
        guides: page.guides ?? [],
        grid: page.grid ?? { visible: false, size: 24 },
      });
    }
    const activePageId =
      options.activePageId && pages.some((page) => page.id === options.activePageId)
        ? options.activePageId
        : pages[0]!.id;
    payload.document = {
      activePageId,
      title: options.name,
      pages: exportedPages,
    };
  } else if (options.kind === "template") {
    const template = options.template;
    if (!template) throw new Error(wt("builtin.designFile.missingTemplate"));
    for (const hash of await collectTemplateRefs(template)) await addAsset(hash);
    payload.template = {
      ...template,
      pages: template.pages.map((page) => ({ ...page })),
    };
  }

  const files: Record<string, Uint8Array> = {
    "design.json": strToU8(JSON.stringify(payload, null, 2)),
    ...assetBytes,
  };
  const zipped = zipSync(files, { level: 6 });
  return zipped;
}

export async function buildDesignFile(options: {
  kind: "design" | "template";
  name: string;
  pages?: DocPage[];
  template?: TemplateDef;
  activePageId?: string;
}): Promise<Uint8Array> {
  const bytes = await buildDesignZip(options);
  if (bytes.byteLength > MAX_ZIP_BYTES) {
    throw new Error(wt("builtin.designFile.fileTooLargeExport"));
  }
  return bytes;
}

function safeFileName(name: string): string {
  return (
    name
      .normalize("NFC")
      .replace(/[\\/:*?"<>|]+/g, "-")
      .replace(/\s+/g, "-")
      .slice(0, 60) || "design"
  );
}

export function designFileName(name: string): string {
  return `${safeFileName(name)}.itdesign`;
}

function validateZipPaths(files: Record<string, Uint8Array>): void {
  let total = 0;
  for (const [path, bytes] of Object.entries(files)) {
    if (path.startsWith("/") || path.startsWith("\\") || path.includes("..") || /^[a-zA-Z]:/.test(path)) {
      throw new Error(wt("builtin.designFile.invalidPath"));
    }
    total += bytes.byteLength;
    if (total > MAX_UNZIPPED_BYTES) {
      throw new Error(wt("builtin.designFile.unzipTooLarge"));
    }
  }
}

export async function parseDesignFile(bytes: Uint8Array): Promise<ImportedDesignFile> {
  if (bytes.byteLength > MAX_ZIP_BYTES) throw new Error(wt("builtin.designFile.fileTooLarge"));
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new Error(wt("builtin.designFile.corruptFile"));
  }
  validateZipPaths(files);
  const manifestBytes = files["design.json"];
  if (!manifestBytes) throw new Error(wt("builtin.designFile.missingManifest"));
  let manifest: DesignFileJson;
  try {
    manifest = JSON.parse(strFromU8(manifestBytes)) as DesignFileJson;
  } catch {
    throw new Error(wt("builtin.designFile.invalidManifest"));
  }
  if (manifest?.format !== DESIGN_FORMAT) {
    throw new Error(wt("builtin.designFile.notImageTools"));
  }
  if (manifest.version !== DESIGN_VERSION) {
    throw new Error(wt("builtin.designFile.unsupportedVersion", { version: String(manifest.version) }));
  }
  const assets = manifest.assets && typeof manifest.assets === "object" ? manifest.assets : {};
  const assetKeys = Object.keys(assets);
  if (assetKeys.length > MAX_ASSETS) throw new Error(wt("builtin.designFile.tooManyAssets"));

  let missingAssets = 0;
  for (const [declaredHash, meta] of Object.entries(assets)) {
    const path = meta?.path;
    if (!path || typeof path !== "string" || !path.startsWith("assets/")) {
      throw new Error(wt("builtin.designFile.invalidAssetDecl"));
    }
    const data = files[path];
    if (!data) {
      missingAssets++;
      continue;
    }
    const mime = typeof meta.mime === "string" ? meta.mime : mimeForExt(path.split(".").pop() ?? "");
    const blob = new Blob([data.slice().buffer], { type: mime });
    const stored = await storeBlob(blob);
    if (stored.hash !== declaredHash) {
      throw new Error(wt("builtin.designFile.hashMismatch"));
    }
  }

  if (manifest.kind === "design") {
    const doc = manifest.document;
    if (!doc || !Array.isArray(doc.pages) || doc.pages.length === 0) {
      throw new Error(wt("builtin.designFile.noPagesInDesign"));
    }
    if (doc.pages.length > MAX_PAGES) throw new Error(wt("builtin.designFile.tooManyPages"));
    const pages: DesignPageSeed[] = [];
    for (let index = 0; index < doc.pages.length; index++) {
      const raw = doc.pages[index]!;
      const hash = raw.background?.hash;
      const bgBlob = hash ? await loadBlob(hash) : null;
      if (!bgBlob) {
        missingAssets++;
        continue;
      }
      const file = new File([bgBlob], `${manifest.name || "design"}-p${index + 1}.png`, {
        type: raw.background?.type || bgBlob.type || "image/png",
      });
      const hydrated = await hydrateLayersJson(raw.layersJson);
      let overlays: Layer[] = [];
      try {
        overlays = parseLayers(hydrated);
      } catch {
        overlays = [];
      }
      pages.push({
        id: raw.id || undefined,
        name: raw.name || wt("builtin.files.pageName", { n: index + 1 }),
        width: Math.round(Number(raw.width) || 1080),
        height: Math.round(Number(raw.height) || 1080),
        file,
        background: {
          kind: raw.background?.kind ?? "image",
          color: raw.background?.color,
        },
        layers: overlays,
        groups: parseGroups(raw.groupsJson),
        activeLayerId: raw.activeLayerId ?? null,
        guides: Array.isArray(raw.guides) ? (raw.guides as DesignPageSeed["guides"]) : [],
        grid:
          raw.grid && typeof raw.grid === "object"
            ? { visible: Boolean(raw.grid.visible), size: Number(raw.grid.size) || 24 }
            : { visible: false, size: 24 },
      });
    }
    if (pages.length === 0) throw new Error(wt("builtin.designFile.noReadablePages"));
    return {
      kind: "design",
      name: manifest.name || wt("builtin.designFile.importedDesignName"),
      pages,
      activePageId: doc.activePageId ?? undefined,
      missingAssets,
    };
  }

  if (manifest.kind === "template") {
    const template = manifest.template;
    if (!template || !Array.isArray(template.pages) || template.pages.length === 0) {
      throw new Error(wt("builtin.designFile.invalidTemplate"));
    }
    if (template.pages.length > MAX_PAGES) throw new Error(wt("builtin.designFile.templateTooManyPages"));
    const safeTemplate: TemplateDef = {
      ...template,
      format: "image-tools-template",
      version: 1,
      pages: template.pages.map((page: TemplatePage) => ({
        ...page,
        width: Math.round(Number(page.width) || 1080),
        height: Math.round(Number(page.height) || 1080),
        layersJson: typeof page.layersJson === "string" ? page.layersJson : "[]",
      })),
      source: "user",
      thumbnail: undefined,
    };
    return {
      kind: "template",
      name: manifest.name || template.name || wt("builtin.designFile.importedTemplateName"),
      template: safeTemplate,
      missingAssets,
    };
  }

  throw new Error(wt("builtin.designFile.unsupportedKind"));
}
