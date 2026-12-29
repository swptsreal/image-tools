import { AlertTriangle, CheckCircle2, Info, Loader2, X } from "lucide-react";
import { useStatus } from "../status-context";
import { useI18n } from "../i18n/I18nProvider";

/** Thanh trạng thái nhỏ ở đáy app: thông báo, loading, tiến trình. */
export default function StatusFooter() {
  const { status, clear } = useStatus();
  const { kind, message, progress } = status;
  const { t } = useI18n();
  const busy = kind === "progress";
  const shownMessage = kind === "idle" ? t("common.ready") : message;

  return (
    <footer className={`status-footer ${kind}`} role="status" aria-live="polite">
      <span className="status-icon" aria-hidden="true">
        {busy ? (
          <Loader2 size={13} className="status-spin" />
        ) : kind === "error" ? (
          <AlertTriangle size={13} />
        ) : kind === "warn" ? (
          <AlertTriangle size={13} />
        ) : kind === "success" ? (
          <CheckCircle2 size={13} />
        ) : kind === "info" ? (
          <Info size={13} />
        ) : (
          <span className="status-dot" />
        )}
      </span>

      <span className="status-message" title={shownMessage}>
        {shownMessage}
      </span>

      {typeof progress === "number" && (
        <span className="status-bar" aria-hidden="true">
          <i style={{ width: `${Math.max(0, Math.min(1, progress)) * 100}%` }} />
        </span>
      )}

      {kind !== "idle" && (
        <button
          type="button"
          className="status-close"
          onClick={clear}
          aria-label={t("common.closeNotification")}
          title={t("common.close")}
        >
          <X size={11} />
        </button>
      )}
    </footer>
  );
}
