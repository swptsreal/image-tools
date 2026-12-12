import { useRef, useState } from 'react';
import { useFiles } from '../files';
import {
  ctx2d,
  drawContain,
  drawCover,
  loadBitmap,
  makeCanvas,
  toBlob,
} from '../lib/canvas';
import { encodeToTarget } from '../lib/encode';
import { formatBytes } from '../api';
import { usePanelStatus } from '../status-context';

type Fit = 'contain' | 'cover';

interface Preset {
  id: string;
  label: string;
  description: string;
  width: number;
  height: number;
  fit: Fit;
  background: string;
  targetKb?: number;
  maxWidth?: number;
}

const PRESETS: Preset[] = [
  {
    id: 'id-34',
    label: 'Ảnh thẻ 3×4',
    description: '354×472, nền trắng.',
    width: 354,
    height: 472,
    fit: 'contain',
    background: '#FFFFFF',
  },
  {
    id: 'id-46',
    label: 'Ảnh thẻ 4×6',
    description: '472×709, nền trắng.',
    width: 472,
    height: 709,
    fit: 'contain',
    background: '#FFFFFF',
  },
  {
    id: 'id-23',
    label: 'Ảnh thẻ 2×3',
    description: '236×354, nền trắng.',
    width: 236,
    height: 354,
    fit: 'contain',
    background: '#FFFFFF',
  },
  {
    id: 'passport',
    label: 'Hộ chiếu',
    description: '413×531, nền trắng.',
    width: 413,
    height: 531,
    fit: 'contain',
    background: '#FFFFFF',
  },
  {
    id: 'product',
    label: 'Sản phẩm 1:1',
    description: '1200×1200, nền trắng.',
    width: 1200,
    height: 1200,
    fit: 'contain',
    background: '#FFFFFF',
  },
  {
    id: 'social-45',
    label: 'Social 4:5',
    description: '1080×1350, phủ kín.',
    width: 1080,
    height: 1350,
    fit: 'cover',
    background: '#FFFFFF',
  },
  {
    id: 'story',
    label: 'Story 9:16',
    description: '1080×1920, phủ kín.',
    width: 1080,
    height: 1920,
    fit: 'cover',
    background: '#0B0D12',
  },
  {
    id: 'web',
    label: 'Web nhẹ',
    description: 'Tối đa 1600px, JPEG ~200KB.',
    width: 1600,
    height: 1600,
    fit: 'contain',
    background: '#FFFFFF',
    targetKb: 200,
    maxWidth: 1600,
  },
];

interface Applied {
  name: string;
  size: number;
  width: number;
  height: number;
  label: string;
}

/**
 * Cắt nhanh luôn dựng lại từ ảnh gốc (`active.original`), không dùng ảnh
 * đã qua preset trước đó — đổi qua lại kích thước không bị cộng dồn.
 */
export default function IdPhotoQuick() {
  const { active, replacePending, setActiveLayerId } = useFiles();
  const [busy, setBusy] = useState<string | null>(null);
  const [applied, setApplied] = useState<Applied | null>(null);
  const [error, setError] = useState<string | null>(null);
  usePanelStatus({
    busy: Boolean(busy),
    busyMessage: 'Đang cắt ảnh thẻ…',
    error,
    message: applied
      ? `Đã áp dụng ${applied.label} ${applied.width}×${applied.height}.`
      : null,
  });
  const token = useRef(0);

  async function run(preset: Preset) {
    if (!active || busy) return;
    const current = ++token.current;
    setBusy(preset.id);
    setError(null);
    try {
      const source = active.original;
      const bitmap = await loadBitmap(source);
      const base = active.original.name.replace(/\.[^.]+$/, '');

      let canvas: HTMLCanvasElement;
      let blob: Blob;

      if (preset.targetKb) {
        const max = preset.maxWidth ?? 1600;
        const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
        const width = Math.max(1, Math.round(bitmap.width * scale));
        const height = Math.max(1, Math.round(bitmap.height * scale));
        canvas = makeCanvas(width, height);
        const ctx = ctx2d(canvas);
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(bitmap, 0, 0, width, height);
        const encoded = await encodeToTarget(
          canvas,
          'image/jpeg',
          Math.max(1024, preset.targetKb * 1024)
        );
        blob = encoded.blob;
      } else {
        canvas = makeCanvas(preset.width, preset.height);
        const ctx = ctx2d(canvas);
        ctx.fillStyle = preset.background;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.imageSmoothingQuality = 'high';
        if (preset.fit === 'cover') {
          drawCover(ctx, bitmap, 0, 0, canvas.width, canvas.height);
        } else {
          const pad = Math.round(Math.min(canvas.width, canvas.height) * 0.04);
          drawContain(
            ctx,
            bitmap,
            pad,
            pad,
            canvas.width - pad * 2,
            canvas.height - pad * 2
          );
        }
        blob = await toBlob(canvas, 'image/jpeg', 0.92);
      }
      bitmap.close();

      const file = new File([blob], `${base}-${preset.id}.jpg`, {
        type: 'image/jpeg',
        lastModified: Date.now(),
      });
      if (token.current !== current || !active) return;
      const key = active.key;
      replacePending(key, file, true, preset.label);
      setActiveLayerId(key, null);
      setApplied({
        name: file.name,
        size: file.size,
        width: canvas.width,
        height: canvas.height,
        label: preset.label,
      });
    } catch (err) {
      if (token.current === current) {
        setError(
          err instanceof Error ? err.message : 'Không chạy được preset.'
        );
      }
    } finally {
      if (token.current === current) setBusy(null);
    }
  }

  return (
    <div className="id-quick">
      <div className="pipeline-grid">
        {PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className="pipeline-card"
            onClick={() => void run(preset)}
            disabled={Boolean(busy) || !active}
          >
            <span className="pipeline-card-title">{preset.label}</span>
            <span className="pipeline-card-sub">{preset.description}</span>
            {busy === preset.id && (
              <span className="pipeline-card-busy">Đang xử lý…</span>
            )}
          </button>
        ))}
      </div>

      {applied && (
        <div className="film-meta" style={{ paddingTop: 2 }}>
          <span className="delta good">{applied.label}</span>
          <span>
            {applied.width}×{applied.height}
          </span>
          <span>{formatBytes(applied.size)}</span>
        </div>
      )}
    </div>
  );
}
