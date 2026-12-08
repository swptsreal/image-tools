import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, formatBytes, type ApiJob } from "../api";
import { TOOLS, toolLabel } from "../tools";

const ICONS: Record<string, string> = {
  compress: "🗜",
  convert: "⇄",
  "remove-bg": "✂",
  resize: "⤢",
  crop: "⛶",
};

export default function Home() {
  const [jobs, setJobs] = useState<ApiJob[] | null>(null);

  useEffect(() => {
    api
      .listJobs(6)
      .then(setJobs)
      .catch(() => setJobs([]));
  }, []);

  return (
    <>
      <div className="page-head">
        <h1>Công cụ xử lý ảnh</h1>
        <p>
          Mọi thao tác chạy trên Cloudflare Images. Không cần cài đặt, không giới hạn số lần cho
          các công cụ cơ bản.
        </p>
      </div>

      <div className="tool-grid">
        {TOOLS.map((tool) => (
          <Link key={tool.id} to={tool.path} className="tool-card">
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span aria-hidden="true">{ICONS[tool.id] ?? "•"}</span>
              <h3>{tool.title}</h3>
              {tool.badge && <span className="badge">{tool.badge}</span>}
            </div>
            <p>{tool.blurb}</p>
          </Link>
        ))}
      </div>

      <div className="card" style={{ marginTop: 20 }}>
        <div className="card-title">Gần đây</div>
        {jobs === null && <div className="empty">Đang tải…</div>}
        {jobs !== null && jobs.length === 0 && (
          <div className="empty">Chưa có ảnh nào. Chọn một công cụ ở trên để bắt đầu.</div>
        )}
        {jobs !== null && jobs.length > 0 && (
          <div className="list">
            {jobs.map((job) => (
              <div className="list-row" key={job.id}>
                <span className="badge">{toolLabel(job.tool)}</span>
                <span className="grow mono muted">{new Date(job.createdAt).toLocaleString("vi-VN")}</span>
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
    </>
  );
}
