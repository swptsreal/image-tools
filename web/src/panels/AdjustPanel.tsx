import { useEffect, useMemo, useRef, useState } from 'react';
import EditorShell from '../components/EditorShell';
import EditorCanvas from '../components/EditorCanvas';
import Filmstrip from '../components/Filmstrip';
import Histogram from '../components/Histogram';
import PaletteStrip from '../components/PaletteStrip';
import {
  AdjustmentInspector,
  PresetQuickRow,
} from '../components/InspectorExtras';
import { ctx2d, loadBitmap, makeCanvas, toBlob } from '../lib/canvas';
import {
  computeHistogram,
  extractPaletteFromImageData,
  type HistogramData,
  type PaletteSwatch,
} from '../lib/color-analysis';
import { formatBytes } from '../api';
import {
  ADJUSTMENT_LABELS,
  addUserPreset,
  defaultAdjustmentParams,
  parseCubeFile,
  type AdjustmentKind,
  type AdjustmentParams,
  type AdjustmentPreset,
  type LutParams,
} from '../lib/adjustments';
import { isBackground, type OverlayLayer } from '../lib/layers';
import { usePreview } from '../preview-context';
import { usePanelStatus, useStatus } from '../status-context';
import {
  ClientToolbar,
  toFilmItems,
  useActiveImage,
  useFilePicker,
} from './common';

const PREVIEW_MAX = 1400;

interface Adjust {
  brightness: number;
  contrast: number;
  saturation: number;
  temperature: number;
  tint: number;
  highlights: number;
  shadows: number;
  sharpen: number;
}

type AdjustTab = 'filters' | 'layers';

interface AdjustLayerOverlay extends OverlayLayer {
  type: 'adjust';
  adjustment: AdjustmentKind;
  params: AdjustmentParams;
  name?: string;
}

const DEFAULTS: Adjust = {
  brightness: 1,
  contrast: 1,
  saturation: 1,
  temperature: 0,
  tint: 0,
  highlights: 0,
  shadows: 0,
  sharpen: 0,
};

const PRESETS: { id: string; label: string; values: Adjust }[] = [
  { id: 'original', label: 'Gốc', values: DEFAULTS },
  {
    id: 'clear',
    label: 'Trong trẻo',
    values: {
      ...DEFAULTS,
      brightness: 1.05,
      contrast: 1.08,
      saturation: 1.08,
      highlights: 10,
      shadows: 8,
      sharpen: 0.8,
    },
  },
  {
    id: 'warm',
    label: 'Ấm',
    values: {
      ...DEFAULTS,
      brightness: 1.02,
      saturation: 1.06,
      temperature: 22,
      tint: 4,
    },
  },
  {
    id: 'cool',
    label: 'Lạnh',
    values: {
      ...DEFAULTS,
      brightness: 1.01,
      saturation: 1.04,
      temperature: -22,
      tint: -4,
    },
  },
  {
    id: 'cinema',
    label: 'Điện ảnh',
    values: {
      ...DEFAULTS,
      brightness: 0.98,
      contrast: 1.16,
      saturation: 0.92,
      temperature: -8,
      tint: 10,
      highlights: -12,
      shadows: 10,
      sharpen: 0.6,
    },
  },
  {
    id: 'mono',
    label: 'Đen trắng',
    values: { ...DEFAULTS, contrast: 1.12, saturation: 0, sharpen: 0.5 },
  },
];

function clamp(value: number, min = 0, max = 255): number {
  return value < min ? min : value > max ? max : value;
}

/** Chỉnh màu trên ImageData; chạy ở preview nhỏ và bản full-res khi Apply. */
function applyAdjust(source: ImageData, values: Adjust): ImageData {
  const out = new ImageData(
    new Uint8ClampedArray(source.data),
    source.width,
    source.height
  );
  const data = out.data;
  const temp = (values.temperature / 100) * 34;
  const tint = (values.tint / 100) * 24;

  for (let i = 0; i < data.length; i += 4) {
    let r = data[i]!;
    let g = data[i + 1]!;
    let b = data[i + 2]!;

    r *= values.brightness;
    g *= values.brightness;
    b *= values.brightness;

    r = (r - 128) * values.contrast + 128;
    g = (g - 128) * values.contrast + 128;
    b = (b - 128) * values.contrast + 128;

    const gray = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    r = gray + (r - gray) * values.saturation;
    g = gray + (g - gray) * values.saturation;
    b = gray + (b - gray) * values.saturation;

    r += temp;
    b -= temp;
    g += tint;
    r -= tint * 0.45;
    b -= tint * 0.45;

    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    if (values.highlights !== 0 && lum > 0.5) {
      const mask = (lum - 0.5) * 2;
      const factor = 1 + (values.highlights / 100) * 0.55 * mask;
      r *= factor;
      g *= factor;
      b *= factor;
    }
    if (values.shadows !== 0 && lum < 0.5) {
      const mask = (0.5 - lum) * 2;
      const factor = 1 + (values.shadows / 100) * 0.55 * mask;
      r *= factor;
      g *= factor;
      b *= factor;
    }

    data[i] = clamp(r);
    data[i + 1] = clamp(g);
    data[i + 2] = clamp(b);
  }

  if (values.sharpen > 0) {
    const amount = (values.sharpen / 5) * 0.9;
    const copy = new Uint8ClampedArray(data);
    const width = out.width;
    const height = out.height;
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const i = (y * width + x) * 4;
        for (let c = 0; c < 3; c++) {
          const center = copy[i + c]!;
          const neighbors =
            copy[i - 4 + c]! +
            copy[i + 4 + c]! +
            copy[i - width * 4 + c]! +
            copy[i + width * 4 + c]!;
          data[i + c] = clamp(center + amount * (center * 4 - neighbors));
        }
      }
    }
  }

  return out;
}

async function enhancePreview(file: File): Promise<Partial<Adjust>> {
  const bitmap = await loadBitmap(file);
  const scale = Math.min(1, 480 / Math.max(bitmap.width, bitmap.height));
  const canvas = makeCanvas(
    Math.max(1, Math.round(bitmap.width * scale)),
    Math.max(1, Math.round(bitmap.height * scale))
  );
  const ctx = ctx2d(canvas);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  let sum = 0;
  let count = 0;
  for (let i = 0; i < data.length; i += 16) {
    sum += 0.2126 * data[i]! + 0.7152 * data[i + 1]! + 0.0722 * data[i + 2]!;
    count++;
  }
  const mean = count > 0 ? sum / count : 128;
  const brightness = Math.min(1.2, Math.max(0.92, 132 / Math.max(1, mean)));
  return { brightness, contrast: 1.06, saturation: 1.04, shadows: 5 };
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  format,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  format?: (value: number) => string;
}) {
  return (
    <div className="field">
      <label>
        {label} — {format ? format(value) : value}
      </label>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

export default function AdjustPanel() {
  const image = useActiveImage({ layerTarget: true });
  const { setPreviewFile } = usePreview();
  const { notify } = useStatus();
  const [tab, setTab] = useState<AdjustTab>('filters');
  const [values, setValues] = useState<Adjust>(DEFAULTS);
  const [preset, setPreset] = useState('original');
  const [busy, setBusy] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);
  const [histogram, setHistogram] = useState<HistogramData | null>(null);
  const [baseHistogram, setBaseHistogram] = useState<HistogramData | null>(
    null
  );
  const [palette, setPalette] = useState<PaletteSwatch[]>([]);
  const lutInput = useRef<HTMLInputElement>(null);
  usePanelStatus({
    busy,
    busyMessage: 'Đang chỉnh màu…',
    error,
    message: applied ? 'Đã áp dụng. Ảnh có thể đi tiếp sang tool khác.' : null,
  });

  const urlRef = useRef<string | null>(null);
  const token = useRef(0);
  const picker = useFilePicker(image.addFiles);
  const patchQueueRef = useRef<{
    id: string;
    patch: Partial<AdjustLayerOverlay>;
  } | null>(null);
  const patchRafRef = useRef<number | null>(null);
  const overlaysRef = useRef<OverlayLayer[]>([]);
  const activeRef = useRef(image.active);
  const setLayersRef = useRef(image.setLayers);
  activeRef.current = image.active;
  setLayersRef.current = image.setLayers;

  useEffect(
    () => () => {
      if (patchRafRef.current !== null) {
        cancelAnimationFrame(patchRafRef.current);
        patchRafRef.current = null;
      }
      patchQueueRef.current = null;
    },
    []
  );

  const overlays = useMemo(
    () =>
      (image.active?.layers ?? []).filter(
        (layer): layer is OverlayLayer => !isBackground(layer)
      ),
    [image.active?.layers]
  );
  const adjustLayers = useMemo(
    () =>
      overlays.filter(
        (layer): layer is AdjustLayerOverlay => layer.type === 'adjust'
      ),
    [overlays]
  );
  overlaysRef.current = overlays;
  const selectedLayer =
    image.active?.layers.find(
      (layer) => layer.id === image.active?.activeLayerId
    ) ?? null;
  const selectedAdjust =
    selectedLayer && selectedLayer.type === 'adjust'
      ? (selectedLayer as AdjustLayerOverlay)
      : null;
  const backgroundLayer = image.active?.layers.find(isBackground) ?? null;
  const selectedLayerUrl =
    selectedLayer && selectedLayer.type === 'image'
      ? String((selectedLayer as unknown as { url?: string }).url ?? '')
      : '';
  const histogramTargetKey = !image.active
    ? ''
    : selectedLayer && selectedLayer.id === backgroundLayer?.id
      ? `bg:${backgroundLayer?.maskUrl ?? ''}`
      : selectedLayer && selectedLayer.type === 'image'
        ? `img:${selectedLayer.id}:${selectedLayerUrl.length}:${selectedLayerUrl.slice(0, 48)}:${selectedLayerUrl.slice(-32)}`
        : 'composite';
  const adjustStructureKey = adjustLayers
    .map((layer) => `${layer.id}:${layer.adjustment}:${layer.hidden ? 'h' : 'v'}`)
    .join('|');

  function addAdjustment(
    kind: AdjustmentKind,
    params?: AdjustmentParams,
    name?: string
  ) {
    if (!image.active) return;
    const current = image.active;
    const id = crypto.randomUUID();
    const selectedOverlay = current.layers.find(
      (layer) => layer.id === current.activeLayerId
    );
    const overlay: AdjustLayerOverlay = {
      id,
      type: 'adjust',
      adjustment: kind,
      params: params ?? defaultAdjustmentParams(kind),
      name: name ?? ADJUSTMENT_LABELS[kind],
      x: 0,
      y: 0,
      opacity: 1,
      hidden: false,
      locked: false,
      groupId:
        selectedOverlay && !isBackground(selectedOverlay)
          ? (selectedOverlay.groupId ?? null)
          : null,
    };
    const next = [...overlays];
    const index =
      selectedOverlay && !isBackground(selectedOverlay)
        ? next.findIndex((layer) => layer.id === selectedOverlay.id)
        : -1;
    if (index >= 0) next.splice(index + 1, 0, overlay);
    else next.push(overlay);
    image.setLayers(current.key, next);
    image.setActiveLayerId(current.key, id);
    setTab('layers');
    notify(
      `Đã thêm lớp điều chỉnh ${name ?? ADJUSTMENT_LABELS[kind]}.`,
      'success'
    );
  }

  function patchAdjustment(id: string, patch: Partial<AdjustLayerOverlay>) {
    if (!image.active) return;
    const previous = patchQueueRef.current;
    patchQueueRef.current =
      previous && previous.id === id
        ? { id, patch: { ...previous.patch, ...patch } }
        : { id, patch };
    if (patchRafRef.current !== null) return;
    patchRafRef.current = requestAnimationFrame(() => {
      patchRafRef.current = null;
      const pending = patchQueueRef.current;
      patchQueueRef.current = null;
      const active = activeRef.current;
      if (!pending || !active) return;
      setLayersRef.current(
        active.key,
        overlaysRef.current.map((layer) =>
          layer.id === pending.id
            ? ({ ...layer, ...pending.patch } as OverlayLayer)
            : layer
        )
      );
    });
  }

  function applyPresetToAdjustment(preset: AdjustmentPreset) {
    const params = JSON.parse(
      JSON.stringify(preset.params)
    ) as AdjustmentParams;
    if (selectedAdjust) {
      patchAdjustment(selectedAdjust.id, {
        adjustment: preset.adjustment,
        params,
        name: preset.name,
      });
    } else {
      addAdjustment(preset.adjustment, params, preset.name);
    }
  }

  function addUserPresetFromSelected(name: string) {
    if (!selectedAdjust) {
      notify('Chọn một lớp điều chỉnh để lưu preset.', 'info');
      return;
    }
    addUserPreset(
      name ||
        selectedAdjust.name ||
        ADJUSTMENT_LABELS[selectedAdjust.adjustment],
      selectedAdjust.adjustment,
      selectedAdjust.params
    );
    notify('Đã lưu preset màu.', 'success');
  }

  async function importLutFile(file: File) {
    if (file.size > 2 * 1024 * 1024) {
      notify('File .cube tối đa 2MB.', 'error');
      return;
    }
    try {
      const text = await file.text();
      const lut = parseCubeFile(text, file.name);
      const params: LutParams = lut;
      if (selectedAdjust && selectedAdjust.adjustment === 'lut') {
        patchAdjustment(selectedAdjust.id, { params });
      } else {
        addAdjustment(
          'lut',
          params,
          file.name.replace(/\.[^.]+$/, '') || 'LUT'
        );
      }
      notify('Đã nhập LUT .cube.', 'success');
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Không đọc được file .cube.',
        'error'
      );
    }
  }

  useEffect(() => {
    const onAction = (event: Event) => {
      const action = String((event as CustomEvent<unknown>).detail ?? '');
      switch (action) {
        case 'add-adjustment':
          setTab('layers');
          addAdjustment('curves');
          break;
        case 'add-adjustment-levels':
          setTab('layers');
          addAdjustment('levels');
          break;
        case 'add-adjustment-hsl':
          setTab('layers');
          addAdjustment('hsl');
          break;
        case 'import-lut':
          setTab('layers');
          lutInput.current?.click();
          break;
        default:
          break;
      }
    };
    window.addEventListener('it:compose-action', onAction);
    return () => window.removeEventListener('it:compose-action', onAction);
  });

  function setValue<K extends keyof Adjust>(key: K, next: Adjust[K]) {
    setValues((prev) => ({ ...prev, [key]: next }));
    setPreset('custom');
    setApplied(false);
  }

  useEffect(() => {
    setValues(DEFAULTS);
    setPreset('original');
    setApplied(false);
    setError(null);
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
    setPreviewUrl(null);
    setPreviewBlob(null);
  }, [image.activeId]);

  // Tính histogram gốc + bảng màu khi ở tab Bộ lọc (không chạy khi đang sửa Lớp điều chỉnh).
  useEffect(() => {
    if (tab !== 'filters' || !image.active) {
      if (!image.active) {
        setBaseHistogram(null);
        setHistogram(null);
        setPalette([]);
      }
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const source = await image.targetFile();
          if (!source || cancelled) return;
          const bitmap = await loadBitmap(source);
          const scale = Math.min(1, 360 / Math.max(bitmap.width, bitmap.height));
          const width = Math.max(1, Math.round(bitmap.width * scale));
          const height = Math.max(1, Math.round(bitmap.height * scale));
          const canvas = makeCanvas(width, height);
          const ctx = ctx2d(canvas);
          ctx.drawImage(bitmap, 0, 0, width, height);
          bitmap.close();
          if (cancelled) return;
          const imgData = ctx.getImageData(0, 0, width, height);
          const hist = computeHistogram(imgData);
          setBaseHistogram(hist);
          setHistogram(hist);
          setPalette(extractPaletteFromImageData(imgData, 6));
        } catch {
          /* bỏ qua nếu ảnh lỗi */
        }
      })();
    }, 60);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [tab, image.active?.key, image.active?.file, histogramTargetKey, adjustStructureKey]);

  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    []
  );

  const isDefault = (Object.keys(DEFAULTS) as (keyof Adjust)[]).every(
    (key) => values[key] === DEFAULTS[key]
  );

  // Preview trực tiếp, giảm xuống tối đa 1400px để kéo slider vẫn mượt.
  useEffect(() => {
    if (tab !== 'filters') {
      setBusy(false);
      return;
    }
    if (!image.active || isDefault) {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
      setPreviewUrl(null);
      setPreviewBlob(null);
      setBusy(false);
      if (baseHistogram) setHistogram(baseHistogram);
      return;
    }

    const current = ++token.current;
    setBusy(true);
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const source = await image.targetFile();
          if (!source) return;
          const bitmap = await loadBitmap(source);
          const scale = Math.min(
            1,
            PREVIEW_MAX / Math.max(bitmap.width, bitmap.height)
          );
          const width = Math.max(1, Math.round(bitmap.width * scale));
          const height = Math.max(1, Math.round(bitmap.height * scale));
          const canvas = makeCanvas(width, height);
          const ctx = ctx2d(canvas);
          ctx.drawImage(bitmap, 0, 0, width, height);
          bitmap.close();

          const adjusted = applyAdjust(
            ctx.getImageData(0, 0, width, height),
            values
          );
          if (token.current === current) {
            setHistogram(computeHistogram(adjusted));
          }
          ctx.putImageData(adjusted, 0, 0);
          const blob = await toBlob(canvas, 'image/png');
          if (token.current !== current) return;

          const displayFile = await image.previewTarget(
            new File([blob], 'adjust-preview.png', { type: 'image/png' })
          );
          if (urlRef.current) URL.revokeObjectURL(urlRef.current);
          const url = URL.createObjectURL(displayFile);
          urlRef.current = url;
          setPreviewUrl(url);
          setPreviewBlob(displayFile);
          setError(null);
        } catch (err) {
          if (token.current === current) {
            setError(
              err instanceof Error ? err.message : 'Không tạo được preview.'
            );
          }
        } finally {
          if (token.current === current) setBusy(false);
        }
      })();
    }, 160);

    return () => clearTimeout(timer);
  }, [tab, image.active?.key, image.active?.file, image.active?.activeLayerId, values, isDefault]);

  async function apply() {
    if (!image.active || isDefault) return;
    setBusy(true);
    setError(null);
    try {
      const source = await image.targetFile();
      if (!source) return;
      const bitmap = await loadBitmap(source);
      const canvas = makeCanvas(bitmap.width, bitmap.height);
      const ctx = ctx2d(canvas);
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();
      const adjusted = applyAdjust(
        ctx.getImageData(0, 0, canvas.width, canvas.height),
        values
      );
      ctx.putImageData(adjusted, 0, 0);

      const jpeg = image.active.file.type === 'image/jpeg';
      const blob = await toBlob(
        canvas,
        jpeg ? 'image/jpeg' : 'image/png',
        jpeg ? 0.93 : undefined
      );
      const base = image.active.file.name.replace(/\.[^.]+$/, '');
      const file = new File([blob], `${base}-adjust.${jpeg ? 'jpg' : 'png'}`, {
        type: jpeg ? 'image/jpeg' : 'image/png',
        lastModified: Date.now(),
      });
      image.commitTarget(file, undefined, 'Chỉnh màu');
      setApplied(true);
      setValues(DEFAULTS);
      setPreset('original');
      setPreviewBlob(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không áp dụng được.');
    } finally {
      setBusy(false);
    }
  }

  async function autoEnhance() {
    if (!image.active) return;
    setBusy(true);
    setError(null);
    try {
      const source = await image.targetFile();
      if (!source) return;
      const next = await enhancePreview(source);
      setValues((prev) => ({ ...prev, ...next }));
      setPreset('custom');
      setApplied(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tự chỉnh được.');
    } finally {
      setBusy(false);
    }
  }

  const previewFile = useMemo(
    () =>
      previewBlob
        ? new File(
            [previewBlob],
            `${image.active?.file.name.replace(/\.[^.]+$/, '') ?? 'image'}-adjust-preview.png`,
            { type: 'image/png' }
          )
        : null,
    [previewBlob, image.active?.file.name]
  );

  useEffect(() => {
    setPreviewFile(previewFile);
    return () => setPreviewFile(null);
  }, [previewFile, setPreviewFile]);

  const activePreviewUrl = tab === 'filters' ? previewUrl : null;

  return (
    <EditorShell
      toolbar={<ClientToolbar />}
      canvas={
        <EditorCanvas
          src={activePreviewUrl ?? image.active?.url ?? null}
          maskSrc={image.backgroundMaskUrl}
          alt={image.active?.file.name ?? ''}
          onDropFiles={image.addFiles}
          onPick={picker.open}
          processing={busy && tab === 'filters'}
          showDocumentOverlay={activePreviewUrl ? image.targetBackground : true}
        />
      }
      filmstrip={
        <Filmstrip
          items={toFilmItems(image.pending)}
          activeId={image.activeId}
          onSelect={image.setActiveId}
          onRemove={image.removePending}
          onAdd={picker.open}
          left={`${image.pending.length} ảnh`}
          footer={
            image.active ? (
              <div className="film-meta">
                {applied && <span className="delta good">Đã áp dụng</span>}
                <span>{formatBytes(image.active.file.size)}</span>
              </div>
            ) : null
          }
        />
      }
      inspector={
        <>
          <div className="inspector-head">
            <div className="inspector-title">Chỉnh màu &amp; filter</div>
          </div>
          <div
            className="seg-tabs"
            role="tablist"
            aria-label="Chế độ chỉnh màu"
            style={{ margin: '0 14px 10px' }}
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'filters'}
              className={`seg-tab${tab === 'filters' ? ' active' : ''}`}
              onClick={() => setTab('filters')}
            >
              Bộ lọc
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'layers'}
              className={`seg-tab${tab === 'layers' ? ' active' : ''}`}
              onClick={() => setTab('layers')}
            >
              Lớp điều chỉnh
            </button>
          </div>
          <input
            ref={lutInput}
            type="file"
            accept=".cube"
            className="sr-only"
            aria-label="Tệp LUT .cube"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void importLutFile(file);
              e.target.value = '';
            }}
          />

          <div className="inspector-body">
            {tab === 'filters' ? (
              <>
                {image.active && <Histogram data={histogram} />}
                {image.active && palette.length > 0 && (
                  <PaletteStrip swatches={palette} />
                )}
                {applied && (
                  <div className="hint">
                    Đã áp dụng. Ảnh có thể đi tiếp sang tool khác.
                  </div>
                )}

                <div className="field">
                  <label>Preset</label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {PRESETS.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={`btn btn-sm${preset === item.id ? ' btn-primary' : ' btn-ghost'}`}
                        onClick={() => {
                          setValues(item.values);
                          setPreset(item.id);
                          setApplied(false);
                        }}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  className="btn btn-block"
                  onClick={() => void autoEnhance()}
                  disabled={busy || !image.active}
                >
                  Tự động cân bằng
                </button>

                <Slider
                  label="Độ sáng"
                  value={values.brightness}
                  min={0.5}
                  max={1.8}
                  step={0.01}
                  onChange={(v) => setValue('brightness', v)}
                  format={(v) => v.toFixed(2)}
                />
                <Slider
                  label="Tương phản"
                  value={values.contrast}
                  min={0.5}
                  max={1.8}
                  step={0.01}
                  onChange={(v) => setValue('contrast', v)}
                  format={(v) => v.toFixed(2)}
                />
                <Slider
                  label="Bão hoà"
                  value={values.saturation}
                  min={0}
                  max={2}
                  step={0.01}
                  onChange={(v) => setValue('saturation', v)}
                  format={(v) => v.toFixed(2)}
                />
                <Slider
                  label="Nhiệt độ"
                  value={values.temperature}
                  min={-100}
                  max={100}
                  step={1}
                  onChange={(v) => setValue('temperature', v)}
                />
                <Slider
                  label="Tint"
                  value={values.tint}
                  min={-100}
                  max={100}
                  step={1}
                  onChange={(v) => setValue('tint', v)}
                />
                <Slider
                  label="Vùng sáng"
                  value={values.highlights}
                  min={-100}
                  max={100}
                  step={1}
                  onChange={(v) => setValue('highlights', v)}
                />
                <Slider
                  label="Vùng tối"
                  value={values.shadows}
                  min={-100}
                  max={100}
                  step={1}
                  onChange={(v) => setValue('shadows', v)}
                />
                <Slider
                  label="Làm nét"
                  value={values.sharpen}
                  min={0}
                  max={5}
                  step={0.1}
                  onChange={(v) => setValue('sharpen', v)}
                  format={(v) => v.toFixed(1)}
                />
              </>
            ) : (
              <div className="adj-panel">
                <div className="section-card adj-add-card">
                  <div className="adj-add-row">
                    {(['curves', 'levels', 'hsl'] as AdjustmentKind[]).map(
                      (kind) => (
                        <button
                          key={kind}
                          type="button"
                          className="btn btn-sm"
                          onClick={() => addAdjustment(kind)}
                          disabled={!image.active}
                          title={`Thêm lớp điều chỉnh ${ADJUSTMENT_LABELS[kind]}`}
                        >
                          {ADJUSTMENT_LABELS[kind]}
                        </button>
                      )
                    )}
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => lutInput.current?.click()}
                      disabled={!image.active}
                      title="Nhập LUT 3D .cube"
                    >
                      LUT .cube
                    </button>
                  </div>
                  <PresetQuickRow
                    onApply={applyPresetToAdjustment}
                    onSave={addUserPresetFromSelected}
                    currentName={
                      selectedAdjust ? String(selectedAdjust.name ?? '') : ''
                    }
                  />
                </div>

                {adjustLayers.length > 0 && (
                  <div className="section-card adj-list-card">
                    <div className="field-head">
                      <label>Lớp điều chỉnh</label>
                      <span className="adj-count">{adjustLayers.length}</span>
                    </div>
                    <div
                      className="adj-layer-list"
                      role="listbox"
                      aria-label="Lớp điều chỉnh trong ảnh"
                    >
                      {adjustLayers.map((layer) => {
                        const active = selectedAdjust?.id === layer.id;
                        return (
                          <button
                            key={layer.id}
                            type="button"
                            role="option"
                            aria-selected={active}
                            className={`adj-layer-item${active ? ' active' : ''}`}
                            onClick={() =>
                              image.active &&
                              image.setActiveLayerId(image.active.key, layer.id)
                            }
                          >
                            <span
                              className="adj-layer-dot"
                              data-kind={layer.adjustment}
                              aria-hidden="true"
                            />
                            <span className="adj-layer-name">
                              {layer.name ?? ADJUSTMENT_LABELS[layer.adjustment]}
                            </span>
                            <span className="adj-layer-kind">
                              {ADJUSTMENT_LABELS[layer.adjustment]}
                            </span>
                            {layer.hidden && (
                              <span className="adj-layer-badge">Ẩn</span>
                            )}
                            {layer.mask && layer.mask.enabled !== false && (
                              <span className="adj-layer-badge">Mask</span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {selectedAdjust && (
                  <div className="section-card adj-edit-card">
                    <div className="field-head">
                      <label>
                        {selectedAdjust.name ??
                          ADJUSTMENT_LABELS[selectedAdjust.adjustment]}
                      </label>
                      <span className="adj-kind">
                        {ADJUSTMENT_LABELS[selectedAdjust.adjustment]}
                      </span>
                    </div>
                    <AdjustmentInspector
                      adjustment={selectedAdjust.adjustment}
                      params={selectedAdjust.params}
                      onPatch={(patch) =>
                        patchAdjustment(selectedAdjust.id, patch)
                      }
                      onImportLut={() => lutInput.current?.click()}
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="inspector-actions">
            {tab === 'filters' ? (
              <>
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  onClick={() => void apply()}
                  disabled={busy || !image.active || isDefault}
                >
                  {busy ? 'Đang xử lý…' : 'Chỉnh màu'}
                </button>
                <button
                  type="button"
                  className="btn btn-block"
                  onClick={() => {
                    setValues(DEFAULTS);
                    setPreset('original');
                    setApplied(false);
                  }}
                  disabled={busy}
                >
                  Đặt lại
                </button>
              </>
            ) : null}
            {picker.input}
          </div>
        </>
      }
    />
  );
}
