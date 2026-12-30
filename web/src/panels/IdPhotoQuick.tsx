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
import { useI18n } from '../i18n/I18nProvider';

type Fit = 'contain' | 'cover';

type PresetId =
  | 'id-34'
  | 'id-46'
  | 'id-23'
  | 'passport'
  | 'product'
  | 'social-45'
  | 'story'
  | 'web';

interface Preset {
  id: PresetId;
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
    width: 354,
    height: 472,
    fit: 'contain',
    background: '#FFFFFF',
  },
  {
    id: 'id-46',
    width: 472,
    height: 709,
    fit: 'contain',
    background: '#FFFFFF',
  },
  {
    id: 'id-23',
    width: 236,
    height: 354,
    fit: 'contain',
    background: '#FFFFFF',
  },
  {
    id: 'passport',
    width: 413,
    height: 531,
    fit: 'contain',
    background: '#FFFFFF',
  },
  {
    id: 'product',
    width: 1200,
    height: 1200,
    fit: 'contain',
    background: '#FFFFFF',
  },
  {
    id: 'social-45',
    width: 1080,
    height: 1350,
    fit: 'cover',
    background: '#FFFFFF',
  },
  {
    id: 'story',
    width: 1080,
    height: 1920,
    fit: 'cover',
    background: '#0B0D12',
  },
  {
    id: 'web',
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
  const { t } = useI18n();
  const { active, replacePending, setActiveLayerId } = useFiles();
  const [busy, setBusy] = useState<string | null>(null);
  const [applied, setApplied] = useState<Applied | null>(null);
  const [error, setError] = useState<string | null>(null);
  usePanelStatus({
    busy: Boolean(busy),
    busyMessage: t('panels.idQuick.busyMessage'),
    error,
    message: applied
      ? t('panels.idQuick.appliedStatus', {
          label: applied.label,
          w: applied.width,
          h: applied.height,
        })
      : null,
  });
  const token = useRef(0);

  async function run(preset: Preset) {
    if (!active || busy) return;
    const current = ++token.current;
    const presetLabel = t(`panels.idQuick.presets.${preset.id}.label`);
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
      replacePending(key, file, true, presetLabel);
      setActiveLayerId(key, null);
      setApplied({
        name: file.name,
        size: file.size,
        width: canvas.width,
        height: canvas.height,
        label: presetLabel,
      });
    } catch (err) {
      if (token.current === current) {
        setError(
          err instanceof Error ? err.message : t('panels.idQuick.runError')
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
            <span className="pipeline-card-title">
              {t(`panels.idQuick.presets.${preset.id}.label`)}
            </span>
            <span className="pipeline-card-sub">
              {t(`panels.idQuick.presets.${preset.id}.desc`)}
            </span>
            {busy === preset.id && (
              <span className="pipeline-card-busy">{t('panels.common.processing')}</span>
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
