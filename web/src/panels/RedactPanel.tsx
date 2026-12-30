import { useEffect, useMemo, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import EditorShell from '../components/EditorShell';
import EditorCanvas from '../components/EditorCanvas';
import Filmstrip from '../components/Filmstrip';
import InspectorTabs from '../components/InspectorTabs';
import { ctx2d, loadBitmap, makeCanvas, toBlob } from '../lib/canvas';
import { usePreview } from '../preview-context';
import { usePanelStatus } from '../status-context';
import {
  ClientToolbar,
  toFilmItems,
  useActiveImage,
  useFilePicker,
} from './common';
import { useI18n } from '../i18n/I18nProvider';

const PREVIEW_MAX = 1600;

type Mode = 'box' | 'mosaic' | 'blur';

interface Region {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  mode: Mode;
}

const MODES: Mode[] = ['box', 'mosaic', 'blur'];

function applyRegions(
  target: CanvasRenderingContext2D,
  width: number,
  height: number,
  regions: Region[]
) {
  for (const region of regions) {
    const x = Math.round(region.x * width);
    const y = Math.round(region.y * height);
    const w = Math.max(1, Math.round(region.w * width));
    const h = Math.max(1, Math.round(region.h * height));

    if (region.mode === 'box') {
      target.fillStyle = '#000000';
      target.fillRect(x, y, w, h);
      continue;
    }

    if (region.mode === 'mosaic') {
      const block = Math.max(6, Math.round(Math.min(w, h) / 22));
      const smallW = Math.max(1, Math.ceil(w / block));
      const smallH = Math.max(1, Math.ceil(h / block));
      const small = makeCanvas(smallW, smallH);
      const smallCtx = ctx2d(small);
      smallCtx.imageSmoothingEnabled = false;
      smallCtx.drawImage(target.canvas, x, y, w, h, 0, 0, smallW, smallH);
      target.imageSmoothingEnabled = false;
      target.drawImage(small, 0, 0, smallW, smallH, x, y, w, h);
      target.imageSmoothingEnabled = true;
      continue;
    }

    const radius = Math.max(7, Math.round(Math.min(w, h) / 28));
    target.save();
    target.beginPath();
    target.rect(x, y, w, h);
    target.clip();
    target.filter = `blur(${radius}px)`;
    target.drawImage(target.canvas, 0, 0);
    target.restore();
    target.filter = 'none';
  }
}

export default function RedactPanel() {
  const { t } = useI18n();
  const image = useActiveImage({ layerTarget: true });
  const { setPreviewFile } = usePreview();
  const [mode, setMode] = useState<Mode>('box');
  const [regions, setRegions] = useState<Region[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [drawMode, setDrawMode] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);
  usePanelStatus({
    busy,
    busyMessage: t('panels.redact.busyMessage'),
    error,
    message: applied ? t('panels.redact.appliedStatus') : null,
  });
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);

  const overlayRef = useRef<HTMLCanvasElement>(null);
  const urlRef = useRef<string | null>(null);
  const token = useRef(0);
  const drag = useRef<{ startX: number; startY: number; id: string } | null>(
    null
  );
  const picker = useFilePicker(image.addFiles);

  function clearPreview() {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
    setPreviewUrl(null);
    setPreviewBlob(null);
  }

  useEffect(() => {
    setRegions([]);
    setSelected(null);
    setApplied(false);
    setError(null);
    clearPreview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [image.activeId]);

  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    []
  );

  // Vẽ outline các vùng lên canvas phủ.
  useEffect(() => {
    const canvas = overlayRef.current;
    if (!canvas) return;
    const ctx = ctx2d(canvas);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const region of regions) {
      const x = region.x * canvas.width;
      const y = region.y * canvas.height;
      const w = region.w * canvas.width;
      const h = region.h * canvas.height;
      ctx.fillStyle =
        region.mode === 'box'
          ? 'rgba(248,113,113,0.18)'
          : 'rgba(91,140,255,0.14)';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = region.id === selected ? '#5b8cff' : '#f87171';
      ctx.lineWidth = 2;
      ctx.setLineDash(region.id === selected ? [] : [6, 4]);
      ctx.strokeRect(x, y, w, h);
      ctx.setLineDash([]);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '600 12px sans-serif';
      ctx.fillText(t(`panels.redact.modes.${region.mode}`), x + 6, y + 16);
    }
  }, [regions, selected, previewUrl, t]);

  // Preview thật: hộp đen / mosaic / blur.
  useEffect(() => {
    if (!image.active) {
      clearPreview();
      return;
    }
    if (regions.length === 0) {
      clearPreview();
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
          applyRegions(ctx, width, height, regions);
          const blob = await toBlob(canvas, 'image/png');
          if (token.current !== current) return;
          if (urlRef.current) URL.revokeObjectURL(urlRef.current);
          const url = URL.createObjectURL(blob);
          urlRef.current = url;
          setPreviewUrl(url);
          setPreviewBlob(blob);
          setError(null);
        } catch (err) {
          if (token.current === current) {
            setError(
              err instanceof Error ? err.message : t('panels.common.previewError')
            );
          }
        } finally {
          if (token.current === current) setBusy(false);
        }
      })();
    }, 180);

    return () => clearTimeout(timer);
  }, [image.active, regions]);

  function toNorm(event: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = event.currentTarget;
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)),
    };
  }

  function onDown(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawMode || !image.active) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = toNorm(event);
    const id = crypto.randomUUID();
    drag.current = { startX: point.x, startY: point.y, id };
    setSelected(id);
    setRegions((prev) => [
      ...prev,
      { id, x: point.x, y: point.y, w: 0.001, h: 0.001, mode },
    ]);
  }

  function onMove(event: React.PointerEvent<HTMLCanvasElement>) {
    const start = drag.current;
    if (!start) return;
    const point = toNorm(event);
    setRegions((prev) =>
      prev.map((region) =>
        region.id === start.id
          ? {
              ...region,
              x: Math.min(start.startX, point.x),
              y: Math.min(start.startY, point.y),
              w: Math.max(0.005, Math.abs(point.x - start.startX)),
              h: Math.max(0.005, Math.abs(point.y - start.startY)),
            }
          : region
      )
    );
  }

  function onUp() {
    drag.current = null;
    setApplied(false);
  }

  function removeRegion(id: string) {
    setRegions((prev) => prev.filter((region) => region.id !== id));
    setSelected(null);
  }

  async function apply() {
    if (!image.active || regions.length === 0) return;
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
      applyRegions(ctx, canvas.width, canvas.height, regions);
      const blob = await toBlob(canvas, 'image/png');
      const base = image.active.file.name.replace(/\.[^.]+$/, '');
      const file = new File([blob], `${base}-redacted.png`, {
        type: 'image/png',
        lastModified: Date.now(),
      });
      image.commitTarget(file, undefined, t('panels.redact.historyLabel'));
      setRegions([]);
      setSelected(null);
      setApplied(true);
      clearPreview();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('panels.redact.applyError'));
    } finally {
      setBusy(false);
    }
  }

  const previewFile = useMemo(
    () =>
      previewBlob
        ? new File(
            [previewBlob],
            `${image.active?.file.name.replace(/\.[^.]+$/, '') ?? 'image'}-redacted-preview.png`,
            { type: 'image/png' }
          )
        : null,
    [previewBlob, image.active?.file.name]
  );

  useEffect(() => {
    setPreviewFile(previewFile);
    return () => setPreviewFile(null);
  }, [previewFile, setPreviewFile]);

  return (
    <EditorShell
      toolbar={<ClientToolbar />}
      canvas={
        <EditorCanvas
          src={
            previewUrl ?? image.targetImage?.url ?? image.active?.url ?? null
          }
          maskSrc={image.targetImage ? undefined : image.backgroundMaskUrl}
          alt={image.active?.file.name ?? ''}
          onDropFiles={image.addFiles}
          onPick={picker.open}
          showDocumentOverlay={!image.targetImage && image.targetBackground}
          onImageSize={(next) => {
            const canvas = overlayRef.current;
            if (
              canvas &&
              (canvas.width !== next.w || canvas.height !== next.h)
            ) {
              canvas.width = next.w;
              canvas.height = next.h;
              const ctx = ctx2d(canvas);
              ctx.clearRect(0, 0, canvas.width, canvas.height);
            }
          }}
        >
          <canvas
            ref={overlayRef}
            className="canvas-layer"
            style={{
              cursor: drawMode ? 'crosshair' : 'inherit',
              pointerEvents: drawMode ? 'auto' : 'none',
              touchAction: 'none',
            }}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
          />
        </EditorCanvas>
      }
      filmstrip={
        <Filmstrip
          items={toFilmItems(image.pending)}
          activeId={image.activeId}
          onSelect={image.setActiveId}
          onRemove={image.removePending}
          onAdd={picker.open}
          left={t('panels.common.imagesCount', { count: image.pending.length })}
          footer={
            applied ? (
              <div className="film-meta">
                <span className="delta good">{t('panels.redact.appliedBadge')}</span>
              </div>
            ) : null
          }
        />
      }
      inspector={
        <>
          <InspectorTabs
            tabs={[{ id: 'redact', label: t('panels.redact.tabLabel') }]}
            activeId="redact"
            ariaLabel={t('panels.redact.tabLabel')}
          />

          <div className="inspector-body">
            <p className="inspector-desc">{t('panels.redact.desc')}</p>
            <div className="field">
              <label>{t('panels.redact.styleLabel')}</label>
              <div style={{ display: 'flex', gap: 6 }}>
                {MODES.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className={`btn btn-sm${mode === item ? ' btn-primary' : ' btn-ghost'}`}
                    onClick={() => setMode(item)}
                  >
                    {t(`panels.redact.modes.${item}`)}
                  </button>
                ))}
              </div>
            </div>

            <label className="checkbox">
              <input
                type="checkbox"
                checked={drawMode}
                onChange={(e) => setDrawMode(e.target.checked)}
              />
              <span>
                {t('panels.redact.drawMode')}
                <span className="hint" style={{ display: 'block' }}>
                  {t('panels.redact.drawModeHint')}
                </span>
              </span>
            </label>

            {regions.length > 0 && (
              <div className="field">
                <label>{t('panels.redact.regionsLabel', { count: regions.length })}</label>
                <div
                  style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
                >
                  {regions.map((region, index) => (
                    <div
                      key={region.id}
                      className="list-row"
                      style={{ padding: '6px 8px' }}
                    >
                      <span className="grow">
                        #{index + 1} · {t(`panels.redact.modes.${region.mode}`)}
                      </span>
                      <button
                        type="button"
                        className="zoom-btn"
                        onClick={() => removeRegion(region.id)}
                        aria-label={t('panels.redact.removeRegionAria', { n: index + 1 })}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {regions.length > 0 && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setRegions([]);
                  setSelected(null);
                }}
              >
                {t('panels.redact.clearAllBtn')}
              </button>
            )}
          </div>

          <div className="inspector-actions">
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={() => void apply()}
              disabled={busy || regions.length === 0}
            >
              {busy ? t('panels.common.processing') : t('panels.redact.applyBtn')}
            </button>
            {picker.input}
          </div>
        </>
      }
    />
  );
}
