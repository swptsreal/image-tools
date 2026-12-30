import { useCallback, useEffect, useRef, useState } from "react";
import { Crosshair, Eye, Trash2 } from "lucide-react";
import EditorShell from "../components/EditorShell";
import EditorCanvas from "../components/EditorCanvas";
import Filmstrip from "../components/Filmstrip";
import InspectorTabs from "../components/InspectorTabs";
import ToolGroupTabs from "../components/ToolGroupTabs";
import { ctx2d, makeCanvas } from "../lib/canvas";
import { getCachedImage, loadImage } from "../lib/image-cache";
import { isBackground, type ImageLayer, type OverlayLayer } from "../lib/layers";
import { renderLayers } from "../lib/render-layers";
import {
  applySpotHealDab,
  applySpotHealLine,
  stampCloneDab,
  stampCloneLine,
  type RetouchBrushKind,
} from "../lib/retouch-brush";
import { useToolMode } from "../tool-mode-context";
import { usePanelStatus, useStatus } from "../status-context";
import {
  ClientToolbar,
  toFilmItems,
  useActiveImage,
  useFilePicker,
} from "./common";
import { useI18n } from "../i18n/I18nProvider";

interface RetouchSettings {
  radius: number;
  hardness: number;
  opacity: number;
  aligned: boolean;
}

interface ActiveStroke {
  kind: RetouchBrushKind;
  src: Uint8ClampedArray;
  dst: ImageData;
  last: { x: number; y: number };
  offset: { x: number; y: number };
  layerId: string | null;
  dirty: boolean;
}

function RetouchBrushPanel({ kind }: { kind: RetouchBrushKind }) {
  const { t } = useI18n();
  const image = useActiveImage();
  const { mode } = useToolMode();
  const { notify } = useStatus();
  const picker = useFilePicker(image.addFiles);

  const [settings, setSettings] = useState<RetouchSettings>({
    radius: 22,
    hardness: 0.45,
    opacity: 1,
    aligned: true,
  });
  const [cloneSource, setCloneSource] = useState<{ x: number; y: number } | null>(null);
  const [pickSourceMode, setPickSourceMode] = useState(false);
  const [compare, setCompare] = useState(false);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);

  const liveRef = useRef<HTMLCanvasElement>(null);
  const strokeRef = useRef<ActiveStroke | null>(null);
  const hoverRef = useRef<{ x: number; y: number } | null>(null);
  const srcCacheRef = useRef<{
    w: number;
    h: number;
    data: Uint8ClampedArray;
  } | null>(null);

  usePanelStatus({});

  // Reset điểm nguồn khi đổi ảnh hoặc đổi loại cọ.
  useEffect(() => {
    setCloneSource(null);
    setPickSourceMode(false);
    setCompare(false);
    strokeRef.current = null;
    srcCacheRef.current = null;
  }, [image.activeId, kind]);

  const activeDoc = image.active;
  const retouchLayer = activeDoc
    ? ([...activeDoc.layers]
        .reverse()
        .find(
          (layer): layer is ImageLayer =>
            !isBackground(layer) &&
            layer.type === "image" &&
            Boolean(layer.isRetouch) &&
            !layer.hidden &&
            !layer.locked,
        ) ?? null)
    : null;

  const anyRetouchLayer = activeDoc
    ? (activeDoc.layers.find(
        (layer): layer is ImageLayer =>
          !isBackground(layer) && layer.type === "image" && Boolean(layer.isRetouch),
      ) ?? null)
    : null;

  // Dựng trước bản composite để nét đầu tiên phản hồi tức thì khi chạm chuột.
  const buildComposite = useCallback(async (): Promise<{
    w: number;
    h: number;
    data: Uint8ClampedArray;
  } | null> => {
    if (!activeDoc || !natural) return null;
    const canvas = makeCanvas(natural.w, natural.h);
    const ctx = ctx2d(canvas);
    await renderLayers(ctx, activeDoc.layers, activeDoc.groups, 1, true);
    const imgData = ctx.getImageData(0, 0, natural.w, natural.h);
    const entry = {
      w: natural.w,
      h: natural.h,
      data: new Uint8ClampedArray(imgData.data),
    };
    srcCacheRef.current = entry;
    return entry;
  }, [activeDoc, natural]);

  useEffect(() => {
    let cancelled = false;
    srcCacheRef.current = null;
    if (!activeDoc || !natural) return;
    void buildComposite().then((entry) => {
      if (cancelled) return;
      srcCacheRef.current = entry;
    });
    return () => {
      cancelled = true;
    };
  }, [activeDoc?.key, activeDoc?.file, activeDoc?.layers, activeDoc?.groups, natural, buildComposite]);

  const paintOverlay = useCallback(
    (stroke: ActiveStroke | null, cursor: { x: number; y: number } | null) => {
      const live = liveRef.current;
      if (!live || !natural) return;
      if (live.width !== natural.w || live.height !== natural.h) {
        live.width = natural.w;
        live.height = natural.h;
      }
      const ctx = ctx2d(live);
      ctx.clearRect(0, 0, live.width, live.height);
      if (stroke) {
        ctx.putImageData(stroke.dst, 0, 0);
      }

      const lw = Math.max(1.2, natural.w / 480);

      // Vẽ dấu chữ thập điểm nguồn Clone Stamp.
      if (kind === "clone") {
        const srcPt =
          stroke && cursor
            ? {
                x:
                  settings.aligned
                    ? cursor.x + stroke.offset.x
                    : (cloneSource?.x ?? cursor.x + stroke.offset.x),
                y:
                  settings.aligned
                    ? cursor.y + stroke.offset.y
                    : (cloneSource?.y ?? cursor.y + stroke.offset.y),
              }
            : cloneSource;
        if (srcPt) {
          const arm = Math.max(6, Math.round(natural.w * 0.015));
          ctx.save();
          ctx.strokeStyle = "#38bdf8";
          ctx.lineWidth = lw;
          ctx.beginPath();
          ctx.moveTo(srcPt.x - arm, srcPt.y);
          ctx.lineTo(srcPt.x + arm, srcPt.y);
          ctx.moveTo(srcPt.x, srcPt.y - arm);
          ctx.lineTo(srcPt.x, srcPt.y + arm);
          ctx.stroke();
          ctx.restore();
        }
      }

      // Vẽ vòng tròn bán kính cọ tại con trỏ.
      if (cursor && mode !== "pan" && !pickSourceMode) {
        ctx.save();
        ctx.strokeStyle = "rgba(255,255,255,0.9)";
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.arc(cursor.x, cursor.y, settings.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = "rgba(15,23,42,0.75)";
        ctx.setLineDash([lw * 3, lw * 2]);
        ctx.stroke();
        ctx.restore();
      }
    },
    [natural, kind, settings.aligned, settings.radius, cloneSource, mode, pickSourceMode],
  );

  // Cập nhật crosshair nguồn Clone ngay khi đặt/đổi điểm mẫu.
  useEffect(() => {
    paintOverlay(strokeRef.current, hoverRef.current);
  }, [cloneSource, kind, settings.radius, pickSourceMode, paintOverlay]);

  function pointFromEvent(event: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } {
    const rect = event.currentTarget.getBoundingClientRect();
    const w = natural?.w ?? 1;
    const h = natural?.h ?? 1;
    return {
      x: ((event.clientX - rect.left) / Math.max(1, rect.width)) * w,
      y: ((event.clientY - rect.top) / Math.max(1, rect.height)) * h,
    };
  }

  async function onPointerDown(event: React.PointerEvent<HTMLCanvasElement>) {
    if (mode === "pan" || !natural || !activeDoc) return;
    event.stopPropagation();
    const p = pointFromEvent(event);
    hoverRef.current = p;

    if (kind === "clone" && (event.altKey || pickSourceMode)) {
      setCloneSource({ x: p.x, y: p.y });
      setPickSourceMode(false);
      notify(
        t("panels.retouch.cloneSourceSet", {
          x: Math.round(p.x),
          y: Math.round(p.y),
        }),
        "info",
      );
      return;
    }

    if (kind === "clone" && !cloneSource) {
      notify(t("panels.retouch.cloneNeedSource"), "warn");
      return;
    }

    event.currentTarget.setPointerCapture(event.pointerId);

    const cached =
      srcCacheRef.current &&
      srcCacheRef.current.w === natural.w &&
      srcCacheRef.current.h === natural.h
        ? srcCacheRef.current
        : await buildComposite();
    if (!cached) return;

    const dstCan = makeCanvas(natural.w, natural.h);
    const dstCtx = ctx2d(dstCan);
    if (retouchLayer) {
      const img = getCachedImage(retouchLayer.url) ?? (await loadImage(retouchLayer.url).catch(() => null));
      if (img && img.complete && img.naturalWidth > 0) {
        dstCtx.drawImage(img, retouchLayer.x, retouchLayer.y, retouchLayer.width, retouchLayer.height);
      }
    }
    const dstData = dstCtx.getImageData(0, 0, natural.w, natural.h);
    const offset =
      kind === "clone" && cloneSource
        ? { x: cloneSource.x - p.x, y: cloneSource.y - p.y }
        : { x: 0, y: 0 };

    const stroke: ActiveStroke = {
      kind,
      src: new Uint8ClampedArray(cached.data),
      dst: dstData,
      last: { x: p.x, y: p.y },
      offset,
      layerId: retouchLayer?.id ?? null,
      dirty: true,
    };

    if (kind === "clone") {
      stampCloneDab(
        stroke.src,
        stroke.dst.data,
        natural.w,
        natural.h,
        p.x,
        p.y,
        p.x + offset.x,
        p.y + offset.y,
        settings,
      );
    } else {
      applySpotHealDab(
        stroke.src,
        stroke.dst.data,
        natural.w,
        natural.h,
        p.x,
        p.y,
        settings,
      );
    }

    strokeRef.current = stroke;
    paintOverlay(stroke, p);
  }

  function onPointerMove(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!natural) return;
    const p = pointFromEvent(event);
    hoverRef.current = p;

    const stroke = strokeRef.current;
    if (!stroke) {
      paintOverlay(null, p);
      return;
    }

    if (stroke.kind === "clone") {
      const off = settings.aligned
        ? stroke.offset
        : cloneSource
          ? { x: cloneSource.x - p.x, y: cloneSource.y - p.y }
          : stroke.offset;
      stampCloneLine(
        stroke.src,
        stroke.dst.data,
        natural.w,
        natural.h,
        stroke.last,
        p,
        off,
        settings,
      );
    } else {
      applySpotHealLine(
        stroke.src,
        stroke.dst.data,
        natural.w,
        natural.h,
        stroke.last,
        p,
        settings,
      );
    }
    stroke.last = { x: p.x, y: p.y };
    stroke.dirty = true;
    paintOverlay(stroke, p);
  }

  async function onPointerUp() {
    const stroke = strokeRef.current;
    strokeRef.current = null;
    if (!stroke || !stroke.dirty || !natural || !activeDoc) {
      paintOverlay(null, hoverRef.current);
      return;
    }

    const canvas = makeCanvas(natural.w, natural.h);
    ctx2d(canvas).putImageData(stroke.dst, 0, 0);
    const dataUrl = canvas.toDataURL("image/png");
    await loadImage(dataUrl).catch(() => undefined);

    const existingOverlays = activeDoc.layers.filter(
      (layer): layer is OverlayLayer => !isBackground(layer),
    );
    let nextOverlays: OverlayLayer[];
    let targetId: string;

    if (stroke.layerId && existingOverlays.some((l) => l.id === stroke.layerId)) {
      targetId = stroke.layerId;
      nextOverlays = existingOverlays.map((layer) =>
        layer.id === targetId && layer.type === "image"
          ? {
              ...layer,
              url: dataUrl,
              x: 0,
              y: 0,
              width: natural.w,
              height: natural.h,
            }
          : layer,
      );
    } else {
      targetId = crypto.randomUUID();
      const created: ImageLayer = {
        id: targetId,
        type: "image",
        name: "Retouch",
        url: dataUrl,
        x: 0,
        y: 0,
        width: natural.w,
        height: natural.h,
        opacity: 1,
        hidden: false,
        locked: false,
        groupId: null,
        isRetouch: true,
      };
      nextOverlays = [...existingOverlays, created];
    }

    image.setLayers(activeDoc.key, nextOverlays);
    image.setActiveLayerId(activeDoc.key, targetId);
    setCompare(false);
    window.requestAnimationFrame(() => paintOverlay(null, hoverRef.current));
  }

  function clearRetouchLayers() {
    if (!activeDoc) return;
    const next = activeDoc.layers.filter(
      (layer): layer is OverlayLayer =>
        !isBackground(layer) && (layer.type !== "image" || !layer.isRetouch),
    );
    image.setLayers(activeDoc.key, next);
    notify(t("panels.retouch.clearedToast"), "info");
  }

  return (
    <>
      {picker.input}
      <EditorShell
        toolbar={<ClientToolbar />}
        canvas={
          <EditorCanvas
            src={image.active?.url ?? null}
            maskSrc={image.backgroundMaskUrl}
            showDocumentOverlay={!compare}
            alt={image.active?.file.name ?? ""}
            onDropFiles={image.addFiles}
            onPick={picker.open}
            onImageSize={setNatural}
          >
            <canvas
              ref={liveRef}
              className="canvas-layer retouch-live"
              style={{
                pointerEvents: mode === "pan" ? "none" : "auto",
                touchAction: "none",
                cursor:
                  mode === "pan"
                    ? "inherit"
                    : pickSourceMode
                      ? "cell"
                      : "crosshair",
              }}
              onPointerDown={(e) => void onPointerDown(e)}
              onPointerMove={onPointerMove}
              onPointerUp={() => void onPointerUp()}
              onPointerCancel={() => void onPointerUp()}
              onPointerLeave={() => {
                hoverRef.current = null;
                if (!strokeRef.current) paintOverlay(null, null);
              }}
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
            left={t("panels.common.imagesCount", { count: image.pending.length })}
          />
        }
        inspector={
          <>
            {kind === "heal" ? (
              <ToolGroupTabs />
            ) : (
              <InspectorTabs
                tabs={[{ id: "clone", label: t("panels.retouch.cloneTabLabel") }]}
                activeId="clone"
                ariaLabel={t("panels.retouch.cloneTabLabel")}
              />
            )}

            <div className="inspector-body">
              <p className="inspector-desc">
                {kind === "clone"
                  ? t("panels.retouch.descClone")
                  : t("panels.retouch.descHeal")}
              </p>
              {kind === "heal" ? (
                <div className="hint">{t("panels.retouch.healHint")}</div>
              ) : (
                <div className="retouch-controls">
                  <button
                    type="button"
                    className={`btn btn-sm${pickSourceMode ? " btn-primary" : " btn-ghost"}`}
                    onClick={() => setPickSourceMode((v) => !v)}
                    disabled={!activeDoc}
                  >
                    <Crosshair size={13} aria-hidden="true" />
                    {pickSourceMode
                      ? t("panels.retouch.pickSourceActive")
                      : t("panels.retouch.pickSourceBtn")}
                  </button>
                </div>
              )}

              <div className="field">
                <label htmlFor="retouch-radius">
                  {t("panels.retouch.radiusLabel", { px: settings.radius })}
                </label>
                <input
                  id="retouch-radius"
                  type="range"
                  min={4}
                  max={120}
                  step={1}
                  value={settings.radius}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, radius: Number(e.target.value) }))
                  }
                />
              </div>

              <div className="field">
                <label htmlFor="retouch-hardness">
                  {t("panels.retouch.hardnessLabel", {
                    percent: Math.round(settings.hardness * 100),
                  })}
                </label>
                <input
                  id="retouch-hardness"
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={Math.round(settings.hardness * 100)}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      hardness: Number(e.target.value) / 100,
                    }))
                  }
                />
              </div>

              <div className="field">
                <label htmlFor="retouch-opacity">
                  {t("panels.retouch.opacityLabel", {
                    percent: Math.round(settings.opacity * 100),
                  })}
                </label>
                <input
                  id="retouch-opacity"
                  type="range"
                  min={10}
                  max={100}
                  step={5}
                  value={Math.round(settings.opacity * 100)}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      opacity: Number(e.target.value) / 100,
                    }))
                  }
                />
              </div>

              {kind === "clone" && (
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={settings.aligned}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, aligned: e.target.checked }))
                    }
                  />
                  <span>{t("panels.retouch.alignedLabel")}</span>
                </label>
              )}
            </div>

            {anyRetouchLayer && (
              <div className="inspector-actions">
                <button
                  type="button"
                  className={`btn btn-sm${compare ? " btn-primary" : " btn-ghost"}`}
                  onClick={() => setCompare((value) => !value)}
                >
                  <Eye size={13} aria-hidden="true" />
                  {compare
                    ? t("panels.retouch.comparingOriginal")
                    : t("panels.retouch.compareOriginal")}
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={clearRetouchLayers}
                >
                  <Trash2 size={13} aria-hidden="true" />
                  {t("panels.retouch.clearRetouchBtn")}
                </button>
              </div>
            )}
          </>
        }
      />
    </>
  );
}

/** Tab Vá mụn (Spot Healing) nằm trong nhóm Chân dung. */
export default function RetouchPanel() {
  return <RetouchBrushPanel kind="heal" />;
}

/** Rail tool độc lập Clone Stamp (C). */
export function ClonePanel() {
  return <RetouchBrushPanel kind="clone" />;
}
