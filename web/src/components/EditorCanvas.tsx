import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Maximize2, Minus, Plus } from "lucide-react";
import { getCachedImage, loadImage } from "../lib/image-cache";
import { useShortcuts } from "../shortcuts-context";
import { useFiles } from "../files";
import { isBackground, type GuideLine } from "../lib/layers";
import { useI18n } from "../i18n/I18nProvider";
import DocumentOverlay from "./DocumentOverlay";

const RULER = 18;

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
  /** UI nổi phía trên canvas (thanh vùng chọn...). */
  floating?: ReactNode;
  /** Hiện thước px trên/trái; kéo từ thước để tạo guide. */
  rulers?: boolean;
  onAddGuide?: (axis: "x" | "y", pos: number) => void;
  /** UI nổi sát đáy canvas (PageBar) — không làm đổi kích thước canvas-shell. */
  bottomFloating?: ReactNode;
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
  floating,
  rulers = false,
  onAddGuide,
  bottomFloating,
}: Props) {
  const { t } = useI18n();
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
  const bgHidden = Boolean(
    active && src === active.url && active.layers.find(isBackground)?.hidden,
  );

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
  const [shellSize, setShellSize] = useState({ w: 0, h: 0 });
  const [guideGhost, setGuideGhost] = useState<{ axis: "x" | "y"; pos: number } | null>(null);
  const rulerTopRef = useRef<HTMLCanvasElement>(null);
  const rulerLeftRef = useRef<HTMLCanvasElement>(null);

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
      if (!bgHidden) {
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
  }, [src, maskSrc, bgHidden, fitWith]);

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
    const sync = () => setShellSize({ w: shell.clientWidth, h: shell.clientHeight });
    sync();
    const observer = new ResizeObserver(() => {
      sync();
      if (autoFit.current) fitWith(natural);
    });
    observer.observe(shell);
    return () => observer.disconnect();
  }, [fitWith, natural]);

  // Thước px trên/trái: vẽ tick theo zoom/pan.
  useEffect(() => {
    if (!rulers || !natural || shellSize.w === 0 || shellSize.h === 0) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const drawRuler = (
      canvas: HTMLCanvasElement | null,
      length: number,
      thickness: number,
      vertical: boolean,
    ) => {
      if (!canvas || length <= 0) return;
      canvas.width = Math.round((vertical ? thickness : length) * dpr);
      canvas.height = Math.round((vertical ? length : thickness) * dpr);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = "#0f1219";
      ctx.fillRect(0, 0, vertical ? thickness : length, vertical ? length : thickness);
      ctx.strokeStyle = "rgba(255,255,255,0.14)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (vertical) {
        ctx.moveTo(thickness - 0.5, 0);
        ctx.lineTo(thickness - 0.5, length);
      } else {
        ctx.moveTo(0, thickness - 0.5);
        ctx.lineTo(length, thickness - 0.5);
      }
      ctx.stroke();
      const origin = vertical
        ? shellSize.h / 2 + pos.y - (natural.h * scale) / 2
        : shellSize.w / 2 + pos.x - (natural.w * scale) / 2;
      const docSize = vertical ? natural.h : natural.w;
      const raw = 72 / scale;
      const mag = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1e-6))));
      const norm = raw / mag;
      const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
      const minor = step / 5;
      ctx.fillStyle = "#7b8496";
      ctx.strokeStyle = "rgba(255,255,255,0.32)";
      ctx.font = "9px ui-monospace, SFMono-Regular, Consolas, monospace";
      ctx.textBaseline = "top";
      const first = Math.max(0, Math.floor(-origin / scale / minor) * minor);
      ctx.beginPath();
      for (let value = first; value <= docSize; value += minor) {
        const screen = origin + value * scale;
        if (screen < 0 || screen > length) continue;
        const major = Math.abs(value / step - Math.round(value / step)) < 1e-4;
        const tick = major ? 11 : 5;
        const p = Math.round(screen) + 0.5;
        if (vertical) {
          ctx.moveTo(thickness - tick, p);
          ctx.lineTo(thickness, p);
        } else {
          ctx.moveTo(p, thickness - tick);
          ctx.lineTo(p, thickness);
        }
        if (major) {
          ctx.save();
          if (vertical) {
            ctx.translate(2, screen + 2);
            ctx.rotate(-Math.PI / 2);
            ctx.fillText(String(Math.round(value)), 0, 0);
          } else {
            ctx.fillText(String(Math.round(value)), screen + 2, 1);
          }
          ctx.restore();
        }
      }
      ctx.stroke();
    };
    drawRuler(rulerTopRef.current, shellSize.w, RULER, false);
    drawRuler(rulerLeftRef.current, shellSize.h, RULER, true);
  }, [rulers, natural, scale, pos, shellSize]);

  function startGuideDrag(axis: "x" | "y", event: React.PointerEvent<HTMLCanvasElement>) {
    if (!natural || !onAddGuide) return;
    event.preventDefault();
    event.stopPropagation();
    const shell = shellRef.current;
    if (!shell) return;
    const rect = shell.getBoundingClientRect();
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    const move = (ev: PointerEvent) => {
      if (axis === "y") {
        setGuideGhost({ axis, pos: ev.clientY - rect.top });
      } else {
        setGuideGhost({ axis, pos: ev.clientX - rect.left });
      }
    };
    const finish = (ev: PointerEvent) => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", finish);
      target.removeEventListener("pointercancel", finish);
      setGuideGhost(null);
      const frameX =
        rect.left + rect.width / 2 + pos.x - (natural.w * scale) / 2;
      const frameY =
        rect.top + rect.height / 2 + pos.y - (natural.h * scale) / 2;
      if (axis === "y") {
        const doc = (ev.clientY - frameY) / scale;
        if (doc >= 0 && doc <= natural.h) onAddGuide("y", doc);
      } else {
        const doc = (ev.clientX - frameX) / scale;
        if (doc >= 0 && doc <= natural.w) onAddGuide("x", doc);
      }
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", finish);
    target.addEventListener("pointercancel", finish);
  }

  const zoomBy = useCallback((factor: number) => {
    autoFit.current = false;
    setScale((current) => clampScale(current * factor));
  }, []);

  useShortcuts(
    "canvas",
    [
      { keys: "plus", label: t("editor.canvas.zoomIn"), handler: () => zoomBy(1.25) },
      { keys: "equal", label: t("editor.canvas.zoomIn"), handler: () => zoomBy(1.25) },
      { keys: "minus", label: t("editor.canvas.zoomOut"), handler: () => zoomBy(1 / 1.25) },
      { keys: "0", label: t("editor.canvas.fitToView"), handler: () => fit() },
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
      className={`canvas-shell${over ? " over" : ""}${hasImage ? "" : " empty"}${rulers && hasImage ? " has-rulers" : ""}`}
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
          <canvas ref={canvasRef} aria-label={alt ?? t("editor.canvas.defaultAlt")} />
          {showDocumentOverlay && (
            <DocumentOverlay includeBackground={Boolean(active && src === active.url)} />
          )}
          {children}
        </div>
      </div>

      {!hasImage && (
        <div className="canvas-empty">
          <div className="canvas-empty-title">{t("editor.canvas.emptyTitle")}</div>
          <div className="canvas-empty-sub">{t("editor.canvas.emptySub")}</div>
          {onPick && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={onPick}
              style={{ marginTop: 14 }}
            >
              {t("editor.canvas.chooseImage")}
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
          aria-label={t("editor.canvas.zoomOut")}
          title={t("editor.canvas.zoomOut")}
        >
          <Minus size={14} />
        </button>
        <span className="zoom-value">{Math.round(scale * 100)}%</span>
        <button
          type="button"
          className="zoom-btn"
          onClick={() => zoomBy(1.25)}
          aria-label={t("editor.canvas.zoomIn")}
          title={t("editor.canvas.zoomIn")}
        >
          <Plus size={14} />
        </button>
        <button
          type="button"
          className="zoom-btn"
          onClick={() => fit()}
          aria-label={t("editor.canvas.fitToView")}
          title={t("editor.canvas.fitToView")}
        >
          <Maximize2 size={13} />
        </button>
      </div>

      {rulers && hasImage && natural && (
        <>
          <canvas
            ref={rulerTopRef}
            className="ruler ruler-top"
            style={{ height: RULER }}
            aria-label={t("editor.canvas.rulerTopAria")}
            onPointerDown={(e) => startGuideDrag("y", e)}
          />
          <canvas
            ref={rulerLeftRef}
            className="ruler ruler-left"
            style={{ width: RULER }}
            aria-label={t("editor.canvas.rulerLeftAria")}
            onPointerDown={(e) => startGuideDrag("x", e)}
          />
        </>
      )}
      {guideGhost && (
        <div
          className={`guide-ghost${guideGhost.axis === "x" ? " vertical" : " horizontal"}`}
          style={
            guideGhost.axis === "x"
              ? { left: guideGhost.pos }
              : { top: guideGhost.pos }
          }
        />
      )}
      {bottomFloating && (
        <div
          className="canvas-bottom-floating"
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.stopPropagation()}
        >
          {bottomFloating}
        </div>
      )}
      {floating && (
        <div
          className="canvas-floating"
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.stopPropagation()}
        >
          {floating}
        </div>
      )}
    </div>
  );
}
