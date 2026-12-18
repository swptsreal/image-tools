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

interface Props {
  onPreviewUrl: (url: string | null) => void;
  onRunRemoveBg: () => void;
  removingBg: boolean;
}

const MODES: { id: BgReplaceMode; label: string }[] = [
  { id: "bokeh", label: "Mờ nền" },
  { id: "studio", label: "Studio" },
  { id: "solid", label: "Màu" },
  { id: "gradient", label: "Gradient" },
  { id: "image", label: "Ảnh nền" },
  { id: "ai", label: "AI (BYOK)" },
];

export default function ReplaceBgPanel({
  onPreviewUrl,
  onRunRemoveBg,
  removingBg,
}: Props) {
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
    busyMessage: removingBg ? "Đang tách nền…" : "Đang thay nền…",
    error,
    message: done ? "Đã thay nền và áp dụng vào ảnh hiện tại." : null,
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
            setError(err instanceof Error ? err.message : "Không tạo được preview nền.");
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
      setError("Chưa mở khoá Gemini API key BYOK. Mở Trợ lý AI để thiết lập.");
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
        setError(err instanceof Error ? err.message : "Không tạo được nền AI.");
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

      replacePending(active.key, outFile, false, "Thay nền");
      setDone(true);
      setAiUrl(null);
      onPreviewUrl(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không áp dụng được thay nền.");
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
          <span>
            Ảnh chưa có mask tách nền. Hãy tách nền trước để thay nền mới không bị viền cứng.
          </span>
          <div style={{ display: "flex", width: "100%", justifyContent: "flex-end" }}>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={onRunRemoveBg}
              disabled={removingBg || !active}
            >
              {removingBg ? "Đang tách nền…" : "Tách nền trước"}
            </button>
          </div>
        </div>
      )}

      <div className="field">
        <label>Kiểu nền mới</label>
        <div className="bg-mode-grid">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              className={`btn btn-sm${opts.mode === m.id ? " btn-primary" : " btn-ghost"}`}
              onClick={() => {
                setOpts((prev) => ({ ...prev, mode: m.id }));
                setDone(false);
              }}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {opts.mode === "solid" && (
        <div className="field">
          <label htmlFor="rbg-color">Màu nền</label>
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
                aria-label={`Chọn màu ${hex}`}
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
              <label htmlFor="rbg-g1">Màu 1</label>
              <input
                id="rbg-g1"
                type="color"
                className="qr-color"
                value={opts.color}
                onChange={(e) => setOpts((p) => ({ ...p, color: e.target.value }))}
              />
            </div>
            <div className="field">
              <label htmlFor="rbg-g2">Màu 2</label>
              <input
                id="rbg-g2"
                type="color"
                className="qr-color"
                value={opts.color2}
                onChange={(e) => setOpts((p) => ({ ...p, color2: e.target.value }))}
              />
            </div>
            <div className="field" style={{ flex: 1 }}>
              <label htmlFor="rbg-angle">Góc — {opts.gradientAngle}°</label>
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
          <label htmlFor="rbg-blur">Độ mờ hậu cảnh (Bokeh) — {opts.blurPx}px</label>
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
          <label>Nền studio (0đ)</label>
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
          <label>Chọn ảnh nền</label>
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
            Tải ảnh nền từ máy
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
          <label htmlFor="rbg-ai-prompt">Mô tả bối cảnh mới (Gemini BYOK)</label>
          <textarea
            id="rbg-ai-prompt"
            className="input"
            rows={2}
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            placeholder="Ví dụ: đặt trên bàn gỗ quán cà phê nắng sáng, hậu cảnh bokeh nhẹ"
            disabled={busy}
          />
          {!aiReady ? (
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => setAgentOpen(true)}
            >
              Mở cài đặt Gemini API key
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
              {aiUrl ? "Tạo nền AI khác" : "Tạo nền bằng AI"}
            </button>
          )}
        </div>
      )}

      {opts.mode !== "ai" && (
        <>
          <div className="field">
            <label htmlFor="rbg-feather">Mềm viền chủ thể — {opts.featherPx}px</label>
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
            <label htmlFor="rbg-choke">Khử viền thừa (Defringe) — {opts.chokePx}px</label>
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
              Bóng đổ chủ thể — {Math.round(opts.shadowOpacity * 100)}%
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
        {busy ? "Đang áp dụng…" : "Áp dụng thay nền"}
      </button>
    </div>
  );
}
