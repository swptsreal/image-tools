import { Redo2, Undo2, X } from "lucide-react";
import { useFiles } from "../files";

export default function HistoryPanel({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { active, undoPending, redoPending, jumpTo } = useFiles();
  if (!open || !active) return null;

  const items = active.history
    .map((snapshot, index) => ({ snapshot, index }))
    .reverse();

  return (
    <div className="shortcut-overlay" role="dialog" aria-modal="true" aria-label="Lịch sử">
      <div className="shortcut-card">
        <div className="shortcut-head">
          <div>
            <div className="shortcut-title">Lịch sử</div>
            <div className="hint">
              {active.history.length} bước · Ctrl/Cmd+Z để hoàn tác
            </div>
          </div>
          <button type="button" className="zoom-btn" onClick={onClose} aria-label="Đóng">
            <X size={15} />
          </button>
        </div>

        <div className="shortcut-body">
          <div style={{ display: "flex", gap: 6, paddingBottom: 8 }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => undoPending(active.key)}
              disabled={active.cursor <= 0}
            >
              <Undo2 size={13} /> Hoàn tác
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => redoPending(active.key)}
              disabled={active.cursor >= active.history.length - 1}
            >
              <Redo2 size={13} /> Làm lại
            </button>
          </div>

          {items.map(({ snapshot, index }) => (
            <button
              key={snapshot.id}
              type="button"
              className={`history-row${index === active.cursor ? " active" : ""}`}
              onClick={() => {
                jumpTo(active.key, index);
                onClose();
              }}
            >
              <span className="history-dot" aria-hidden="true" />
              <span className="grow">{snapshot.label}</span>
              <span className="hint">
                {new Date(snapshot.at).toLocaleTimeString("vi-VN", {
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                })}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
