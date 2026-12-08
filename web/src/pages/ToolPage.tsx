import { useEffect, useRef, useState } from "react";
import { api, formatBytes, savedPercent, type ApiJob } from "../api";
import { PRESETS, defaultParams, type Control, type ToolDef } from "../tools";
import BeforeAfter from "../components/BeforeAfter";

interface Item {
  job: ApiJob;
  name: string;
  beforeUrl: string;
}

export default function ToolPage({ tool }: { tool: ToolDef }) {
  const [params, setParams] = useState<Record<string, unknown>>(() => defaultParams(tool));
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [zipping, setZipping] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const urlsRef = useRef<string[]>([]);

  const splitView = tool.id === "resize" || tool.id === "crop";

  // Đổi tool: dọn state và thu hồi object URL cũ.
  useEffect(() => {
    setParams(defaultParams(tool));
    setItems([]);
    setError(null);
    urlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    urlsRef.current = [];
  }, [tool]);

  // Thu hồi object URL khi rời trang.
  useEffect(() => {
    return () => {
      urlsRef.current.forEach((u) => URL.revokeObjectURL(u));
      urlsRef.current = [];
    };
  }, []);

  function setParam(name: string, value: unknown) {
    setParams((prev) => ({ ...prev, [name]: value }));
  }

  async function handleFiles(input: FileList | File[] | null) {
    if (!input) return;
    const files = Array.from(input);
    if (files.length === 0) return;

    setError(null);
    setBusy(true);
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i]!;
        setProgress(`Đang xử lý ${i + 1}/${files.length} — ${file.name}`);
        const job = await api.createJob(file, tool.id, params);
        const beforeUrl = URL.createObjectURL(file);
        urlsRef.current.push(beforeUrl);
        setItems((prev) => [{ job, name: file.name, beforeUrl }, ...prev]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Xử lý thất bại.");
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  // Dán ảnh từ clipboard (Ctrl/Cmd + V).
  useEffect(() => {
    function onPaste(event: ClipboardEvent) {
      if (busy) return;
      const files = Array.from(event.clipboardData?.files ?? []);
      if (files.length > 0) void handleFiles(files);
    }
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  });

  async function downloadZip() {
    if (items.length === 0) return;
    setZipping(true);
    setError(null);
    try {
      const { buildZip, downloadBytes } = await import("../lib/zip");
      const bytes = await buildZip(
        items.map((item) => ({ url: item.job.downloadUrl, name: item.job.fileName })),
        (url) => api.fetchBytes(url),
      );
      downloadBytes(bytes, `image-tools-${Date.now()}.zip`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tạo được ZIP.");
    } finally {
      setZipping(false);
    }
  }

  function renderControl(control: Control) {
    if (control.kind === "select") {
      return (
        <div className="field" key={control.name}>
          <label htmlFor={`c-${control.name}`}>{control.label}</label>
          <select
            id={`c-${control.name}`}
            className="select"
            value={String(params[control.name] ?? control.default)}
            onChange={(e) => setParam(control.name, e.target.value)}
          >
            {control.options.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      );
    }

    if (control.kind === "number") {
      const current = Number(params[control.name] ?? control.default);
      return (
        <div className="field" key={control.name}>
          <label htmlFor={`c-${control.name}`}>{control.label}</label>
          <input
            id={`c-${control.name}`}
            className="input"
            type="number"
            inputMode="numeric"
            min={control.min}
            max={control.max}
            step={control.step ?? 1}
            placeholder={control.placeholder}
            value={current === 0 ? "" : current}
            onChange={(e) => setParam(control.name, e.target.value === "" ? 0 : Number(e.target.value))}
          />
          {control.suffix && <span className="hint">{control.suffix}</span>}
        </div>
      );
    }

    if (control.kind === "range") {
      const current = Number(params[control.name] ?? control.default);
      return (
        <div className="field" key={control.name}>
          <label htmlFor={`c-${control.name}`}>
            {control.label} — {current}
            {control.suffix}
          </label>
          <input
            id={`c-${control.name}`}
            type="range"
            min={control.min}
            max={control.max}
            step={control.step}
            value={current}
            onChange={(e) => setParam(control.name, Number(e.target.value))}
          />
        </div>
      );
    }

    return (
      <div className="field" key={control.name}>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={params[control.name] === true}
            onChange={(e) => setParam(control.name, e.target.checked)}
          />
          <span>
            {control.label}
            {control.hint && <span className="hint" style={{ display: "block" }}>{control.hint}</span>}
          </span>
        </label>
      </div>
    );
  }

  return (
    <>
      <div className="page-head">
        <h1>
          {tool.title} {tool.badge && <span className="badge">{tool.badge}</span>}
        </h1>
        <p>{tool.blurb}</p>
      </div>

      <div className="split">
        <div className="card">
          <div className="card-title">Tuỳ chọn</div>
          {tool.controls.map(renderControl)}

          {(tool.id === "resize" || tool.id === "crop") && (
            <div className="field">
              <label>Kích thước nhanh</label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() =>
                      setParams((prev) => ({ ...prev, width: preset.width, height: preset.height }))
                    }
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {tool.note && <div className="notice">{tool.note}</div>}
        </div>

        <div>
          <div
            className={`dropzone${over ? " over" : ""}`}
            role="button"
            tabIndex={0}
            aria-disabled={busy}
            onClick={() => !busy && inputRef.current?.click()}
            onKeyDown={(e) => {
              if ((e.key === "Enter" || e.key === " ") && !busy) inputRef.current?.click();
            }}
            onDragOver={(e) => {
              e.preventDefault();
              if (!busy) setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              if (!busy) void handleFiles(e.dataTransfer.files);
            }}
          >
            <input
              ref={inputRef}
              type="file"
              accept={tool.accept}
              multiple
              className="sr-only"
              onChange={(e) => {
                void handleFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <div className="dropzone-title">
              {busy ? "Đang xử lý…" : "Kéo ảnh vào đây, hoặc bấm để chọn"}
            </div>
            <div className="dropzone-sub">Hỗ trợ dán từ clipboard (Ctrl/Cmd + V) · nhiều ảnh cùng lúc</div>
          </div>

          {progress && (
            <div className="notice" style={{ marginTop: 12 }}>
              <span className="spin" aria-hidden="true" />
              {progress}
            </div>
          )}

          {error && (
            <div className="notice error" style={{ marginTop: 12 }}>
              {error}
            </div>
          )}

          {items.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  marginBottom: 10,
                }}
              >
                <span className="muted" style={{ fontSize: 12.5 }}>
                  {items.length} kết quả
                </span>
                {items.length > 1 && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={downloadZip}
                    disabled={zipping}
                    style={{ marginLeft: "auto" }}
                  >
                    {zipping ? "Đang nén…" : "Tải tất cả (.zip)"}
                  </button>
                )}
              </div>

              {items.map((item) => (
                <ResultCard key={item.job.id} item={item} split={splitView} onRemove={removeItem} />
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );

  function removeItem(id: string) {
    setItems((prev) => prev.filter((item) => item.job.id !== id));
  }
}

function ResultCard({
  item,
  split,
  onRemove,
}: {
  item: Item;
  split: boolean;
  onRemove: (id: string) => void;
}) {
  const saved = savedPercent(item.job.inBytes, item.job.outBytes);

  return (
    <div className="result">
      <div className="result-head">
        <span className="result-name" title={item.name}>
          {item.name}
        </span>
        <span className="result-meta">
          <span>
            {formatBytes(item.job.inBytes)} → {formatBytes(item.job.outBytes)}
          </span>
          {saved !== null && (
            <span className={`delta ${saved > 0 ? "good" : "bad"}`}>
              {saved > 0 ? `-${saved}%` : `+${Math.abs(saved)}%`}
            </span>
          )}
          {item.job.width && item.job.height && (
            <span>
              {item.job.width}×{item.job.height}
            </span>
          )}
        </span>
        <div className="result-actions">
          <a className="btn btn-sm btn-primary" href={item.job.downloadUrl}>
            Tải xuống
          </a>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={() => onRemove(item.job.id)}
            aria-label="Bỏ khỏi danh sách"
          >
            ✕
          </button>
        </div>
      </div>
      <div className="result-body">
        {item.job.warnings.length > 0 && (
          <div className="notice warn" style={{ marginBottom: 10 }}>
            {item.job.warnings.join(" ")}
          </div>
        )}
        <BeforeAfter
          before={item.beforeUrl}
          after={item.job.fileUrl}
          mode={split ? "split" : "overlay"}
        />
      </div>
    </div>
  );
}
