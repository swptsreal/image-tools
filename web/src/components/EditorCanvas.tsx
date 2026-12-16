import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Maximize2, Minus, Plus } from "lucide-react";
import { getCachedImage, loadImage } from "../lib/image-cache";
import { useShortcuts } from "../shortcuts-context";
import { useFiles } from "../files";
import DocumentOverlay from "./DocumentOverlay";

interface Props {
  src: string | null;
  alt?: string;
  /** Mask alpha áp lên ảnh nền (xoá nền non-destructive). */
  maskSrc?: string | null;
  overlaySrc?: string | null;
  processing?: boolean;
  onDropFiles?: (files: FileList) => void;
  /** Nhận key ảnh kéo từ filmstrip vào canvas. */
  onDropFilmKey?: (key: string) => void;
  /** Click ra ngoài khung ảnh (vùng nền canvas). */
  onEmptyClick?: () => void;
  onPick?: () => void;
  /** Báo kích thước ảnh thật để panel vẽ lớp phủ đúng toạ độ. */
  onImageSize?: (size: { w: number; h: number }) => void;
  /** Lớp phủ vẽ trong cùng khung ảnh (mask, box, grid…). */
  children?: ReactNode;
  /** Tắt lớp vẽ layer toàn cục khi preview đã là bản tổng hợp. */
  showDocumentOverlay?: boolean;
}

const MIN_SCALE = 0.05;
const MAX_SCALE = 8;

function clampScale(value: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, value));
}

export default function EditorCanvas({
  src,
  alt,
  maskSrc,
  overlaySrc,
  processing = false,
  onDropFiles,
  onDropFilmKey,
  onEmptyClick,
  onPick,
  onImageSize,
  children,
  showDocumentOverlay = true,
}: Props) {
  const shellRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number; startX: number; startY: number } | null>(null);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pointerTargetsRef = useRef<Map<number, EventTarget>>(new Map());
  const blockedPointersRef = useRef<Set<number>>(new Set());
  const pinchRef = useRef<{
    dist: number;
    midX: number;
    midY: number;
    scale: number;
    posX: number;
    posY: number;
  } | null>(null);
  const lastTapRef = useRef<{ t: number; x: number; y: number } | null>(null);
  const { active } = useFiles();

  const [scale, setScale] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const scaleRef = useRef(scale);
  const posRef = useRef(pos);
  scaleRef.current = scale;
  posRef.current = pos;
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [over, setOver] = useState(false);
  // Có ảnh ngay từ khung hình đầu để không nháy màn "Chưa có ảnh"
  // khi mở tool mới nhưng danh sách ảnh đã có sẵn.
  const [hasImage, setHasImage] = useState(Boolean(src));
  const autoFit = useRef(true);

  const fitWith = useCallback((size: { w: number; h: number } | null) => {
    const shell = shellRef.current;
    if (!shell || !size) return;
    // Trên màn hình nhỏ giữ ít lề hơn để ảnh chiếm tối đa diện tích.
    const pad = shell.clientWidth < 640 ? 24 : 56;
    const next = Math.min(
      (shell.clientWidth - pad) / size.w,
      (shell.clientHeight - pad) / size.h,
      1,
    );
    setScale(clampScale(next));
    setPos({ x: 0, y: 0 });
  }, []);

  const fit = useCallback(() => {
    autoFit.current = true;
    fitWith(natural);
  }, [fitWith, natural]);

  // Vẽ ảnh trực tiếp lên canvas. Ảnh đã decode được cache nên đổi tool
  // vẽ ngay trong layout effect, không nháy khung trắng.
  useLayoutEffect(() => {
    let cancelled = false;

    if (!src) {
      setHasImage(false);
      setNatural(null);
      return;
    }

    setHasImage(true);
    const canvas = canvasRef.current;
    if (!canvas) return;

    const draw = async (image: HTMLImageElement) => {
      if (cancelled || !image.naturalWidth) return;
      if (canvas.width !== image.naturalWidth || canvas.height !== image.naturalHeight) {
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.globalCompositeOperation = "source-over";
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0);

      if (maskSrc) {
        try {
          const mask = await loadImage(maskSrc);
          if (cancelled) return;
          ctx.globalCompositeOperation = "destination-in";
          ctx.drawImage(mask, 0, 0, canvas.width, canvas.height);
          ctx.globalCompositeOperation = "source-over";
        } catch {
          /* mask lỗi thì giữ ảnh gốc */
        }
      }

      const size = { w: image.naturalWidth, h: image.naturalHeight };
      setNatural(size);
      onImageSize?.(size);
      if (autoFit.current) fitWith(size);
    };

    const cached = getCachedImage(src);
    if (cached && cached.complete && cached.naturalWidth > 0) {
      void draw(cached);
      return;
    }

    loadImage(src)
      .then((image) => void draw(image))
      .catch(() => {
        if (!cancelled) setHasImage(false);
      });

    return () => {
      cancelled = true;
    };
  }, [src, maskSrc, fitWith]);

  // Lớp so sánh (ảnh gốc chồng lên kết quả).
  useEffect(() => {
    const canvas = overlayRef.current;
    if (!canvas || !overlaySrc || !natural) return;
    let cancelled = false;

    (async () => {
      try {
        const image = await loadImage(overlaySrc);
        if (cancelled) return;
        canvas.width = natural.w;
        canvas.height = natural.h;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(image, 0, 0, natural.w, natural.h);
      } catch {
        /* bỏ qua */
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [overlaySrc, natural]);

  useEffect(() => {
    const shell = shellRef.current;
    if (!shell) return;
    const observer = new ResizeObserver(() => {
      if (autoFit.current) fitWith(natural);
    });
    observer.observe(shell);
    return () => observer.disconnect();
  }, [fitWith, natural]);

  const zoomBy = useCallback((factor: number) => {
    autoFit.current = false;
    setScale((current) => clampScale(current * factor));
  }, []);

  useShortcuts(
    "canvas",
    [
      { keys: "plus", label: "Phóng to", handler: () => zoomBy(1.25) },
      { keys: "equal", label: "Phóng to", handler: () => zoomBy(1.25) },
      { keys: "minus", label: "Thu nhỏ", handler: () => zoomBy(1 / 1.25) },
      { keys: "0", label: "Vừa khung", handler: () => fit() },
    ],
    1,
  );

  useEffect(() => {
    const shell = shellRef.current;
    if (!shell) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      zoomBy(event.deltaY < 0 ? 1.12 : 1 / 1.12);
    };
    shell.addEventListener("wheel", onWheel, { passive: false });
    return () => shell.removeEventListener("wheel", onWheel);
  }, [zoomBy]);

  return (
    <div
      className={`canvas-shell${over ? " over" : ""}${hasImage ? "" : " empty"}`}
      ref={shellRef}
      onPointerDownCapture={(e) => {
        if (!e.nativeEvent.isTrusted || !hasImage) return;
        pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        pointerTargetsRef.current.set(e.pointerId, e.target);

        if (pointersRef.current.size >= 2) {
          // Hai ngón: bắt đầu pinch zoom / pan hai ngón.
          e.stopPropagation();
          if (!pinchRef.current && pointersRef.current.size === 2) {
            const values = [...pointersRef.current.values()];
            const a = values[0]!;
            const b = values[1]!;
            pinchRef.current = {
              dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
              midX: (a.x + b.x) / 2,
              midY: (a.y + b.y) / 2,
              scale: scaleRef.current,
              posX: posRef.current.x,
              posY: posRef.current.y,
            };
            drag.current = null;
            autoFit.current = false;
            // Huỷ thao tác một ngón đang dở (vẽ/chọn…) để không bị kẹt nét.
            const firstEntry = [...pointerTargetsRef.current.entries()][0];
            const firstId = firstEntry?.[0];
            const firstTarget = firstEntry?.[1];
            for (const id of pointersRef.current.keys()) {
              blockedPointersRef.current.add(id);
            }
            if (firstTarget && firstId !== undefined) {
              try {
                firstTarget.dispatchEvent(
                  new PointerEvent("pointercancel", {
                    pointerId: firstId,
                    bubbles: true,
                    cancelable: true,
                    pointerType: "touch",
                  }),
                );
              } catch {
                /* trình duyệt cũ: bỏ qua */
              }
            }
          }
        }
      }}
      onPointerMoveCapture={(e) => {
        if (!e.nativeEvent.isTrusted || !pointersRef.current.has(e.pointerId)) return;
        pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const pinch = pinchRef.current;
        if (pinch) {
          const points = [...pointersRef.current.values()];
          if (points.length >= 2) {
            const a = points[0]!;
            const b = points[1]!;
            const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
            const midX = (a.x + b.x) / 2;
            const midY = (a.y + b.y) / 2;
            const shell = shellRef.current;
            const cx = shell ? shell.clientWidth / 2 : 0;
            const cy = shell ? shell.clientHeight / 2 : 0;
            const nextScale = clampScale(pinch.scale * (dist / pinch.dist));
            const ratio = nextScale / pinch.scale;
            setScale(nextScale);
            setPos({
              x: midX - cx - (pinch.midX - cx - pinch.posX) * ratio,
              y: midY - cy - (pinch.midY - cy - pinch.posY) * ratio,
            });
          }
          e.stopPropagation();
          return;
        }
        if (blockedPointersRef.current.has(e.pointerId)) {
          e.stopPropagation();
        }
      }}
      onPointerUpCapture={(e) => {
        if (!e.nativeEvent.isTrusted) return;
        pointersRef.current.delete(e.pointerId);
        pointerTargetsRef.current.delete(e.pointerId);
        if (pointersRef.current.size < 2) pinchRef.current = null;
        if (blockedPointersRef.current.delete(e.pointerId)) {
          e.stopPropagation();
        }
      }}
      onPointerCancelCapture={(e) => {
        if (!e.nativeEvent.isTrusted) return;
        pointersRef.current.delete(e.pointerId);
        pointerTargetsRef.current.delete(e.pointerId);
        if (pointersRef.current.size < 2) pinchRef.current = null;
        blockedPointersRef.current.delete(e.pointerId);
      }}
      onPointerDown={(e) => {
        if (!hasImage) return;
        // Click ra vùng nền ngoài khung ảnh → bỏ chọn layer.
        const target = e.target as Element | null;
        if (!target?.closest(".canvas-frame")) onEmptyClick?.();
        drag.current = { x: e.clientX, y: e.clientY, startX: pos.x, startY: pos.y };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const start = drag.current;
        if (!start) return;
        autoFit.current = false;
        setPos({
          x: start.startX + (e.clientX - start.x),
          y: start.startY + (e.clientY - start.y),
        });
      }}
      onPointerUp={(e) => {
        drag.current = null;
        // Double-tap trên cảm ứng để vừa khung.
        if (e.pointerType === "touch") {
          const now = Date.now();
          const last = lastTapRef.current;
          if (
            last &&
            now - last.t < 320 &&
            Math.hypot(e.clientX - last.x, e.clientY - last.y) < 32
          ) {
            lastTapRef.current = null;
            fit();
          } else {
            lastTapRef.current = { t: now, x: e.clientX, y: e.clientY };
          }
        }
      }}
      onPointerLeave={() => {
        drag.current = null;
      }}
      onDoubleClick={() => fit()}
      onDragOver={(e) => {
        e.preventDefault();
        if (onDropFiles) setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const filmKey = e.dataTransfer.getData("application/x-film-key");
        if (filmKey && onDropFilmKey) {
          onDropFilmKey(filmKey);
          return;
        }
        if (onDropFiles && e.dataTransfer.files.length > 0) onDropFiles(e.dataTransfer.files);
      }}
    >
      <div
        className="canvas-inner"
        style={{ opacity: hasImage ? 1 : 0, pointerEvents: hasImage ? "auto" : "none" }}
      >
        <div
          className={`canvas-frame${processing ? " processing" : ""}`}
          style={{ transform: `translate(${pos.x}px, ${pos.y}px) scale(${scale})` }}
        >
          {overlaySrc && <canvas className="canvas-overlay" ref={overlayRef} />}
          <canvas ref={canvasRef} aria-label={alt ?? "Ảnh đang chỉnh sửa"} />
          {showDocumentOverlay && (
            <DocumentOverlay includeBackground={Boolean(active && src === active.url)} />
          )}
          {children}
        </div>
      </div>

      {!hasImage && (
        <div className="canvas-empty">
          <div className="canvas-empty-title">Chưa có ảnh</div>
          <div className="canvas-empty-sub">Kéo ảnh vào đây, dán bằng Ctrl/Cmd + V</div>
          {onPick && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={onPick}
              style={{ marginTop: 14 }}
            >
              Chọn ảnh
            </button>
          )}
        </div>
      )}

      <div
        className="zoom-bar"
        onPointerDown={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="zoom-btn"
          onClick={() => zoomBy(1 / 1.25)}
          aria-label="Thu nhỏ"
          title="Thu nhỏ"
        >
          <Minus size={14} />
        </button>
        <span className="zoom-value">{Math.round(scale * 100)}%</span>
        <button
          type="button"
          className="zoom-btn"
          onClick={() => zoomBy(1.25)}
          aria-label="Phóng to"
          title="Phóng to"
        >
          <Plus size={14} />
        </button>
        <button
          type="button"
          className="zoom-btn"
          onClick={() => fit()}
          aria-label="Vừa khung"
          title="Vừa khung"
        >
          <Maximize2 size={13} />
        </button>
      </div>
    </div>
  );
}
