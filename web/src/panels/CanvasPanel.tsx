import { useEffect, useMemo, useRef, useState } from 'react';
import EditorShell from '../components/EditorShell';
import EditorCanvas from '../components/EditorCanvas';
import Filmstrip from '../components/Filmstrip';
import { ctx2d, loadBitmap, makeCanvas, toBlob } from '../lib/canvas';
import { usePreview } from '../preview-context';
import { usePanelStatus } from '../status-context';
import {
  ClientToolbar,
  NumberField,
  toFilmItems,
  useActiveImage,
  useFilePicker,
} from './common';

const PREVIEW_MAX = 1600;
const ASPECTS = [
  { value: 'original', label: 'Giữ tỉ lệ' },
  { value: '1:1', label: '1:1' },
  { value: '4:5', label: '4:5' },
  { value: '9:16', label: '9:16' },
  { value: '16:9', label: '16:9' },
] as const;

type Aspect = (typeof ASPECTS)[number]['value'];

function ratioOf(aspect: Aspect): number | null {
  if (aspect === 'original') return null;
  const [w, h] = aspect.split(':').map(Number);
  return w! / h!;
}

function targetSize(
  width: number,
  height: number,
  aspect: Aspect,
  padding: number
) {
  const pad = Math.round((Math.max(width, height) * padding) / 100);
  const baseW = width + pad * 2;
  const baseH = height + pad * 2;
  const ratio = ratioOf(aspect);
  if (!ratio) return { width: baseW, height: baseH, pad };
  if (baseW / baseH > ratio) {
    return { width: baseW, height: Math.round(baseW / ratio), pad };
  }
  return { width: Math.round(baseH * ratio), height: baseH, pad };
}

function drawComposition(
  ctx: CanvasRenderingContext2D,
  bitmap: ImageBitmap,
  width: number,
  height: number,
  background: string,
  transparent: boolean,
  scale = 1,
  frame?: {
    borderWidth: number;
    borderColor: string;
    radius: number;
    shadow: number;
    shadowOpacity: number;
  }
) {
  if (!transparent) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
  }
  const drawW = bitmap.width * scale;
  const drawH = bitmap.height * scale;
  const x = Math.round((width - drawW) / 2);
  const y = Math.round((height - drawH) / 2);
  const radius = frame
    ? Math.min(frame.radius * scale, drawW / 2, drawH / 2)
    : 0;

  if (frame && frame.shadow > 0) {
    const layer = makeCanvas(width, height);
    const layerCtx = ctx2d(layer);
    if (radius > 0) {
      layerCtx.beginPath();
      layerCtx.roundRect(x, y, drawW, drawH, radius);
      layerCtx.clip();
    }
    layerCtx.drawImage(bitmap, x, y, drawW, drawH);
    ctx.save();
    ctx.shadowColor = `rgba(0, 0, 0, ${frame.shadowOpacity})`;
    ctx.shadowBlur = frame.shadow * scale;
    ctx.shadowOffsetY = frame.shadow * scale * 0.35;
    ctx.drawImage(layer, 0, 0);
    ctx.restore();
  }

  ctx.save();
  if (radius > 0) {
    ctx.beginPath();
    ctx.roundRect(x, y, drawW, drawH, radius);
    ctx.clip();
  }
  ctx.drawImage(bitmap, x, y, drawW, drawH);
  ctx.restore();

  if (frame && frame.borderWidth > 0) {
    ctx.save();
    ctx.strokeStyle = frame.borderColor;
    ctx.lineWidth = frame.borderWidth * scale;
    ctx.beginPath();
    if (radius > 0) ctx.roundRect(x, y, drawW, drawH, radius);
    else ctx.rect(x, y, drawW, drawH);
    ctx.stroke();
    ctx.restore();
  }
}

export default function CanvasPanel() {
  const image = useActiveImage({ layerTarget: true });
  const { setPreviewFile } = usePreview();
  const [background, setBackground] = useState('#FFFFFF');
  const [transparent, setTransparent] = useState(false);
  const [padding, setPadding] = useState(4);
  const [aspect, setAspect] = useState<Aspect>('original');
  const [format, setFormat] = useState<'image/png' | 'image/jpeg'>('image/png');
  const [borderWidth, setBorderWidth] = useState(0);
  const [borderColor, setBorderColor] = useState('#FFFFFF');
  const [radius, setRadius] = useState(0);
  const [shadow, setShadow] = useState(0);
  const [shadowOpacity, setShadowOpacity] = useState(0.35);
  const [busy, setBusy] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const [dimensions, setDimensions] = useState<{ w: number; h: number } | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);
  usePanelStatus({
    busy,
    busyMessage: 'Đang tạo khung…',
    error,
    message: applied ? 'Đã áp dụng lên ảnh đang chọn.' : null,
  });

  const urlRef = useRef<string | null>(null);
  const token = useRef(0);
  const picker = useFilePicker(image.addFiles);

  function clearPreview() {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
    setPreviewUrl(null);
    setPreviewBlob(null);
  }

  useEffect(() => {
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

  useEffect(() => {
    if (!image.active) {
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
          const target = targetSize(
            bitmap.width,
            bitmap.height,
            aspect,
            padding
          );
          const scale = Math.min(
            1,
            PREVIEW_MAX / Math.max(target.width, target.height)
          );
          const width = Math.max(1, Math.round(target.width * scale));
          const height = Math.max(1, Math.round(target.height * scale));
          const canvas = makeCanvas(width, height);
          const ctx = ctx2d(canvas);
          drawComposition(
            ctx,
            bitmap,
            width,
            height,
            background,
            transparent && format === 'image/png',
            width / target.width,
            { borderWidth, borderColor, radius, shadow, shadowOpacity }
          );
          bitmap.close();
          const blob = await toBlob(canvas, 'image/png');
          if (token.current !== current) return;
          if (urlRef.current) URL.revokeObjectURL(urlRef.current);
          const url = URL.createObjectURL(blob);
          urlRef.current = url;
          setPreviewUrl(url);
          setPreviewBlob(blob);
          setDimensions({ w: target.width, h: target.height });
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
    }, 180);

    return () => clearTimeout(timer);
  }, [
    image.active,
    background,
    transparent,
    padding,
    aspect,
    format,
    borderWidth,
    borderColor,
    radius,
    shadow,
    shadowOpacity,
  ]);

  async function apply() {
    if (!image.active) return;
    setBusy(true);
    setError(null);
    try {
      const source = await image.targetFile();
      if (!source) return;
      const bitmap = await loadBitmap(source);
      const target = targetSize(bitmap.width, bitmap.height, aspect, padding);
      const offsetX = Math.round((target.width - bitmap.width) / 2);
      const offsetY = Math.round((target.height - bitmap.height) / 2);
      const canvas = makeCanvas(target.width, target.height);
      const ctx = ctx2d(canvas);
      drawComposition(
        ctx,
        bitmap,
        canvas.width,
        canvas.height,
        background,
        transparent && format === 'image/png',
        1,
        { borderWidth, borderColor, radius, shadow, shadowOpacity }
      );
      bitmap.close();
      const blob = await toBlob(
        canvas,
        format,
        format === 'image/jpeg' ? 0.93 : undefined
      );
      const base = image.active.file.name.replace(/\.[^.]+$/, '');
      const ext = format === 'image/jpeg' ? 'jpg' : 'png';
      const file = new File([blob], `${base}-canvas.${ext}`, {
        type: format,
        lastModified: Date.now(),
      });
      image.commitTarget(file, { dx: offsetX, dy: offsetY }, 'Nền & khung');
      setApplied(true);
      clearPreview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tạo được khung.');
    } finally {
      setBusy(false);
    }
  }

  const previewFile = useMemo(
    () =>
      previewBlob
        ? new File(
            [previewBlob],
            `${image.active?.file.name.replace(/\.[^.]+$/, '') ?? 'image'}-canvas-preview.png`,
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
          processing={busy}
          showDocumentOverlay={!image.targetImage && image.targetBackground}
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
            applied ? (
              <div className="film-meta">
                <span className="delta good">Đã áp dụng nền &amp; khung</span>
              </div>
            ) : null
          }
        />
      }
      inspector={
        <>
          <div className="inspector-head">
            <div className="inspector-title">Nền &amp; khung</div>
            <div className="inspector-sub">
              Thêm nền, lề và đổi tỉ lệ khung — hợp ảnh sản phẩm, ảnh social.
            </div>
          </div>

          <div className="inspector-body">
            <div className="field">
              <label>Tỉ lệ khung</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {ASPECTS.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    className={`btn btn-sm${aspect === item.value ? ' btn-primary' : ' btn-ghost'}`}
                    onClick={() => setAspect(item.value)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <NumberField
              label="Lề (% cạnh dài)"
              value={padding}
              min={0}
              max={30}
              onChange={setPadding}
            />

            <div className="field">
              <label>Màu nền</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <input
                  type="color"
                  value={background}
                  onChange={(e) => setBackground(e.target.value.toUpperCase())}
                  disabled={transparent && format === 'image/png'}
                  style={{
                    width: 46,
                    height: 34,
                    padding: 2,
                    background: 'var(--surface-2)',
                    border: '1px solid var(--border)',
                    borderRadius: 7,
                    opacity: transparent && format === 'image/png' ? 0.4 : 1,
                  }}
                />
                <label className="checkbox" style={{ gap: 6 }}>
                  <input
                    type="checkbox"
                    checked={transparent}
                    onChange={(e) => {
                      setTransparent(e.target.checked);
                      if (e.target.checked) setFormat('image/png');
                    }}
                  />
                  <span>Trong suốt (PNG)</span>
                </label>
              </div>
            </div>

            <div className="field">
              <label htmlFor="cv-format">Định dạng</label>
              <select
                id="cv-format"
                className="select"
                value={format}
                onChange={(e) => {
                  const next = e.target.value as 'image/png' | 'image/jpeg';
                  setFormat(next);
                  if (next === 'image/jpeg') setTransparent(false);
                }}
              >
                <option value="image/png">PNG</option>
                <option value="image/jpeg">JPEG</option>
              </select>
            </div>

            <div className="field">
              <label>Khung &amp; bóng</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => {
                    setBorderWidth(0);
                    setRadius(0);
                    setShadow(0);
                  }}
                >
                  Không
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => {
                    setBorderWidth(2);
                    setRadius(0);
                    setShadow(0);
                  }}
                >
                  Viền mảnh
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => {
                    setBorderWidth(0);
                    setRadius(28);
                    setShadow(0);
                  }}
                >
                  Bo góc
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => {
                    setBorderWidth(0);
                    setRadius(18);
                    setShadow(28);
                    setShadowOpacity(0.35);
                    setPadding(6);
                  }}
                >
                  Nổi
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => {
                    setBorderWidth(0);
                    setRadius(0);
                    setShadow(8);
                    setPadding(7);
                    setBackground('#FFFFFF');
                    setTransparent(false);
                  }}
                >
                  Polaroid
                </button>
              </div>
            </div>

            <div className="field">
              <label>Độ dày viền — {borderWidth}px</label>
              <input
                type="range"
                min={0}
                max={80}
                step={1}
                value={borderWidth}
                onChange={(e) => setBorderWidth(Number(e.target.value))}
              />
            </div>

            <div className="field">
              <label>Màu viền</label>
              <input
                type="color"
                value={borderColor}
                onChange={(e) => setBorderColor(e.target.value.toUpperCase())}
                disabled={borderWidth === 0}
                style={{
                  width: 46,
                  height: 34,
                  padding: 2,
                  background: 'var(--surface-2)',
                  border: '1px solid var(--border)',
                  borderRadius: 7,
                  opacity: borderWidth === 0 ? 0.4 : 1,
                }}
              />
            </div>

            <div className="field">
              <label>Bo góc — {radius}px</label>
              <input
                type="range"
                min={0}
                max={200}
                step={1}
                value={radius}
                onChange={(e) => setRadius(Number(e.target.value))}
              />
            </div>

            <div className="field">
              <label>Bóng đổ — {shadow}px</label>
              <input
                type="range"
                min={0}
                max={80}
                step={1}
                value={shadow}
                onChange={(e) => setShadow(Number(e.target.value))}
              />
            </div>

            <div className="field">
              <label>Độ đậm bóng — {shadowOpacity.toFixed(2)}</label>
              <input
                type="range"
                min={0.1}
                max={0.8}
                step={0.05}
                value={shadowOpacity}
                onChange={(e) => setShadowOpacity(Number(e.target.value))}
              />
            </div>

            {dimensions && (
              <div className="hint">
                Kích thước sau khi áp dụng: {dimensions.w}×{dimensions.h}
              </div>
            )}
          </div>

          <div className="inspector-actions">
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={() => void apply()}
              disabled={busy || !image.active}
            >
              {busy ? 'Đang xử lý…' : 'Tạo khung'}
            </button>
            {picker.input}
          </div>
        </>
      }
    />
  );
}
