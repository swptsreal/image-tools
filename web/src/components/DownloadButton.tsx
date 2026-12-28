import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Download } from 'lucide-react';
import { zip } from 'fflate';
import {
  ctx2d,
  downloadBlob,
  loadBitmap,
  makeCanvas,
  toBlob,
} from '../lib/canvas';
import { api, formatBytes } from '../api';
import { useAppState } from '../state';
import { useStatus } from '../status-context';
import { useFiles, type PendingFile } from '../files';
import {
  EXPORT_PRESETS,
  exportPageBlob,
  exportPagesZip,
  exportPdf,
  getExportPreset,
  type ExportFormat,
} from '../lib/export-presets';
import { magicResizePages } from '../lib/magic-resize';

type Format =
  | 'current'
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp'
  | 'image/avif';

const FORMATS: { value: Format; label: string; ext: string }[] = [
  { value: 'current', label: 'Giữ định dạng', ext: '' },
  { value: 'image/jpeg', label: 'JPEG', ext: 'jpg' },
  { value: 'image/png', label: 'PNG', ext: 'png' },
  { value: 'image/webp', label: 'WebP', ext: 'webp' },
  { value: 'image/avif', label: 'AVIF (Cloudflare · 1 lượt)', ext: 'avif' },
];

function extFor(type: string): string {
  if (type === 'image/jpeg') return 'jpg';
  if (type === 'image/webp') return 'webp';
  if (type === 'image/png') return 'png';
  if (type === 'image/avif') return 'avif';
  if (type === 'image/gif') return 'gif';
  return 'png';
}

function safeBase(name: string): string {
  return (
    name
      .normalize('NFC')
      .replace(/\.[^.]+$/, '')
      .replace(/[\\/:*?"<>|]+/g, '-')
      .replace(/\s+/g, '-')
      .slice(0, 60) || 'design'
  );
}

type RasterFormat = Exclude<Format, 'current' | 'image/avif'>;

async function encodeImage(
  blob: Blob,
  format: RasterFormat,
  quality: number,
): Promise<Blob> {
  const bitmap = await loadBitmap(blob);
  try {
    const canvas = makeCanvas(bitmap.width, bitmap.height);
    const ctx = ctx2d(canvas);
    if (format === 'image/jpeg') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(bitmap, 0, 0);
    const encoded = await toBlob(
      canvas,
      format,
      format === 'image/png' ? undefined : quality,
    );
    if (encoded.type && encoded.type !== format) {
      const label =
        FORMATS.find((item) => item.value === format)?.label ?? format;
      throw new Error(`Trình duyệt không hỗ trợ xuất ${label}.`);
    }
    return encoded;
  } finally {
    bitmap.close();
  }
}

export default function DownloadButton({
  file,
  all,
  doc,
  compact = false,
  block = false,
  placement = 'up',
}: {
  file: File | null;
  all?: { blob: Blob; name: string }[];
  doc?: PendingFile | null;
  compact?: boolean;
  block?: boolean;
  placement?: 'up' | 'down';
}) {
  const [open, setOpen] = useState(false);
  const [format, setFormat] = useState<Format>('current');
  const [quality, setQuality] = useState(0.9);
  const [busy, setBusy] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const { applyUsage } = useAppState();
  const { setProgress: setStatusProgress, notify, clearProgress } = useStatus();
  const filesApi = useFiles();
  // Preset export state
  const [presetId, setPresetId] = useState<string>('');
  const [scope, setScope] = useState<'page' | 'all'>('page');
  const [presetFormat, setPresetFormat] = useState<'png' | 'jpeg' | 'webp' | 'pdf'>('jpeg');
  const [customW, setCustomW] = useState(1080);
  const [customH, setCustomH] = useState(1080);
  const [bleedMm, setBleedMm] = useState(0);
  const [applySize, setApplySize] = useState(false);
  const [presetQuality, setPresetQuality] = useState(0.92);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onPointer);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useEffect(() => {
    const onOpenExport = (event: Event) => {
      const detail = (event as CustomEvent<unknown>).detail;
      if (detail && typeof detail === "object") {
        const info = detail as {
          presetId?: string;
          format?: string;
          scope?: "page" | "all";
          bleedMm?: number;
        };
        if (info.presetId) {
          setPresetId(info.presetId);
          const preset = getExportPreset(info.presetId);
          if (preset) {
            setPresetFormat(preset.format === "pdf" ? "pdf" : preset.format);
            setPresetQuality(preset.quality ?? 0.92);
          }
        }
        if (
          info.format === "png" ||
          info.format === "jpeg" ||
          info.format === "webp" ||
          info.format === "pdf"
        ) {
          setPresetFormat(info.format);
        }
        if (info.scope === "page" || info.scope === "all") setScope(info.scope);
        if (typeof info.bleedMm === "number") setBleedMm(info.bleedMm);
      } else if (typeof detail === "string") {
        setPresetId(detail);
      }
      setOpen(true);
    };
    window.addEventListener("it:open-export", onOpenExport);
    return () => window.removeEventListener("it:open-export", onOpenExport);
  }, []);

  if (!file) return null;

  const down = async () => {
    setBusy(true);
    setStatusProgress('Đang tạo file tải xuống…');
    try {
      const base = file.name.replace(/\.[^.]+$/, '');
      if (format === 'current' || format === file.type) {
        downloadBlob(file, file.name);
      } else if (format === 'image/avif') {
        // Canvas không encode AVIF → dùng Cloudflare Images (tốn 1 lượt).
        setStatusProgress('Đang chuyển sang AVIF…');
        const { job, usage } = await api.createJob(file, 'convert', {
          format: 'avif',
        });
        applyUsage(usage);
        const blob = await api.fetchBlob(job.fileUrl);
        downloadBlob(blob, `${base}.avif`);
      } else {
        const blob = await encodeImage(file, format, quality);
        downloadBlob(blob, `${base}.${extFor(format)}`);
      }
      notify('Đã tạo file tải xuống.', 'success');
      setOpen(false);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Không tải được ảnh.';
      notify(message, 'error');
    } finally {
      clearProgress();
      setBusy(false);
    }
  };

  const downAll = async () => {
    if (!all || all.length === 0) return;
    setBusy(true);
    setStatusProgress('Đang tạo ZIP…');
    try {
      const files: Record<string, Uint8Array> = {};
      const taken = new Set<string>();
      const rasterFormat: RasterFormat | null =
        format === 'image/jpeg' ||
        format === 'image/png' ||
        format === 'image/webp'
          ? format
          : null;
      const targetLabel = rasterFormat
        ? (FORMATS.find((item) => item.value === rasterFormat)?.label ??
          rasterFormat)
        : '';
      for (let i = 0; i < all.length; i++) {
        const item = all[i]!;
        let blob = item.blob;
        let outName = item.name;
        if (rasterFormat && item.blob.type !== rasterFormat) {
          setStatusProgress(
            `Đang chuyển ảnh ${i + 1}/${all.length} sang ${targetLabel}…`,
          );
          blob = await encodeImage(item.blob, rasterFormat, quality);
          const dot = outName.lastIndexOf('.');
          const base = dot > 0 ? outName.slice(0, dot) : outName;
          outName = `${base}.${extFor(rasterFormat)}`;
        }
        const dot = outName.lastIndexOf('.');
        const base = dot > 0 ? outName.slice(0, dot) : outName;
        const ext = dot > 0 ? outName.slice(dot) : '';
        let name = outName;
        let index = 2;
        while (taken.has(name)) name = `${base}-${index++}${ext}`;
        taken.add(name);
        files[name] = new Uint8Array(await blob.arrayBuffer());
      }
      setStatusProgress('Đang tạo ZIP…');
      const zipped = await new Promise<Uint8Array>((resolve, reject) => {
        zip(files, { level: 0 }, (err, data) =>
          err ? reject(err) : resolve(data)
        );
      });
      downloadBlob(
        new Blob([zipped.slice().buffer as ArrayBuffer], {
          type: 'application/zip',
        }),
        `image-tools-${Date.now()}.zip`
      );
      notify(`Đã tạo ZIP ${all.length} ảnh.`, 'success');
      setOpen(false);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Không tạo được ZIP.';
      notify(message, 'error');
    } finally {
      clearProgress();
      setBusy(false);
    }
  };

  const targetDoc = doc ?? filesApi.active;
  const docPages = targetDoc?.pages ?? [];
  const activeDocPage =
    docPages.find((page) => page.id === targetDoc?.activePageId) ?? docPages[0] ?? null;
  const selectedPreset = getExportPreset(presetId);

  const exportPreset = async () => {
    if (!targetDoc || !activeDocPage) {
      notify('Chưa có thiết kế để xuất.', 'info');
      return;
    }
    const preset = getExportPreset(presetId);
    const width = preset?.width ?? Math.max(16, Math.round(Number(customW) || 1080));
    const height = preset?.height ?? Math.max(16, Math.round(Number(customH) || 1080));
    const dpi = preset?.dpi ?? 300;
    const name = safeBase(targetDoc.title ?? targetDoc.file.name);
    const fillColor = preset?.id === 'shopee' ? '#ffffff' : undefined;
    setBusy(true);
    setStatusProgress('Đang xuất theo preset…');
    try {
      let pagesToUse = targetDoc.pages;
      if (applySize) {
        const resized = await magicResizePages(targetDoc.pages, width, height, {
          layout: 'smart',
          backgroundMode: 'cover',
          fillColor: fillColor ?? '#ffffff',
        });
        filesApi.replacePages(targetDoc.key, resized, targetDoc.activePageId, 'Magic Resize');
        pagesToUse = resized;
      }
      const selectedPages = scope === 'all' ? pagesToUse : [pagesToUse.find((p) => p.id === targetDoc.activePageId) ?? pagesToUse[0]!];
      if (presetFormat === 'pdf') {
        const bytes = await exportPdf(selectedPages, {
          name,
          width,
          height,
          dpi,
          bleedMm,
          quality: presetQuality,
          fillColor,
          layout: 'smart',
          backgroundMode: 'cover',
        });
        downloadBlob(
          new Blob([bytes.slice().buffer as ArrayBuffer], { type: 'application/pdf' }),
          `${name}.pdf`,
        );
        notify(`Đã xuất PDF (${selectedPages.length} trang).`, 'success');
      } else if (selectedPages.length > 1) {
        const result = await exportPagesZip(selectedPages, {
          name,
          width,
          height,
          format: presetFormat as ExportFormat,
          quality: presetQuality,
          bleedMm,
          dpi,
          fillColor,
          layout: 'smart',
          backgroundMode: 'cover',
        });
        downloadBlob(
          new Blob([result.bytes.slice().buffer as ArrayBuffer], { type: 'application/zip' }),
          `${name}.zip`,
        );
        notify(`Đã xuất ZIP ${result.count} trang.`, 'success');
      } else {
        const page = selectedPages[0]!;
        const output = await exportPageBlob(page, {
          width,
          height,
          format: presetFormat as ExportFormat,
          quality: presetQuality,
          bleedMm,
          dpi,
          fillColor,
          layout: 'smart',
          backgroundMode: 'cover',
          name,
          pageLabel: page.name,
        });
        downloadBlob(output.file, output.file.name);
        notify(`Đã xuất ${output.file.name} (${output.width}×${output.height}).`, 'success');
      }
      setOpen(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Không xuất được preset.', 'error');
    } finally {
      clearProgress();
      setBusy(false);
    }
  };

  return (
    <div className={`download-wrap${block ? ' block' : ''}`} ref={wrapRef}>
      <button
        type="button"
        className={`btn btn-primary${compact ? ' btn-sm' : ''}${block ? ' btn-block' : ''}`}
        onClick={() => setOpen((value) => !value)}
        disabled={busy}
        title="Tải ảnh xuống"
      >
        {busy ? (
          <span className="spin" aria-hidden="true" />
        ) : (
          <Download size={14} aria-hidden="true" />
        )}
        {busy ? 'Đang tạo…' : 'Tải xuống'}
        {!compact && <ChevronDown size={13} aria-hidden="true" />}
      </button>

      {open && (
        <div
          className={`download-pop${placement === 'down' ? ' down' : ''}`}
          role="dialog"
          aria-label="Tuỳ chọn tải xuống"
        >
          <div className="download-title">Tải ảnh xuống</div>
          <div className="hint download-file-hint" style={{ marginBottom: 8 }}>
            {file.name} · {formatBytes(file.size)}
          </div>

          <label className="download-label" htmlFor="dl-format">
            Định dạng
          </label>
          <select
            id="dl-format"
            className="select"
            value={format}
            onChange={(e) => setFormat(e.target.value as Format)}
          >
            {FORMATS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
                {item.value === 'current'
                  ? ` (${extFor(file.type).toUpperCase()})`
                  : ''}
              </option>
            ))}
          </select>

          {format === 'image/avif' && (
            <div className="hint" style={{ color: 'var(--warn)' }}>
              AVIF dùng Cloudflare Images, tốn 1 lượt xử lý. ZIP vẫn giữ định
              dạng hiện tại.
            </div>
          )}

          {(format === 'image/jpeg' || format === 'image/webp') && (
            <div className="field" style={{ marginTop: 10 }}>
              <label htmlFor="dl-quality">
                Chất lượng — {Math.round(quality * 100)}%
              </label>
              <input
                id="dl-quality"
                type="range"
                min={0.5}
                max={0.98}
                step={0.02}
                value={quality}
                onChange={(e) => setQuality(Number(e.target.value))}
              />
            </div>
          )}

          <button
            type="button"
            className="btn btn-primary btn-block"
            style={{ marginTop: 10 }}
            onClick={() => void down()}
            disabled={busy}
          >
            {busy ? 'Đang tạo…' : 'Tải ảnh này'}
          </button>

          {all && all.length > 1 && (
            <>
              <div className="download-divider" />
              <button
                type="button"
                className="btn btn-block"
                onClick={() => void downAll()}
                disabled={busy}
              >
                Tải tất cả {all.length} ảnh (.zip)
              </button>
            </>
          )}

          <div className="download-divider" />
          <div className="download-preset-section">
            <div className="download-title">Xuất theo kênh / preset</div>
            <div className="hint" style={{ marginBottom: 6 }}>
              {docPages.length > 1
                ? `Thiết kế có ${docPages.length} trang · ${activeDocPage?.name ?? ''}`
                : activeDocPage
                  ? `${activeDocPage.width || '?'}×${activeDocPage.height || '?'}px`
                  : 'Chưa có thiết kế'}
            </div>
            <label className="download-label" htmlFor="dl-preset">
              Preset kênh
            </label>
            <select
              id="dl-preset"
              className="select"
              aria-label="Preset kênh"
              value={presetId}
              onChange={(e) => {
                const id = e.target.value;
                setPresetId(id);
                const p = getExportPreset(id);
                if (p) {
                  setPresetFormat(p.format === 'pdf' ? 'pdf' : p.format);
                  setPresetQuality(p.quality ?? 0.92);
                } else {
                  setPresetFormat('jpeg');
                }
              }}
            >
              <option value="">Tuỳ chỉnh (tự nhập kích thước)</option>
              {EXPORT_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.platform} · {preset.label} ({preset.width}×{preset.height})
                </option>
              ))}
            </select>
            {!selectedPreset && (
              <div className="download-size-row">
                <div className="field">
                  <label htmlFor="dl-w">Rộng (px)</label>
                  <input
                    id="dl-w"
                    className="input"
                    type="number"
                    min={16}
                    max={8192}
                    value={customW}
                    onChange={(e) => setCustomW(Number(e.target.value) || 0)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="dl-h">Cao (px)</label>
                  <input
                    id="dl-h"
                    className="input"
                    type="number"
                    min={16}
                    max={8192}
                    value={customH}
                    onChange={(e) => setCustomH(Number(e.target.value) || 0)}
                  />
                </div>
              </div>
            )}
            <div className="download-size-row">
              <div className="field">
                <label htmlFor="dl-scope">Nguồn</label>
                <select
                  id="dl-scope"
                  className="select"
                  aria-label="Phạm vi xuất"
                  value={scope}
                  onChange={(e) => setScope(e.target.value as 'page' | 'all')}
                >
                  <option value="page">Trang hiện tại</option>
                  <option value="all">Tất cả trang ({docPages.length || 1})</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="dl-preset-format">Định dạng</label>
                <select
                  id="dl-preset-format"
                  className="select"
                  aria-label="Định dạng xuất preset"
                  value={presetFormat}
                  onChange={(e) =>
                    setPresetFormat(e.target.value as 'png' | 'jpeg' | 'webp' | 'pdf')
                  }
                >
                  <option value="png">PNG</option>
                  <option value="jpeg">JPEG</option>
                  <option value="webp">WebP</option>
                  <option value="pdf">PDF</option>
                </select>
              </div>
            </div>
            {selectedPreset?.print && (
              <div className="field">
                <label htmlFor="dl-bleed">Lề xén (bleed)</label>
                <select
                  id="dl-bleed"
                  className="select"
                  aria-label="Bleed (mm)"
                  value={bleedMm}
                  onChange={(e) => setBleedMm(Number(e.target.value))}
                >
                  <option value={0}>0 mm</option>
                  <option value={3}>3 mm</option>
                </select>
              </div>
            )}
            {(presetFormat === 'jpeg' || presetFormat === 'webp') && (
              <div className="field">
                <label htmlFor="dl-preset-quality">
                  Chất lượng xuất — {Math.round(presetQuality * 100)}%
                </label>
                <input
                  id="dl-preset-quality"
                  type="range"
                  min={0.5}
                  max={0.98}
                  step={0.02}
                  value={presetQuality}
                  onChange={(e) => setPresetQuality(Number(e.target.value))}
                />
              </div>
            )}
            <label className="checkbox" style={{ marginTop: 8 }}>
              <input
                type="checkbox"
                checked={applySize}
                aria-label="Áp dụng kích thước vào thiết kế"
                onChange={(e) => setApplySize(e.target.checked)}
              />
              <span>Áp dụng kích thước vào thiết kế</span>
            </label>
            <button
              type="button"
              className="btn btn-primary btn-block"
              style={{ marginTop: 8 }}
              aria-label="Xuất theo preset"
              disabled={busy || !activeDocPage}
              onClick={() => void exportPreset()}
            >
              {busy
                ? 'Đang xuất…'
                : presetFormat === 'pdf'
                  ? 'Xuất PDF nhiều trang'
                  : scope === 'all' && docPages.length > 1
                    ? 'Xuất ZIP tất cả trang'
                    : 'Xuất theo preset'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
