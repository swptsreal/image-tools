import { useEffect, useState, type MouseEvent as ReactMouseEvent } from "react";
import { CornerUpLeft, Copy, Redo2, Scissors, Undo2, X } from "lucide-react";
import { useFiles } from "../files";
import ContextMenu from "./ContextMenu";

export default function HistoryPanel({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { active, undoPending, redoPending, jumpTo, truncateHistory, duplicateAt } =
    useFiles();
  const [menu, setMenu] = useState<{ x: number; y: number; index: number } | null>(
    null,
  );
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open || !active) return null;

  const items = active.history
    .map((snapshot, index) => ({ snapshot, index }))
    .reverse();

  return (
    <div
      className="shortcut-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Lịch sử"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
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
              onContextMenu={(event: ReactMouseEvent) => {
                event.preventDefault();
                event.stopPropagation();
                setMenu({ x: event.clientX, y: event.clientY, index });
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

      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          items={[
            {
              id: "jump",
              label: "Quay lại bước này",
              icon: CornerUpLeft,
              onSelect: () => {
                jumpTo(active.key, menu.index);
                onClose();
              },
            },
            {
              id: "duplicate",
              label: "Nhân bản document tại bước này",
              icon: Copy,
              onSelect: () => {
                duplicateAt(active.key, menu.index);
                onClose();
              },
            },
            { kind: "separator" },
            {
              id: "truncate",
              label: "Xoá các bước sau",
              icon: Scissors,
              disabled: menu.index >= active.history.length - 1,
              onSelect: () => {
                truncateHistory(active.key, menu.index);
                setMenu(null);
              },
            },
          ]}
        />
      )}
    </div>
  );
}
