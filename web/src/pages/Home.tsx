import { useEffect, useRef, useState } from "react";
import { api, formatBytes, type ApiJob } from "../api";
import { useFiles } from "../files";
import { useEditor } from "../editor-context";
import { usePanelStatus } from "../status-context";
import { GROUP_LABELS, GROUP_ORDER, TOOLS, toolLabel, toolsByGroup, type ToolDef } from "../tools";
import { ToolIcon } from "../icons";

export default function Home() {
  const [jobs, setJobs] = useState<ApiJob[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const { openTool } = useEditor();
  const { addFiles } = useFiles();
  const inputRef = useRef<HTMLInputElement>(null);

  usePanelStatus({
    busy: jobs === null,
    busyMessage: "Đang tải ảnh gần đây…",
    error,
  });

  useEffect(() => {
    api
      .listJobs(6)
      .then((next) => {
        setJobs(next);
        setError(null);
      })
      .catch((err: unknown) => {
        setJobs([]);
        setError(err instanceof Error ? err.message : "Không tải được ảnh gần đây.");
      });
  }, []);

  function open(tool: ToolDef) {
    openTool(tool.id);
  }

  function ingest(files: FileList | File[] | null) {
    if (!files || files.length === 0) return;
    addFiles(files);
    openTool("compress");
  }

  return (
    <div className="launcher">
      <div className="launcher-hero">
        <div>
          <h1>
            {TOOLS.length} công cụ ảnh,
            <br />
            chạy ngay trên trình duyệt
          </h1>
          <p>
            Miễn phí, không cần đăng nhập. Phần lớn công cụ xử lý tại máy bạn; các công cụ cần
            GPU mới gửi ảnh tới Cloudflare và xoá sau 24 giờ.
          </p>
          <div className="home-design-cta">
            <button
              type="button"
              className="btn btn-primary"
              aria-label="Bắt đầu thiết kế mới"
              onClick={() => {
                try {
                  localStorage.setItem("it_design_open", "pages");
                } catch {
                  /* bỏ qua */
                }
                openTool("edit");
              }}
            >
              Tạo thiết kế mới
            </button>
            <button
              type="button"
              className="btn"
              aria-label="Mở thư viện mẫu từ trang chủ"
              onClick={() => {
                try {
                  localStorage.setItem("it_design_open", "templates");
                } catch {
                  /* bỏ qua */
                }
                openTool("edit");
              }}
            >
              Thư viện mẫu
            </button>
          </div>
        </div>

        <div
          className={`dropzone${over ? " over" : ""}`}
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") inputRef.current?.click();
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            ingest(e.dataTransfer.files);
          }}
        >
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            onChange={(e) => {
              ingest(e.target.files);
              e.target.value = "";
            }}
          />
          <div className="dropzone-title">Thả ảnh để bắt đầu</div>
          <div className="dropzone-sub">Mở editor với ảnh của bạn</div>
        </div>
      </div>

      {GROUP_ORDER.map((group) => {
        const tools = toolsByGroup(group);
        if (tools.length === 0) return null;
        return (
          <section key={group}>
            <div className="cat-head">
              <span className="cat-title">{GROUP_LABELS[group]}</span>
              <span className="cat-count">{tools.length} công cụ</span>
            </div>
            <div className="tool-grid">
              {tools.map((tool) => (
                <button
                  key={tool.id}
                  type="button"
                  className="tool-card"
                  onClick={() => open(tool)}
                >
                  <span className="tool-card-icon">
                    <ToolIcon id={tool.id} size={16} />
                  </span>
                  <span style={{ minWidth: 0, textAlign: "left" }}>
                    <h3>
                      {tool.title}
                      {tool.badge && <span className="badge">{tool.badge}</span>}
                    </h3>
                    <p>{tool.blurb}</p>
                  </span>
                </button>
              ))}
            </div>
          </section>
        );
      })}

      <div className="card">
        <div className="card-title">Gần đây</div>
        {jobs === null && <div className="empty" aria-hidden="true">&nbsp;</div>}
        {jobs !== null && jobs.length === 0 && (
          <div className="empty">Chưa có ảnh nào. Chọn một công cụ ở trên để bắt đầu.</div>
        )}
        {jobs !== null && jobs.length > 0 && (
          <div className="list">
            {jobs.map((job) => (
              <div className="list-row" key={job.id}>
                <span className="badge">{toolLabel(job.tool)}</span>
                <span className="grow mono muted">
                  {new Date(job.createdAt).toLocaleString("vi-VN")}
                </span>
                <span className="mono muted">
                  {formatBytes(job.inBytes)} → {formatBytes(job.outBytes)}
                </span>
                <a className="btn btn-sm" href={job.downloadUrl}>
                  Tải
                </a>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
