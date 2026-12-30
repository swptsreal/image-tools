import { useRef, useState } from "react";
import { useFiles, type PendingFile } from "../files";
import { usePanelStatus } from "../status-context";
import type { FilmItem } from "../components/Filmstrip";
import NumberInput from "../components/NumberInput";
import QuickToolbar from "../components/QuickToolbar";
import { isBackground, isImageLayer } from "../lib/layers";
import { backgroundFile, flattenDocument, flattenDocumentWithLayer } from "../lib/render-layers";
import { rotateDocument, type RotateKind } from "../lib/rotate";
import { fileFromUrl } from "../lib/data-url";
import { useI18n } from "../i18n/I18nProvider";

/** Hàng chờ + ảnh đang chọn, dùng chung cho mọi panel client. */
export function useActiveImage(options: { layerTarget?: boolean } = {}) {
  const { t } = useI18n();
  const layerTarget = options.layerTarget === true;
  const {
    pending,
    active,
    activeKey,
    setActiveKey,
    addFiles,
    removePending,
    replacePending,
    clearPending,
    setLayers,
    setGroups,
    setActiveLayerId,
    setMask,
    removeBackground,
    replaceLayer,
    flush,
    jumpTo,
  } = useFiles();

  const selectedLayer =
    active?.layers.find((layer) => layer.id === active.activeLayerId) ?? null;
  const targetImage = selectedLayer && isImageLayer(selectedLayer) ? selectedLayer : null;

  return {
    pending,
    active,
    activeId: active?.key ?? null,
    setActiveId: setActiveKey,
    activeKey,
    addFiles,
    removePending,
    replacePending,
    clearPending,
    setLayers,
    setGroups,
    setActiveLayerId,
    setMask,
    removeBackground,
    replaceLayer,
    flush,
    jumpTo,
    targetBackground: Boolean(
      active && active.layers.find(isBackground)?.id === active.activeLayerId,
    ),
    /** Layer ảnh đang chọn (nếu có) — tool sẽ tác động riêng layer này. */
    targetImage,
    /** Mask alpha của Background (xoá nền non-destructive). */
    backgroundMaskUrl: active?.layers.find(isBackground)?.maskUrl,
    /** File đầu vào theo target: layer ảnh, Background (đã áp mask) hoặc bản tổng hợp. */
    async targetFile(): Promise<File | null> {
      if (!active) return null;
      const selected = active.layers.find((layer) => layer.id === active.activeLayerId);
      if (layerTarget && selected && isImageLayer(selected)) {
        return fileFromUrl(selected.url, selected.name);
      }
      const background = active.layers.find(isBackground);
      if (!background) return active.file;
      if (active.activeLayerId === background.id) return backgroundFile(active);
      return flattenDocument(active);
    },
    /** Ghi kết quả vào layer ảnh đang chọn, hoặc Background/composite. */
    commitTarget(
      file: File,
      transform?: import("../lib/layers").LayerTransform,
      label?: string,
    ) {
      if (!active) return;
      const selected = active.layers.find((layer) => layer.id === active.activeLayerId);
      if (layerTarget && selected && isImageLayer(selected)) {
        void replaceLayer(active.key, selected.id, file, label ?? t("panels.common.processImageLayer"));
        return;
      }
      const background = active.layers.find(isBackground);
      const isBackgroundTarget = background?.id === active.activeLayerId;
      replacePending(
        active.key,
        file,
        !isBackgroundTarget,
        label ?? t("panels.common.processImage"),
        isBackgroundTarget ? transform : undefined,
      );
    },
    /** Ảnh preview toàn document khi sửa một layer ảnh. */
    async previewTarget(file: File): Promise<File> {
      if (!active) return file;
      const selected = active.layers.find((layer) => layer.id === active.activeLayerId);
      if (selected && isImageLayer(selected)) {
        return flattenDocumentWithLayer(active, selected.id, file);
      }
      return file;
    },
    /** Ảnh đầu vào cho tool nhiều ảnh: áp mask + layer nếu có. */
    async pendingTargetFiles(): Promise<File[]> {
      return Promise.all(
        pending.map(async (item) => {
          const background = item.layers.find(isBackground);
          if (!background) return item.file;
          const hasOverlay = item.layers.some(
            (layer) => !isBackground(layer) && !layer.hidden,
          );
          return hasOverlay ? flattenDocument(item) : backgroundFile(item);
        }),
      );
    },
    /** Bản phẳng của document hiện tại (gồm mask + layer đang hiện). */
    async documentFile(): Promise<File | null> {
      if (!active) return null;
      const background = active.layers.find(isBackground);
      if (!background) return active.file;
      const hasOverlay = active.layers.some(
        (layer) => !isBackground(layer) && !layer.hidden,
      );
      return hasOverlay ? flattenDocument(active) : backgroundFile(active);
    },
  };
}

/** Thanh công cụ trên cùng cho tool client. */
export function ClientToolbar() {
  const { t } = useI18n();
  const { active, replacePending } = useFiles();
  const [busy, setBusy] = useState(false);
  usePanelStatus({ busy, busyMessage: t("panels.common.rotating") });

  async function run(kind: RotateKind) {
    if (!active || busy) return;
    setBusy(true);
    try {
      const { file, transform } = await rotateDocument(active, kind);
      replacePending(active.key, file, false, t("panels.common.rotateFlip"), transform);
    } finally {
      setBusy(false);
    }
  }

  return (
    <QuickToolbar
      canEdit={Boolean(active) && !busy}
      showEdit
      onRotate={(direction) => void run(direction === "left" ? "rotL" : "rotR")}
      onFlip={(axis) => void run(axis === "h" ? "flipH" : "flipV")}
    />
  );
}

/** Input chọn file ẩn + hàm mở hộp thoại. */
export function useFilePicker(onFiles: (files: FileList) => void) {
  const ref = useRef<HTMLInputElement>(null);

  const input = (
    <input
      ref={ref}
      type="file"
      accept="image/*"
      multiple
      className="sr-only"
      onChange={(e) => {
        if (e.target.files && e.target.files.length > 0) onFiles(e.target.files);
        e.target.value = "";
      }}
    />
  );

  return { input, open: () => ref.current?.click() };
}

export function toFilmItems(
  pending: PendingFile[],
  done?: (key: string) => boolean,
): FilmItem[] {
  return pending.map((item) => ({
    key: item.key,
    url: item.url,
    name: item.file.name,
    done: done?.(item.key),
  }));
}

/** Một ô nhập số đơn giản trong inspector. */
export function NumberField({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className="field">
      <label>{label}</label>
      <NumberInput
        className="input"
        min={min}
        max={max}
        step={step ?? 1}
        value={value}
        onChange={onChange}
      />
    </div>
  );
}

/** Chọn một lựa chọn nhanh dạng nút. */
export function ChoiceRow<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="field">
      <label>{label}</label>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            className={`btn btn-sm${option.value === value ? " btn-primary" : " btn-ghost"}`}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
