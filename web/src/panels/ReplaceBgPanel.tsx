import { useEffect, useRef, useState } from "react";
import { ImagePlus, Loader2, Sparkles } from "lucide-react";
import { useFiles } from "../files";
import { isBackground } from "../lib/layers";
import { loadBitmap, toBlob } from "../lib/canvas";
import { loadImage } from "../lib/image-cache";
import {
  DEFAULT_BG_REPLACE,
  STUDIO_PRESETS,
  generateAiBackground,
  renderReplacedBackground,
  type BgReplaceMode,
  type BgReplaceOptions,
} from "../lib/bg-replace";
import { getConfig, isUnlocked } from "../agent/key-store";
import { useAgent } from "../agent/agent-context";
import { usePanelStatus } from "../status-context";
import { useI18n } from "../i18n/I18nProvider";

interface Props {
  onPreviewUrl: (url: string | null) => void;
  onRunRemoveBg: () => void;
  removingBg: boolean;
}

const MODE_IDS: BgReplaceMode[] = ["bokeh", "studio", "solid", "gradient", "image", "ai"];

export default function ReplaceBgPanel({
  onPreviewUrl,
  onRunRemoveBg,
  removingBg,
}: Props) {
  const { t } = useI18n();
  const { active, pending, replacePending } = useFiles();
  const { setOpen: setAgentOpen } = useAgent();
  const [opts, setOpts] = useState<BgReplaceOptions>(DEFAULT_BG_REPLACE);
  const [bgImgUrl, setBgImgUrl] = useState<string | null>(null);
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiUrl, setAiUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const previewRef = useRef<string | null>(null);
  const uploadRef = useRef<HTMLInputElement>(null);
  const tokenRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const bgLayer = active?.layers.find(isBackground);
  const maskUrl = bgLayer?.maskUrl;
  const hasMask = Boolean(maskUrl);

  usePanelStatus({
    busy: busy || removingBg,
    busyMessage: removingBg
      ? t("panels.replaceBg.busyRemoving")
      : t("panels.replaceBg.busyReplacing"),
    error,
    message: done ? t("panels.replaceBg.doneStatus") : null,
  });

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
      previewRef.current = null;
      onPreviewUrl(null);
    };
  }, [onPreviewUrl]);

  useEffect(() => {
    setDone(false);
    setError(null);
    setAiUrl(null);
  }, [active?.key]);

  // Live preview khi ảnh đã có mask tách nền (hoặc đã có ảnh AI).
  useEffect(() => {
    if (!active || (!hasMask && opts.mode !== "ai")) {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
      previewRef.current = null;
      onPreviewUrl(null);
      return;
    }

    if (opts.mode === "ai") {
      onPreviewUrl(aiUrl);
      return;
    }

    const current = ++tokenRef.current;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const [srcImg, maskImg, customBg] = await Promise.all([
            loadImage(active.url),
            maskUrl ? loadImage(maskUrl) : Promise.resolve(null),
            opts.mode === "image" && bgImgUrl
              ? loadImage(bgImgUrl).catch(() => null)
              : Promise.resolve(null),
          ]);
          if (tokenRef.current !== current) return;
          const canvas = renderReplacedBackground(
            srcImg,
            maskImg,
            { ...opts, bgImage: customBg },
            1100,
          );
          const blob = await toBlob(canvas, "image/png");
          if (tokenRef.current !== current) return;
          if (previewRef.current) URL.revokeObjectURL(previewRef.current);
          const url = URL.createObjectURL(blob);
          previewRef.current = url;
          onPreviewUrl(url);
        } catch (err) {
          if (tokenRef.current === current) {
            setError(err instanceof Error ? err.message : t("panels.replaceBg.previewError"));
          }
        }
      })();
    }, 90);

    return () => window.clearTimeout(timer);
  }, [active, hasMask, maskUrl, opts, bgImgUrl, aiUrl, onPreviewUrl]);

  async function runAiBg() {
    if (!active || !aiPrompt.trim() || busy) return;
    const cfg = isUnlocked() ? getConfig() : null;
    if (!cfg) {
      setError(t("panels.replaceBg.aiKeyMissing"));
      return;
    }
    setBusy(true);
    setError(null);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const [srcImg, maskImg] = await Promise.all([
        loadImage(active.url),
        maskUrl ? loadImage(maskUrl) : Promise.resolve(null),
      ]);
      const res = await generateAiBackground(
        cfg,
        srcImg,
        maskImg,
        aiPrompt.trim(),
        ctrl.signal,
      );
      setAiUrl(res.dataUrl);
      onPreviewUrl(res.dataUrl);
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") {
        setError(err instanceof Error ? err.message : t("panels.replaceBg.aiGenerateError"));
      }
    } finally {
      setBusy(false);
    }
  }

  async function applyReplace() {
    if (!active || busy) return;
    setBusy(true);
    setError(null);
    try {
      let outFile: File;
      const base = active.file.name.replace(/\.[^.]+$/, "");

      if (opts.mode === "ai") {
        if (!aiUrl) return;
        const blob = await (await fetch(aiUrl)).blob();
        outFile = new File([blob], `${base}-bg-ai.png`, {
          type: blob.type || "image/png",
          lastModified: Date.now(),
        });
      } else {
        const bitmap = await loadBitmap(active.file);
        const [maskImg, customBg] = await Promise.all([
          maskUrl ? loadImage(maskUrl) : Promise.resolve(null),
          opts.mode === "image" && bgImgUrl
            ? loadImage(bgImgUrl).catch(() => null)
            : Promise.resolve(null),
        ]);
        const canvas = renderReplacedBackground(bitmap, maskImg, {
          ...opts,
          bgImage: customBg,
        });
        bitmap.close();
        const blob = await toBlob(canvas, "image/png");
        outFile = new File([blob], `${base}-bg.png`, {
          type: "image/png",
          lastModified: Date.now(),
        });
      }

      replacePending(active.key, outFile, false, t("panels.replaceBg.historyLabel"));
      setDone(true);
      setAiUrl(null);
      onPreviewUrl(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("panels.replaceBg.applyError"));
    } finally {
      setBusy(false);
    }
  }

  const otherImages = pending.filter((item) => item.key !== active?.key);
  const aiReady = isUnlocked() && Boolean(getConfig());

  return (
    <div className="replace-bg-panel">
      {!hasMask && (
        <div className="notice warn" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <span>{t("panels.replaceBg.noMaskWarn")}</span>
          <div style={{ display: "flex", width: "100%", justifyContent: "flex-end" }}>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={onRunRemoveBg}
              disabled={removingBg || !active}
            >
              {removingBg
                ? t("panels.replaceBg.busyRemoving")
                : t("panels.replaceBg.removeBgFirstBtn")}
            </button>
          </div>
        </div>
      )}

      <div className="field">
        <label>{t("panels.replaceBg.modeLabel")}</label>
        <div className="bg-mode-grid">
          {MODE_IDS.map((id) => (
            <button
              key={id}
              type="button"
              className={`btn btn-sm${opts.mode === id ? " btn-primary" : " btn-ghost"}`}
              onClick={() => {
                setOpts((prev) => ({ ...prev, mode: id }));
                setDone(false);
              }}
            >
              {t(`panels.replaceBg.modes.${id}`)}
            </button>
          ))}
        </div>
      </div>

      {opts.mode === "solid" && (
        <div className="field">
          <label htmlFor="rbg-color">{t("panels.common.backgroundColor")}</label>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <input
              id="rbg-color"
              type="color"
              className="qr-color"
              value={opts.color}
              onChange={(e) => setOpts((p) => ({ ...p, color: e.target.value }))}
            />
            {["#ffffff", "#f1f5f9", "#0f172a", "#fef3c7", "#dbeafe"].map((hex) => (
              <button
                key={hex}
                type="button"
                className="palette-swatch"
                style={{ background: hex }}
                aria-label={t("panels.replaceBg.pickColorAria", { hex })}
                onClick={() => setOpts((p) => ({ ...p, color: hex }))}
              />
            ))}
          </div>
        </div>
      )}

      {opts.mode === "gradient" && (
        <>
          <div className="qr-row">
            <div className="field">
              <label htmlFor="rbg-g1">{t("panels.replaceBg.color1")}</label>
              <input
                id="rbg-g1"
                type="color"
                className="qr-color"
                value={opts.color}
                onChange={(e) => setOpts((p) => ({ ...p, color: e.target.value }))}
              />
            </div>
            <div className="field">
              <label htmlFor="rbg-g2">{t("panels.replaceBg.color2")}</label>
              <input
                id="rbg-g2"
                type="color"
                className="qr-color"
                value={opts.color2}
                onChange={(e) => setOpts((p) => ({ ...p, color2: e.target.value }))}
              />
            </div>
            <div className="field" style={{ flex: 1 }}>
              <label htmlFor="rbg-angle">
                {t("panels.replaceBg.angleLabel", { angle: opts.gradientAngle })}
              </label>
              <input
                id="rbg-angle"
                type="range"
                min={0}
                max={360}
                step={5}
                value={opts.gradientAngle}
                onChange={(e) =>
                  setOpts((p) => ({ ...p, gradientAngle: Number(e.target.value) }))
                }
              />
            </div>
          </div>
        </>
      )}

      {opts.mode === "bokeh" && (
        <div className="field">
          <label htmlFor="rbg-blur">
            {t("panels.replaceBg.bokehLabel", { px: opts.blurPx })}
          </label>
          <input
            id="rbg-blur"
            type="range"
            min={2}
            max={40}
            step={1}
            value={opts.blurPx}
            onChange={(e) => setOpts((p) => ({ ...p, blurPx: Number(e.target.value) }))}
          />
        </div>
      )}

      {opts.mode === "studio" && (
        <div className="field">
          <label>{t("panels.replaceBg.studioLabel")}</label>
          <div className="studio-grid">
            {STUDIO_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`studio-card${opts.studioId === preset.id ? " active" : ""}`}
                onClick={() => setOpts((p) => ({ ...p, studioId: preset.id }))}
              >
                <span className="studio-thumb" style={{ background: preset.preview }} />
                <span>{preset.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {opts.mode === "image" && (
        <div className="field">
          <label>{t("panels.replaceBg.pickBgImageLabel")}</label>
          <input
            ref={uploadRef}
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const reader = new FileReader();
              reader.onload = () => setBgImgUrl(String(reader.result ?? ""));
              reader.readAsDataURL(file);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            className="btn btn-sm btn-block"
            onClick={() => uploadRef.current?.click()}
          >
            <ImagePlus size={13} aria-hidden="true" />
            {t("panels.replaceBg.uploadBgBtn")}
          </button>
          {otherImages.length > 0 && (
            <div className="bg-tray-list">
              {otherImages.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={`bg-tray-thumb${bgImgUrl === item.url ? " active" : ""}`}
                  onClick={() => setBgImgUrl(item.url)}
                  title={item.file.name}
                >
                  <img src={item.url} alt={item.file.name} />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {opts.mode === "ai" && (
        <div className="field">
          <label htmlFor="rbg-ai-prompt">{t("panels.replaceBg.aiPromptLabel")}</label>
          <textarea
            id="rbg-ai-prompt"
            className="input"
            rows={2}
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            placeholder={t("panels.replaceBg.aiPromptPlaceholder")}
            disabled={busy}
          />
          {!aiReady ? (
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => setAgentOpen(true)}
            >
              {t("panels.replaceBg.openApiKeyBtn")}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void runAiBg()}
              disabled={busy || !aiPrompt.trim() || !active}
            >
              {busy ? (
                <Loader2 size={13} className="status-spin" aria-hidden="true" />
              ) : (
                <Sparkles size={13} aria-hidden="true" />
              )}
              {aiUrl
                ? t("panels.replaceBg.aiGenerateAgain")
                : t("panels.replaceBg.aiGenerateBtn")}
            </button>
          )}
        </div>
      )}

      {opts.mode !== "ai" && (
        <>
          <div className="field">
            <label htmlFor="rbg-feather">
              {t("panels.replaceBg.featherLabel", { px: opts.featherPx })}
            </label>
            <input
              id="rbg-feather"
              type="range"
              min={0}
              max={8}
              step={0.5}
              value={opts.featherPx}
              onChange={(e) =>
                setOpts((p) => ({ ...p, featherPx: Number(e.target.value) }))
              }
            />
          </div>

          <div className="field">
            <label htmlFor="rbg-choke">
              {t("panels.replaceBg.defringeLabel", { px: opts.chokePx })}
            </label>
            <input
              id="rbg-choke"
              type="range"
              min={0}
              max={5}
              step={1}
              value={opts.chokePx}
              onChange={(e) =>
                setOpts((p) => ({ ...p, chokePx: Number(e.target.value) }))
              }
            />
          </div>

          <div className="field">
            <label htmlFor="rbg-shadow">
              {t("panels.replaceBg.shadowLabel", {
                percent: Math.round(opts.shadowOpacity * 100),
              })}
            </label>
            <input
              id="rbg-shadow"
              type="range"
              min={0}
              max={80}
              step={5}
              value={Math.round(opts.shadowOpacity * 100)}
              onChange={(e) =>
                setOpts((p) => ({
                  ...p,
                  shadowOpacity: Number(e.target.value) / 100,
                }))
              }
            />
          </div>
        </>
      )}

      {error && <div className="agent-notice error">{error}</div>}

      <button
        type="button"
        className="btn btn-primary btn-block"
        onClick={() => void applyReplace()}
        disabled={
          busy ||
          !active ||
          (opts.mode === "ai" ? !aiUrl : !hasMask || (opts.mode === "image" && !bgImgUrl))
        }
        style={{ marginTop: 8 }}
      >
        {busy ? t("panels.common.applying") : t("panels.replaceBg.applyBtn")}
      </button>
    </div>
  );
}
