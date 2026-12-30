import { useState } from "react";
import EditorShell from "../components/EditorShell";
import EditorCanvas from "../components/EditorCanvas";
import Filmstrip from "../components/Filmstrip";
import ToolGroupTabs from "../components/ToolGroupTabs";
import { ClientToolbar, toFilmItems, useActiveImage, useFilePicker } from "./common";
import { usePanelStatus } from "../status-context";
import { reportError } from "../api";
import { useI18n } from "../i18n/I18nProvider";

export default function OcrPanel() {
  const { t, locale, formatNumber } = useI18n();
  const image = useActiveImage();
  const [lang, setLang] = useState(() => (locale === "vi" ? "vie" : "eng"));
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const picker = useFilePicker(image.addFiles);
  usePanelStatus({
    busy,
    busyMessage: t("panels.ocr.busyMessage"),
    progress,
    error,
    warning: done && text === "" ? t("panels.ocr.noTextWarning") : null,
    message:
      done && text
        ? t("panels.ocr.doneStatus", { count: formatNumber(text.length) })
        : null,
  });

  async function run() {
    if (!image.active) return;
    setBusy(true);
    setError(null);
    setText("");
    setDone(false);
    setProgress(t("panels.ocr.loadingLang"));

    try {
      const { createWorker } = await import("tesseract.js");
      const worker = await createWorker(lang, 1, {
        logger: (message: { status: string; progress: number }) => {
          if (message.status === "recognizing text") {
            setProgress(
              t("panels.ocr.recognizingProgress", {
                percent: Math.round(message.progress * 100),
              }),
            );
          } else if (message.status.includes("loading")) {
            setProgress(t("panels.ocr.loadingLang"));
          }
        },
      });
      const { data } = await worker.recognize(image.active.file);
      await worker.terminate();
      setText(data.text.trim());
      setDone(true);
      setProgress(null);
    } catch (err) {
      reportError("ocr", err);
      setError(err instanceof Error ? err.message : t("panels.ocr.readError"));
      setProgress(null);
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setError(t("panels.ocr.copyError"));
    }
  }

  return (
    <EditorShell
      toolbar={<ClientToolbar />}
      canvas={
        <EditorCanvas
src={image.active?.url ?? null}
          maskSrc={image.backgroundMaskUrl}
          alt={image.active?.file.name ?? ""}
          onDropFiles={image.addFiles}
          onPick={picker.open}
          processing={busy}
        />
      }
      filmstrip={
        <Filmstrip
          items={toFilmItems(image.pending, () => Boolean(text))}
          activeId={image.activeId}
          onSelect={image.setActiveId}
          onRemove={image.removePending}
          onAdd={picker.open}
          left={t("panels.common.imagesCount", { count: image.pending.length })}
        />
      }
      inspector={
        <>
          <ToolGroupTabs />

          <div className="inspector-body">
            <p className="inspector-desc">{t("panels.ocr.desc")}</p>
            <div className="field">
              <label htmlFor="ocr-lang">{t("panels.ocr.langLabel")}</label>
              <select
                id="ocr-lang"
                className="select"
                value={lang}
                onChange={(e) => setLang(e.target.value)}
                disabled={busy}
              >
                <option value="vie">{t("panels.ocr.langVi")}</option>
                <option value="eng">{t("panels.ocr.langEn")}</option>
                <option value="vie+eng">{t("panels.ocr.langBoth")}</option>
              </select>
            </div>

            {text && (
              <>
                <div className="section-title" style={{ display: "flex" }}>
                  {t("panels.ocr.resultTitle")}
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={copy}
                    style={{ marginLeft: "auto" }}
                  >
                    {copied ? t("panels.ocr.copied") : t("panels.ocr.copy")}
                  </button>
                </div>
                <textarea
                  className="input"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  rows={Math.min(16, Math.max(6, text.split("\n").length + 2))}
                  style={{ resize: "vertical" }}
                />
              </>
            )}
          </div>

          <div className="inspector-actions">
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={run}
              disabled={busy || !image.active}
            >
              {busy ? t("panels.ocr.readingBtn") : t("panels.ocr.runBtn")}
            </button>
            {picker.input}
          </div>
        </>
      }
    />
  );
}
