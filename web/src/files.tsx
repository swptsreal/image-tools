import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  allFiles,
  deleteFile,
  putFile,
  type StoredFile,
  type StoredSnapshot,
} from "./lib/idb";
import {
  externalizeLayersJson,
  gcBlobs,
  hydrateLayersJson,
  loadBlob,
  storeBlob,
} from "./lib/blob-store";
import {
  isBackground,
  parseBackgroundHidden,
  parseBackgroundMask,
  parseBackgroundRemoved,
  parseGroups,
  parseLayers,
  serializeLayers,
  transformLayers,
  type BackgroundLayer,
  type Layer,
  type LayerGroup,
  type LayerTransform,
  type OverlayLayer,
} from "./lib/layers";
import {
  cloneLayersWithNewIds,
  clonePage,
  newPageId,
  pageSignature,
  type DesignPageSeed,
  type DesignSeed,
  type DocPage,
  type PageBackground,
} from "./lib/pages";
import { fileToDataUrl } from "./lib/data-url";
import { loadImage } from "./lib/image-cache";
import { wt } from "./i18n/locale";

export interface DocSnapshot {
  id: string;
  label: string;
  at: number;
  file: File;
  layers: Layer[];
  groups: LayerGroup[];
  activeLayerId: string | null;
  /** v2.5: toàn bộ trang trong snapshot. */
  pages?: DocPage[];
  activePageId?: string;
}

export interface PendingFile {
  key: string;
  file: File;
  url: string;
  /** Ảnh gốc lúc thêm vào, không bao giờ đổi. */
  original: File;
  /** URL riêng cho ảnh gốc, dùng cho so sánh trước/sau. */
  originalUrl: string;
  /** Các snapshot document, dùng cho undo/redo toàn cục. */
  history: DocSnapshot[];
  cursor: number;
  /** Layer dưới → trên; phần tử đầu là Background (mirror trang active). */
  layers: Layer[];
  groups: LayerGroup[];
  activeLayerId: string | null;
  /** v2.5: các trang của thiết kế (luôn có ít nhất 1 trang). */
  pages: DocPage[];
  activePageId: string;
  title?: string;
  docVersion?: number;
  /** true nếu document được tạo từ công cụ Thiết kế (mẫu/thiết kế trống/CSV/.itdesign). */
  isDesign?: boolean;
}

export interface PageAddOptions {
  duplicateOf?: string;
  name?: string;
  background?: PageBackground;
  at?: number;
}

export interface FilesContextValue {
  pending: PendingFile[];
  activeKey: string | null;
  active: PendingFile | null;
  setActiveKey: (key: string | null) => void;
  addFiles: (input: FileList | File[] | null) => void;
  removePending: (key: string) => void;
  replacePending: (
    key: string,
    file: File,
    hideOverlays?: boolean,
    label?: string,
    transform?: LayerTransform,
  ) => void;
  undoPending: (key: string) => void;
  redoPending: (key: string) => void;
  jumpTo: (key: string, index: number) => void;
  truncateHistory: (key: string, index: number) => void;
  duplicateAt: (key: string, index: number) => void;
  clearPending: () => void;
  setLayers: (key: string, overlays: OverlayLayer[]) => void;
  setGroups: (key: string, groups: LayerGroup[]) => void;
  setActiveLayerId: (key: string, id: string | null) => void;
  /** Gom nhiều mutation của agent thành 1 snapshot history. */
  beginBatch: (key: string, label: string) => void;
  endBatch: (key: string, label?: string) => void;
  setMask: (key: string, maskUrl: string | undefined, label?: string) => void;
  setBackgroundHidden: (key: string, hidden: boolean) => void;
  removeBackground: (key: string) => void;
  /** Ghi ảnh kết quả vào một layer ảnh (không đụng Background). */
  replaceLayer: (
    key: string,
    layerId: string,
    file: File,
    label?: string,
  ) => Promise<void>;
  flush: (key: string) => Promise<void>;
  detachPending: () => PendingFile[];
  restorePending: (items: PendingFile[]) => void;
  release: (url: string) => void;
  /* ------------------------------------------------------ v2.5 pages API */
  addDesignDocument: (seed: DesignSeed) => string;
  addPage: (key: string, options?: PageAddOptions) => string | null;
  deletePage: (key: string, pageId: string) => void;
  setActivePage: (key: string, pageId: string) => void;
  renamePage: (key: string, pageId: string, name: string) => void;
  reorderPage: (key: string, from: string | number, toIndex: number) => void;
  replacePages: (
    key: string,
    pages: DocPage[],
    activePageId: string,
    label: string,
    extra?: { title?: string; activeLayerId?: string | null },
  ) => void;
  syncPageDimensions: (key: string, pageId: string, width: number, height: number) => void;
}

const Ctx = createContext<FilesContextValue | null>(null);

function backgroundLayer(
  file: File,
  url: string,
  id: string = crypto.randomUUID(),
  maskUrl?: string,
  hidden = false,
  removed = false,
): BackgroundLayer {
  return {
    id,
    type: "raster",
    name: "Background",
    file,
    url,
    hidden: removed ? true : hidden,
    locked: true,
    groupId: null,
    isBackground: true,
    maskUrl,
    ...(removed ? { removed: true } : {}),
  };
}

function trackUrl(owned: Set<string>, url: string): string {
  owned.add(url);
  return url;
}

function snapshotOf(
  file: File,
  layers: Layer[],
  groups: LayerGroup[],
  activeLayerId: string | null,
  label: string,
  pages?: DocPage[],
  activePageId?: string,
  at = Date.now(),
): DocSnapshot {
  const clonedPages = pages?.map((page) => clonePage(page));
  const active = clonedPages?.find((page) => page.id === activePageId) ?? clonedPages?.[0];
  return {
    id: crypto.randomUUID(),
    label,
    at,
    file: active
      ? (active.layers.find(isBackground)?.file ?? active.background.file ?? file)
      : file,
    layers: active ? active.layers : layers.map((layer) => ({ ...layer })),
    groups: active ? active.groups : groups.map((group) => ({ ...group })),
    activeLayerId: active ? active.activeLayerId : activeLayerId,
    pages: clonedPages,
    activePageId: active?.id ?? activePageId,
  };
}

function commitSnapshot(
  item: PendingFile,
  next: {
    file: File;
    layers: Layer[];
    groups: LayerGroup[];
    activeLayerId: string | null;
    pages: DocPage[];
    activePageId: string;
  },
  label: string,
  coalesceMs = 0,
): { history: DocSnapshot[]; cursor: number } {
  let history = item.history.slice(0, item.cursor + 1);
  const snapshot = snapshotOf(
    next.file,
    next.layers,
    next.groups,
    next.activeLayerId,
    label,
    next.pages,
    next.activePageId,
  );
  const last = history[history.length - 1];
  if (coalesceMs > 0 && last && Date.now() - last.at < coalesceMs) {
    history[history.length - 1] = snapshot;
  } else {
    history.push(snapshot);
  }
  while (history.length > 10) history.shift();
  return { history, cursor: history.length - 1 };
}

function signature(file: File): string {
  return `${file.name}|${file.size}|${file.lastModified}`;
}

const HISTORY_BYTES = 100 * 1024 * 1024;

function uniqueBytes(items: { refs: Map<string, number> }[]): number {
  const seen = new Map<string, number>();
  for (const item of items) {
    for (const [hash, size] of item.refs) {
      if (!seen.has(hash)) seen.set(hash, size);
    }
  }
  let total = 0;
  for (const size of seen.values()) total += size;
  return total;
}

interface StoredPage {
  id: string;
  name: string;
  width: number;
  height: number;
  background: { kind: PageBackground["kind"]; color?: string; hash?: string; type?: string };
  layersJson: string;
  groupsJson: string;
  activeLayerId: string | null;
  guides: DocPage["guides"];
  grid: DocPage["grid"];
}

async function packPages(
  pages: DocPage[],
): Promise<{ json: string; refs: Map<string, number> }> {
  const refs = new Map<string, number>();
  const out: StoredPage[] = [];
  for (const page of pages) {
    const bgLayer = page.layers.find(isBackground);
    const bgFile = bgLayer?.file ?? page.background.file;
    const bgStored = bgFile ? await storeBlob(bgFile) : null;
    if (bgStored) refs.set(bgStored.hash, bgStored.size);
    const ext = await externalizeLayersJson(serializeLayers(page.layers));
    for (const [hash, size] of ext.refs) refs.set(hash, size);
    out.push({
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
  return { json: JSON.stringify(out), refs };
}

function serializeHistoryPages(entry: StoredSnapshot): string | undefined {
  return entry.pagesJson;
}

async function buildStoredFile(item: PendingFile): Promise<StoredFile> {
  const [mainStored, origStored, extLayers] = await Promise.all([
    storeBlob(item.file),
    storeBlob(item.original),
    externalizeLayersJson(serializeLayers(item.layers)),
  ]);
  const usePages = Boolean(item.docVersion === 2 || item.pages.length > 1);
  let pagesJson: string | undefined;
  if (usePages) {
    pagesJson = (await packPages(item.pages)).json;
  }

  const packedEntries = await Promise.all(
    item.history.map(async (snapshot) => {
      const [snapStored, snapLayers] = await Promise.all([
        storeBlob(snapshot.file),
        externalizeLayersJson(serializeLayers(snapshot.layers)),
      ]);
      const refs = new Map<string, number>(snapLayers.refs);
      refs.set(snapStored.hash, snapStored.size);
      let snapPagesJson: string | undefined;
      if (snapshot.pages && (item.docVersion === 2 || snapshot.pages.length > 1)) {
        const packed = await packPages(snapshot.pages);
        snapPagesJson = packed.json;
        for (const [hash, size] of packed.refs) refs.set(hash, size);
      }
      const entry: StoredSnapshot = {
        label: snapshot.label,
        at: snapshot.at,
        fileHash: snapStored.hash,
        fileType: snapStored.type,
        layersJson: snapLayers.json,
        groupsJson: JSON.stringify(snapshot.groups),
        activeLayerId: snapshot.activeLayerId,
        pagesJson: snapPagesJson,
        activePageId: snapshot.activePageId,
      };
      return { entry, refs };
    }),
  );

  let cursor = item.cursor;
  let drop = 0;
  while (drop < cursor && uniqueBytes(packedEntries.slice(drop)) > HISTORY_BYTES) {
    drop++;
  }
  const kept = drop > 0 ? packedEntries.slice(drop) : packedEntries;
  if (drop > 0) cursor -= drop;

  return {
    key: item.key,
    name: item.file.name,
    type: item.file.type,
    lastModified: item.file.lastModified,
    size: item.file.size,
    blobHash: mainStored.hash,
    originalHash: origStored.hash,
    originalType: origStored.type,
    updatedAt: Date.now(),
    layersJson: extLayers.json,
    groupsJson: JSON.stringify(item.groups),
    activeLayerId: item.activeLayerId,
    history: kept.map((row) => row.entry),
    historyCursor: cursor,
    pagesJson,
    activePageId: item.activePageId,
    docVersion: item.docVersion,
    title: item.title,
    isDesign: Boolean(item.isDesign),
  };
}

function docSig(item: PendingFile): string {
  const layersJson = serializeLayers(item.layers);
  const groupsJson = JSON.stringify(item.groups);
  const lastAt = item.history[item.history.length - 1]?.at ?? 0;
  const pagesSig = (item.pages ?? []).map((page) => pageSignature(page)).join("~");
  return `${item.file.lastModified}|${item.file.size}|${layersJson}|${groupsJson}|${item.activeLayerId ?? ""}|${item.history.length}|${item.cursor}|${lastAt}|${item.activePageId}|${item.docVersion ?? 1}|${item.title ?? ""}|${pagesSig}`;
}

function mirrorItem(
  item: PendingFile,
  pages: DocPage[],
  activePageId: string,
  extra: Partial<PendingFile> = {},
): PendingFile {
  const safePages = pages.length > 0 ? pages : item.pages;
  const page = safePages.find((entry) => entry.id === activePageId) ?? safePages[0]!;
  const bg =
    page.layers.find(isBackground) ??
    backgroundLayer(
      page.background.file ?? item.file,
      page.background.url ?? item.url,
    );
  return {
    ...item,
    ...extra,
    pages: safePages,
    activePageId: page.id,
    file: bg.file,
    url: bg.url,
    layers: page.layers,
    groups: page.groups,
    activeLayerId: page.activeLayerId,
  };
}

function legacySnapshotPage(snapshot: DocSnapshot): DocPage {
  const bg = snapshot.layers.find(isBackground);
  const file = bg?.file ?? snapshot.file;
  const id = newPageId();
  const bgLayer = backgroundLayer(file, bg?.url ?? "", undefined, bg?.maskUrl);
  const overlays = snapshot.layers.filter((layer) => !isBackground(layer));
  return {
    id,
    name: wt("builtin.files.pageName", { n: 1 }),
    width: 0,
    height: 0,
    background: { kind: "image", file, url: bgLayer.url },
    layers: [bgLayer, ...overlays],
    groups: snapshot.groups,
    activeLayerId: snapshot.activeLayerId,
    guides: [],
    grid: { visible: false, size: 24 },
  };
}

function restoreUrlForPage(page: DocPage, owned: Set<string>): DocPage {
  const bg = page.layers.find(isBackground);
  const file = bg?.file ?? page.background.file;
  if (!file) return clonePage(page);
  const url = trackUrl(owned, URL.createObjectURL(file));
  const id = bg?.id ?? crypto.randomUUID();
  const maskUrl = bg && isBackground(bg) ? bg.maskUrl : undefined;
  const nextBg = backgroundLayer(file, url, id, maskUrl);
  const overlays = page.layers.filter((layer) => !isBackground(layer));
  return {
    ...clonePage(page),
    background: { ...page.background, file, url },
    layers: [nextBg, ...overlays],
  };
}

async function measureImageUrl(url: string): Promise<{ w: number; h: number }> {
  try {
    const image = await loadImage(url);
    return { w: image.naturalWidth || 0, h: image.naturalHeight || 0 };
  } catch {
    return { w: 0, h: 0 };
  }
}

interface HydratedPageSet {
  pages: DocPage[];
  activePageId: string;
}

async function hydrateStoredPages(
  pagesJson: string,
  fallbackName: string,
  fallbackType: string,
  owned: Set<string>,
): Promise<HydratedPageSet | null> {
  let rawPages: StoredPage[];
  try {
    rawPages = JSON.parse(pagesJson) as StoredPage[];
  } catch {
    return null;
  }
  if (!Array.isArray(rawPages) || rawPages.length === 0) return null;
  const pages: DocPage[] = [];
  for (let index = 0; index < rawPages.length; index++) {
    const raw = rawPages[index]!;
    if (!raw || typeof raw !== "object") continue;
    const bgBlob = raw.background?.hash ? await loadBlob(raw.background.hash) : null;
    if (!bgBlob) continue;
    const file = new File([bgBlob], `${fallbackName}-p${index + 1}.png`, {
      type: raw.background.type || fallbackType || bgBlob.type || "image/png",
      lastModified: Date.now(),
    });
    const url = trackUrl(owned, URL.createObjectURL(file));
    const hydratedJson = await hydrateLayersJson(raw.layersJson);
    const maskUrl = parseBackgroundMask(hydratedJson);
    const bgHidden = parseBackgroundHidden(hydratedJson);
    const bgRemoved = parseBackgroundRemoved(hydratedJson);
    const overlays = parseLayers(hydratedJson);
    let width = Number(raw.width ?? 0);
    let height = Number(raw.height ?? 0);
    if (!width || !height) {
      const size = await measureImageUrl(url);
      width = width || size.w;
      height = height || size.h;
    }
    const bgLayer = backgroundLayer(file, url, undefined, maskUrl, bgHidden, bgRemoved);
    pages.push({
      id: raw.id || newPageId(),
      name: raw.name || wt("builtin.files.pageName", { n: index + 1 }),
      width,
      height,
      background: {
        kind: raw.background?.kind ?? "image",
        color: raw.background?.color,
        file,
        url,
        hash: raw.background?.hash,
      },
      layers: [bgLayer, ...overlays],
      groups: parseGroups(raw.groupsJson),
      activeLayerId:
        raw.activeLayerId && overlays.some((layer) => layer.id === raw.activeLayerId)
          ? raw.activeLayerId
          : null,
      guides: Array.isArray(raw.guides) ? raw.guides : [],
      grid:
        raw.grid && typeof raw.grid === "object"
          ? { visible: Boolean(raw.grid.visible), size: Number(raw.grid.size) || 24 }
          : { visible: false, size: 24 },
    });
  }
  if (pages.length === 0) return null;
  return { pages, activePageId: pages[0]!.id };
}

export function FilesProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<PendingFile[]>([]);
  const [activeKey, setActiveKey] = useState<string | null>(() => {
    try {
      return localStorage.getItem("it_active");
    } catch {
      return null;
    }
  });
  const owned = useRef<Set<string>>(new Set());
  const recent = useRef<Map<string, number>>(new Map());
  const savedSig = useRef<Map<string, string>>(new Map());
  const hydrated = useRef(false);
  const batch = useRef<{ key: string; label: string; startCursor: number } | null>(null);

  const release = useCallback((url: string) => {
    if (owned.current.delete(url)) URL.revokeObjectURL(url);
  }, []);

  const active = pending.find((item) => item.key === activeKey) ?? pending[0] ?? null;
  const pendingRef = useRef(pending);
  pendingRef.current = pending;

  const commit = useCallback(
    (
      item: PendingFile,
      next: {
        file: File;
        layers: Layer[];
        groups: LayerGroup[];
        activeLayerId: string | null;
        pages: DocPage[];
        activePageId: string;
      },
      label: string,
      coalesceMs = 0,
    ) => {
      if (batch.current?.key === item.key) {
        return { history: item.history, cursor: item.cursor };
      }
      return commitSnapshot(item, next, label, coalesceMs);
    },
    [],
  );

  useEffect(() => {
    if (pending.length === 0) return;
    if (!activeKey || !pending.some((item) => item.key === activeKey)) {
      setActiveKey(pending[0]!.key);
    }
  }, [pending, activeKey]);

  useEffect(() => {
    try {
      if (activeKey) localStorage.setItem("it_active", activeKey);
    } catch {
      /* bỏ qua */
    }
  }, [activeKey]);

  // Khôi phục danh sách ảnh sau khi F5.
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const stored = await allFiles();
        if (cancelled) return;

        // Document không mở sau 7 ngày tự bị xoá khỏi máy.
        const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
        let removedExpired = false;
        const fresh = stored.filter((record) => {
          if (!record.updatedAt || record.updatedAt >= cutoff) return true;
          removedExpired = true;
          void deleteFile(record.key);
          return false;
        });
        if (removedExpired) void gcBlobs();
        if (fresh.length === 0) return;

        const restoredMaybe = await Promise.all(
          fresh.map(async (record): Promise<PendingFile | null> => {
            const mainBlob = record.blobHash
              ? await loadBlob(record.blobHash)
              : (record.blob ?? null);
            if (!mainBlob) return null;
            const origBlob =
              (record.originalHash
                ? await loadBlob(record.originalHash)
                : record.original) ?? mainBlob;

            const file = new File([mainBlob], record.name, {
              type: record.type || mainBlob.type,
              lastModified: record.lastModified,
            });
            const originalFile = new File([origBlob], record.name, {
              type: record.originalType || record.type || origBlob.type,
              lastModified: record.lastModified,
            });
            const url = trackUrl(owned.current, URL.createObjectURL(file));
            const originalUrl = trackUrl(owned.current, URL.createObjectURL(originalFile));

            let pages: DocPage[] = [];
            let activePageId = record.activePageId ?? "";
            if (record.pagesJson) {
              const hydratedPages = await hydrateStoredPages(
                record.pagesJson,
                record.name,
                record.type,
                owned.current,
              );
              if (hydratedPages) {
                pages = hydratedPages.pages;
              }
            }
            if (pages.length === 0) {
              const hydratedLayersJson = await hydrateLayersJson(record.layersJson);
              const maskUrl = parseBackgroundMask(hydratedLayersJson);
              const bgHidden = parseBackgroundHidden(hydratedLayersJson);
              const bgRemoved = parseBackgroundRemoved(hydratedLayersJson);
              const overlays = parseLayers(hydratedLayersJson);
              const bg = backgroundLayer(file, url, undefined, maskUrl, bgHidden, bgRemoved);
              let width = 0;
              let height = 0;
              try {
                const size = await measureImageUrl(url);
                width = size.w;
                height = size.h;
              } catch {
                /* bỏ qua */
              }
              pages = [
                {
                  id: newPageId(),
                  name: wt("builtin.files.pageName", { n: 1 }),
                  width,
                  height,
                  background: { kind: "image", file, url },
                  layers: [bg, ...overlays],
                  groups: parseGroups(record.groupsJson),
                  activeLayerId:
                    record.activeLayerId &&
                    overlays.some((layer) => layer.id === record.activeLayerId)
                      ? record.activeLayerId
                      : null,
                  guides: [],
                  grid: { visible: false, size: 24 },
                },
              ];
              activePageId = pages[0]!.id;
            }
            if (!pages.some((page) => page.id === activePageId)) {
              activePageId = pages[0]!.id;
            }

            // Dựng lại snapshot lịch sử với URL mới cho từng file.
            const restoredHistoryRaw = await Promise.all(
              (record.history ?? []).map(async (entry): Promise<DocSnapshot | null> => {
                const snapBlob = entry.fileHash
                  ? await loadBlob(entry.fileHash)
                  : (entry.file ?? null);
                if (!snapBlob) return null;
                const snapFile = new File([snapBlob], record.name, {
                  type: entry.fileType || record.type || snapBlob.type,
                  lastModified: entry.at,
                });
                const snapUrl = trackUrl(owned.current, URL.createObjectURL(snapFile));
                let snapPages: DocPage[] | undefined;
                let snapActivePageId: string | undefined;
                if (entry.pagesJson) {
                  const hydratedSnapPages = await hydrateStoredPages(
                    entry.pagesJson,
                    record.name,
                    entry.fileType || record.type,
                    owned.current,
                  );
                  if (hydratedSnapPages) {
                    snapPages = hydratedSnapPages.pages;
                    snapActivePageId = entry.activePageId;
                  }
                }
                const snapLayersJson = await hydrateLayersJson(entry.layersJson);
                const snapBg = backgroundLayer(
                  snapFile,
                  snapUrl,
                  undefined,
                  parseBackgroundMask(snapLayersJson),
                  parseBackgroundHidden(snapLayersJson),
                  parseBackgroundRemoved(snapLayersJson),
                );
                const snapOverlays = parseLayers(snapLayersJson);
                const snapLayers = [snapBg, ...snapOverlays] as Layer[];
                if (!snapPages) {
                  snapPages = [
                    {
                      id: newPageId(),
                      name: wt("builtin.files.pageName", { n: 1 }),
                      width: pages[0]?.width ?? 0,
                      height: pages[0]?.height ?? 0,
                      background: { kind: "image", file: snapFile, url: snapUrl },
                      layers: snapLayers,
                      groups: parseGroups(entry.groupsJson),
                      activeLayerId:
                        entry.activeLayerId &&
                        snapOverlays.some((layer) => layer.id === entry.activeLayerId)
                          ? entry.activeLayerId
                          : null,
                      guides: [],
                      grid: { visible: false, size: 24 },
                    },
                  ];
                  snapActivePageId = snapPages[0]!.id;
                } else if (!snapPages.some((page) => page.id === snapActivePageId)) {
                  snapActivePageId = snapPages[0]!.id;
                }
                return {
                  id: crypto.randomUUID(),
                  label: entry.label,
                  at: entry.at,
                  file: snapFile,
                  layers: snapLayers,
                  groups: parseGroups(entry.groupsJson),
                  activeLayerId: entry.activeLayerId,
                  pages: snapPages,
                  activePageId: snapActivePageId,
                };
              }),
            );
            const restoredHistory = restoredHistoryRaw.filter(
              (item): item is DocSnapshot => item !== null,
            );

            const currentMirror = (() => {
              const page = pages.find((entry) => entry.id === activePageId) ?? pages[0]!;
              const bgLayer =
                page.layers.find(isBackground) ??
                backgroundLayer(file, url);
              return { page, bgLayer };
            })();
            const history =
              restoredHistory.length > 0
                ? restoredHistory
                : [
                    snapshotOf(
                      currentMirror.bgLayer.file,
                      currentMirror.page.layers,
                      currentMirror.page.groups,
                      currentMirror.page.activeLayerId,
                      wt("builtin.files.restored"),
                      pages,
                      activePageId,
                    ),
                  ];
            const cursor =
              restoredHistory.length > 0
                ? Math.min(
                    Math.max(0, record.historyCursor ?? history.length - 1),
                    history.length - 1,
                  )
                : 0;

            const restoredDoc: PendingFile = mirrorItem(
              {
                key: record.key,
                file: currentMirror.bgLayer.file,
                url: currentMirror.bgLayer.url,
                original: originalFile,
                originalUrl,
                history,
                cursor,
                layers: currentMirror.page.layers,
                groups: currentMirror.page.groups,
                activeLayerId: currentMirror.page.activeLayerId,
                pages,
                activePageId,
                title: record.title,
                docVersion: record.docVersion,
                isDesign: record.isDesign ?? record.docVersion === 2,
              },
              pages,
              activePageId,
            );
            if (record.blobHash) {
              savedSig.current.set(record.key, docSig(restoredDoc));
            }
            return restoredDoc;
          }),
        );

        if (cancelled) return;
        const restored = restoredMaybe.filter(
          (item): item is PendingFile => item !== null,
        );
        if (restored.length === 0) return;

        setPending((prev) => (prev.length > 0 ? prev : restored));
      } catch {
        /* IndexedDB không dùng được → bỏ qua */
      } finally {
        if (!cancelled) hydrated.current = true;
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // Đồng bộ hàng chờ xuống IndexedDB.
  useEffect(() => {
    if (!hydrated.current) return;

    const timer = setTimeout(() => {
      const currentKeys = new Set(pending.map((item) => item.key));
      const tasks: Promise<void>[] = [];

      for (const item of pending) {
        const sig = docSig(item);
        if (savedSig.current.get(item.key) === sig) continue;
        savedSig.current.set(item.key, sig);
        tasks.push(
          buildStoredFile(item)
            .then((record) => putFile(record))
            .catch(() => {
              savedSig.current.delete(item.key);
            }),
        );
      }

      for (const key of [...savedSig.current.keys()]) {
        if (currentKeys.has(key)) continue;
        savedSig.current.delete(key);
        tasks.push(deleteFile(key).catch(() => undefined));
      }

      if (tasks.length > 0) {
        void Promise.all(tasks).then(() => gcBlobs());
      }
    }, 650);

    return () => clearTimeout(timer);
  }, [pending]);

  const addFiles = useCallback((input: FileList | File[] | null) => {
    if (!input) return;
    const files = Array.from(input);
    if (files.length === 0) return;

    // Chặn trường hợp cùng một sự kiện bắn hai lần (drop + change).
    const now = Date.now();
    const fresh = files.filter((file) => {
      const key = signature(file);
      const last = recent.current.get(key) ?? 0;
      if (now - last < 1200) return false;
      recent.current.set(key, now);
      return true;
    });
    if (fresh.length === 0) return;

    const additions = fresh.map((file) => {
      const url = trackUrl(owned.current, URL.createObjectURL(file));
      const originalUrl = trackUrl(owned.current, URL.createObjectURL(file));
      const bg = backgroundLayer(file, url);
      const layers = [bg] as Layer[];
      const groups: LayerGroup[] = [];
      const pageId = newPageId();
      const page: DocPage = {
        id: pageId,
        name: wt("builtin.files.pageName", { n: 1 }),
        width: 0,
        height: 0,
        background: { kind: "image", file, url },
        layers,
        groups,
        activeLayerId: null,
        guides: [],
        grid: { visible: false, size: 24 },
      };
      const pages = [page];
      const key = crypto.randomUUID();
      return mirrorItem(
        {
          key,
          file,
          url,
          original: file,
          originalUrl,
          history: [snapshotOf(file, layers, groups, null, wt("builtin.files.original"), pages, pageId)],
          cursor: 0,
          layers,
          groups,
          activeLayerId: null,
          pages,
          activePageId: pageId,
        },
        pages,
        pageId,
      );
    });
    setPending((prev) => [...prev, ...additions]);

    // Đo kích thước ảnh bất đồng bộ để cập nhật metadata trang.
    for (const entry of additions) {
      const page = entry.pages[0];
      const url = entry.url;
      if (!page) continue;
      void measureImageUrl(url).then(({ w, h }) => {
        if (!w || !h) return;
        setPending((prev) =>
          prev.map((item) => {
            if (item.key !== entry.key) return item;
            const pages = item.pages.map((p) =>
              p.id === page.id && (!p.width || !p.height) ? { ...p, width: w, height: h } : p,
            );
            const history = item.history.map((snap) => ({
              ...snap,
              pages: snap.pages?.map((p) =>
                p.id === page.id && (!p.width || !p.height) ? { ...p, width: w, height: h } : p,
              ),
            }));
            return mirrorItem({ ...item, history }, pages, item.activePageId);
          }),
        );
      });
    }
  }, []);

  const removePending = useCallback(
    (key: string) => {
      setPending((prev) => {
        const target = prev.find((item) => item.key === key);
        if (target) {
          release(target.url);
          release(target.originalUrl);
          for (const page of target.pages) {
            if (page.background.url) release(page.background.url);
          }
        }
        return prev.filter((item) => item.key !== key);
      });
    },
    [release],
  );

  const replacePending = useCallback(
    (
      key: string,
      file: File,
      hideOverlays = false,
      label = wt("builtin.files.processImage"),
      transform?: LayerTransform,
    ) => {
      setPending((prev) =>
        prev.map((item) => {
          if (item.key !== key) return item;
          const activePage =
            item.pages.find((page) => page.id === item.activePageId) ?? item.pages[0]!;
          const oldBg = activePage.layers.find(isBackground);
          if (oldBg?.url) release(oldBg.url);
          if (item.url && item.url !== oldBg?.url) release(item.url);
          const url = trackUrl(owned.current, URL.createObjectURL(file));
          const newBg = backgroundLayer(file, url, oldBg?.id, undefined);
          const baseLayers = (
            transform ? transformLayers(activePage.layers, transform) : activePage.layers
          ).map((layer) => {
            if (isBackground(layer)) {
              return newBg;
            }
            return hideOverlays ? { ...layer, hidden: true } : layer;
          });
          const layers = baseLayers.some(isBackground)
            ? baseLayers
            : [newBg, ...baseLayers];
          const width = transform?.width ?? activePage.width;
          const height = transform?.height ?? activePage.height;
          const nextPage: DocPage = {
            ...activePage,
            // Nếu ảnh mới thay đổi kích thước mà không có transform, giữ meta cũ
            // và để ComposePanel tự đồng bộ lại khi ảnh decode xong.
            width,
            height,
            background: { kind: "image", file, url },
            layers,
          };
          const pages = item.pages.map((page) =>
            page.id === activePage.id ? nextPage : page,
          );
          const pushed = commit(
            item,
            {
              file,
              layers,
              groups: nextPage.groups,
              activeLayerId: nextPage.activeLayerId,
              pages,
              activePageId: nextPage.id,
            },
            label,
          );
          return mirrorItem(
            { ...item, history: pushed.history, cursor: pushed.cursor },
            pages,
            item.activePageId,
          );
        }),
      );
    },
    [commit, release],
  );

  const replaceLayer = useCallback(
    async (key: string, layerId: string, file: File, label = wt("builtin.files.processLayer")) => {
      const dataUrl = await fileToDataUrl(file);
      const image = await loadImage(dataUrl);
      setPending((prev) =>
        prev.map((item) => {
          if (item.key !== key) return item;
          const activePage =
            item.pages.find((page) => page.id === item.activePageId) ?? item.pages[0]!;
          const layers = activePage.layers.map((layer) => {
            if (layer.id !== layerId || layer.type !== "image") return layer;
            const width = Number(
              (layer as unknown as Record<string, unknown>).width ?? image.naturalWidth,
            );
            const height = Math.max(
              1,
              Math.round(
                (width * image.naturalHeight) / Math.max(1, image.naturalWidth),
              ),
            );
            return {
              ...layer,
              url: dataUrl,
              width,
              height,
            } as Layer;
          });
          const nextPage = { ...activePage, layers };
          const pages = item.pages.map((page) =>
            page.id === activePage.id ? nextPage : page,
          );
          const pushed = commit(
            item,
            {
              file: item.file,
              layers,
              groups: nextPage.groups,
              activeLayerId: nextPage.activeLayerId,
              pages,
              activePageId: nextPage.id,
            },
            label,
          );
          return mirrorItem(
            { ...item, history: pushed.history, cursor: pushed.cursor },
            pages,
            item.activePageId,
          );
        }),
      );
    },
    [commit],
  );

  const restoreSnapshotItem = useCallback(
    (item: PendingFile, snapshot: DocSnapshot): PendingFile => {
      const rawPages =
        snapshot.pages && snapshot.pages.length > 0
          ? snapshot.pages
          : [legacySnapshotPage(snapshot)];
      const oldUrls = new Set<string>();
      if (item.url) oldUrls.add(item.url);
      for (const page of item.pages) {
        if (page.background.url) oldUrls.add(page.background.url);
      }
      const pages = rawPages.map((page) => restoreUrlForPage(page, owned.current));
      for (const url of oldUrls) release(url);
      let activePageId =
        snapshot.activePageId && pages.some((page) => page.id === snapshot.activePageId)
          ? snapshot.activePageId
          : pages.find((page) => page.layers.some((layer) => layer.id === snapshot.activeLayerId))?.id ??
            pages[0]!.id;
      if (!pages.some((page) => page.id === activePageId)) activePageId = pages[0]!.id;
      return mirrorItem(item, pages, activePageId);
    },
    [release],
  );

  const undoPending = useCallback(
    (key: string) => {
      setPending((prev) =>
        prev.map((item) => {
          if (item.key !== key || item.cursor <= 0) return item;
          const cursor = item.cursor - 1;
          const snapshot = item.history[cursor]!;
          return restoreSnapshotItem({ ...item, cursor }, snapshot);
        }),
      );
    },
    [restoreSnapshotItem],
  );

  const redoPending = useCallback(
    (key: string) => {
      setPending((prev) =>
        prev.map((item) => {
          if (item.key !== key || item.cursor >= item.history.length - 1) return item;
          const cursor = item.cursor + 1;
          const snapshot = item.history[cursor]!;
          return restoreSnapshotItem({ ...item, cursor }, snapshot);
        }),
      );
    },
    [restoreSnapshotItem],
  );

  const jumpTo = useCallback(
    (key: string, index: number) => {
      setPending((prev) =>
        prev.map((item) => {
          if (item.key !== key || index < 0 || index >= item.history.length) return item;
          const snapshot = item.history[index]!;
          return restoreSnapshotItem({ ...item, cursor: index }, snapshot);
        }),
      );
    },
    [restoreSnapshotItem],
  );

  const truncateHistory = useCallback(
    (key: string, index: number) => {
      setPending((prev) =>
        prev.map((item) => {
          if (item.key !== key || index < 0 || index >= item.history.length) {
            return item;
          }
          const snapshot = item.history[index]!;
          const next = restoreSnapshotItem(item, snapshot);
          const history = item.history.slice(0, index + 1);
          return { ...next, history, cursor: history.length - 1 };
        }),
      );
    },
    [restoreSnapshotItem],
  );

  const duplicateAt = useCallback((key: string, index: number) => {
    const source = pendingRef.current.find((item) => item.key === key);
    if (!source) return;
    const snapshot = source.history[index];
    if (!snapshot) return;
    const url = trackUrl(owned.current, URL.createObjectURL(snapshot.file));
    const originalUrl = trackUrl(owned.current, URL.createObjectURL(source.original));
    const rawPages =
      snapshot.pages && snapshot.pages.length > 0
        ? snapshot.pages
        : [legacySnapshotPage(snapshot)];
    const pages = rawPages.map((page) => restoreUrlForPage(page, owned.current));
    let activePageId =
      snapshot.activePageId && pages.some((page) => page.id === snapshot.activePageId)
        ? snapshot.activePageId
        : pages[0]!.id;
    const keyNew = crypto.randomUUID();
    const copyBase = mirrorItem(
      {
        key: keyNew,
        file: snapshot.file,
        url,
        original: source.original,
        originalUrl,
        history: [],
        cursor: 0,
        layers: [],
        groups: [],
        activeLayerId: snapshot.activeLayerId,
        pages,
        activePageId,
        title: source.title,
        docVersion: source.docVersion,
        isDesign: source.isDesign,
      },
      pages,
      activePageId,
    );
    const copy: PendingFile = {
      ...copyBase,
      history: [
        snapshotOf(
          copyBase.file,
          copyBase.layers,
          copyBase.groups,
          copyBase.activeLayerId,
          wt("builtin.files.duplicateHistory", { label: snapshot.label }),
          pages,
          activePageId,
        ),
      ],
      cursor: 0,
    };
    setPending((prev) => [...prev, copy]);
    setActiveKey(copy.key);
  }, []);

  const setLayers = useCallback(
    (key: string, overlays: OverlayLayer[]) => {
      setPending((prev) =>
        prev.map((item) => {
          if (item.key !== key) return item;
          const activePage =
            item.pages.find((page) => page.id === item.activePageId) ?? item.pages[0]!;
          const bg =
            activePage.layers.find(isBackground) ??
            backgroundLayer(item.file, item.url);
          const layers = [bg, ...(overlays as unknown as Layer[])] as Layer[];
          const nextPage = { ...activePage, layers };
          const pages = item.pages.map((page) =>
            page.id === activePage.id ? nextPage : page,
          );
          const pushed = commit(
            item,
            {
              file: bg.file,
              layers,
              groups: nextPage.groups,
              activeLayerId: nextPage.activeLayerId,
              pages,
              activePageId: nextPage.id,
            },
            wt("builtin.files.editLayers"),
            600,
          );
          return mirrorItem(
            { ...item, history: pushed.history, cursor: pushed.cursor },
            pages,
            item.activePageId,
          );
        }),
      );
    },
    [commit],
  );

  const setGroups = useCallback(
    (key: string, groups: LayerGroup[]) => {
      setPending((prev) =>
        prev.map((item) => {
          if (item.key !== key) return item;
          const activePage =
            item.pages.find((page) => page.id === item.activePageId) ?? item.pages[0]!;
          const nextPage = { ...activePage, groups };
          const pages = item.pages.map((page) =>
            page.id === activePage.id ? nextPage : page,
          );
          const pushed = commit(
            item,
            {
              file: item.file,
              layers: activePage.layers,
              groups,
              activeLayerId: activePage.activeLayerId,
              pages,
              activePageId: nextPage.id,
            },
            wt("builtin.files.groupLayers"),
            600,
          );
          return mirrorItem(
            { ...item, history: pushed.history, cursor: pushed.cursor },
            pages,
            item.activePageId,
          );
        }),
      );
    },
    [commit],
  );

  const setActiveLayerId = useCallback((key: string, id: string | null) => {
    setPending((prev) =>
      prev.map((item) => {
        if (item.key !== key) return item;
        const activePage =
          item.pages.find((page) => page.id === item.activePageId) ?? item.pages[0]!;
        const nextPage = { ...activePage, activeLayerId: id };
        const pages = item.pages.map((page) =>
          page.id === activePage.id ? nextPage : page,
        );
        return mirrorItem(item, pages, item.activePageId);
      }),
    );
  }, []);

  const beginBatch = useCallback((key: string, label: string) => {
    if (batch.current) return;
    const item = pendingRef.current.find((entry) => entry.key === key);
    if (!item) return;
    batch.current = { key, label, startCursor: item.cursor };
  }, []);

  const endBatch = useCallback((key: string, label?: string) => {
    const current = batch.current;
    if (!current || current.key !== key) return;
    batch.current = null;
    setPending((prev) =>
      prev.map((item) => {
        if (item.key !== key) return item;
        const start = item.history[current.startCursor];
        if (
          start &&
          start.file === item.file &&
          serializeLayers(start.layers) === serializeLayers(item.layers) &&
          JSON.stringify(start.groups) === JSON.stringify(item.groups) &&
          start.activeLayerId === item.activeLayerId &&
          (start.pages ?? []).map(pageSignature).join("~") ===
            item.pages.map(pageSignature).join("~")
        ) {
          return item;
        }
        const history = item.history.slice(0, current.startCursor + 1);
        history.push(
          snapshotOf(
            item.file,
            item.layers,
            item.groups,
            item.activeLayerId,
            label ?? current.label,
            item.pages,
            item.activePageId,
          ),
        );
        while (history.length > 10) history.shift();
        return { ...item, history, cursor: history.length - 1 };
      }),
    );
  }, []);

  const setMask = useCallback(
    (key: string, maskUrl: string | undefined, label = wt("builtin.files.removeBg")) => {
      setPending((prev) =>
        prev.map((item) => {
          if (item.key !== key) return item;
          const activePage =
            item.pages.find((page) => page.id === item.activePageId) ?? item.pages[0]!;
          const layers = activePage.layers.map((layer) =>
            isBackground(layer) ? { ...layer, maskUrl } : layer,
          );
          const nextPage = { ...activePage, layers };
          const pages = item.pages.map((page) =>
            page.id === activePage.id ? nextPage : page,
          );
          const pushed = commit(
            item,
            {
              file: item.file,
              layers,
              groups: activePage.groups,
              activeLayerId: activePage.activeLayerId,
              pages,
              activePageId: nextPage.id,
            },
            label,
          );
          return mirrorItem(
            { ...item, history: pushed.history, cursor: pushed.cursor },
            pages,
            item.activePageId,
          );
        }),
      );
    },
    [commit],
  );

  const setBackgroundHidden = useCallback(
    (key: string, hidden: boolean) => {
      setPending((prev) =>
        prev.map((item) => {
          if (item.key !== key) return item;
          const activePage =
            item.pages.find((page) => page.id === item.activePageId) ?? item.pages[0]!;
          const layers = activePage.layers.map((layer) =>
            isBackground(layer) ? { ...layer, hidden } : layer,
          );
          const nextPage = { ...activePage, layers };
          const pages = item.pages.map((page) =>
            page.id === activePage.id ? nextPage : page,
          );
          const pushed = commit(
            item,
            {
              file: item.file,
              layers,
              groups: activePage.groups,
              activeLayerId: activePage.activeLayerId,
              pages,
              activePageId: nextPage.id,
            },
            hidden ? wt("builtin.files.hideBackground") : wt("builtin.files.showBackground"),
          );
          return mirrorItem(
            { ...item, history: pushed.history, cursor: pushed.cursor },
            pages,
            item.activePageId,
          );
        }),
      );
    },
    [commit],
  );

  const removeBackground = useCallback(
    (key: string) => {
      setPending((prev) =>
        prev.map((item) => {
          if (item.key !== key) return item;
          const activePage =
            item.pages.find((page) => page.id === item.activePageId) ?? item.pages[0]!;
          const bg = activePage.layers.find(isBackground);
          const layers = activePage.layers.map((layer) =>
            isBackground(layer)
              ? { ...layer, hidden: true, removed: true, maskUrl: undefined }
              : layer,
          );
          const firstOverlay = layers.find((layer) => !isBackground(layer)) ?? null;
          const nextActiveId =
            activePage.activeLayerId === bg?.id
              ? (firstOverlay?.id ?? null)
              : activePage.activeLayerId;
          const nextPage = { ...activePage, layers, activeLayerId: nextActiveId };
          const pages = item.pages.map((page) =>
            page.id === activePage.id ? nextPage : page,
          );
          const pushed = commit(
            item,
            {
              file: item.file,
              layers,
              groups: activePage.groups,
              activeLayerId: nextActiveId,
              pages,
              activePageId: nextPage.id,
            },
            wt("builtin.files.deleteBackground"),
          );
          return mirrorItem(
            { ...item, history: pushed.history, cursor: pushed.cursor },
            pages,
            item.activePageId,
          );
        }),
      );
    },
    [commit],
  );

  const flush = useCallback(async (key: string) => {
    const item = pendingRef.current.find((entry) => entry.key === key);
    if (!item) return;
    savedSig.current.set(key, docSig(item));
    const record = await buildStoredFile(item);
    await putFile(record);
  }, []);

  const clearPending = useCallback(() => {
    setPending((prev) => {
      prev.forEach((item) => {
        release(item.url);
        release(item.originalUrl);
        for (const page of item.pages) {
          if (page.background.url) release(page.background.url);
        }
      });
      return [];
    });
  }, [release]);

  const detachPending = useCallback(() => {
    const taken = pending;
    setPending([]);
    return taken;
  }, [pending]);

  const restorePending = useCallback((items: PendingFile[]) => {
    if (items.length === 0) return;
    setPending((prev) => {
      const seen = new Set(prev.map((item) => signature(item.file)));
      const clean = items.filter((item) => {
        const key = signature(item.file);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      return clean.length > 0 ? [...clean, ...prev] : prev;
    });
  }, []);

  /* ---------------------------------------------------------- v2.5 page APIs */

  const addDesignDocument = useCallback((seed: DesignSeed): string => {
    const key = crypto.randomUUID();
    const pages: DocPage[] = seed.pages.map((pageSeed, index) => {
      const url = trackUrl(owned.current, URL.createObjectURL(pageSeed.file));
      const bg = backgroundLayer(pageSeed.file, url);
      const overlays = pageSeed.layers as Layer[];
      return {
        id: pageSeed.id ?? newPageId(),
        name: pageSeed.name || wt("builtin.files.pageName", { n: index + 1 }),
        width: Math.round(pageSeed.width),
        height: Math.round(pageSeed.height),
        background: {
          ...pageSeed.background,
          file: pageSeed.file,
          url,
        },
        layers: [bg, ...overlays],
        groups: pageSeed.groups ?? [],
        activeLayerId: pageSeed.activeLayerId ?? null,
        guides: pageSeed.guides ?? [],
        grid: pageSeed.grid ?? { visible: false, size: 24 },
      };
    });
    if (pages.length === 0) throw new Error(wt("builtin.files.designNeedsPage"));
    let activePageId =
      seed.activePageId && pages.some((page) => page.id === seed.activePageId)
        ? seed.activePageId
        : pages[0]!.id;
    const activePage = pages.find((page) => page.id === activePageId) ?? pages[0]!;
    const bg = activePage.layers.find(isBackground)!;
    const originalUrl = trackUrl(owned.current, URL.createObjectURL(bg.file));
    const base = mirrorItem(
      {
        key,
        file: bg.file,
        url: bg.url,
        original: bg.file,
        originalUrl,
        history: [],
        cursor: 0,
        layers: activePage.layers,
        groups: activePage.groups,
        activeLayerId: activePage.activeLayerId,
        pages,
        activePageId,
        title: seed.title ?? seed.name,
        docVersion: 2,
        isDesign: true,
      },
      pages,
      activePageId,
    );
    const item: PendingFile = {
      ...base,
      history: [
        snapshotOf(
          base.file,
          base.layers,
          base.groups,
          base.activeLayerId,
          wt("builtin.files.createDesign"),
          pages,
          activePageId,
        ),
      ],
      cursor: 0,
    };
    setPending((prev) => [...prev, item]);
    setActiveKey(key);
    return key;
  }, []);

  const addPage = useCallback(
    (key: string, options: PageAddOptions = {}): string | null => {
      const item = pendingRef.current.find((entry) => entry.key === key);
      if (!item) return null;
      if (item.pages.length >= 100) return null;
      const activePage =
        item.pages.find((page) => page.id === item.activePageId) ?? item.pages[0]!;
      const duplicate = options.duplicateOf
        ? item.pages.find((page) => page.id === options.duplicateOf)
        : null;
      const newId = newPageId();
      let newPage: DocPage;
      if (duplicate) {
        const sourceBg =
          duplicate.layers.find(isBackground) ??
          backgroundLayer(duplicate.background.file ?? item.file, duplicate.background.url ?? item.url);
        const url = trackUrl(owned.current, URL.createObjectURL(sourceBg.file));
        const bg = backgroundLayer(sourceBg.file, url, undefined, sourceBg.maskUrl);
        const cloned = cloneLayersWithNewIds(
          duplicate.layers.filter((layer) => !isBackground(layer)),
          duplicate.groups,
          true,
        );
        newPage = {
          id: newId,
          name: options.name ?? wt("builtin.files.pageCopy", { name: duplicate.name }),
          width: duplicate.width,
          height: duplicate.height,
          background: { ...duplicate.background, file: sourceBg.file, url },
          layers: [bg, ...cloned.layers],
          groups: cloned.groups,
          activeLayerId: null,
          guides: duplicate.guides.map((guide) => ({ ...guide })),
          grid: { ...duplicate.grid },
        };
      } else {
        const sourceBg =
          activePage.layers.find(isBackground) ??
          backgroundLayer(activePage.background.file ?? item.file, activePage.background.url ?? item.url);
        const url = trackUrl(owned.current, URL.createObjectURL(sourceBg.file));
        const bg = backgroundLayer(sourceBg.file, url);
        newPage = {
          id: newId,
          name: options.name ?? wt("builtin.files.pageName", { n: item.pages.length + 1 }),
          width: activePage.width,
          height: activePage.height,
          background: { ...activePage.background, ...(options.background ?? {}), file: sourceBg.file, url },
          layers: [bg],
          groups: [],
          activeLayerId: null,
          guides: [],
          grid: { ...activePage.grid },
        };
      }
      const at = Math.max(
        0,
        Math.min(item.pages.length, options.at ?? item.pages.length),
      );
      const pages = [...item.pages];
      pages.splice(at, 0, newPage);
      setPending((prev) =>
        prev.map((entry) => {
          if (entry.key !== key) return entry;
          const pushed = commit(
            entry,
            {
              file: newPage.layers.find(isBackground)!.file,
              layers: newPage.layers,
              groups: newPage.groups,
              activeLayerId: null,
              pages,
              activePageId: newPage.id,
            },
            duplicate ? wt("builtin.files.duplicatePage") : wt("builtin.files.addPage"),
          );
          return mirrorItem(
            {
              ...entry,
              history: pushed.history,
              cursor: pushed.cursor,
              docVersion: 2,
            },
            pages,
            newPage.id,
          );
        }),
      );
      return newId;
    },
    [commit],
  );

  const deletePage = useCallback(
    (key: string, pageId: string) => {
      setPending((prev) =>
        prev.map((entry) => {
          if (entry.key !== key || entry.pages.length <= 1) return entry;
          const index = entry.pages.findIndex((page) => page.id === pageId);
          if (index < 0) return entry;
          const pages = entry.pages.filter((page) => page.id !== pageId);
          let activePageId = entry.activePageId;
          if (!pages.some((page) => page.id === activePageId)) {
            activePageId = pages[Math.min(index, pages.length - 1)]!.id;
          }
          const active = pages.find((page) => page.id === activePageId) ?? pages[0]!;
          const pushed = commit(
            entry,
            {
              file: active.layers.find(isBackground)?.file ?? entry.file,
              layers: active.layers,
              groups: active.groups,
              activeLayerId: active.activeLayerId,
              pages,
              activePageId,
            },
            wt("builtin.files.deletePage"),
          );
          return mirrorItem(
            {
              ...entry,
              history: pushed.history,
              cursor: pushed.cursor,
              docVersion: 2,
            },
            pages,
            activePageId,
          );
        }),
      );
    },
    [commit],
  );

  const setActivePage = useCallback((key: string, pageId: string) => {
    setPending((prev) =>
      prev.map((item) => {
        if (item.key !== key) return item;
        if (!item.pages.some((page) => page.id === pageId)) return item;
        return mirrorItem(item, item.pages, pageId);
      }),
    );
  }, []);

  const renamePage = useCallback(
    (key: string, pageId: string, name: string) => {
      const nextName = name.trim().slice(0, 60);
      if (!nextName) return;
      setPending((prev) =>
        prev.map((item) => {
          if (item.key !== key) return item;
          const page = item.pages.find((entry) => entry.id === pageId);
          if (!page || page.name === nextName) return item;
          const pages = item.pages.map((entry) =>
            entry.id === pageId ? { ...entry, name: nextName } : entry,
          );
          const active = pages.find((entry) => entry.id === item.activePageId) ?? pages[0]!;
          const pushed = commit(
            item,
            {
              file: item.file,
              layers: active.layers,
              groups: active.groups,
              activeLayerId: active.activeLayerId,
              pages,
              activePageId: item.activePageId,
            },
            wt("builtin.files.renamePage"),
          );
          return mirrorItem(
            { ...item, history: pushed.history, cursor: pushed.cursor, docVersion: 2 },
            pages,
            item.activePageId,
          );
        }),
      );
    },
    [commit],
  );

  const reorderPage = useCallback(
    (key: string, from: string | number, toIndex: number) => {
      setPending((prev) =>
        prev.map((item) => {
          if (item.key !== key) return item;
          const fromIndex =
            typeof from === "number"
              ? from
              : item.pages.findIndex((page) => page.id === from);
          if (fromIndex < 0 || fromIndex >= item.pages.length) return item;
          const target = Math.max(0, Math.min(item.pages.length - 1, toIndex));
          if (target === fromIndex) return item;
          const pages = [...item.pages];
          const [moved] = pages.splice(fromIndex, 1);
          pages.splice(target, 0, moved!);
          const active = pages.find((page) => page.id === item.activePageId) ?? pages[0]!;
          const pushed = commit(
            item,
            {
              file: item.file,
              layers: active.layers,
              groups: active.groups,
              activeLayerId: active.activeLayerId,
              pages,
              activePageId: item.activePageId,
            },
            wt("builtin.files.reorderPage"),
          );
          return mirrorItem(
            { ...item, history: pushed.history, cursor: pushed.cursor, docVersion: 2 },
            pages,
            item.activePageId,
          );
        }),
      );
    },
    [commit],
  );

  const replacePages = useCallback(
    (
      key: string,
      pages: DocPage[],
      activePageId: string,
      label: string,
      extra?: { title?: string; activeLayerId?: string | null },
    ) => {
      if (pages.length === 0) return;
      setPending((prev) =>
        prev.map((item) => {
          if (item.key !== key) return item;
          const safePages = pages.map((page) => {
            const bg = page.layers.find(isBackground);
            if (!bg) return page;
            return {
              ...page,
              background: {
                ...page.background,
                file: bg.file ?? page.background.file,
                url: bg.url ?? page.background.url,
              },
              activeLayerId:
                extra?.activeLayerId !== undefined && page.id === activePageId
                  ? extra.activeLayerId
                  : page.activeLayerId,
            };
          });
          const active =
            safePages.find((page) => page.id === activePageId) ?? safePages[0]!;
          const bg = active.layers.find(isBackground);
          const pushed = commit(
            item,
            {
              file: bg?.file ?? item.file,
              layers: active.layers,
              groups: active.groups,
              activeLayerId: active.activeLayerId,
              pages: safePages,
              activePageId: active.id,
            },
            label,
          );
          return mirrorItem(
            {
              ...item,
              history: pushed.history,
              cursor: pushed.cursor,
              docVersion: 2,
              title: extra?.title ?? item.title,
            },
            safePages,
            active.id,
          );
        }),
      );
    },
    [commit],
  );

  const syncPageDimensions = useCallback(
    (key: string, pageId: string, width: number, height: number) => {
      if (!width || !height) return;
      setPending((prev) =>
        prev.map((item) => {
          if (item.key !== key) return item;
          const page = item.pages.find((entry) => entry.id === pageId);
          if (!page || (page.width === width && page.height === height)) return item;
          const pages = item.pages.map((entry) =>
            entry.id === pageId ? { ...entry, width, height } : entry,
          );
          const history = item.history.map((snap) => ({
            ...snap,
            pages: snap.pages?.map((entry) =>
              entry.id === pageId && (!entry.width || !entry.height)
                ? { ...entry, width, height }
                : entry,
            ),
          }));
          return mirrorItem({ ...item, history }, pages, item.activePageId);
        }),
      );
    },
    [],
  );

  // Dọn toàn bộ URL khi ứng dụng unmount.
  useEffect(() => {
    const urls = owned.current;
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  return (
    <Ctx.Provider
      value={{
        pending,
        activeKey,
        active,
        setActiveKey,
        addFiles,
        removePending,
        replacePending,
        undoPending,
        redoPending,
        jumpTo,
        truncateHistory,
        duplicateAt,
        clearPending,
        setLayers,
        setGroups,
        setActiveLayerId,
        beginBatch,
        endBatch,
        setMask,
        setBackgroundHidden,
        removeBackground,
        replaceLayer,
        flush,
        detachPending,
        restorePending,
        release,
        addDesignDocument,
        addPage,
        deletePage,
        setActivePage,
        renamePage,
        reorderPage,
        replacePages,
        syncPageDimensions,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useFiles(): FilesContextValue {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error(wt("builtin.context.filesProvider"));
  return ctx;
}
