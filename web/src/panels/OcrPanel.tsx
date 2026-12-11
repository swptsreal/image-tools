import { useState } from "react";
import EditorShell from "../components/EditorShell";
import EditorCanvas from "../components/EditorCanvas";
import Filmstrip from "../components/Filmstrip";
import { ClientToolbar, toFilmItems, useActiveImage, useFilePicker } from "./common";
import { reportError } from "../api";

export default function OcrPanel() {
  const image = useActiveImage();
  const [lang, setLang] = useState("vie");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const picker = useFilePicker(image.addFiles);

  async function run() {
    if (!image.active) return;
    setBusy(true);
    setError(null);
    setText("");
    setDone(false);
    setProgress("Đang tải dữ liệu ngôn ngữ…");

    try {
      const { createWorker } = await import("tesseract.js");
      const worker = await createWorker(lang, 1, {
        logger: (message: { status: string; progress: number }) => {
          if (message.status === "recognizing text") {
            setProgress(`Đang đọc chữ… ${Math.round(message.progress * 100)}%`);
          } else if (message.status.includes("loading")) {
            setProgress("Đang tải dữ liệu ngôn ngữ…");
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
      setError(err instanceof Error ? err.message : "Không đọc được chữ.");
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
      setError("Trình duyệt không cho copy tự động — hãy bôi đen và copy tay.");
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
          left={`${image.pending.length} ảnh`}
        />
      }
      inspector={
        <>
          <div className="inspector-head">
            <div className="inspector-title">Trích chữ (OCR)</div>
            <div className="inspector-sub">Đọc chữ trong ảnh hoá đơn, giấy tờ, ảnh màn hình.</div>
          </div>

          <div className="inspector-body">
            <div className="field">
              <label htmlFor="ocr-lang">Ngôn ngữ</label>
              <select
                id="ocr-lang"
                className="select"
                value={lang}
                onChange={(e) => setLang(e.target.value)}
                disabled={busy}
              >
                <option value="vie">Tiếng Việt</option>
                <option value="eng">Tiếng Anh</option>
                <option value="vie+eng">Việt + Anh</option>
              </select>
            </div>

            {progress && (
              <div className="notice">
                <span className="spin" aria-hidden="true" />
                {progress}
              </div>
            )}
            {error && <div className="notice error">{error}</div>}
            {done && text === "" && (
              <div className="notice warn">Không tìm thấy chữ trong ảnh.</div>
            )}

            {text && (
              <>
                <div className="section-title" style={{ display: "flex" }}>
                  Kết quả
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={copy}
                    style={{ marginLeft: "auto" }}
                  >
                    {copied ? "Đã copy" : "Copy"}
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
              {busy ? "Đang đọc…" : "Đọc chữ"}
            </button>
            {picker.input}
          </div>
        </>
      }
    />
  );
}
