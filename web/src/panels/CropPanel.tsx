import { useEffect, useRef, useState } from 'react';
import EditorShell from '../components/EditorShell';
import EditorCanvas from '../components/EditorCanvas';
import Filmstrip from '../components/Filmstrip';
import { ctx2d, loadBitmap, makeCanvas, toBlob } from '../lib/canvas';
import {
  ClientToolbar,
  toFilmItems,
  useActiveImage,
  useFilePicker,
} from './common';

interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Corner = 'nw' | 'ne' | 'sw' | 'se';
type DragMode = 'move' | Corner;

const FULL: CropRect = { x: 0, y: 0, w: 1, h: 1 };

const ASPECTS: { id: string; label: string; ratio: number | null }[] = [
  { id: 'free', label: 'Tự do', ratio: null },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '3:4', label: '3:4', ratio: 3 / 4 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
  { id: '4:5', label: '4:5', ratio: 4 / 5 },
];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export default function CropPanel() {
  const image = useActiveImage({ layerTarget: true });
  const [crop, setCrop] = useState<CropRect>({
    x: 0.08,
    y: 0.08,
    w: 0.84,
    h: 0.84,
  });
  const [aspect, setAspect] = useState('free');
  const [grid, setGrid] = useState(true);
  const [drawMode, setDrawMode] = useState(true);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);

  const overlayRef = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{
    mode: DragMode;
    startX: number;
    startY: number;
    crop: CropRect;
  } | null>(null);
  const picker = useFilePicker(image.addFiles);

  const ratioN = (() => {
    const entry = ASPECTS.find((item) => item.id === aspect);
    if (!entry?.ratio || !size) return null;
    return entry.ratio * (size.h / size.w);
  })();

  useEffect(() => {
    setCrop({ x: 0.08, y: 0.08, w: 0.84, h: 0.84 });
    setApplied(false);
    setError(null);
    setAspect('free');
  }, [image.activeId]);

  // Vẽ vùng tối, khung crop, grid và 4 handle.
  useEffect(() => {
    const canvas = overlayRef.current;
    if (!canvas || !size) return;
    const ctx = ctx2d(canvas);
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const x = crop.x * w;
    const y = crop.y * h;
    const cw = crop.w * w;
    const ch = crop.h * h;

    ctx.fillStyle = 'rgba(6, 9, 14, 0.62)';
    ctx.fillRect(0, 0, w, h);
    ctx.clearRect(x, y, cw, ch);

    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = Math.max(1, w / 900);
    ctx.strokeRect(x, y, cw, ch);

    if (grid) {
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.45)';
      ctx.lineWidth = Math.max(1, w / 1600);
      for (let i = 1; i < 3; i++) {
        const gx = x + (cw * i) / 3;
        const gy = y + (ch * i) / 3;
        ctx.beginPath();
        ctx.moveTo(gx, y);
        ctx.lineTo(gx, y + ch);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.lineTo(x + cw, gy);
        ctx.stroke();
      }
    }

    const handleSize = Math.max(6, Math.round(w * 0.012));
    const corners: [number, number][] = [
      [x, y],
      [x + cw, y],
      [x, y + ch],
      [x + cw, y + ch],
    ];
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = Math.max(1, w / 1200);
    for (const [hx, hy] of corners) {
      ctx.fillRect(
        hx - handleSize / 2,
        hy - handleSize / 2,
        handleSize,
        handleSize
      );
      ctx.strokeRect(
        hx - handleSize / 2,
        hy - handleSize / 2,
        handleSize,
        handleSize
      );
    }

    ctx.fillStyle = '#f8fafc';
    ctx.font = `600 ${Math.max(11, Math.round(w * 0.014))}px sans-serif`;
    ctx.fillText(
      `${Math.round(crop.w * size.w)}×${Math.round(crop.h * size.h)}`,
      x + 6,
      Math.max(16, y - 8)
    );
  }, [crop, grid, size]);

  function point(event: React.PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: clamp((event.clientX - rect.left) / rect.width, 0, 1),
      y: clamp((event.clientY - rect.top) / rect.height, 0, 1),
      rect,
    };
  }

  function cornerAt(
    canvas: HTMLCanvasElement,
    event: React.PointerEvent<HTMLCanvasElement>
  ) {
    const rect = canvas.getBoundingClientRect();
    const px = ((event.clientX - rect.left) / rect.width) * canvas.width;
    const py = ((event.clientY - rect.top) / rect.height) * canvas.height;
    const threshold = Math.max(10, canvas.width * 0.018);
    const corners: { mode: Corner; x: number; y: number }[] = [
      { mode: 'nw', x: crop.x * canvas.width, y: crop.y * canvas.height },
      {
        mode: 'ne',
        x: (crop.x + crop.w) * canvas.width,
        y: crop.y * canvas.height,
      },
      {
        mode: 'sw',
        x: crop.x * canvas.width,
        y: (crop.y + crop.h) * canvas.height,
      },
      {
        mode: 'se',
        x: (crop.x + crop.w) * canvas.width,
        y: (crop.y + crop.h) * canvas.height,
      },
    ];
    for (const corner of corners) {
      if (
        Math.abs(px - corner.x) <= threshold &&
        Math.abs(py - corner.y) <= threshold
      ) {
        return corner.mode;
      }
    }
    return null;
  }

  function normalize(rect: CropRect): CropRect {
    const x = clamp(rect.x, 0, 1);
    const y = clamp(rect.y, 0, 1);
    const w = clamp(rect.w, 0.02, 1 - x);
    const h = clamp(rect.h, 0.02, 1 - y);
    return { x, y, w, h };
  }

  function onDown(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawMode || !size) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const p = point(event);
    const corner = cornerAt(event.currentTarget, event);
    const inside =
      p.x >= crop.x &&
      p.x <= crop.x + crop.w &&
      p.y >= crop.y &&
      p.y <= crop.y + crop.h;

    if (corner) {
      drag.current = { mode: corner, startX: p.x, startY: p.y, crop };
      return;
    }
    if (inside) {
      drag.current = { mode: 'move', startX: p.x, startY: p.y, crop };
      return;
    }

    drag.current = {
      mode: 'se',
      startX: p.x,
      startY: p.y,
      crop: { x: p.x, y: p.y, w: 0.02, h: 0.02 },
    };
    setCrop({ x: p.x, y: p.y, w: 0.02, h: 0.02 });
  }

  function onMove(event: React.PointerEvent<HTMLCanvasElement>) {
    const start = drag.current;
    if (!start) {
      if (drawMode) {
        const corner = cornerAt(event.currentTarget, event);
        event.currentTarget.style.cursor = corner
          ? corner === 'nw' || corner === 'se'
            ? 'nwse-resize'
            : 'nesw-resize'
          : 'crosshair';
      }
      return;
    }

    const p = point(event);
    if (start.mode === 'move') {
      const dx = p.x - start.startX;
      const dy = p.y - start.startY;
      setCrop({
        x: clamp(start.crop.x + dx, 0, 1 - start.crop.w),
        y: clamp(start.crop.y + dy, 0, 1 - start.crop.h),
        w: start.crop.w,
        h: start.crop.h,
      });
      return;
    }

    const anchorX =
      start.mode === 'nw' || start.mode === 'sw'
        ? start.crop.x + start.crop.w
        : start.crop.x;
    const anchorY =
      start.mode === 'nw' || start.mode === 'ne'
        ? start.crop.y + start.crop.h
        : start.crop.y;

    let x = Math.min(p.x, anchorX);
    let y = Math.min(p.y, anchorY);
    let w = Math.abs(p.x - anchorX);
    let h = Math.abs(p.y - anchorY);

    if (ratioN) {
      if (w / Math.max(h, 1e-6) > ratioN) h = w / ratioN;
      else w = h * ratioN;
      const maxW =
        start.mode === 'nw' || start.mode === 'sw' ? anchorX : 1 - anchorX;
      const maxH =
        start.mode === 'nw' || start.mode === 'ne' ? anchorY : 1 - anchorY;
      const limit = Math.min(
        1,
        maxW / Math.max(w, 1e-6),
        maxH / Math.max(h, 1e-6)
      );
      w *= limit;
      h *= limit;
      x = start.mode === 'nw' || start.mode === 'sw' ? anchorX - w : anchorX;
      y = start.mode === 'nw' || start.mode === 'ne' ? anchorY - h : anchorY;
    } else {
      w = Math.min(w, 1 - x);
      h = Math.min(h, 1 - y);
    }

    setCrop(normalize({ x, y, w, h }));
  }

  function onUp() {
    drag.current = null;
    setApplied(false);
  }

  function chooseAspect(id: string) {
    setAspect(id);
    const entry = ASPECTS.find((item) => item.id === id);
    if (!entry?.ratio || !size) return;
    const rn = entry.ratio * (size.h / size.w);
    let w = 1;
    let h = 1;
    if (rn >= 1) h = 1 / rn;
    else w = rn;
    setCrop({ x: (1 - w) / 2, y: (1 - h) / 2, w, h });
  }

  async function apply() {
    if (!image.active || !size) return;
    setBusy(true);
    setError(null);
    try {
      const source = await image.targetFile();
      if (!source || !size) return;
      const bitmap = await loadBitmap(source);
      const sx = Math.round(crop.x * bitmap.width);
      const sy = Math.round(crop.y * bitmap.height);
      const sw = Math.max(1, Math.round(crop.w * bitmap.width));
      const sh = Math.max(1, Math.round(crop.h * bitmap.height));
      const canvas = makeCanvas(
        Math.min(sw, bitmap.width - sx),
        Math.min(sh, bitmap.height - sy)
      );
      const ctx = ctx2d(canvas);
      ctx.drawImage(
        bitmap,
        sx,
        sy,
        canvas.width,
        canvas.height,
        0,
        0,
        canvas.width,
        canvas.height
      );
      bitmap.close();

      const sourceType = image.active.file.type;
      const type =
        sourceType === 'image/jpeg' || sourceType === 'image/webp'
          ? sourceType
          : 'image/png';
      const ext =
        type === 'image/jpeg' ? 'jpg' : type === 'image/webp' ? 'webp' : 'png';
      const blob = await toBlob(
        canvas,
        type,
        type === 'image/png' ? undefined : 0.93
      );
      const base = image.active.file.name.replace(/\.[^.]+$/, '');
      const file = new File([blob], `${base}-crop.${ext}`, {
        type,
        lastModified: Date.now(),
      });
      image.commitTarget(file, { dx: -sx, dy: -sy }, 'Cắt ảnh');
      setApplied(true);
      setCrop(FULL);
      setAspect('free');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không cắt được ảnh.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <EditorShell
      toolbar={<ClientToolbar />}
      canvas={
        <EditorCanvas
          src={image.targetImage?.url ?? image.active?.url ?? null}
          maskSrc={image.targetImage ? undefined : image.backgroundMaskUrl}
          showDocumentOverlay={!image.targetImage}
          alt={image.active?.file.name ?? ''}
          onDropFiles={image.addFiles}
          onPick={picker.open}
          onImageSize={(next) => {
            setSize(next);
            const canvas = overlayRef.current;
            if (
              canvas &&
              (canvas.width !== next.w || canvas.height !== next.h)
            ) {
              canvas.width = next.w;
              canvas.height = next.h;
            }
          }}
          processing={busy}
        >
          <canvas
            ref={overlayRef}
            className="canvas-layer"
            style={{
              pointerEvents: drawMode ? 'auto' : 'none',
              touchAction: 'none',
              cursor: drawMode ? 'crosshair' : 'inherit',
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
          left={`${image.pending.length} ảnh`}
          footer={
            applied ? (
              <div className="film-meta">
                <span className="delta good">Đã cắt ảnh</span>
              </div>
            ) : null
          }
        />
      }
      inspector={
        <>
          <div className="inspector-head">
            <div className="inspector-title">Cắt ảnh</div>
            <div className="inspector-sub">
              Kéo khung để chọn vùng, kéo góc để đổi kích thước.
            </div>
          </div>

          <div className="inspector-body">
            <div className="field">
              <label>Tỉ lệ</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {ASPECTS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`btn btn-sm${aspect === item.id ? ' btn-primary' : ' btn-ghost'}`}
                    onClick={() => chooseAspect(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="checkbox">
              <input
                type="checkbox"
                checked={grid}
                onChange={(e) => setGrid(e.target.checked)}
              />
              <span>Hiện lưới 3×3</span>
            </label>

            <label className="checkbox">
              <input
                type="checkbox"
                checked={drawMode}
                onChange={(e) => setDrawMode(e.target.checked)}
              />
              <span>
                Chế độ crop
                <span className="hint" style={{ display: 'block' }}>
                  Tắt để kéo/pan ảnh, bật để chỉnh khung.
                </span>
              </span>
            </label>

            {size && (
              <div className="notice">
                Vùng chọn:{' '}
                <b>
                  {Math.round(crop.w * size.w)}×{Math.round(crop.h * size.h)}
                </b>
                <div className="hint">
                  Ảnh gốc {size.w}×{size.h}
                </div>
              </div>
            )}
            {applied && (
              <div className="notice">
                Đã cắt. Ảnh có thể đi tiếp tool khác.
              </div>
            )}
            {error && <div className="notice error">{error}</div>}
          </div>

          <div className="inspector-actions">
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={() => void apply()}
              disabled={busy || !image.active || !size}
            >
              {busy ? 'Đang cắt…' : 'Cắt ảnh'}
            </button>
            <button
              type="button"
              className="btn btn-block"
              onClick={() => {
                setCrop(FULL);
                setAspect('free');
                setApplied(false);
              }}
              disabled={busy}
            >
              Chọn toàn ảnh
            </button>
            {picker.input}
          </div>
        </>
      }
    />
  );
}
