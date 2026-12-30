import { useEffect, useRef, useState } from "react";
import { Eraser, Loader2, Sparkles, X } from "lucide-react";
import {
  runGeminiGenFill,
  runMiganSelectionRemove,
  type GenFillResult,
} from "../lib/gen-fill";
import type { SelectionMask } from "../lib/selection";
import { getConfig, isUnlocked } from "../agent/key-store";
import { chooseImageModel, imageCost } from "../agent/providers/gemini";
import { useAgent } from "../agent/agent-context";
import { useI18n } from "../i18n/I18nProvider";

interface Props {
  open: boolean;
  onClose: () => void;
  getComposite: () => HTMLCanvasElement | null;
  mask: SelectionMask | null;
  onCommit: (result: GenFillResult) => void;
}

const SUGGESTION_KEYS = [
  "editor.genFillModal.suggestions.s1",
  "editor.genFillModal.suggestions.s2",
  "editor.genFillModal.suggestions.s3",
  "editor.genFillModal.suggestions.s4",
] as const;

export default function GenFillModal({
  open,
  onClose,
  getComposite,
  mask,
  onCommit,
}: Props) {
  const { t } = useI18n();
  const { setOpen: setAgentOpen } = useAgent();
  const [prompt, setPrompt] = useState("");
  const [feather, setFeather] = useState(4);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [variants, setVariants] = useState<GenFillResult[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      return;
    }
    setError(null);
    setStatus(null);
    setVariants([]);
    setActiveIdx(0);
    return () => {
      abortRef.current?.abort();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy, onClose]);

  if (!open || !mask) return null;

  const config = isUnlocked() ? getConfig() : null;
  const estModel = config ? chooseImageModel(config, prompt || "edit") : null;
  const estCost =
    config && estModel
      ? imageCost(estModel, estModel.includes("3.1") ? config.imageSize : "1K")
      : null;

  async function generateAi() {
    if (!mask || !prompt.trim() || busy) return;
    const cfg = isUnlocked() ? getConfig() : null;
    if (!cfg) {
      setError(t("editor.genFillModal.lockedError"));
      return;
    }
    const composite = getComposite();
    if (!composite) return;

    setBusy(true);
    setError(null);
    setStatus(t("editor.genFillModal.generatingStatus"));
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const res = await runGeminiGenFill(
        cfg,
        composite,
        mask,
        prompt.trim(),
        feather,
        ctrl.signal,
      );
      setVariants((prev) => {
        const next = [...prev, res].slice(-3);
        setActiveIdx(next.length - 1);
        return next;
      });
      setStatus(null);
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") {
        setError(err instanceof Error ? err.message : t("editor.genFillModal.fillFailed"));
      }
      setStatus(null);
    } finally {
      setBusy(false);
    }
  }

  async function removeFree() {
    if (!mask || busy) return;
    const composite = getComposite();
    if (!composite) return;
    setBusy(true);
    setError(null);
    try {
      const res = await runMiganSelectionRemove(composite, mask, feather, setStatus);
      setVariants((prev) => {
        const next = [...prev, res].slice(-3);
        setActiveIdx(next.length - 1);
        return next;
      });
      setStatus(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("editor.genFillModal.miganFailed"));
      setStatus(null);
    } finally {
      setBusy(false);
    }
  }

  const chosen = variants[activeIdx] ?? null;

  return (
    <div
      className="shortcut-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={t("editor.genFillModal.title")}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="shortcut-modal genfill-modal">
        <div className="shortcut-head">
          <strong style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <Sparkles size={15} aria-hidden="true" />
            {t("editor.genFillModal.title")}
          </strong>
          <button
            type="button"
            className="zoom-btn"
            onClick={() => {
              abortRef.current?.abort();
              onClose();
            }}
            aria-label={t("common.close")}
          >
            <X size={14} />
          </button>
        </div>

        <div className="genfill-body">
          <div className="hint">
            {t("editor.genFillModal.selectionPrefix")} <b>{mask.w}×{mask.h} px</b> ·{" "}
            {t("editor.genFillModal.selectionHint")}
          </div>

          <div className="field">
            <label htmlFor="genfill-prompt">{t("editor.genFillModal.promptLabel")}</label>
            <textarea
              id="genfill-prompt"
              className="input"
              rows={2}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={t("editor.genFillModal.promptPlaceholder")}
              disabled={busy}
              autoFocus
            />
            <div className="genfill-chips">
              {SUGGESTION_KEYS.map((key) => {
                const text = t(key);
                return (
                  <button
                    key={key}
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() => setPrompt(text)}
                    disabled={busy}
                  >
                    {text}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="field">
            <label htmlFor="genfill-feather">
              {t("editor.genFillModal.featherLabel", { feather })}
            </label>
            <input
              id="genfill-feather"
              type="range"
              min={0}
              max={24}
              step={1}
              value={feather}
              onChange={(e) => setFeather(Number(e.target.value))}
              disabled={busy}
            />
          </div>

          {!config && (
            <div className="agent-notice">
              {t("editor.genFillModal.noKeyPrefix")}{" "}
              <b>{t("editor.genFillModal.removeFreeLabel")}</b>
              {t("editor.genFillModal.noKeyOr")}{" "}
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                style={{ display: "inline-flex", padding: "1px 6px", marginLeft: 4 }}
                onClick={() => {
                  onClose();
                  setAgentOpen(true);
                }}
              >
                {t("editor.genFillModal.openAiSettings")}
              </button>
              .
            </div>
          )}

          {status && (
            <div className="agent-notice" style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Loader2 size={13} className="status-spin" aria-hidden="true" />
              <span>{status}</span>
            </div>
          )}

          {error && <div className="agent-notice error">{error}</div>}

          {variants.length > 0 && (
            <div className="genfill-variants">
              <div
                className="genfill-variant-tabs"
                role="tablist"
                aria-label={t("editor.genFillModal.variantsAria")}
              >
                {variants.map((v, i) => (
                  <button
                    key={`${v.label}-${i}`}
                    type="button"
                    role="tab"
                    aria-selected={i === activeIdx}
                    className={`btn btn-sm${i === activeIdx ? " btn-primary" : " btn-ghost"}`}
                    onClick={() => setActiveIdx(i)}
                  >
                    {t("editor.genFillModal.variantLabel", { index: i + 1 })}{" "}
                    {v.cost ? `(${v.cost})` : ""}
                  </button>
                ))}
              </div>
              {chosen && (
                <div className="genfill-preview-wrap">
                  <img
                    src={chosen.dataUrl}
                    alt={t("editor.genFillModal.previewAlt")}
                    className="genfill-preview-img"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        <div className="qr-actions">
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={() => void removeFree()}
            disabled={busy}
            title={t("editor.genFillModal.removeFreeTitle")}
          >
            <Eraser size={13} aria-hidden="true" />
            {t("editor.genFillModal.removeFreeLabel")}
          </button>

          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void generateAi()}
            disabled={busy || !prompt.trim() || !config}
            title={
              estCost
                ? t("editor.genFillModal.estCostTitle", { cost: estCost })
                : t("editor.genFillModal.needKeyTitle")
            }
          >
            <Sparkles size={13} aria-hidden="true" />
            {variants.length > 0
              ? t("editor.genFillModal.newVariant")
              : t("editor.genFillModal.fillWithAi")}
            {estCost ? ` (${estCost})` : ""}
          </button>

          {chosen && (
            <button
              type="button"
              className="btn btn-sm btn-primary"
              style={{ marginLeft: "auto" }}
              onClick={() => {
                onCommit(chosen);
                onClose();
              }}
            >
              {t("editor.genFillModal.insertAsLayer")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
