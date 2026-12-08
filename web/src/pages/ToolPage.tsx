import { useEffect, useRef, useState } from "react";
import { ApiError, api, formatBytes, savedPercent, type ApiJob } from "../api";
import { PRESETS, defaultParams, type Control, type ToolDef } from "../tools";
import { useAppState } from "../state";
import { useFiles } from "../files";
import BeforeAfter from "../components/BeforeAfter";

interface Item {
  job: ApiJob;
  name: string;
  beforeUrl: string;
}

export default function ToolPage({ tool }: { tool: ToolDef }) {
  const { state, applyUsage } = useAppState();
  const {
    pending,
    addFiles,
    removePending,
    clearPending,
    detachPending,
    restorePending,
    release,
  } = useFiles();

  const [params, setParams] = useState<Record<string, unknown>>(() => defaultParams(tool));
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [zipping, setZipping] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Kết quả là riêng của từng tool; danh sách chờ thì dùng chung.
  const itemsRef = useRef<Item[]>([]);
  function replaceItems(next: Item[]) {
    itemsRef.current = next;
    setItems(next);
  }

  const splitView = tool.id === "resize" || tool.id === "crop";
  const exhausted = state.usage.remaining === 0;
  const limit = state.usage.remaining;

  useEffect(() => {
    setParams(defaultParams(tool));
    itemsRef.current.forEach((item) => release(item.beforeUrl));
    replaceItems([]);
    setError(null);
  }, [tool, release]);

  useEffect(() => {
    return () => {
      itemsRef.current.forEach((item) => release(item.beforeUrl));
      itemsRef.current = [];
    };
  }, [release]);

  function setParam(name: string, value: unknown) {
    setParams((prev) => ({ ...prev, [name]: value }));
  }

  /** Bước 1: thêm vào danh sách chờ, chưa xử lý. */
  function onPickFiles(input: FileList | File[] | null) {
    setError(null);
    addFiles(input);
  }

  /** Bước 2: chỉ chạy khi bấm "Xử lý". */
  async function processPending() {
    if (busy) return;

    const queue = detachPending();
    if (queue.length === 0) return;

    const base = itemsRef.current;
    const fresh: Item[] = [];

    setError(null);
    setBusy(true);

    let index = 0;
    try {
      while (index < queue.length) {
        const item = queue[index]!;
        setProgress(`Đang xử lý ${index + 1}/${queue.length} — ${item.file.name}`);

        const { job, usage } = await api.createJob(item.file, tool.id, params);
        applyUsage(usage);

        fresh.unshift({ job, name: item.file.name, beforeUrl: item.url });
        replaceItems([...fresh, ...base]);
        index++;
      }
    } catch (err) {
      restorePending(queue.slice(index));

      if (err instanceof ApiError && err.code === "DAILY_LIMIT_REACHED") {
        setError(err.message);
        try {
          applyUsage((await api.state()).usage);
        } catch {
          /* bỏ qua */
        }
      } else {
        setError(err instanceof Error ? err.message : "Xử lý thất bại.");
      }
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  useEffect(() => {
    function onPaste(event: ClipboardEvent) {
      if (busy) return;
      const files = Array.from(event.clipboardData?.files ?? []);
      if (files.length > 0) onPickFiles(files);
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

  function removeItem(id: string) {
    const target = itemsRef.current.find((item) => item.job.id === id);
    if (target) release(target.beforeUrl);
    replaceItems(itemsRef.current.filter((item) => item.job.id !== id));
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
            onChange={(e) =>
              setParam(control.name, e.target.value === "" ? 0 : Number(e.target.value))
            }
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
            {control.hint && (
              <span className="hint" style={{ display: "block" }}>
                {control.hint}
              </span>
            )}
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

      {exhausted && (
        <div className="notice warn" style={{ marginBottom: 14 }}>
          Đã dùng hết {state.usage.limit} lượt miễn phí hôm nay. Lượt được đặt lại lúc 00:00 UTC.
        </div>
      )}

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
                      setParams((prev) => ({
                        ...prev,
                        width: preset.width,
                        height: preset.height,
                      }))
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
              if (!busy) onPickFiles(e.dataTransfer.files);
            }}
          >
            <input
              ref={inputRef}
              type="file"
              accept={tool.accept}
              multiple
              className="sr-only"
              onChange={(e) => {
                onPickFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <div className="dropzone-title">
              {busy ? "Đang xử lý…" : "Kéo ảnh vào đây, hoặc bấm để chọn"}
            </div>
            <div className="dropzone-sub">
              Ảnh vào danh sách chờ dùng chung — giữ nguyên khi đổi công cụ
            </div>
          </div>

          {pending.length > 0 && (
            <div className="pending">
              <div className="pending-head">
                <span>
                  {pending.length} ảnh chờ xử lý ·{" "}
                  {formatBytes(pending.reduce((sum, item) => sum + item.file.size, 0))}
                </span>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={clearPending}
                  disabled={busy}
                >
                  Bỏ tất cả
                </button>
              </div>

              {pending.map((item) => (
                <div className="pending-item" key={item.key}>
                  <img className="thumb" src={item.url} alt="" />
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="pending-name" title={item.file.name}>
                      {item.file.name}
                    </div>
                    <div className="pending-meta">
                      {formatBytes(item.file.size)} · {item.file.type || "không rõ định dạng"}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() => removePending(item.key)}
                    disabled={busy}
                    aria-label={`Bỏ ${item.file.name}`}
                  >
                    ✕
                  </button>
                </div>
              ))}

              <div className="action-bar">
                <div className="grow">
                  <div style={{ fontSize: 13, fontWeight: 550 }}>
                    Áp dụng cấu hình cho {pending.length} ảnh
                  </div>
                  <div className="pending-meta">
                    {limit === null
                      ? "Không giới hạn lượt"
                      : `Còn ${limit} lượt hôm nay${
                          pending.length > limit ? ` — sẽ xử lý ${limit} ảnh đầu` : ""
                        }`}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={processPending}
                  disabled={busy || exhausted}
                >
                  {busy ? (
                    <>
                      <span className="spin" aria-hidden="true" />
                      Đang xử lý…
                    </>
                  ) : (
                    `Xử lý ${pending.length} ảnh`
                  )}
                </button>
              </div>
            </div>
          )}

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
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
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
