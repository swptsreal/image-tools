import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftRight, Link2, Unlink2 } from "lucide-react";
import EditorShell from "../components/EditorShell";
import EditorCanvas from "../components/EditorCanvas";
import Filmstrip from "../components/Filmstrip";
import ToolGroupTabs from "../components/ToolGroupTabs";
import DocumentOverlay from "../components/DocumentOverlay";
import NumberInput from "../components/NumberInput";
import { ctx2d, loadBitmap, makeCanvas, toBlob } from "../lib/canvas";
import { isBackground, transformLayers } from "../lib/layers";
import { backgroundFile, renderLayers } from "../lib/render-layers";
import { usePreview } from "../preview-context";
import { usePanelStatus, useStatus } from "../status-context";
import { ClientToolbar, toFilmItems, useActiveImage, useFilePicker } from "./common";
import { useI18n } from "../i18n/I18nProvider";

const PREVIEW_MAX = 1600;
const MIN_DIM = 1;
const MAX_DIM = 12000;

type AnchorX = "left" | "center" | "right";
type AnchorY = "top" | "center" | "bottom";
type AnchorKey =
  | "top-left"
  | "top-center"
  | "top-right"
  | "center-left"
  | "center-center"
  | "center-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right";

const ANCHORS: { key: AnchorKey; ax: AnchorX; ay: AnchorY; glyph: string }[] = [
  { key: "top-left", ax: "left", ay: "top", glyph: "↖" },
  { key: "top-center", ax: "center", ay: "top", glyph: "↑" },
  { key: "top-right", ax: "right", ay: "top", glyph: "↗" },
  { key: "center-left", ax: "left", ay: "center", glyph: "←" },
  { key: "center-center", ax: "center", ay: "center", glyph: "•" },
  { key: "center-right", ax: "right", ay: "center", glyph: "→" },
  { key: "bottom-left", ax: "left", ay: "bottom", glyph: "↙" },
  { key: "bottom-center", ax: "center", ay: "bottom", glyph: "↓" },
  { key: "bottom-right", ax: "right", ay: "bottom", glyph: "↘" },
];

type FillKind = "transparent" | "white" | "black" | "custom";

const PRESETS: { label: string; w: number; h: number }[] = [
  { label: "1080×1080", w: 1080, h: 1080 },
  { label: "1920×1080", w: 1920, h: 1080 },
  { label: "1080×1920", w: 1080, h: 1920 },
  { label: "1080×1350", w: 1080, h: 1350 },
  { label: "1200×630", w: 1200, h: 630 },
  { label: "A4 300dpi", w: 2480, h: 3508 },
];

function clampDim(value: number): number {
  if (!Number.isFinite(value)) return MIN_DIM;
  return Math.max(MIN_DIM, Math.min(MAX_DIM, Math.round(value)));
}

function anchorOffset(
  origW: number,
  origH: number,
  targetW: number,
  targetH: number,
  anchorKey: AnchorKey,
): { dx: number; dy: number } {
  const entry = ANCHORS.find((item) => item.key === anchorKey) ?? ANCHORS[4]!;
  const dx =
    entry.ax === "left"
      ? 0
      : entry.ax === "right"
        ? targetW - origW
        : Math.round((targetW - origW) / 2);
  const dy =
    entry.ay === "top"
      ? 0
      : entry.ay === "bottom"
        ? targetH - origH
        : Math.round((targetH - origH) / 2);
  return { dx, dy };
}

function resolveFillColor(kind: FillKind, custom: string): string | null {
  if (kind === "transparent") return null;
  if (kind === "white") return "#FFFFFF";
  if (kind === "black") return "#000000";
  return custom;
}

export default function CanvasSizePanel() {
  const { t } = useI18n();
  const image = useActiveImage();
  const { setPreviewFile } = usePreview();
  const { notify } = useStatus();

  const [orig, setOrig] = useState<{ w: number; h: number } | null>(null);
  const [width, setWidth] = useState<number>(1080);
  const [height, setHeight] = useState<number>(1080);
  const [lockRatio, setLockRatio] = useState(false);
  const [anchor, setAnchor] = useState<AnchorKey>("center-center");
  const [fillKind, setFillKind] = useState<FillKind>("transparent");
  const [customColor, setCustomColor] = useState("#FFFFFF");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);

  const urlRef = useRef<string | null>(null);
  const tokenRef = useRef(0);

  const picker = useFilePicker((list) => {
    setError(null);
    image.addFiles(list);
  });

  function clearPreview() {
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
    setPreviewUrl(null);
    setPreviewBlob(null);
  }

  // Đọc kích thước tự nhiên khi đổi ảnh / sau khi áp dụng.
  const activeUrl = image.active?.url ?? null;
  useEffect(() => {
    clearPreview();
    setError(null);
    if (!image.active) {
      setOrig(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const bg = image.active!.layers.find(isBackground);
        const bmp = await loadBitmap(bg?.file ?? image.active!.file);
        const w = bmp.width;
        const h = bmp.height;
        bmp.close();
        if (cancelled) return;
        setOrig({ w, h });
        setWidth(w);
        setHeight(h);
      } catch {
        if (!cancelled) setOrig(null);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [image.activeId, activeUrl]);

  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    [],
  );

  const targetW = clampDim(width);
  const targetH = clampDim(height);
  const changed = Boolean(orig && (targetW !== orig.w || targetH !== orig.h));
  const willCrop = Boolean(orig && (targetW < orig.w || targetH < orig.h));

  // Render preview trực tiếp (gồm cả nền mới + các layer đã dịch theo điểm neo).
  useEffect(() => {
    if (!image.active || !orig || !changed) {
      clearPreview();
      return;
    }

    const activeDoc = image.active;
    const current = ++tokenRef.current;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const { dx, dy } = anchorOffset(orig.w, orig.h, targetW, targetH, anchor);
          const scale = Math.min(1, PREVIEW_MAX / Math.max(targetW, targetH));
          const pw = Math.max(1, Math.round(targetW * scale));
          const ph = Math.max(1, Math.round(targetH * scale));
          const canvas = makeCanvas(pw, ph);
          const ctx = ctx2d(canvas);

          const fill = resolveFillColor(fillKind, customColor);
          if (fill) {
            ctx.fillStyle = fill;
            ctx.fillRect(0, 0, pw, ph);
          }

          const bgLayer = activeDoc.layers.find(isBackground);
          if (bgLayer && !bgLayer.removed && !bgLayer.hidden) {
            const bgSrc = await backgroundFile(activeDoc);
            const bmp = await loadBitmap(bgSrc);
            ctx.drawImage(
              bmp,
              Math.round(dx * scale),
              Math.round(dy * scale),
              Math.round(orig.w * scale),
              Math.round(orig.h * scale),
            );
            bmp.close();
          }

          const shifted = transformLayers(activeDoc.layers, {
            dx,
            dy,
            width: targetW,
            height: targetH,
          }).filter((layer) => !isBackground(layer));

          if (shifted.length > 0) {
            await renderLayers(ctx, shifted, activeDoc.groups, scale, false);
          }

          const blob = await toBlob(canvas, "image/png");
          if (tokenRef.current !== current) return;
          if (urlRef.current) URL.revokeObjectURL(urlRef.current);
          const url = URL.createObjectURL(blob);
          urlRef.current = url;
          setPreviewUrl(url);
          setPreviewBlob(blob);
          setError(null);
        } catch (err) {
          if (tokenRef.current === current) {
            setError(err instanceof Error ? err.message : t("panels.common.previewError"));
          }
        }
      })();
    }, 120);

    return () => window.clearTimeout(timer);
  }, [image.active, orig, changed, targetW, targetH, anchor, fillKind, customColor]);

  const previewFile = useMemo(
    () =>
      previewBlob
        ? new File(
            [previewBlob],
            `${image.active?.file.name.replace(/\.[^.]+$/, "") ?? "image"}-canvas-preview.png`,
            { type: "image/png" },
          )
        : null,
    [previewBlob, image.active?.file.name],
  );

  useEffect(() => {
    setPreviewFile(previewFile);
    return () => setPreviewFile(null);
  }, [previewFile, setPreviewFile]);

  function handleWidthChange(next: number) {
    const clamped = clampDim(next);
    setWidth(clamped);
    if (lockRatio && orig && orig.w > 0) {
      setHeight(clampDim((clamped * orig.h) / orig.w));
    }
  }

  function handleHeightChange(next: number) {
    const clamped = clampDim(next);
    setHeight(clamped);
    if (lockRatio && orig && orig.h > 0) {
      setWidth(clampDim((clamped * orig.w) / orig.h));
    }
  }

  function swapDimensions() {
    setWidth(targetH);
    setHeight(targetW);
  }

  function resetAll() {
    if (orig) {
      setWidth(orig.w);
      setHeight(orig.h);
    }
    setAnchor("center-center");
    setFillKind("transparent");
    setError(null);
    clearPreview();
  }

  async function apply() {
    if (!image.active || !orig || !changed || busy) return;
    setBusy(true);
    setError(null);
    try {
      const activeDoc = image.active;
      const { dx, dy } = anchorOffset(orig.w, orig.h, targetW, targetH, anchor);
      const canvas = makeCanvas(targetW, targetH);
      const ctx = ctx2d(canvas);

      const fill = resolveFillColor(fillKind, customColor);
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fillRect(0, 0, targetW, targetH);
      }

      const bgLayer = activeDoc.layers.find(isBackground);
      if (bgLayer && !bgLayer.removed) {
        const bgSrc = await backgroundFile(activeDoc);
        const bmp = await loadBitmap(bgSrc);
        ctx.drawImage(bmp, dx, dy, orig.w, orig.h);
        bmp.close();
      }

      const blob = await toBlob(canvas, "image/png");
      const base = activeDoc.file.name.replace(/\.[^.]+$/, "");
      const file = new File([blob], `${base}-${targetW}x${targetH}.png`, {
        type: "image/png",
        lastModified: Date.now(),
      });

      image.replacePending(activeDoc.key, file, false, t("panels.canvasSize.historyLabel"), {
        dx,
        dy,
        width: targetW,
        height: targetH,
      });
      clearPreview();
      notify(t("panels.canvasSize.appliedToast", { w: targetW, h: targetH }), "success");
    } catch (err) {
      setError(err instanceof Error ? err.message : t("panels.canvasSize.applyError"));
    } finally {
      setBusy(false);
    }
  }

  usePanelStatus({
    busy,
    busyMessage: t("panels.canvasSize.busyMessage"),
    error,
    warning: willCrop && changed ? t("panels.canvasSize.cropWarning") : null,
  });

  const deltaW = orig ? targetW - orig.w : 0;
  const deltaH = orig ? targetH - orig.h : 0;

  return (
    <EditorShell
      toolbar={<ClientToolbar />}
      canvas={
        <EditorCanvas
          src={previewUrl ?? image.active?.url ?? null}
          maskSrc={previewUrl ? undefined : image.backgroundMaskUrl}
          alt={image.active?.file.name ?? ""}
          onDropFiles={(files) => {
            setError(null);
            image.addFiles(files);
          }}
          onPick={picker.open}
        >
          {!previewUrl && <DocumentOverlay />}
        </EditorCanvas>
      }
      filmstrip={
        <Filmstrip
          items={toFilmItems(image.pending)}
          activeId={image.activeId}
          onSelect={(key) => image.setActiveId(key)}
          onRemove={image.removePending}
          onAdd={picker.open}
          left={
            image.pending.length > 0
              ? t("panels.common.imagesCount", { count: image.pending.length })
              : t("panels.common.noImages")
          }
        />
      }
      inspector={
        <>
          <ToolGroupTabs />

          <div className="inspector-body">
            <p className="inspector-desc">{t("panels.canvasSize.desc")}</p>

            {orig && (
              <div className="canvas-size-meta">
                <span>
                  {t("panels.canvasSize.currentSize")} <strong>{orig.w}×{orig.h}</strong> px
                </span>
                {changed && (
                  <span className={willCrop ? "canvas-size-delta warn" : "canvas-size-delta"}>
                    {deltaW >= 0 ? `+${deltaW}` : deltaW} / {deltaH >= 0 ? `+${deltaH}` : deltaH} px
                  </span>
                )}
              </div>
            )}

            <div className="field">
              <div className="field-head">
                <label>{t("panels.canvasSize.newSizeLabel")}</label>
                <span style={{ display: "flex", gap: 4 }}>
                  <button
                    type="button"
                    className={`prop-icon-btn${lockRatio ? " active" : ""}`}
                    onClick={() => setLockRatio((value) => !value)}
                    aria-pressed={lockRatio}
                    title={
                      lockRatio
                        ? t("panels.canvasSize.ratioLockedTitle")
                        : t("panels.canvasSize.ratioLockTitle")
                    }
                    aria-label={t("panels.canvasSize.ratioLockAria")}
                  >
                    {lockRatio ? <Link2 size={13} /> : <Unlink2 size={13} />}
                  </button>
                  <button
                    type="button"
                    className="prop-icon-btn"
                    onClick={swapDimensions}
                    disabled={!orig}
                    title={t("panels.canvasSize.swapTitle")}
                    aria-label={t("panels.canvasSize.swapAria")}
                  >
                    <ArrowLeftRight size={13} />
                  </button>
                </span>
              </div>
              <div className="canvas-size-dims">
                <label className="canvas-size-input">
                  <span>{t("panels.canvasSize.widthShort")}</span>
                  <NumberInput
                    className="input"
                    min={MIN_DIM}
                    max={MAX_DIM}
                    value={width}
                    disabled={!orig}
                    aria-label={t("panels.canvasSize.widthAria")}
                    onChange={handleWidthChange}
                  />
                </label>
                <label className="canvas-size-input">
                  <span>{t("panels.canvasSize.heightShort")}</span>
                  <NumberInput
                    className="input"
                    min={MIN_DIM}
                    max={MAX_DIM}
                    value={height}
                    disabled={!orig}
                    aria-label={t("panels.canvasSize.heightAria")}
                    onChange={handleHeightChange}
                  />
                </label>
              </div>
            </div>

            <div className="field">
              <label>{t("panels.canvasSize.quickSizes")}</label>
              <div className="canvas-size-presets">
                {PRESETS.map((preset) => {
                  const active = targetW === preset.w && targetH === preset.h;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      className={`btn btn-sm${active ? " btn-primary" : " btn-ghost"}`}
                      disabled={!orig}
                      onClick={() => {
                        setWidth(preset.w);
                        setHeight(preset.h);
                      }}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="field">
              <label>{t("panels.canvasSize.anchorLabel")}</label>
              <div className="anchor-grid" role="radiogroup" aria-label={t("panels.canvasSize.anchorAria")}>
                {ANCHORS.map((item) => {
                  const selected = anchor === item.key;
                  const anchorLabel = t(`panels.canvasSize.anchors.${item.key}`);
                  return (
                    <button
                      key={item.key}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={anchorLabel}
                      title={anchorLabel}
                      className={`anchor-cell${selected ? " active" : ""}`}
                      onClick={() => setAnchor(item.key)}
                    >
                      {item.glyph}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="field">
              <label>{t("panels.canvasSize.extensionFill")}</label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {(
                  [
                    { value: "transparent", label: t("panels.canvasSize.fillTransparent") },
                    { value: "white", label: t("panels.canvasSize.fillWhite") },
                    { value: "black", label: t("panels.canvasSize.fillBlack") },
                    { value: "custom", label: t("panels.canvasSize.fillCustom") },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className={`btn btn-sm${fillKind === opt.value ? " btn-primary" : " btn-ghost"}`}
                    onClick={() => setFillKind(opt.value)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {fillKind === "custom" && (
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6 }}>
                  <input
                    type="color"
                    value={customColor}
                    onChange={(e) => setCustomColor(e.target.value)}
                    aria-label={t("panels.canvasSize.customColorAria")}
                    style={{
                      width: 38,
                      height: 30,
                      padding: 2,
                      background: "var(--surface-2)",
                      border: "1px solid var(--border)",
                      borderRadius: 6,
                    }}
                  />
                  <input
                    type="text"
                    className="input"
                    value={customColor}
                    onChange={(e) => setCustomColor(e.target.value)}
                    aria-label={t("panels.canvasSize.customColorHexAria")}
                  />
                </div>
              )}
            </div>
          </div>

          <div className="inspector-actions">
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={() => void apply()}
              disabled={busy || !image.active || !orig || !changed}
            >
              {busy ? t("panels.common.applying") : t("panels.common.apply")}
            </button>
            <button
              type="button"
              className="btn btn-block"
              onClick={resetAll}
              disabled={busy || !orig || !changed}
            >
              {t("panels.common.reset")}
            </button>
            {picker.input}
          </div>
        </>
      }
    />
  );
}
