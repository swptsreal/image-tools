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

export default function DownloadButton({
  file,
  all,
  compact = false,
  block = false,
  placement = 'up',
}: {
  file: File | null;
  all?: { blob: Blob; name: string }[];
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
        const bitmap = await loadBitmap(file);
        const canvas = makeCanvas(bitmap.width, bitmap.height);
        const ctx = ctx2d(canvas);
        if (format === 'image/jpeg') {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        ctx.drawImage(bitmap, 0, 0);
        bitmap.close();
        const blob = await toBlob(
          canvas,
          format,
          format === 'image/png' ? undefined : quality
        );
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
      for (const item of all) {
        let name = item.name;
        const dot = name.lastIndexOf('.');
        const base = dot > 0 ? name.slice(0, dot) : name;
        const ext = dot > 0 ? name.slice(dot) : '';
        let index = 2;
        while (taken.has(name)) name = `${base}-${index++}${ext}`;
        taken.add(name);
        files[name] = new Uint8Array(await item.blob.arrayBuffer());
      }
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
        </div>
      )}
    </div>
  );
}
