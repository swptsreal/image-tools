import { useEffect, useMemo, useRef, useState } from "react";
import { Eye, ScanFace } from "lucide-react";
import EditorShell from "../components/EditorShell";
import EditorCanvas from "../components/EditorCanvas";
import Filmstrip from "../components/Filmstrip";
import ToolGroupTabs from "../components/ToolGroupTabs";
import { loadBitmap, toBlob } from "../lib/canvas";
import {
  DEFAULT_PORTRAIT,
  detectPortraitFaces,
  renderPortraitRetouch,
  type DetectedFace,
  type PortraitOptions,
} from "../lib/portrait";
import { usePreview } from "../preview-context";
import { usePanelStatus } from "../status-context";
import {
  ClientToolbar,
  toFilmItems,
  useActiveImage,
  useFilePicker,
} from "./common";
import { useI18n } from "../i18n/I18nProvider";

export default function PortraitPanel() {
  const { t } = useI18n();
  const image = useActiveImage({ layerTarget: true });
  const { setPreviewFile } = usePreview();
  const [opts, setOpts] = useState<PortraitOptions>(DEFAULT_PORTRAIT);
  const [faces, setFaces] = useState<DetectedFace[]>([]);
  const [engine, setEngine] = useState<"landmarker" | "blazeface" | "none" | null>(null);
  const [redEyePick, setRedEyePick] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);

  const previewRef = useRef<string | null>(null);
  const tokenRef = useRef(0);
  const picker = useFilePicker(image.addFiles);

  usePanelStatus({
    busy,
    busyMessage: status ?? t("panels.portrait.busyDefault"),
    error,
    message: applied ? t("panels.portrait.appliedStatus") : null,
  });

  useEffect(() => {
    setOpts(DEFAULT_PORTRAIT);
    setFaces([]);
    setEngine(null);
    setRedEyePick(false);
    setApplied(false);
    setError(null);
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = null;
    setPreviewUrl(null);
    setPreviewBlob(null);
  }, [image.activeId]);

  useEffect(
    () => () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    },
    [],
  );

  // Tự phát hiện khuôn mặt khi mở ảnh (có fallback BlazeFace nếu offline).
  async function runDetect() {
    if (!image.active) return;
    setBusy(true);
    setError(null);
    try {
      const source = await image.targetFile();
      if (!source) return;
      const bitmap = await loadBitmap(source);
      const res = await detectPortraitFaces(bitmap, setStatus);
      bitmap.close();
      setFaces(res.faces);
      setEngine(res.engine);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("panels.portrait.detectError"));
    } finally {
      setBusy(false);
      setStatus(null);
    }
  }

  useEffect(() => {
    if (!image.active) return;
    let cancelled = false;
    void (async () => {
      try {
        const source = await image.targetFile();
        if (!source || cancelled) return;
        const bitmap = await loadBitmap(source);
        const res = await detectPortraitFaces(bitmap);
        bitmap.close();
        if (cancelled) return;
        setFaces(res.faces);
        setEngine(res.engine);
      } catch {
        /* không chặn dùng thủ công */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [image.active?.key, image.active?.file]);

  const isDefault =
    opts.skinSmooth === 0 &&
    opts.faceBright === 0 &&
    opts.eyeBright === 0 &&
    opts.teethWhiten === 0 &&
    !opts.redEyeAuto &&
    opts.redEyePoints.length === 0 &&
    opts.bgBlur === 0;

  // Live preview <= 1100px.
  useEffect(() => {
    if (!image.active || isDefault) {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
      previewRef.current = null;
      setPreviewUrl(null);
      setPreviewBlob(null);
      return;
    }

    const current = ++tokenRef.current;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const source = await image.targetFile();
          if (!source || tokenRef.current !== current) return;
          const bitmap = await loadBitmap(source);
          const out = renderPortraitRetouch(bitmap, faces, opts, 1100);
          bitmap.close();
          const blob = await toBlob(out, "image/png");
          if (tokenRef.current !== current) return;
          const display = await image.previewTarget(
            new File([blob], "portrait-preview.png", { type: "image/png" }),
          );
          if (previewRef.current) URL.revokeObjectURL(previewRef.current);
          const url = URL.createObjectURL(display);
          previewRef.current = url;
          setPreviewUrl(url);
          setPreviewBlob(display);
        } catch (err) {
          if (tokenRef.current === current) {
            setError(err instanceof Error ? err.message : t("panels.portrait.previewError"));
          }
        }
      })();
    }, 110);

    return () => window.clearTimeout(timer);
  }, [image.active, faces, opts, isDefault]);

  const previewFile = useMemo(
    () =>
      previewBlob
        ? new File(
            [previewBlob],
            `${image.active?.file.name.replace(/\.[^.]+$/, "") ?? "image"}-portrait.png`,
            { type: "image/png" },
          )
        : null,
    [previewBlob, image.active?.file.name],
  );

  useEffect(() => {
    setPreviewFile(previewFile);
    return () => setPreviewFile(null);
  }, [previewFile, setPreviewFile]);

  async function apply() {
    if (!image.active || isDefault) return;
    setBusy(true);
    setStatus(t("panels.portrait.busyFullRes"));
    setError(null);
    try {
      const source = await image.targetFile();
      if (!source) return;
      const bitmap = await loadBitmap(source);
      const out = renderPortraitRetouch(bitmap, faces, opts);
      bitmap.close();
      const jpeg = image.active.file.type === "image/jpeg";
      const blob = await toBlob(
        out,
        jpeg ? "image/jpeg" : "image/png",
        jpeg ? 0.93 : undefined,
      );
      const base = image.active.file.name.replace(/\.[^.]+$/, "");
      const file = new File([blob], `${base}-portrait.${jpeg ? "jpg" : "png"}`, {
        type: jpeg ? "image/jpeg" : "image/png",
        lastModified: Date.now(),
      });
      image.commitTarget(file, undefined, t("panels.portrait.historyLabel"));
      setApplied(true);
      setOpts(DEFAULT_PORTRAIT);
      setPreviewBlob(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("panels.portrait.applyError"));
    } finally {
      setBusy(false);
      setStatus(null);
    }
  }

  function onClickCanvas(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!redEyePick || !size) return;
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
    setOpts((prev) => ({
      ...prev,
      redEyePoints: [...prev.redEyePoints, { x, y, r: 0.035 }],
    }));
    setApplied(false);
  }

  return (
    <EditorShell
      toolbar={<ClientToolbar />}
      canvas={
        <EditorCanvas
          src={previewUrl ?? image.targetImage?.url ?? image.active?.url ?? null}
          maskSrc={image.targetImage ? undefined : image.backgroundMaskUrl}
          alt={image.active?.file.name ?? ""}
          onDropFiles={image.addFiles}
          onPick={picker.open}
          onImageSize={setSize}
          processing={busy}
          showDocumentOverlay={image.targetBackground && !previewUrl}
        >
          {redEyePick && size && (
            <canvas
              width={size.w}
              height={size.h}
              className="canvas-layer"
              style={{ pointerEvents: "auto", cursor: "crosshair" }}
              onPointerDown={onClickCanvas}
            />
          )}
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
          footer={
            applied ? (
              <div className="film-meta">
                <span className="delta good">{t("panels.portrait.appliedBadge")}</span>
              </div>
            ) : null
          }
        />
      }
      inspector={
        <>
          <ToolGroupTabs />

          <div className="inspector-body">
            <p className="inspector-desc">{t("panels.portrait.desc")}</p>
            <div className="notice" data-portrait-engine={engine ?? "pending"} data-faces={faces.length}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                <span>
                  {faces.length > 0
                    ? t("panels.portrait.detectedFaces", {
                        count: faces.length,
                        engine:
                          engine === "landmarker"
                            ? t("panels.portrait.engineLandmarker")
                            : t("panels.portrait.engineBlazeface"),
                      })
                    : engine
                      ? t("panels.portrait.noFacesFallback")
                      : t("panels.portrait.scanningFaces")}
                </span>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => void runDetect()}
                  disabled={busy || !image.active}
                  title={t("panels.portrait.rescanTitle")}
                >
                  <ScanFace size={13} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="field">
              <label htmlFor="p-skin">
                {t("panels.portrait.skinSmoothLabel", { value: opts.skinSmooth })}
              </label>
              <input
                id="p-skin"
                type="range"
                min={0}
                max={100}
                step={1}
                value={opts.skinSmooth}
                onChange={(e) => {
                  setOpts((p) => ({ ...p, skinSmooth: Number(e.target.value) }));
                  setApplied(false);
                }}
              />
            </div>

            <div className="field">
              <label htmlFor="p-bright">
                {t("panels.portrait.faceBrightLabel", {
                  value: opts.faceBright > 0 ? `+${opts.faceBright}` : opts.faceBright,
                })}
              </label>
              <input
                id="p-bright"
                type="range"
                min={-30}
                max={50}
                step={1}
                value={opts.faceBright}
                onChange={(e) => {
                  setOpts((p) => ({ ...p, faceBright: Number(e.target.value) }));
                  setApplied(false);
                }}
              />
            </div>

            <div className="field">
              <label htmlFor="p-eye">
                {t("panels.portrait.eyeBrightLabel", { value: opts.eyeBright })}
              </label>
              <input
                id="p-eye"
                type="range"
                min={0}
                max={100}
                step={1}
                value={opts.eyeBright}
                onChange={(e) => {
                  setOpts((p) => ({ ...p, eyeBright: Number(e.target.value) }));
                  setApplied(false);
                }}
              />
            </div>

            <div className="field">
              <label htmlFor="p-teeth">
                {t("panels.portrait.teethWhitenLabel", { value: opts.teethWhiten })}
              </label>
              <input
                id="p-teeth"
                type="range"
                min={0}
                max={100}
                step={1}
                value={opts.teethWhiten}
                onChange={(e) => {
                  setOpts((p) => ({ ...p, teethWhiten: Number(e.target.value) }));
                  setApplied(false);
                }}
              />
            </div>

            <div className="field">
              <label htmlFor="p-blur">
                {t("panels.portrait.bgBlurLabel", { px: opts.bgBlur })}
              </label>
              <input
                id="p-blur"
                type="range"
                min={0}
                max={24}
                step={1}
                value={opts.bgBlur}
                onChange={(e) => {
                  setOpts((p) => ({ ...p, bgBlur: Number(e.target.value) }));
                  setApplied(false);
                }}
              />
            </div>

            <div className="field">
              <label>{t("panels.portrait.redEyeLabel")}</label>
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={opts.redEyeAuto}
                  onChange={(e) => {
                    setOpts((p) => ({ ...p, redEyeAuto: e.target.checked }));
                    setApplied(false);
                  }}
                />
                <span>{t("panels.portrait.redEyeAuto")}</span>
              </label>
              <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                <button
                  type="button"
                  className={`btn btn-sm${redEyePick ? " btn-primary" : " btn-ghost"}`}
                  onClick={() => setRedEyePick((v) => !v)}
                  disabled={!image.active}
                >
                  <Eye size={13} aria-hidden="true" />
                  {redEyePick
                    ? t("panels.portrait.redEyePicking")
                    : t("panels.portrait.redEyePickBtn")}
                </button>
                {opts.redEyePoints.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() => setOpts((p) => ({ ...p, redEyePoints: [] }))}
                  >
                    {t("panels.portrait.clearPoints", { count: opts.redEyePoints.length })}
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="inspector-actions">
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={() => void apply()}
              disabled={busy || !image.active || isDefault}
            >
              {busy ? t("panels.common.processing") : t("panels.portrait.applyBtn")}
            </button>
            <button
              type="button"
              className="btn btn-block"
              onClick={() => {
                setOpts(DEFAULT_PORTRAIT);
                setRedEyePick(false);
                setApplied(false);
              }}
              disabled={busy}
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
