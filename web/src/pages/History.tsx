import { useCallback, useEffect, useState } from "react";
import { api, formatBytes, savedPercent, type ApiJob } from "../api";
import { usePanelStatus } from "../status-context";
import { toolLabel } from "../tools";

export default function History() {
  const [jobs, setJobs] = useState<ApiJob[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  usePanelStatus({
    busy: jobs === null || Boolean(busyId),
    busyMessage: jobs === null ? "Đang tải lịch sử…" : "Đang xoá kết quả…",
    error,
    message: notice,
  });

  const load = useCallback(() => {
    api
      .listJobs(50)
      .then(setJobs)
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Không tải được lịch sử.");
        setJobs([]);
      });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function remove(id: string) {
    if (!window.confirm("Xoá kết quả này khỏi lịch sử và lưu trữ?")) return;
    setBusyId(id);
    try {
      await api.deleteJob(id);
      setJobs((prev) => (prev ? prev.filter((job) => job.id !== id) : prev));
      setNotice("Đã xoá kết quả khỏi lịch sử.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Xoá thất bại.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <div className="page-head">
        <h1>Lịch sử</h1>
        <p>
          Chỉ hiển thị trên trình duyệt này. Kết quả được giữ 24 giờ rồi tự xoá khỏi máy chủ.
        </p>
      </div>

      <div className="card">
        {jobs === null && <div className="empty" aria-hidden="true">&nbsp;</div>}
        {jobs !== null && jobs.length === 0 && <div className="empty">Chưa có kết quả nào.</div>}
        {jobs !== null && jobs.length > 0 && (
          <div className="list">
            {jobs.map((job) => {
              const saved = savedPercent(job.inBytes, job.outBytes);
              return (
                <div className="list-row" key={job.id}>
                  <span className="badge">{toolLabel(job.tool)}</span>
                  <span className="grow">
                    <div className="mono">{new Date(job.createdAt).toLocaleString("vi-VN")}</div>
                    <div className="muted" style={{ fontSize: 11.5 }}>
                      {job.width && job.height ? `${job.width}×${job.height} · ` : ""}
                      {job.outFormat ?? ""}
                    </div>
                  </span>
                  <span className="mono muted">
                    {formatBytes(job.inBytes)} → {formatBytes(job.outBytes)}
                  </span>
                  {saved !== null && (
                    <span
                      className={`delta ${saved > 0 ? "good" : "bad"}`}
                      style={{ minWidth: 52, textAlign: "right" }}
                    >
                      {saved > 0 ? `-${saved}%` : `+${Math.abs(saved)}%`}
                    </span>
                  )}
                  <a className="btn btn-sm" href={job.downloadUrl}>
                    Tải
                  </a>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() => remove(job.id)}
                    disabled={busyId === job.id}
                  >
                    {busyId === job.id ? "…" : "Xoá"}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <footer className="page-footer">
        <span>Image Tools · miễn phí, không tài khoản</span>
        <span className="footer-links">
          <a href="/privacy">Chính sách dữ liệu</a>
          <span aria-hidden="true">·</span>
          <a href="/licenses">Giấy phép</a>
        </span>
      </footer>
    </>
  );
}
