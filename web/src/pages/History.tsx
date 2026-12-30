import { useCallback, useEffect, useState } from "react";
import { api, formatBytes, savedPercent, type ApiJob } from "../api";
import { usePanelStatus } from "../status-context";
import { localizeToolLabel } from "../i18n/useTools";
import { useI18n } from "../i18n/I18nProvider";
import PageFooter from "../components/PageFooter";

export default function History() {
  const { t, locale, formatDate } = useI18n();
  const [jobs, setJobs] = useState<ApiJob[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  usePanelStatus({
    busy: jobs === null || Boolean(busyId),
    busyMessage: jobs === null ? t("editor.historyPage.loading") : t("editor.historyPage.deleting"),
    error,
    message: notice,
  });

  const load = useCallback(() => {
    api
      .listJobs(50)
      .then(setJobs)
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : t("editor.historyPage.loadError"));
        setJobs([]);
      });
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  async function remove(id: string) {
    if (!window.confirm(t("editor.historyPage.deleteConfirm"))) return;
    setBusyId(id);
    try {
      await api.deleteJob(id);
      setJobs((prev) => (prev ? prev.filter((job) => job.id !== id) : prev));
      setNotice(t("editor.historyPage.deleteSuccess"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("editor.historyPage.deleteError"));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <div className="page-head">
        <h1>{t("editor.historyPage.title")}</h1>
        <p>{t("editor.historyPage.subtitle")}</p>
      </div>

      <div className="card">
        {jobs === null && <div className="empty" aria-hidden="true">&nbsp;</div>}
        {jobs !== null && jobs.length === 0 && (
          <div className="empty">{t("editor.historyPage.empty")}</div>
        )}
        {jobs !== null && jobs.length > 0 && (
          <div className="list">
            {jobs.map((job) => {
              const saved = savedPercent(job.inBytes, job.outBytes);
              return (
                <div className="list-row" key={job.id}>
                  <span className="badge">{localizeToolLabel(locale, job.tool)}</span>
                  <span className="grow">
                    <div className="mono">
                      {formatDate(job.createdAt, {
                        year: "numeric",
                        month: "numeric",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit",
                      })}
                    </div>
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
                    {t("editor.historyPage.download")}
                  </a>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() => remove(job.id)}
                    disabled={busyId === job.id}
                  >
                    {busyId === job.id ? "…" : t("editor.historyPage.delete")}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <PageFooter />
    </>
  );
}
