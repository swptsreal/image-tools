import { useEffect, useMemo, useRef, useState } from 'react';
import EditorShell from '../components/EditorShell';
import EditorCanvas from '../components/EditorCanvas';
import Filmstrip from '../components/Filmstrip';
import { ctx2d, loadBitmap, makeCanvas, toBlob } from '../lib/canvas';
import { encodeToTarget } from '../lib/encode';
import { formatBytes, savedPercent } from '../api';
import { usePreview } from '../preview-context';
import {
  ClientToolbar,
  NumberField,
  toFilmItems,
  useActiveImage,
  useFilePicker,
} from './common';

type Format = 'image/jpeg' | 'image/webp';

const PRESETS = [100, 200, 300, 500, 1000];

function extFor(format: Format): string {
  return format === 'image/jpeg' ? 'jpg' : 'webp';
}

export default function TargetKbPanel() {
  const image = useActiveImage({ layerTarget: true });
  const { setPreviewFile } = usePreview();
  const [target, setTarget] = useState(300);
  const [format, setFormat] = useState<Format>('image/webp');
  const [maxWidth, setMaxWidth] = useState(0);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{
    url: string;
    blob: Blob;
    width: number;
    height: number;
    scale: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);

  const urlRef = useRef<string | null>(null);
  const token = useRef(0);
  const picker = useFilePicker(image.addFiles);

  function clearResult() {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
    setResult(null);
  }

  useEffect(() => {
    setApplied(false);
    setError(null);
    clearResult();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [image.activeId]);

  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    []
  );

  // Tính preview sau khi user ngừng kéo.
  useEffect(() => {
    if (!image.active) {
      clearResult();
      return;
    }

    const current = ++token.current;
    const timer = setTimeout(() => {
      void (async () => {
        setBusy(true);
        setError(null);
        try {
          const source = await image.targetFile();
          if (!source) return;
          const bitmap = await loadBitmap(source);
          const limit =
            maxWidth > 0 ? Math.min(bitmap.width, maxWidth) : bitmap.width;
          const scale = limit / bitmap.width;
          const width = Math.max(1, Math.round(bitmap.width * scale));
          const height = Math.max(1, Math.round(bitmap.height * scale));
          const canvas = makeCanvas(width, height);
          const ctx = ctx2d(canvas);
          if (format === 'image/jpeg') {
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, width, height);
          }
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(bitmap, 0, 0, width, height);
          bitmap.close();

          const { blob, scale: shrink } = await encodeToTarget(
            canvas,
            format,
            Math.max(1024, target * 1024)
          );
          if (token.current !== current) return;

          if (urlRef.current) URL.revokeObjectURL(urlRef.current);
          const base =
            image.active?.file.name.replace(/\.[^.]+$/, '') ?? 'image';
          const layerFile = new File(
            [blob],
            `${base}-${target}kb.${extFor(format)}`,
            { type: format }
          );
          const previewFile = await image.previewTarget(layerFile);
          const url = URL.createObjectURL(previewFile);
          urlRef.current = url;
          setResult({ url, blob, width, height, scale: shrink });
        } catch (err) {
          if (token.current === current) {
            setError(
              err instanceof Error ? err.message : 'Không nén được ảnh.'
            );
          }
        } finally {
          if (token.current === current) setBusy(false);
        }
      })();
    }, 260);

    return () => clearTimeout(timer);
  }, [image.active, target, format, maxWidth]);

  const resultFile = useMemo(
    () =>
      result
        ? new File(
            [result.blob],
            `${image.active?.file.name.replace(/\.[^.]+$/, '') ?? 'image'}-${target}kb.${extFor(format)}`,
            { type: format }
          )
        : null,
    [result, target, format, image.active?.file.name]
  );

  useEffect(() => {
    setPreviewFile(resultFile);
    return () => setPreviewFile(null);
  }, [resultFile, setPreviewFile]);

  function apply() {
    if (!image.active || !resultFile) return;
    image.commitTarget(resultFile, undefined, 'Nén ảnh');
    setApplied(true);
    setResult(null);
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
  }

  const saved =
    image.active && result
      ? savedPercent(image.active.file.size, result.blob.size)
      : null;

  return (
    <EditorShell
      toolbar={<ClientToolbar />}
      canvas={
        <EditorCanvas
          src={result?.url ?? image.active?.url ?? null}
          alt={image.active?.file.name ?? ''}
          onDropFiles={image.addFiles}
          onPick={picker.open}
          processing={busy}
          showDocumentOverlay={image.targetBackground}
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
            result ? (
              <div className="film-meta">
                <span>Mục tiêu {target} KB</span>
                <span
                  className={
                    result.blob.size <= target * 1024
                      ? 'delta good'
                      : 'delta bad'
                  }
                >
                  {formatBytes(result.blob.size)}
                  {saved !== null
                    ? ` · ${saved > 0 ? `-${saved}%` : `+${Math.abs(saved)}%`}`
                    : ''}
                </span>
                <span>
                  {result.width}×{result.height}
                  {result.scale < 0.999 ? ' (đã thu nhỏ)' : ''}
                </span>
              </div>
            ) : null
          }
        />
      }
      inspector={
        <>
          <div className="inspector-head">
            <div className="inspector-title">Nén theo KB</div>
            <div className="inspector-sub">
              Đặt dung lượng mong muốn. Ảnh được nén nhiều lần trên máy để tìm
              chất lượng cao nhất còn nằm dưới mức đó.
            </div>
          </div>

          <div className="inspector-body">
            <NumberField
              label="Dung lượng mục tiêu"
              value={target}
              min={20}
              max={5000}
              step={10}
              onChange={setTarget}
            />

            <div className="field">
              <label>Chọn nhanh</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {PRESETS.map((kb) => (
                  <button
                    key={kb}
                    type="button"
                    className={`btn btn-sm${target === kb ? ' btn-primary' : ' btn-ghost'}`}
                    onClick={() => setTarget(kb)}
                  >
                    {kb} KB
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <label htmlFor="tk-format">Định dạng</label>
              <select
                id="tk-format"
                className="select"
                value={format}
                onChange={(e) => setFormat(e.target.value as Format)}
              >
                <option value="image/webp">WebP — nhẹ nhất</option>
                <option value="image/jpeg">JPEG — tương thích cao</option>
              </select>
            </div>

            <NumberField
              label="Chiều rộng tối đa (0 = giữ nguyên)"
              value={maxWidth}
              min={0}
              max={12000}
              step={100}
              onChange={setMaxWidth}
            />

            {result && (
              <div className="notice">
                <div>
                  Kết quả: <b>{formatBytes(result.blob.size)}</b> ·{' '}
                  {result.width}×{result.height}
                </div>
                {result.blob.size > target * 1024 && (
                  <div className="hint">
                    Không đạt mục tiêu dù đã thu nhỏ — hãy tăng KB hoặc giảm
                    chiều rộng.
                  </div>
                )}
              </div>
            )}
            {applied && (
              <div className="notice">Đã áp dụng vào ảnh đang chọn.</div>
            )}
            {error && <div className="notice error">{error}</div>}
          </div>

          <div className="inspector-actions">
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={apply}
              disabled={busy || !resultFile}
            >
              {busy ? 'Đang tính…' : 'Nén ảnh'}
            </button>
            {picker.input}
          </div>
        </>
      }
    />
  );
}
