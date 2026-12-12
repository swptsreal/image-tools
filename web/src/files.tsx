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
  isBackground,
  parseBackgroundMask,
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
import { fileToDataUrl } from "./lib/data-url";
import { loadImage } from "./lib/image-cache";

export interface DocSnapshot {
  id: string;
  label: string;
  at: number;
  file: File;
  layers: Layer[];
  groups: LayerGroup[];
  activeLayerId: string | null;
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
  /** Layer dưới → trên; phần tử đầu là Background. */
  layers: Layer[];
  groups: LayerGroup[];
  activeLayerId: string | null;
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
}

const Ctx = createContext<FilesContextValue | null>(null);

function backgroundLayer(
  file: File,
  url: string,
  id = crypto.randomUUID(),
  maskUrl?: string,
): BackgroundLayer {
  return {
    id,
    type: "raster",
    name: "Background",
    file,
    url,
    hidden: false,
    locked: true,
    groupId: null,
    isBackground: true,
    maskUrl,
  };
}

function snapshotOf(
  file: File,
  layers: Layer[],
  groups: LayerGroup[],
  activeLayerId: string | null,
  label: string,
  at = Date.now(),
): DocSnapshot {
  return {
    id: crypto.randomUUID(),
    label,
    at,
    file,
    layers: layers.map((layer) => ({ ...layer })),
    groups: groups.map((group) => ({ ...group })),
    activeLayerId,
  };
}

function commitSnapshot(
  item: PendingFile,
  next: {
    file: File;
    layers: Layer[];
    groups: LayerGroup[];
    activeLayerId: string | null;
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

/** Đóng gói lịch sử để lưu IDB; bỏ snapshot cũ nhất nếu vượt 100MB. */
function packHistory(item: PendingFile): {
  history: StoredSnapshot[];
  cursor: number;
} {
  let entries: StoredSnapshot[] = item.history.map((snapshot) => ({
    label: snapshot.label,
    at: snapshot.at,
    file: snapshot.file,
    layersJson: serializeLayers(snapshot.layers),
    groupsJson: JSON.stringify(snapshot.groups),
    activeLayerId: snapshot.activeLayerId,
  }));
  let cursor = item.cursor;

  let total = entries.reduce((sum, entry) => sum + entry.file.size, 0);
  let drop = 0;
  while (total > HISTORY_BYTES && drop < cursor) {
    total -= entries[drop]!.file.size;
    drop++;
  }
  if (drop > 0) {
    entries = entries.slice(drop);
    cursor -= drop;
  }
  return { history: entries, cursor };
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

  /** Trong batch của agent, không push snapshot trung gian. */
  const commit = useCallback(
    (
      item: PendingFile,
      next: {
        file: File;
        layers: Layer[];
        groups: LayerGroup[];
        activeLayerId: string | null;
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

  // Ảnh đang chọn dùng chung cho mọi panel và header.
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
        const fresh = stored.filter((record) => {
          if (!record.updatedAt || record.updatedAt >= cutoff) return true;
          void deleteFile(record.key);
          return false;
        });
        if (fresh.length === 0) return;

        const restored: PendingFile[] = fresh.map((record) => {
          const file = new File([record.blob], record.name, {
            type: record.type,
            lastModified: record.lastModified,
          });
          const originalFile = new File([record.original ?? record.blob], record.name, {
            type: record.type,
            lastModified: record.lastModified,
          });
          const url = URL.createObjectURL(file);
          const originalUrl = URL.createObjectURL(originalFile);
          owned.current.add(url);
          owned.current.add(originalUrl);
          savedSig.current.set(record.key, `${record.lastModified}|${record.size}`);
          const bg = backgroundLayer(
            file,
            url,
            undefined,
            parseBackgroundMask(record.layersJson),
          );
          const restoredLayers = [bg, ...parseLayers(record.layersJson)] as Layer[];
          const restoredGroups = parseGroups(record.groupsJson);
          const activeLayerId =
            record.activeLayerId &&
            restoredLayers.some((layer) => layer.id === record.activeLayerId)
              ? record.activeLayerId
              : null;

          // Dựng lại snapshot lịch sử với URL mới cho từng file.
          const restoredHistory: DocSnapshot[] = (record.history ?? []).map((entry) => {
            const snapFile = new File([entry.file], record.name, {
              type: record.type,
              lastModified: entry.at,
            });
            const snapUrl = URL.createObjectURL(snapFile);
            owned.current.add(snapUrl);
            const snapBg = backgroundLayer(
              snapFile,
              snapUrl,
              undefined,
              parseBackgroundMask(entry.layersJson),
            );
            const snapLayers = [snapBg, ...parseLayers(entry.layersJson)] as Layer[];
            return {
              id: crypto.randomUUID(),
              label: entry.label,
              at: entry.at,
              file: snapFile,
              layers: snapLayers,
              groups: parseGroups(entry.groupsJson),
              activeLayerId:
                entry.activeLayerId &&
                snapLayers.some((layer) => layer.id === entry.activeLayerId)
                  ? entry.activeLayerId
                  : null,
            };
          });
          const history =
            restoredHistory.length > 0
              ? restoredHistory
              : [
                  snapshotOf(
                    file,
                    restoredLayers,
                    restoredGroups,
                    activeLayerId,
                    "Khôi phục",
                  ),
                ];
          const cursor =
            restoredHistory.length > 0
              ? Math.min(
                  Math.max(0, record.historyCursor ?? history.length - 1),
                  history.length - 1,
                )
              : 0;

          return {
            key: record.key,
            file,
            url,
            original: originalFile,
            originalUrl,
            history,
            cursor,
            layers: restoredLayers,
            groups: restoredGroups,
            activeLayerId,
          };
        });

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

      for (const item of pending) {
        const layersJson = serializeLayers(item.layers);
        const groupsJson = JSON.stringify(item.groups);
        const packed = packHistory(item);
        const historyJson = `${packed.history.length}|${packed.cursor}|${packed.history[packed.history.length - 1]?.at ?? 0}`;
        const sig = `${item.file.lastModified}|${item.file.size}|${layersJson}|${groupsJson}|${item.activeLayerId ?? ""}|${historyJson}`;
        if (savedSig.current.get(item.key) === sig) continue;
        savedSig.current.set(item.key, sig);
        void putFile({
          key: item.key,
          name: item.file.name,
          type: item.file.type,
          lastModified: item.file.lastModified,
          size: item.file.size,
          blob: item.file,
          original: item.original,
          updatedAt: Date.now(),
          layersJson,
          groupsJson,
          activeLayerId: item.activeLayerId,
          history: packed.history,
          historyCursor: packed.cursor,
        }).catch(() => undefined);
      }

      for (const key of [...savedSig.current.keys()]) {
        if (currentKeys.has(key)) continue;
        savedSig.current.delete(key);
        void deleteFile(key);
      }
    }, 400);

    return () => clearTimeout(timer);
  }, [pending]);

  const addFiles = useCallback((input: FileList | File[] | null) => {
    if (!input) return;
    const files = Array.from(input);
    if (files.length === 0) return;

    setPending((prev) => {
      // Chặn trường hợp cùng một sự kiện bắn hai lần (drop + change).
      const now = Date.now();
      const fresh = files.filter((file) => {
        const key = signature(file);
        const last = recent.current.get(key) ?? 0;
        if (now - last < 1200) return false;
        recent.current.set(key, now);
        return true;
      });
      if (fresh.length === 0) return prev;

      return [
        ...prev,
        ...fresh.map((file) => {
          const url = URL.createObjectURL(file);
          const originalUrl = URL.createObjectURL(file);
          owned.current.add(url);
          owned.current.add(originalUrl);
          const bg = backgroundLayer(file, url);
          const layers = [bg] as Layer[];
          const groups: LayerGroup[] = [];
          return {
            key: crypto.randomUUID(),
            file,
            url,
            original: file,
            originalUrl,
            history: [snapshotOf(file, layers, groups, null, "Ảnh gốc")],
            cursor: 0,
            layers,
            groups,
            activeLayerId: null,
          };
        }),
      ];
    });
  }, []);

  const removePending = useCallback(
    (key: string) => {
      setPending((prev) => {
        const target = prev.find((item) => item.key === key);
        if (target) {
          release(target.url);
          release(target.originalUrl);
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
      label = "Xử lý ảnh",
      transform?: LayerTransform,
    ) => {
      setPending((prev) => {
        const target = prev.find((item) => item.key === key);
        if (!target) return prev;

        const url = URL.createObjectURL(file);
        owned.current.add(url);
        release(target.url);

        const based = transform ? transformLayers(target.layers, transform) : target.layers;
        const layers = based.map((layer) =>
          isBackground(layer)
            ? { ...layer, file, url, maskUrl: undefined }
            : hideOverlays
              ? { ...layer, hidden: true }
              : layer,
        );
        const pushed = commit(
          target,
          {
            file,
            layers,
            groups: target.groups,
            activeLayerId: target.activeLayerId,
          },
          label,
        );

        return prev.map((item) =>
          item.key === key
            ? {
                ...item,
                file,
                url,
                layers,
                history: pushed.history,
                cursor: pushed.cursor,
              }
            : item,
        );
      });
    },
    [release],
  );

  const replaceLayer = useCallback(
    async (key: string, layerId: string, file: File, label = "Xử lý lớp") => {
      const dataUrl = await fileToDataUrl(file);
      const image = await loadImage(dataUrl);
      setPending((prev) =>
        prev.map((item) => {
          if (item.key !== key) return item;
          const layers = item.layers.map((layer) => {
            if (layer.id !== layerId || layer.type !== "image") return layer;
            const width = Number(layer.width ?? image.naturalWidth);
            const height = Math.max(
              1,
              Math.round((width * image.naturalHeight) / Math.max(1, image.naturalWidth)),
            );
            return { ...layer, url: dataUrl, width, height };
          });
          const pushed = commit(
            item,
            {
              file: item.file,
              layers,
              groups: item.groups,
              activeLayerId: item.activeLayerId,
            },
            label,
          );
          return { ...item, layers, history: pushed.history, cursor: pushed.cursor };
        }),
      );
    },
    [],
  );

  const undoPending = useCallback(
    (key: string) => {
      setPending((prev) =>
        prev.map((item) => {
          if (item.key !== key || item.cursor <= 0) return item;
          const cursor = item.cursor - 1;
          const snapshot = item.history[cursor]!;
          const url = URL.createObjectURL(snapshot.file);
          owned.current.add(url);
          release(item.url);
          const layers = snapshot.layers.map((layer) =>
            isBackground(layer)
              ? { ...layer, file: snapshot.file, url }
              : layer,
          );
          return {
            ...item,
            file: snapshot.file,
            url,
            layers,
            groups: snapshot.groups.map((group) => ({ ...group })),
            activeLayerId: snapshot.activeLayerId,
            cursor,
          };
        }),
      );
    },
    [release],
  );

  const redoPending = useCallback(
    (key: string) => {
      setPending((prev) =>
        prev.map((item) => {
          if (item.key !== key || item.cursor >= item.history.length - 1) return item;
          const cursor = item.cursor + 1;
          const snapshot = item.history[cursor]!;
          const url = URL.createObjectURL(snapshot.file);
          owned.current.add(url);
          release(item.url);
          const layers = snapshot.layers.map((layer) =>
            isBackground(layer)
              ? { ...layer, file: snapshot.file, url }
              : layer,
          );
          return {
            ...item,
            file: snapshot.file,
            url,
            layers,
            groups: snapshot.groups.map((group) => ({ ...group })),
            activeLayerId: snapshot.activeLayerId,
            cursor,
          };
        }),
      );
    },
    [release],
  );

  const jumpTo = useCallback(
    (key: string, index: number) => {
      setPending((prev) =>
        prev.map((item) => {
          if (item.key !== key || index < 0 || index >= item.history.length) return item;
          const snapshot = item.history[index]!;
          const url = URL.createObjectURL(snapshot.file);
          owned.current.add(url);
          release(item.url);
          const layers = snapshot.layers.map((layer) =>
            isBackground(layer)
              ? { ...layer, file: snapshot.file, url }
              : layer,
          );
          return {
            ...item,
            file: snapshot.file,
            url,
            layers,
            groups: snapshot.groups.map((group) => ({ ...group })),
            activeLayerId: snapshot.activeLayerId,
            cursor: index,
          };
        }),
      );
    },
    [release],
  );

  const truncateHistory = useCallback(
    (key: string, index: number) => {
      setPending((prev) =>
        prev.map((item) => {
          if (item.key !== key || index < 0 || index >= item.history.length) {
            return item;
          }
          const snapshot = item.history[index]!;
          const url = URL.createObjectURL(snapshot.file);
          owned.current.add(url);
          release(item.url);
          const layers = snapshot.layers.map((layer) =>
            isBackground(layer)
              ? { ...layer, file: snapshot.file, url }
              : layer,
          );
          const history = item.history.slice(0, index + 1);
          return {
            ...item,
            file: snapshot.file,
            url,
            layers,
            groups: snapshot.groups.map((group) => ({ ...group })),
            activeLayerId: snapshot.activeLayerId,
            history,
            cursor: history.length - 1,
          };
        }),
      );
    },
    [release],
  );

  const duplicateAt = useCallback((key: string, index: number) => {
    const source = pendingRef.current.find((item) => item.key === key);
    if (!source) return;
    const snapshot = source.history[index];
    if (!snapshot) return;
    const url = URL.createObjectURL(snapshot.file);
    const originalUrl = URL.createObjectURL(source.original);
    owned.current.add(url);
    owned.current.add(originalUrl);
    const layers = snapshot.layers.map((layer) =>
      isBackground(layer)
        ? { ...layer, file: snapshot.file, url }
        : layer,
    );
    const groups = snapshot.groups.map((group) => ({ ...group }));
    const copy: PendingFile = {
      key: crypto.randomUUID(),
      file: snapshot.file,
      url,
      original: source.original,
      originalUrl,
      history: [
        snapshotOf(
          snapshot.file,
          layers,
          groups,
          snapshot.activeLayerId,
          `Nhân bản: ${snapshot.label}`,
        ),
      ],
      cursor: 0,
      layers,
      groups,
      activeLayerId: snapshot.activeLayerId,
    };
    setPending((prev) => [...prev, copy]);
    setActiveKey(copy.key);
  }, []);

  const setLayers = useCallback((key: string, overlays: OverlayLayer[]) => {
    setPending((prev) =>
      prev.map((item) => {
        if (item.key !== key) return item;
        const bg =
          item.layers.find(isBackground) ?? backgroundLayer(item.file, item.url);
        const layers = [bg, ...overlays] as Layer[];
        const pushed = commit(
          item,
          {
            file: item.file,
            layers,
            groups: item.groups,
            activeLayerId: item.activeLayerId,
          },
          "Chỉnh lớp",
          600,
        );
        return {
          ...item,
          layers,
          history: pushed.history,
          cursor: pushed.cursor,
        };
      }),
    );
  }, []);

  const setGroups = useCallback((key: string, groups: LayerGroup[]) => {
    setPending((prev) =>
      prev.map((item) => {
        if (item.key !== key) return item;
        const pushed = commit(
          item,
          {
            file: item.file,
            layers: item.layers,
            groups,
            activeLayerId: item.activeLayerId,
          },
          "Nhóm lớp",
          600,
        );
        return {
          ...item,
          groups,
          history: pushed.history,
          cursor: pushed.cursor,
        };
      }),
    );
  }, []);

  const setActiveLayerId = useCallback((key: string, id: string | null) => {
    setPending((prev) =>
      prev.map((item) => (item.key === key ? { ...item, activeLayerId: id } : item)),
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
          start.activeLayerId === item.activeLayerId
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
          ),
        );
        while (history.length > 10) history.shift();
        return { ...item, history, cursor: history.length - 1 };
      }),
    );
  }, []);

  const setMask = useCallback(
    (key: string, maskUrl: string | undefined, label = "Xoá nền") => {
      setPending((prev) =>
        prev.map((item) => {
          if (item.key !== key) return item;
          const layers = item.layers.map((layer) =>
            isBackground(layer) ? { ...layer, maskUrl } : layer,
          );
          const pushed = commit(
            item,
            {
              file: item.file,
              layers,
              groups: item.groups,
              activeLayerId: item.activeLayerId,
            },
            label,
          );
          return {
            ...item,
            layers,
            history: pushed.history,
            cursor: pushed.cursor,
          };
        }),
      );
    },
    [],
  );

  const flush = useCallback(async (key: string) => {
    const item = pendingRef.current.find((entry) => entry.key === key);
    if (!item) return;
    const layersJson = serializeLayers(item.layers);
    const groupsJson = JSON.stringify(item.groups);
    const packed = packHistory(item);
    savedSig.current.set(
      key,
      `${item.file.lastModified}|${item.file.size}|${layersJson}|${groupsJson}|${item.activeLayerId ?? ""}|${packed.history.length}|${packed.cursor}|${packed.history[packed.history.length - 1]?.at ?? 0}`,
    );
    await putFile({
      key,
      name: item.file.name,
      type: item.file.type,
      lastModified: item.file.lastModified,
      size: item.file.size,
      blob: item.file,
      original: item.original,
      updatedAt: Date.now(),
      layersJson,
      groupsJson,
      activeLayerId: item.activeLayerId,
      history: packed.history,
      historyCursor: packed.cursor,
    });
  }, []);

  const clearPending = useCallback(() => {
    setPending((prev) => {
      prev.forEach((item) => {
        release(item.url);
        release(item.originalUrl);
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
      const back = items.filter((item) => {
        const key = signature(item.file);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      return [...back, ...prev];
    });
  }, []);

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
        replaceLayer,
        flush,
        detachPending,
        restorePending,
        release,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useFiles(): FilesContextValue {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("FilesProvider chưa được bọc ngoài ứng dụng");
  return ctx;
}
