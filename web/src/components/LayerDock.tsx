import {
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Download,
  Eye,
  EyeOff,
  Folder,
  FolderMinus,
  FolderPlus,
  Lock,
  Pencil,
  Scissors,
  Trash2,
  Unlock,
} from "lucide-react";
import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { zip } from "fflate";
import { useFiles } from "../files";
import { useEditor } from "../editor-context";
import { useStatus } from "../status-context";
import ContextMenu, { type ContextMenuItem } from "./ContextMenu";
import { saveFile } from "../lib/download";
import { downloadBlob } from "../lib/canvas";
import { flattenDocument } from "../lib/render-layers";
import {
  copyLayersToClipboard,
  documentDimensions,
  getLayerClipboard,
  instantiateClipboardEntry,
  useLayerClipboard,
} from "../lib/layer-clipboard";
import { layerBounds } from "../lib/layers";
import {
  isBackground,
  layerTypeLabel,
  overlayName,
  type Layer,
  type LayerColorTag,
  type LayerGroup,
  type LayerStyle,
  type OverlayLayer,
} from "../lib/layers";
import { translateStrokes, type DrawStroke } from "../lib/strokes";
import { useI18n } from "../i18n/I18nProvider";

/** Layer panel dùng chung cho mọi tool. */
const BLEND_MODE_KEYS: { value: string; label?: string }[] = [
  { value: "normal" },
  { value: "multiply", label: "Multiply" },
  { value: "screen", label: "Screen" },
  { value: "overlay", label: "Overlay" },
  { value: "darken", label: "Darken" },
  { value: "lighten", label: "Lighten" },
  { value: "soft-light", label: "Soft Light" },
  { value: "hard-light", label: "Hard Light" },
];

const LAYER_COLOR_TAG_KEYS: LayerColorTag[] = [
  "red",
  "orange",
  "yellow",
  "green",
  "blue",
  "purple",
  "pink",
  "gray",
];

function supportsOpacityBlend(layer: Layer | null): layer is OverlayLayer {
  return Boolean(layer && !isBackground(layer) && layer.type !== "adjust");
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

function OpacitySlider({
  value,
  ariaLabel,
  onCommit,
}: {
  value: number;
  ariaLabel: string;
  onCommit: (next: number) => void;
}) {
  const { t } = useI18n();
  const [draft, setDraft] = useState(value);
  const draggingRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const pendingRef = useRef<number | null>(null);
  const commitRef = useRef(onCommit);
  commitRef.current = onCommit;

  useEffect(() => {
    if (!draggingRef.current) setDraft(value);
  }, [value]);

  useEffect(
    () => () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    },
    [],
  );

  function flush() {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    const val = pendingRef.current;
    pendingRef.current = null;
    if (val !== null) commitRef.current(val);
  }

  function schedule(next: number) {
    if (!draggingRef.current) {
      pendingRef.current = null;
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      commitRef.current(next);
      return;
    }
    pendingRef.current = next;
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      const val = pendingRef.current;
      pendingRef.current = null;
      if (val !== null) commitRef.current(val);
    });
  }

  return (
    <div className="layer-opacity">
      <span>{t("panels.layers.opacityShort")}</span>
      <input
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={draft}
        onPointerDown={() => {
          draggingRef.current = true;
        }}
        onPointerUp={() => {
          draggingRef.current = false;
          flush();
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
          flush();
        }}
        onChange={(e) => {
          const next = Number(e.target.value);
          setDraft(next);
          schedule(next);
        }}
        aria-label={ariaLabel}
      />
      <span>{Math.round(draft * 100)}%</span>
    </div>
  );
}

export default function LayerDock() {
  const { t } = useI18n();
  const blendModes = BLEND_MODE_KEYS.map((mode) => ({
    value: mode.value,
    label: mode.label ?? t("panels.layers.blendNormal"),
  }));
  const colorTags = LAYER_COLOR_TAG_KEYS.map((value) => ({
    value,
    label: t(`panels.layers.tags.${value}`),
  }));
  const {
    active,
    removePending,
    setLayers,
    setGroups,
    setActiveLayerId,
    setMask,
    setBackgroundHidden,
    removeBackground,
    replacePending,
  } = useFiles();
  const { toolId } = useEditor();
  const { notify } = useStatus();
  const layerClipboard = useLayerClipboard();

  const layers = active?.layers ?? [];
  const groups = active?.groups ?? [];
  const selectedId = active?.activeLayerId ?? null;
  const editMode = toolId === "edit";
  const [menu, setMenu] = useState<{
    x: number;
    y: number;
    layerId?: string;
    groupId?: string;
  } | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const pressTimer = useRef<number | null>(null);
  const styleClipboard = useRef<LayerStyle | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>(
    selectedId ? [selectedId] : [],
  );

  useEffect(() => {
    setSelectedIds((prev) => {
      if (!selectedId) return [];
      return prev.includes(selectedId) ? prev : [selectedId];
    });
  }, [selectedId]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "F10" || !event.shiftKey) return;
      if (!active || !selectedId) return;
      const layer = active.layers.find((item) => item.id === selectedId);
      if (!layer) return;
      event.preventDefault();
      const el = document.querySelector(`[data-layer-id="${CSS.escape(selectedId)}"]`);
      const rect = el?.getBoundingClientRect();
      setSelectedIds([selectedId]);
      setMenu({
        x: rect ? rect.left + 16 : 40,
        y: rect ? rect.bottom : 120,
        layerId: selectedId,
      });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, selectedId]);

  const selected = layers.find((layer) => layer.id === selectedId) ?? null;
  const selectedGroup = groups.find((group) => group.id === selectedId) ?? null;

  async function copyLayerIds(ids: string[]) {
    if (!active || ids.length === 0) return;
    const idSet = new Set(ids);
    const targets = active.layers.filter(
      (layer) => idSet.has(layer.id) && !(isBackground(layer) && layer.removed),
    );
    if (targets.length === 0) return;
    const { count } = await copyLayersToClipboard(active, targets);
    if (count > 0) {
      notify(
        count > 1
          ? t("panels.layers.copiedMany", { count })
          : t("panels.layers.copiedOne"),
        "success",
      );
    }
  }

  async function copyGroupLayers(group: LayerGroup) {
    if (!active) return;
    const children = active.layers.filter(
      (layer): layer is OverlayLayer => !isBackground(layer) && layer.groupId === group.id,
    );
    if (children.length === 0) {
      notify(t("panels.layers.groupEmptyCopy"), "info");
      return;
    }
    const { count } = await copyLayersToClipboard(active, children, group);
    if (count > 0) {
      notify(t("panels.layers.copiedGroup", { name: group.name }), "success");
    }
  }

  async function copyCurrentSelection() {
    if (!active) return;
    if (selectedGroup) {
      await copyGroupLayers(selectedGroup);
      return;
    }
    const ids =
      selectedIds.length > 0 ? selectedIds : selected ? [selected.id] : [];
    if (ids.length === 0) return;
    await copyLayerIds(ids);
  }

  async function pasteLayerFromClipboard() {
    if (!active) return;
    const entry = getLayerClipboard();
    if (!entry) return;
    const targetSize = await documentDimensions(active);
    const targetGroupId = selectedGroup
      ? selectedGroup.id
      : selected && !isBackground(selected)
        ? (selected.groupId ?? null)
        : null;
    const { layers: pasted, group: nextGroup } = instantiateClipboardEntry(
      entry,
      active.key,
      targetSize,
      { targetGroupId },
    );
    if (pasted.length === 0) return;
    const existingOverlays = active.layers.filter(
      (layer): layer is OverlayLayer => !isBackground(layer),
    );
    if (nextGroup) {
      setGroups(active.key, [...active.groups, nextGroup]);
    }
    setLayers(active.key, [...existingOverlays, ...pasted]);
    const last = pasted[pasted.length - 1];
    if (last) {
      setActiveLayerId(active.key, last.id);
      setSelectedIds(pasted.map((layer) => layer.id));
    }
    if (entry.kind === "selection") {
      notify(t("panels.layers.pastedSelection"), "success");
    } else if (nextGroup) {
      notify(t("panels.layers.pastedGroup", { name: nextGroup.name }), "success");
    } else if (pasted.length > 1) {
      notify(t("panels.layers.pastedMany", { count: pasted.length }), "success");
    } else {
      notify(t("panels.layers.pastedOne"), "success");
    }
  }

  const copyPasteRef = useRef({
    active,
    editMode,
    renaming,
    selected,
    selectedGroup,
    selectedIds,
    copyCurrentSelection,
    pasteLayerFromClipboard,
  });
  copyPasteRef.current = {
    active,
    editMode,
    renaming,
    selected,
    selectedGroup,
    selectedIds,
    copyCurrentSelection,
    pasteLayerFromClipboard,
  };

  // Hỗ trợ Ctrl/Cmd+C để sao chép nhiều lớp trong LayerDock, và Ctrl/Cmd+C/V khi ở ngoài Edit.
  useEffect(() => {
    const onCopyPasteKey = (event: KeyboardEvent) => {
      const state = copyPasteRef.current;
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      if (state.renaming !== null || isEditableTarget(event.target)) return;
      if (!state.active) return;
      const keyLower = event.key.toLowerCase();
      if (keyLower !== "c" && keyLower !== "v") return;

      if (keyLower === "c") {
        // Nếu người dùng đang bôi đen chữ trên trang thì giữ copy chữ mặc định.
        if (window.getSelection()?.toString()) return;
        // Trong Edit, ComposePanel xử lý vùng chọn & 1 lớp đơn; LayerDock ưu tiên khi chọn nhiều lớp.
        if (state.editMode && state.selectedIds.length <= 1) return;
        if (!state.selectedGroup && state.selectedIds.length === 0 && !state.selected) return;
        event.preventDefault();
        event.stopPropagation();
        void state.copyCurrentSelection();
        return;
      }

      // Ctrl/Cmd+V ngoài chế độ Edit: chỉ chặn khi clipboard nội bộ có lớp để dán.
      if (!state.editMode && getLayerClipboard()) {
        event.preventDefault();
        event.stopPropagation();
        void state.pasteLayerFromClipboard();
      }
    };
    window.addEventListener("keydown", onCopyPasteKey, true);
    return () => window.removeEventListener("keydown", onCopyPasteKey, true);
  }, []);

  // Hỗ trợ nhấn Delete / Backspace để xoá lớp hoặc nhóm đang chọn trong LayerDock.
  useEffect(() => {
    const onDeleteKey = (event: KeyboardEvent) => {
      if (event.key !== "Delete" && event.key !== "Backspace") return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (renaming !== null || isEditableTarget(event.target)) return;
      if (!active) return;

      // Trong Edit, ComposePanel đã xử lý Delete cho vùng chọn và 1 lớp đơn.
      if (editMode && !selectedGroup && selectedIds.length <= 1) return;

      if (selectedGroup && !selectedGroup.locked) {
        event.preventDefault();
        setLayers(
          active.key,
          layers.filter(
            (layer): layer is OverlayLayer =>
              !isBackground(layer) && layer.groupId !== selectedGroup.id,
          ),
        );
        setGroups(
          active.key,
          groups.filter((group) => group.id !== selectedGroup.id),
        );
        setActiveLayerId(active.key, null);
        return;
      }

      const candidateIds =
        selectedIds.length > 0 ? selectedIds : selected ? [selected.id] : [];
      const bgSelected = candidateIds.some((id) => {
        const layer = layers.find((item) => item.id === id);
        return Boolean(layer && isBackground(layer) && !layer.removed);
      });
      const deletable = candidateIds.filter((id) => {
        const layer = layers.find((item) => item.id === id);
        return Boolean(layer && !isBackground(layer) && !layer.locked);
      });
      if (!bgSelected && deletable.length === 0) return;

      event.preventDefault();
      const remainingOverlays = layers.filter(
        (layer): layer is OverlayLayer =>
          !isBackground(layer) && !deletable.includes(layer.id),
      );
      if (bgSelected && remainingOverlays.length === 0) {
        removePending(active.key);
        setSelectedIds([]);
        return;
      }
      if (deletable.length > 0) {
        setLayers(active.key, remainingOverlays);
      }
      if (bgSelected) {
        removeBackground(active.key);
      }
      setSelectedIds([]);
      setActiveLayerId(active.key, null);
    };
    window.addEventListener("keydown", onDeleteKey);
    return () => window.removeEventListener("keydown", onDeleteKey);
  }, [
    active,
    editMode,
    groups,
    layers,
    removeBackground,
    removePending,
    renaming,
    selected,
    selectedGroup,
    selectedIds,
    setActiveLayerId,
    setGroups,
    setLayers,
  ]);

  if (!active) return null;

  function startRename(id: string, current: string) {
    setRenaming(id);
    setRenameValue(current);
  }

  function commitRename(id: string) {
    if (renaming !== id) return;
    const value = renameValue.trim();
    if (value) {
      if (groups.some((group) => group.id === id)) updateGroup(id, { name: value });
      else updateOverlay(id, { name: value });
    }
    setRenaming(null);
  }

  function openLayerMenu(event: ReactMouseEvent, layer: Layer) {
    event.preventDefault();
    event.stopPropagation();
    setActiveLayerId(active!.key, layer.id);
    if (!selectedIds.includes(layer.id)) setSelectedIds([layer.id]);
    setMenu({ x: event.clientX, y: event.clientY, layerId: layer.id });
  }

  function startLongPress(event: React.PointerEvent, layer: Layer) {
    if (event.button !== 0) return;
    if (pressTimer.current) window.clearTimeout(pressTimer.current);
    const { clientX, clientY } = event;
    pressTimer.current = window.setTimeout(() => {
      setActiveLayerId(active!.key, layer.id);
      setSelectedIds([layer.id]);
      setMenu({ x: clientX, y: clientY, layerId: layer.id });
      pressTimer.current = null;
    }, 500);
  }

  function clearLongPress() {
    if (pressTimer.current) {
      window.clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
  }

  function openGroupMenu(event: ReactMouseEvent, group: LayerGroup) {
    event.preventDefault();
    event.stopPropagation();
    setActiveLayerId(active!.key, group.id);
    setMenu({ x: event.clientX, y: event.clientY, groupId: group.id });
  }

  function notifyOpenProps(id: string) {
    if (!editMode) return;
    const target = layers.find((layer) => layer.id === id);
    if (!target || isBackground(target) || target.type === "adjust") return;
    window.dispatchEvent(
      new CustomEvent("it:compose-action", { detail: "open-properties" }),
    );
  }

  function selectRow(event: ReactMouseEvent, id: string) {
    const multi = event.metaKey || event.ctrlKey;
    const range = event.shiftKey;
    if (range && selectedId) {
      const ordered = layers
        .filter((layer): layer is OverlayLayer => !isBackground(layer))
        .map((layer) => layer.id)
        .reverse();
      const from = ordered.indexOf(selectedId);
      const to = ordered.indexOf(id);
      if (from >= 0 && to >= 0) {
        const ids = ordered.slice(Math.min(from, to), Math.max(from, to) + 1);
        setSelectedIds(ids);
        setActiveLayerId(active!.key, id);
        notifyOpenProps(id);
        return;
      }
    }
    if (multi) {
      setSelectedIds((prev) => {
        if (prev.includes(id)) {
          const next = prev.filter((value) => value !== id);
          if (selectedId === id) {
            setActiveLayerId(active!.key, next[next.length - 1] ?? null);
          }
          return next;
        }
        setActiveLayerId(active!.key, id);
        notifyOpenProps(id);
        return [...prev, id];
      });
      return;
    }
    setSelectedIds([id]);
    setActiveLayerId(active!.key, id);
    notifyOpenProps(id);
  }

  function bulkDuplicate(ids: string[]) {
    const overlays = layers.filter(
      (layer): layer is OverlayLayer => !isBackground(layer),
    );
    const copies = overlays
      .filter((layer) => ids.includes(layer.id))
      .map((layer) => ({
        ...layer,
        id: crypto.randomUUID(),
        x: Number(layer.x ?? 0) + 12,
        y: Number(layer.y ?? 0) + 12,
        name: layer.name
          ? t("panels.layers.copySuffix", { name: String(layer.name) })
          : layer.name,
      }));
    setLayers(active!.key, [...overlays, ...copies]);
    setSelectedIds(copies.map((layer) => layer.id));
    setActiveLayerId(active!.key, copies[copies.length - 1]?.id ?? null);
  }

  function bulkPatch(ids: string[], patch: Partial<OverlayLayer>) {
    setLayers(
      active!.key,
      layers
        .filter((layer): layer is OverlayLayer => !isBackground(layer))
        .map((layer) => (ids.includes(layer.id) ? { ...layer, ...patch } : layer)),
    );
  }

  function bulkRemove(ids: string[]) {
    setLayers(
      active!.key,
      layers.filter(
        (layer): layer is OverlayLayer =>
          !isBackground(layer) && !ids.includes(layer.id),
      ),
    );
    setSelectedIds([]);
    setActiveLayerId(active!.key, null);
  }

  function groupLayers(ids: string[]) {
    const valid = ids.filter((id) =>
      layers.some((layer) => layer.id === id && !isBackground(layer)),
    );
    if (valid.length === 0) {
      addGroup();
      return;
    }
    const id = crypto.randomUUID();
    const group: LayerGroup = {
      id,
      name: t("panels.layers.defaultGroupName", { n: groups.length + 1 }),
      collapsed: false,
      hidden: false,
      locked: false,
    };
    setGroups(active!.key, [...groups, group]);
    setLayers(
      active!.key,
      layers
        .filter((layer): layer is OverlayLayer => !isBackground(layer))
        .map((layer) => (valid.includes(layer.id) ? { ...layer, groupId: id } : layer)),
    );
    setSelectedIds([]);
    setActiveLayerId(active!.key, id);
  }

  function moveLayersToGroup(ids: string[], groupId: string | null) {
    setLayers(
      active!.key,
      layers
        .filter((layer): layer is OverlayLayer => !isBackground(layer))
        .map((layer) => (ids.includes(layer.id) ? { ...layer, groupId } : layer)),
    );
    setSelectedIds(ids);
  }

  function alignSelected(ids: string[], mode: "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom") {
    const overlays = layers.filter(
      (layer): layer is OverlayLayer => !isBackground(layer),
    );
    const boxes = overlays
      .filter((layer) => ids.includes(layer.id))
      .map((layer) => ({ layer, box: layerBounds(layer) }));
    if (boxes.length < 2) return;
    const minX = Math.min(...boxes.map((item) => item.box.x));
    const maxX = Math.max(...boxes.map((item) => item.box.x + item.box.w));
    const minY = Math.min(...boxes.map((item) => item.box.y));
    const maxY = Math.max(...boxes.map((item) => item.box.y + item.box.h));
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    setLayers(
      active!.key,
      overlays.map((layer) => {
        if (!ids.includes(layer.id)) return layer;
        const box = layerBounds(layer);
        if (mode === "left") return { ...layer, x: minX };
        if (mode === "right") return { ...layer, x: maxX - box.w };
        if (mode === "hcenter") return { ...layer, x: centerX - box.w / 2 };
        if (mode === "top") return { ...layer, y: minY };
        if (mode === "bottom") return { ...layer, y: maxY - box.h };
        return { ...layer, y: centerY - box.h / 2 };
      }),
    );
  }

  function distributeSelected(ids: string[], axis: "x" | "y") {
    const overlays = layers.filter(
      (layer): layer is OverlayLayer => !isBackground(layer),
    );
    const boxes = overlays
      .filter((layer) => ids.includes(layer.id))
      .map((layer) => ({ layer, box: layerBounds(layer) }))
      .sort((a, b) =>
        axis === "x"
          ? a.box.x + a.box.w / 2 - (b.box.x + b.box.w / 2)
          : a.box.y + a.box.h / 2 - (b.box.y + b.box.h / 2),
      );
    if (boxes.length < 3) return;
    const first = boxes[0]!;
    const last = boxes[boxes.length - 1]!;
    const start =
      axis === "x" ? first.box.x + first.box.w / 2 : first.box.y + first.box.h / 2;
    const end = axis === "x" ? last.box.x + last.box.w / 2 : last.box.y + last.box.h / 2;
    const step = (end - start) / (boxes.length - 1);
    const positions = new Map(
      boxes.map((item, index) => [
        item.layer.id,
        start + step * index - (axis === "x" ? item.box.w / 2 : item.box.h / 2),
      ]),
    );
    setLayers(
      active!.key,
      overlays.map((layer) =>
        positions.has(layer.id)
          ? { ...layer, [axis === "x" ? "x" : "y"]: positions.get(layer.id)! }
          : layer,
      ),
    );
  }

  async function flattenAll() {
    if (!active) return;
    const file = await flattenDocument(active);
    replacePending(active.key, file, true, t("panels.layers.flattenAllHistory"));
    setActiveLayerId(active.key, null);
  }

  async function exportAllLayers() {
    if (!active) return;
    const { exportLayerFile } = await import("../lib/export-layer");
    const files: Record<string, Uint8Array> = {};
    let index = 1;
    for (const layer of layers) {
      const file = await exportLayerFile(active, layer);
      const safe = file.name.replace(/[^\w.-]+/g, "-");
      files[`${String(index).padStart(2, "0")}-${safe}`] = new Uint8Array(
        await file.arrayBuffer(),
      );
      index++;
    }
    const zipped = await new Promise<Uint8Array>((resolve, reject) => {
      zip(files, { level: 0 }, (err, data) => (err ? reject(err) : resolve(data)));
    });
    downloadBlob(
      new Blob([zipped.slice().buffer as ArrayBuffer], { type: "application/zip" }),
      `${active.file.name.replace(/\.[^.]+$/, "")}-layers.zip`,
    );
  }

  function moveBefore(dragId: string, targetId: string) {    if (dragId === targetId) return;
    const overlays = layers.filter(
      (layer): layer is OverlayLayer => !isBackground(layer),
    );
    const ordered = [...overlays].reverse();
    const from = ordered.findIndex((layer) => layer.id === dragId);
    const to = ordered.findIndex((layer) => layer.id === targetId);
    if (from < 0 || to < 0) return;
    const next = [...ordered];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item!);
    setLayers(active!.key, next.reverse());
  }

  async function exportLayer(layer: Layer) {
    const { exportLayerFile } = await import("../lib/export-layer");
    const file = await exportLayerFile(active!, layer);
    saveFile(file);
  }

  function updateOverlay(id: string, patch: Partial<OverlayLayer>) {
    setLayers(
      active!.key,
      layers
        .filter((layer): layer is OverlayLayer => !isBackground(layer))
        .map((layer) => (layer.id === id ? { ...layer, ...patch } : layer)),
    );
  }

  function toggleClipping(layer: OverlayLayer) {
    if (layer.clippedTo) {
      updateOverlay(layer.id, { clippedTo: null });
      return;
    }
    const overlays = layers.filter(
      (item): item is OverlayLayer => !isBackground(item),
    );
    const index = overlays.findIndex((item) => item.id === layer.id);
    const below = index > 0 ? overlays[index - 1] : null;
    if (!below || below.type === "adjust") return;
    updateOverlay(layer.id, { clippedTo: below.id });
  }

  function toggleLayerMask(layer: OverlayLayer) {
    if (!layer.mask) return;
    updateOverlay(layer.id, {
      mask: { ...layer.mask, enabled: layer.mask.enabled === false },
    });
  }

  function removeLayerMask(layer: OverlayLayer) {
    if (!layer.mask) return;
    updateOverlay(layer.id, { mask: undefined });
  }

  function copyLayerStyle(layer: OverlayLayer) {
    styleClipboard.current = layer.style
      ? (JSON.parse(JSON.stringify(layer.style)) as LayerStyle)
      : null;
  }

  function pasteLayerStyle(layer: OverlayLayer) {
    const style = styleClipboard.current;
    if (!style) return;
    updateOverlay(layer.id, {
      style: JSON.parse(JSON.stringify(style)) as LayerStyle,
    });
  }

  function clearLayerStyle(layer: OverlayLayer) {
    updateOverlay(layer.id, { style: undefined });
  }

  function mergeDownFromDock(layer: OverlayLayer) {
    if (!active) return;
    setActiveLayerId(active.key, layer.id);
    setMenu(null);
    window.setTimeout(() => {
      window.dispatchEvent(
        new CustomEvent("it:compose-action", { detail: "merge-down" }),
      );
    }, 60);
  }

  function updateGroup(id: string, patch: Partial<LayerGroup>) {
    setGroups(
      active!.key,
      groups.map((group) => (group.id === id ? { ...group, ...patch } : group)),
    );
  }

  function move(id: string, delta: number) {
    const overlay = layers.find(
      (layer): layer is OverlayLayer => !isBackground(layer) && layer.id === id,
    );
    if (!overlay) return;
    const overlays = layers.filter((layer): layer is OverlayLayer => !isBackground(layer));
    const index = overlays.findIndex((layer) => layer.id === id);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= overlays.length) return;
    const next = [...overlays];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item!);
    setLayers(active!.key, next);
  }

  function duplicate(id: string) {
    const overlay = layers.find(
      (layer): layer is OverlayLayer => !isBackground(layer) && layer.id === id,
    );
    if (!overlay) return;
    const copy = {
      ...overlay,
      id: crypto.randomUUID(),
      x: (Number(overlay.x) || 0) + 12,
      y: (Number(overlay.y) || 0) + 12,
    } as OverlayLayer;
    if (overlay.type === "brush" && Array.isArray(overlay.points)) {
      copy.points = (overlay.points as { x: number; y: number }[]).map((point) => ({
        x: point.x + 12,
        y: point.y + 12,
      }));
    }
    if (overlay.type === "draw" && Array.isArray(overlay.strokes)) {
      copy.strokes = translateStrokes(overlay.strokes as DrawStroke[], 12, 12);
    }
    setLayers(
      active!.key,
      layers
        .filter((layer): layer is OverlayLayer => !isBackground(layer))
        .concat(copy),
    );
    setActiveLayerId(active!.key, copy.id);
  }

  function remove(id: string) {
    const overlay = layers.find(
      (layer): layer is OverlayLayer => !isBackground(layer) && layer.id === id,
    );
    if (!overlay) return;
    setLayers(
      active!.key,
      layers.filter(
        (layer): layer is OverlayLayer => !isBackground(layer) && layer.id !== id,
      ),
    );
    if (selectedId === id) setActiveLayerId(active!.key, null);
  }

  function addGroup() {
    const group: LayerGroup = {
      id: crypto.randomUUID(),
      name: t("panels.layers.defaultGroupName", { n: groups.length + 1 }),
      collapsed: false,
      hidden: false,
      locked: false,
    };
    setGroups(active!.key, [...groups, group]);
  }

  function groupSelected() {
    groupLayers(selectedIds);
  }

  function ungroup() {
    if (!selected && !selectedId) return;
    if (selectedId && groups.some((group) => group.id === selectedId)) {
      const groupId = selectedId;
      setLayers(
        active!.key,
        layers
          .filter((layer): layer is OverlayLayer => !isBackground(layer))
          .map((layer) =>
            layer.groupId === groupId ? { ...layer, groupId: null } : layer,
          ),
      );
      setGroups(active!.key, groups.filter((group) => group.id !== groupId));
      return;
    }
    if (!selected) return;
    if (isBackground(selected)) return;
    if (selectedIds.length > 1) {
      moveLayersToGroup(selectedIds, null);
      return;
    }
    const groupId = selected.groupId;
    const overlays = layers.filter(
      (layer): layer is OverlayLayer => !isBackground(layer),
    );
    setLayers(
      active!.key,
      overlays.map((layer) =>
        layer.groupId === groupId ? { ...layer, groupId: null } : layer,
      ),
    );
    if (groupId) {
      const remaining = overlays.filter(
        (layer) => layer.groupId === groupId && layer.id !== selected.id,
      );
      if (remaining.length === 0) {
        setGroups(active!.key, groups.filter((group) => group.id !== groupId));
      }
    }
  }

  function deleteGroup(groupId: string) {
    setLayers(
      active!.key,
      layers.filter(
        (layer): layer is OverlayLayer => !isBackground(layer) && layer.groupId !== groupId,
      ),
    );
    setGroups(active!.key, groups.filter((group) => group.id !== groupId));
  }

  function deleteBackgroundLayer() {
    if (!active) return;
    const hasOverlays = layers.some((layer) => !isBackground(layer));
    if (!hasOverlays) {
      removePending(active.key);
    } else {
      removeBackground(active.key);
    }
    setSelectedIds([]);
  }

  const visibleLayers = layers.filter(
    (layer) => !(isBackground(layer) && layer.removed),
  );
  const ordered = [...visibleLayers].reverse();
  const ungrouped = ordered.filter(
    (layer) => !layer.groupId || !groups.some((group) => group.id === layer.groupId),
  );
  const menuLayer = menu?.layerId
    ? layers.find((layer) => layer.id === menu.layerId) ?? null
    : null;
  const menuGroup = menu?.groupId
    ? groups.find((group) => group.id === menu.groupId) ?? null
    : null;
  const menuOverlay =
    menuLayer && !isBackground(menuLayer) ? (menuLayer as OverlayLayer) : null;
  const menuIds =
    menuLayer && selectedIds.includes(menuLayer.id)
      ? selectedIds
      : menuLayer
        ? [menuLayer.id]
        : [];
  const layerExtraItems: ContextMenuItem[] = (() => {
    if (!menuOverlay) return [];
    const items: ContextMenuItem[] = [];
    if (menuOverlay.type !== "adjust") {
      const overlays = layers.filter(
        (layer): layer is OverlayLayer => !isBackground(layer),
      );
      const index = overlays.findIndex((layer) => layer.id === menuOverlay.id);
      const below = index > 0 ? overlays[index - 1] : null;
      const canClip =
        Boolean(menuOverlay.clippedTo) ||
        Boolean(below && below.type !== "adjust");
      items.push({
        id: "clip-toggle",
        label: menuOverlay.clippedTo
          ? t("panels.layers.clipRemove")
          : t("panels.layers.clipCreate"),
        icon: Scissors,
        disabled: !canClip,
        onSelect: () => toggleClipping(menuOverlay),
      });
      const hasStyle = Boolean(
        menuOverlay.style &&
          Object.values(menuOverlay.style).some((value) => Boolean(value)),
      );
      items.push({
        id: "style-copy",
        label: t("panels.layers.copyStyle"),
        icon: Copy,
        disabled: !hasStyle,
        onSelect: () => copyLayerStyle(menuOverlay),
      });
      items.push({
        id: "style-paste",
        label: t("panels.layers.pasteStyle"),
        icon: Copy,
        disabled: !styleClipboard.current,
        onSelect: () => pasteLayerStyle(menuOverlay),
      });
      if (hasStyle) {
        items.push({
          id: "style-clear",
          label: t("panels.layers.clearStyle"),
          icon: Trash2,
          onSelect: () => clearLayerStyle(menuOverlay),
        });
      }
      items.push({
        id: "lock-alpha",
        label: menuOverlay.lockAlpha
          ? t("panels.layers.unlockAlpha")
          : t("panels.layers.lockAlpha"),
        icon: menuOverlay.lockAlpha ? Unlock : Lock,
        active: Boolean(menuOverlay.lockAlpha),
        onSelect: () =>
          updateOverlay(menuOverlay.id, { lockAlpha: !menuOverlay.lockAlpha }),
      });
      items.push({
        id: "color-tag-sub",
        label: t("panels.layers.colorTag"),
        children: [
          {
            id: "tag-none",
            label: t("panels.layers.noColorTag"),
            active: !menuOverlay.colorTag,
            onSelect: () => updateOverlay(menuOverlay.id, { colorTag: null }),
          },
          ...colorTags.map((tag) => ({
            id: `tag-${tag.value}`,
            label: tag.label,
            active: menuOverlay.colorTag === tag.value,
            onSelect: () =>
              updateOverlay(menuOverlay.id, { colorTag: tag.value }),
          })),
        ],
      });
    }
    if (menuOverlay.mask?.ref) {
      items.push({
        id: "mask-toggle",
        label:
          menuOverlay.mask.enabled === false
            ? t("panels.layers.maskEnable")
            : t("panels.layers.maskDisable"),
        icon: Eye,
        onSelect: () => toggleLayerMask(menuOverlay),
      });
      items.push({
        id: "mask-remove",
        label: t("panels.layers.maskRemove"),
        icon: Trash2,
        onSelect: () => removeLayerMask(menuOverlay),
      });
    }
    if (editMode && menuOverlay.type !== "adjust") {
      const overlays = layers.filter(
        (layer): layer is OverlayLayer => !isBackground(layer),
      );
      const index = overlays.findIndex((layer) => layer.id === menuOverlay.id);
      if (index > 0) {
        items.push({
          id: "merge-down",
          label: t("panels.layers.mergeDown"),
          icon: ChevronDown,
          shortcut: "Ctrl/Cmd+E",
          onSelect: () => mergeDownFromDock(menuOverlay),
        });
      }
    }
    if (items.length > 0) items.push({ kind: "separator" });
    return items;
  })();

  return (
    <div className="layers-panel layer-dock">
      <div className="layers-head">
        <span>{t("panels.layers.title")}</span>
        <span>{visibleLayers.length}</span>
      </div>

      <div className="layers-list">
        {groups.map((group) => {
          const children = ordered.filter((layer) => layer.groupId === group.id);
          return (
            <div key={group.id} className="layer-group">
              <div
                className={`layer-group-head${selectedId === group.id ? " selected" : ""}`}
                onClick={() => setActiveLayerId(active.key, group.id)}
                onContextMenu={(e) => openGroupMenu(e, group)}
                onDragOver={(e) => {
                  if (!draggingId) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (draggingId) moveLayersToGroup([draggingId], group.id);
                  setDraggingId(null);
                }}
              >
                <button
                  type="button"
                  className="layer-eye"
                  onClick={(e) => {
                    e.stopPropagation();
                    updateGroup(group.id, { hidden: !group.hidden });
                  }}
                  aria-label={
                    group.hidden
                      ? t("panels.layers.showGroup")
                      : t("panels.layers.hideGroup")
                  }
                >
                  {group.hidden ? <EyeOff size={13} /> : <Eye size={13} />}
                </button>
                <button
                  type="button"
                  className="layer-eye"
                  onClick={(e) => {
                    e.stopPropagation();
                    updateGroup(group.id, { collapsed: !group.collapsed });
                  }}
                  aria-label={
                    group.collapsed
                      ? t("panels.layers.expandGroup")
                      : t("panels.layers.collapseGroup")
                  }
                >
                  {group.collapsed ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
                </button>
                <Folder size={13} />
                {renaming === group.id ? (
                  <input
                    className="layer-rename"
                    value={renameValue}
                    autoFocus
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setRenameValue(e.target.value)}
                    onBlur={() => commitRename(group.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commitRename(group.id);
                      if (e.key === "Escape") setRenaming(null);
                    }}
                  />
                ) : (
                  <span className="layer-name">{group.name}</span>
                )}
                <span className="layer-count">{children.length}</span>
                <button
                  type="button"
                  className="layer-eye"
                  onClick={(e) => {
                    e.stopPropagation();
                    updateGroup(group.id, { locked: !group.locked });
                  }}
                  aria-label={
                    group.locked
                      ? t("panels.layers.unlockGroup")
                      : t("panels.layers.lockGroup")
                  }
                >
                  {group.locked ? <Lock size={12} /> : <Unlock size={12} />}
                </button>
                <button
                  type="button"
                  className="layer-eye"
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteGroup(group.id);
                  }}
                  aria-label={t("panels.layers.deleteGroup")}
                >
                  <Trash2 size={12} />
                </button>
              </div>
              {!group.collapsed &&
                children.map((layer) => renderRow(layer, true))}
            </div>
          );
        })}
        {ungrouped.map((layer) => renderRow(layer, false))}
      </div>

      {supportsOpacityBlend(selected) && (
        <div className="layer-mix-row">
          <div className="layer-blend">
            <select
              className="select"
              value={String(selected.blendMode ?? "normal")}
              onChange={(e) =>
                updateOverlay(selected.id, { blendMode: e.target.value })
              }
              aria-label={t("panels.layers.blendAria")}
              title={t("panels.layers.blendTitle")}
            >
              {blendModes.map((mode) => (
                <option key={mode.value} value={mode.value}>
                  {mode.label}
                </option>
              ))}
            </select>
          </div>
          <OpacitySlider
            value={Number(selected.opacity ?? 1)}
            ariaLabel={t("panels.layers.opacityAria")}
            onCommit={(opacity) => updateOverlay(selected.id, { opacity })}
          />
        </div>
      )}

      {selectedGroup && (
        <div className="layer-mix-row">
          <div className="layer-blend">
            <select
              className="select"
              value={selectedGroup.blendMode ?? "normal"}
              onChange={(e) =>
                updateGroup(selectedGroup.id, { blendMode: e.target.value })
              }
              aria-label={t("panels.layers.groupBlendAria")}
              title={t("panels.layers.groupBlendTitle")}
            >
              {blendModes.map((mode) => (
                <option key={mode.value} value={mode.value}>
                  {mode.label}
                </option>
              ))}
            </select>
          </div>
          <OpacitySlider
            value={selectedGroup.opacity ?? 1}
            ariaLabel={t("panels.layers.groupOpacityAria")}
            onCommit={(opacity) => updateGroup(selectedGroup.id, { opacity })}
          />
        </div>
      )}

      <div className="layers-actions">
        {editMode && (
          <>
            <button
              type="button"
              className="zoom-btn"
              onClick={groupSelected}
              title={t("panels.layers.groupSelectedTitle")}
              aria-label={t("panels.layers.groupSelectedAria")}
            >
              <FolderPlus size={14} />
            </button>
            <button
              type="button"
              className="zoom-btn"
              onClick={ungroup}
              title={t("panels.layers.ungroupTitle")}
              aria-label={t("panels.layers.ungroupAria")}
              disabled={!selected || isBackground(selected)}
            >
              <FolderMinus size={14} />
            </button>
            <span className="layers-spacer" />
          </>
        )}
        <button
          type="button"
          className="zoom-btn"
          onClick={() => void copyCurrentSelection()}
          title={t("panels.layers.copyLayerTitle")}
          aria-label={t("panels.layers.copyLayerAria")}
          disabled={
            !selectedGroup &&
            selectedIds.length === 0 &&
            (!selected || (isBackground(selected) && selected.removed))
          }
        >
          <Copy size={14} />
        </button>
        <button
          type="button"
          className="zoom-btn"
          onClick={() => void pasteLayerFromClipboard()}
          title={t("panels.layers.pasteLayerTitle")}
          aria-label={t("panels.layers.pasteLayerAria")}
          disabled={!layerClipboard}
        >
          <ClipboardPaste size={14} />
        </button>
        <button
          type="button"
          className="zoom-btn"
          onClick={() => selected && duplicate(selected.id)}
          title={t("panels.layers.duplicateLayerTitle")}
          aria-label={t("panels.layers.duplicateLayerAria")}
          disabled={!selected || isBackground(selected)}
        >
          <CopyPlus size={14} />
        </button>
        <button
          type="button"
          className="zoom-btn"
          onClick={() => selected && move(selected.id, 1)}
          title={t("panels.layers.moveUp")}
          aria-label={t("panels.layers.moveUp")}
          disabled={!selected || isBackground(selected)}
        >
          <ChevronUp size={14} />
        </button>
        <button
          type="button"
          className="zoom-btn"
          onClick={() => selected && move(selected.id, -1)}
          title={t("panels.layers.moveDown")}
          aria-label={t("panels.layers.moveDown")}
          disabled={!selected || isBackground(selected)}
        >
          <ChevronDown size={14} />
        </button>
        <button
          type="button"
          className="zoom-btn"
          onClick={() => selected && remove(selected.id)}
          title={t("panels.layers.deleteLayer")}
          aria-label={t("panels.layers.deleteLayer")}
          disabled={!selected || isBackground(selected)}
        >
          <Trash2 size={14} />
        </button>
      </div>

      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          items={
            menuGroup
              ? [
                  {
                    id: "rename",
                    label: t("panels.layers.renameGroup"),
                    icon: Pencil,
                    onSelect: () => startRename(menuGroup.id, menuGroup.name),
                  },
                  {
                    id: "copy-group",
                    label: t("panels.layers.copyGroup"),
                    icon: Copy,
                    shortcut: "Ctrl/Cmd+C",
                    onSelect: () => void copyGroupLayers(menuGroup),
                  },
                  {
                    id: "paste-group",
                    label: t("panels.layers.pasteLayer"),
                    icon: ClipboardPaste,
                    shortcut: "Ctrl/Cmd+V",
                    disabled: !layerClipboard,
                    onSelect: () => void pasteLayerFromClipboard(),
                  },
                  { kind: "separator" },
                  {
                    id: "hide",
                    label: menuGroup.hidden
                      ? t("panels.layers.showGroup")
                      : t("panels.layers.hideGroup"),
                    icon: menuGroup.hidden ? Eye : EyeOff,
                    onSelect: () => updateGroup(menuGroup.id, { hidden: !menuGroup.hidden }),
                  },
                  {
                    id: "lock",
                    label: menuGroup.locked
                      ? t("panels.layers.unlockGroup")
                      : t("panels.layers.lockGroup"),
                    icon: menuGroup.locked ? Unlock : Lock,
                    onSelect: () => updateGroup(menuGroup.id, { locked: !menuGroup.locked }),
                  },
                  { kind: "separator" },
                  {
                    id: "delete-group",
                    label: t("panels.layers.deleteGroup"),
                    icon: Trash2,
                    danger: true,
                    onSelect: () => deleteGroup(menuGroup.id),
                  },
                ]
              : menuLayer && isBackground(menuLayer)
                ? [
                    {
                      id: "bg-copy",
                      label: t("panels.layers.copyLayer"),
                      icon: Copy,
                      shortcut: "Ctrl/Cmd+C",
                      onSelect: () => void copyLayerIds([menuLayer.id]),
                    },
                    {
                      id: "bg-paste",
                      label: t("panels.layers.pasteLayer"),
                      icon: ClipboardPaste,
                      shortcut: "Ctrl/Cmd+V",
                      disabled: !layerClipboard,
                      onSelect: () => void pasteLayerFromClipboard(),
                    },
                    { kind: "separator" as const },
                    {
                      id: "bg-hide",
                      label: menuLayer.hidden
                        ? t("panels.layers.showLayer")
                        : t("panels.layers.hideLayer"),
                      icon: menuLayer.hidden ? Eye : EyeOff,
                      onSelect: () =>
                        setBackgroundHidden(active.key, !menuLayer.hidden),
                    },
                    ...(menuLayer.maskUrl
                      ? [
                          {
                            id: "bg-clear-mask",
                            label: t("panels.layers.clearMaskHistory"),
                            icon: Trash2,
                            onSelect: () =>
                              setMask(
                                active.key,
                                undefined,
                                t("panels.layers.clearMaskHistory"),
                              ),
                          },
                        ]
                      : []),
                    { kind: "separator" as const },
                    {
                      id: "bg-delete",
                      label: layers.some((layer) => !isBackground(layer))
                        ? t("panels.layers.deleteLayer")
                        : t("panels.layers.removeFromTray"),
                      icon: Trash2,
                      danger: true,
                      onSelect: deleteBackgroundLayer,
                    },
                  ]
              : menuLayer
                ? menuIds.length > 1
                  ? [
                      {
                        id: "bulk-copy",
                        label: t("panels.layers.copyCount", { count: menuIds.length }),
                        icon: Copy,
                        shortcut: "Ctrl/Cmd+C",
                        onSelect: () => void copyLayerIds(menuIds),
                      },
                      {
                        id: "bulk-paste",
                        label: t("panels.layers.pasteLayer"),
                        icon: ClipboardPaste,
                        shortcut: "Ctrl/Cmd+V",
                        disabled: !layerClipboard,
                        onSelect: () => void pasteLayerFromClipboard(),
                      },
                      {
                        id: "bulk-duplicate",
                        label: t("panels.layers.duplicateCount", { count: menuIds.length }),
                        icon: CopyPlus,
                        onSelect: () => bulkDuplicate(menuIds),
                      },
                      {
                        id: "bulk-group",
                        label: t("panels.layers.groupCount", { count: menuIds.length }),
                        icon: FolderPlus,
                        onSelect: () => groupLayers(menuIds),
                      },
                      ...groups.map((group) => ({
                        id: `bulk-move-${group.id}`,
                        label: t("panels.layers.moveToGroup", { name: group.name }),
                        icon: Folder,
                        onSelect: () => moveLayersToGroup(menuIds, group.id),
                      })),
                      ...(menuIds.some((id) =>
                        layers.some((layer) => layer.id === id && layer.groupId),
                      )
                        ? [
                            {
                              id: "bulk-ungroup",
                              label: t("panels.layers.moveOutOfGroup"),
                              icon: FolderMinus,
                              onSelect: () => moveLayersToGroup(menuIds, null),
                            },
                          ]
                        : []),
                      { kind: "separator" },
                      {
                        id: "bulk-hide",
                        label: t("panels.layers.hideCount", { count: menuIds.length }),
                        icon: EyeOff,
                        onSelect: () => bulkPatch(menuIds, { hidden: true }),
                      },
                      {
                        id: "bulk-lock",
                        label: t("panels.layers.lockCount", { count: menuIds.length }),
                        icon: Lock,
                        onSelect: () => bulkPatch(menuIds, { locked: true }),
                      },
                      { kind: "separator" },
                      {
                        id: "align-left",
                        label: t("panels.layers.alignLeft"),
                        onSelect: () => alignSelected(menuIds, "left"),
                      },
                      {
                        id: "align-hcenter",
                        label: t("panels.layers.alignHCenter"),
                        onSelect: () => alignSelected(menuIds, "hcenter"),
                      },
                      {
                        id: "align-right",
                        label: t("panels.layers.alignRight"),
                        onSelect: () => alignSelected(menuIds, "right"),
                      },
                      {
                        id: "align-top",
                        label: t("panels.layers.alignTop"),
                        onSelect: () => alignSelected(menuIds, "top"),
                      },
                      {
                        id: "align-vcenter",
                        label: t("panels.layers.alignVCenter"),
                        onSelect: () => alignSelected(menuIds, "vcenter"),
                      },
                      {
                        id: "align-bottom",
                        label: t("panels.layers.alignBottom"),
                        onSelect: () => alignSelected(menuIds, "bottom"),
                      },
                      {
                        id: "distribute-x",
                        label: t("panels.layers.distributeX"),
                        onSelect: () => distributeSelected(menuIds, "x"),
                      },
                      {
                        id: "distribute-y",
                        label: t("panels.layers.distributeY"),
                        onSelect: () => distributeSelected(menuIds, "y"),
                      },
                      { kind: "separator" },
                      {
                        id: "bulk-delete",
                        label: t("panels.layers.deleteCount", { count: menuIds.length }),
                        icon: Trash2,
                        danger: true,
                        onSelect: () => bulkRemove(menuIds),
                      },
                    ]
                  : [
                    {
                      id: "rename",
                      label: t("panels.layers.renameLayer"),
                      icon: Pencil,
                      onSelect: () => startRename(menuLayer.id, overlayName(menuLayer)),
                    },
                    {
                      id: "copy-layer",
                      label: t("panels.layers.copyLayer"),
                      icon: Copy,
                      shortcut: "Ctrl/Cmd+C",
                      onSelect: () => void copyLayerIds([menuLayer.id]),
                    },
                    {
                      id: "paste-layer",
                      label: t("panels.layers.pasteLayer"),
                      icon: ClipboardPaste,
                      shortcut: "Ctrl/Cmd+V",
                      disabled: !layerClipboard,
                      onSelect: () => void pasteLayerFromClipboard(),
                    },
                    {
                      id: "duplicate",
                      label: t("panels.layers.duplicateLayer"),
                      icon: CopyPlus,
                      shortcut: "Ctrl/Cmd+J",
                      onSelect: () => duplicate(menuLayer.id),
                    },
                    ...groups.map((group) => ({
                      id: `move-${group.id}`,
                      label: t("panels.layers.moveToGroup", { name: group.name }),
                      icon: Folder,
                      active: menuLayer.groupId === group.id,
                      onSelect: () => moveLayersToGroup([menuLayer.id], group.id),
                    })),
                    ...(menuLayer.groupId
                      ? [
                          {
                            id: "move-out",
                            label: t("panels.layers.moveOutOfGroup"),
                            icon: FolderMinus,
                            onSelect: () => moveLayersToGroup([menuLayer.id], null),
                          },
                        ]
                      : []),
                    { kind: "separator" },
                    {
                      id: "up",
                      label: t("panels.layers.moveUp"),
                      icon: ChevronUp,
                      onSelect: () => move(menuLayer.id, 1),
                    },
                    {
                      id: "down",
                      label: t("panels.layers.moveDown"),
                      icon: ChevronDown,
                      onSelect: () => move(menuLayer.id, -1),
                    },
                    { kind: "separator" },
                    {
                      id: "hide",
                      label: menuLayer.hidden
                        ? t("panels.layers.showLayer")
                        : t("panels.layers.hideLayer"),
                      icon: menuLayer.hidden ? Eye : EyeOff,
                      onSelect: () =>
                        updateOverlay(menuLayer.id, { hidden: !menuLayer.hidden }),
                    },
                    {
                      id: "lock",
                      label: menuLayer.locked
                        ? t("panels.layers.unlockLayer")
                        : t("panels.layers.lockLayer"),
                      icon: menuLayer.locked ? Unlock : Lock,
                      onSelect: () =>
                        updateOverlay(menuLayer.id, { locked: !menuLayer.locked }),
                    },
                    ...(supportsOpacityBlend(menuLayer)
                      ? [
                          { kind: "separator" as const },
                          {
                            id: "opacity-sub",
                            label: t("panels.layers.opacityLabel"),
                            children: [1, 0.75, 0.5, 0.25].map((val) => ({
                              id: `opacity-${Math.round(val * 100)}`,
                              label: t("panels.layers.opacityPercent", {
                                percent: Math.round(val * 100),
                              }),
                              active:
                                Math.abs(Number(menuLayer.opacity ?? 1) - val) < 0.02,
                              onSelect: () => updateOverlay(menuLayer.id, { opacity: val }),
                            })),
                          },
                          {
                            id: "blend-sub",
                            label: t("panels.layers.blendLabel"),
                            children: blendModes.map((b) => ({
                              id: `blend-${b.value}`,
                              label: b.label,
                              active: String(menuLayer.blendMode ?? "normal") === b.value,
                              onSelect: () =>
                                updateOverlay(menuLayer.id, { blendMode: b.value }),
                            })),
                          },
                        ]
                      : []),
                    ...layerExtraItems,
                    { kind: "separator" },
                    {
                      id: "export",
                      label: t("panels.layers.exportPng"),
                      icon: Download,
                      onSelect: () => void exportLayer(menuLayer),
                    },
                    {
                      id: "export-all",
                      label: t("panels.layers.exportAllZip"),
                      icon: Download,
                      onSelect: () => void exportAllLayers(),
                    },
                    {
                      id: "flatten-all",
                      label: t("panels.layers.flattenVisible"),
                      icon: Copy,
                      onSelect: () => void flattenAll(),
                    },
                    { kind: "separator" },
                    {
                      id: "delete",
                      label: t("panels.layers.deleteLayer"),
                      icon: Trash2,
                      danger: true,
                      onSelect: () => remove(menuLayer.id),
                    },
                  ]
                : []
          }
        />
      )}
    </div>
  );

  function renderRow(layer: Layer, child: boolean) {
    const overlay = isBackground(layer) ? null : (layer as OverlayLayer);
    const name = isBackground(layer) ? t("panels.layers.background") : overlayName(layer);
    return (
      <div
        key={layer.id}
        data-layer-id={layer.id}
        className={`layer-row${selectedIds.includes(layer.id) ? " selected" : ""}${
          child ? " child" : ""
        }${overlay?.clippedTo ? " clipped" : ""}`}
        onClick={(e) => selectRow(e, layer.id)}
        onContextMenu={(e) => openLayerMenu(e, layer)}
        onPointerDown={(e) => startLongPress(e, layer)}
        onPointerUp={clearLongPress}
        onPointerLeave={clearLongPress}
        onPointerMove={clearLongPress}
        draggable
        onDragStart={(e) => {
          setDraggingId(layer.id);
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", layer.id);
        }}
        onDragOver={(e) => {
          if (!draggingId || draggingId === layer.id) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (draggingId) moveBefore(draggingId, layer.id);
          setDraggingId(null);
        }}
        onDragEnd={() => setDraggingId(null)}
      >
        <button
          type="button"
          className="layer-eye"
          onClick={(e) => {
            e.stopPropagation();
            if (isBackground(layer)) {
              setBackgroundHidden(active!.key, !layer.hidden);
              return;
            }
            updateOverlay(layer.id, { hidden: !layer.hidden });
          }}
          aria-label={
            layer.hidden
              ? t("panels.layers.showLayer")
              : t("panels.layers.hideLayer")
          }
          title={
            layer.hidden
              ? t("panels.layers.showLayer")
              : t("panels.layers.hideLayer")
          }
        >
          {layer.hidden ? <EyeOff size={13} /> : <Eye size={13} />}
        </button>

        <span className="layer-thumb">
          {isBackground(layer) && <span className="layer-bg">BG</span>}
          {overlay?.type === "text" && "T"}
          {overlay?.type === "logo" && (
            <img src={String(overlay.url ?? "")} alt="" />
          )}
          {overlay?.type === "image" && (
            <img src={String(overlay.url ?? "")} alt="" />
          )}
          {overlay?.type === "shape" && (
            <span
              className="layer-swatch"
              style={{
                background: String(overlay.fill ?? "transparent"),
                borderColor: String(overlay.stroke ?? "transparent"),
              }}
            />
          )}
          {overlay?.type === "sticker" && "★"}
          {overlay?.type === "brush" && (
            <span
              className="layer-swatch"
              style={{ background: String(overlay.color ?? "#f97316") }}
            />
          )}
          {overlay?.type === "draw" && (
            <span
              className="layer-swatch"
              style={{
                background: String(
                  (overlay.strokes as DrawStroke[] | undefined)?.[0]?.color ??
                    "#f97316",
                ),
              }}
            />
          )}
          {overlay?.type === "adjust" && (
            <span
              className="layer-swatch layer-swatch-adjust"
              title={t("panels.layers.adjustmentLayerTitle")}
            >
              A
            </span>
          )}
        </span>

        {overlay?.clippedTo && (
          <span
            className="layer-clip"
            title={t("panels.layers.clippingMaskTitle")}
            aria-label={t("panels.layers.clippingMaskTitle")}
          >
            ↳
          </span>
        )}
        {overlay?.mask?.ref && (
          <span
            className={`layer-mask-badge${overlay.mask.enabled === false ? " off" : ""}`}
            title={
              overlay.mask.enabled === false
                ? t("panels.layers.maskDisabledTitle")
                : t("panels.layers.maskEnabledTitle")
            }
            aria-label={t("panels.layers.maskAria")}
          >
            M
          </span>
        )}
        {overlay?.lockAlpha && (
          <span
            className="layer-alpha-badge"
            title={t("panels.layers.lockAlpha")}
            aria-label={t("panels.layers.lockAlpha")}
          >
            α
          </span>
        )}

        {renaming === layer.id ? (
          <input
            className="layer-rename"
            value={renameValue}
            autoFocus
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => setRenameValue(e.target.value)}
            onBlur={() => commitRename(layer.id)}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitRename(layer.id);
              if (e.key === "Escape") setRenaming(null);
            }}
          />
        ) : (
          <span className="layer-name">{name}</span>
        )}
        {isBackground(layer) && layer.maskUrl && (
          <button
            type="button"
            className="mask-chip"
            title={t("panels.layers.bgMaskChipTitle")}
            onClick={(e) => {
              e.stopPropagation();
              setMask(
                active!.key,
                undefined,
                t("panels.layers.clearBgMaskHistory"),
              );
            }}
          >
            <Scissors size={10} /> Mask
          </button>
        )}
        <span className="layer-type">{layerTypeLabel(layer)}</span>
        {overlay?.colorTag && (
          <span
            className={`layer-tag layer-tag-${overlay.colorTag}`}
            title={t("panels.layers.colorTagTitle", {
              color: t(`panels.layers.tags.${overlay.colorTag}`),
            })}
            aria-label={t("panels.layers.colorTagAria", {
              color: t(`panels.layers.tags.${overlay.colorTag}`),
            })}
          />
        )}

        <button
          type="button"
          className="layer-eye"
          onClick={(e) => {
            e.stopPropagation();
            if (isBackground(layer)) return;
            updateOverlay(layer.id, { locked: !layer.locked });
          }}
          aria-label={
            layer.locked
              ? t("panels.layers.unlockShort")
              : t("panels.layers.lockLayer")
          }
          disabled={isBackground(layer)}
        >
          {layer.locked ? <Lock size={12} /> : <Unlock size={12} />}
        </button>
      </div>
    );
  }
}
