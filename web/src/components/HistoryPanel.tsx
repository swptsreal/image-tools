import { useEffect, useState, type MouseEvent as ReactMouseEvent } from "react";
import { CornerUpLeft, Copy, Redo2, Scissors, Undo2, X } from "lucide-react";
import { useFiles } from "../files";
import { useI18n } from "../i18n/I18nProvider";
import ContextMenu from "./ContextMenu";

export default function HistoryPanel({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { t, formatDate } = useI18n();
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
      aria-label={t("editor.historyPanel.title")}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="shortcut-card">
        <div className="shortcut-head">
          <div>
            <div className="shortcut-title">{t("editor.historyPanel.title")}</div>
            <div className="hint">
              {active.history.length === 1
                ? t("editor.historyPanel.stepsHintOne")
                : t("editor.historyPanel.stepsHintMany", { count: active.history.length })}
            </div>
          </div>
          <button type="button" className="zoom-btn" onClick={onClose} aria-label={t("common.close")}>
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
              <Undo2 size={13} /> {t("editor.actions.undo")}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => redoPending(active.key)}
              disabled={active.cursor >= active.history.length - 1}
            >
              <Redo2 size={13} /> {t("editor.actions.redo")}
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
                {formatDate(snapshot.at, {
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
              label: t("editor.historyPanel.jumpToStep"),
              icon: CornerUpLeft,
              onSelect: () => {
                jumpTo(active.key, menu.index);
                onClose();
              },
            },
            {
              id: "duplicate",
              label: t("editor.historyPanel.duplicateAtStep"),
              icon: Copy,
              onSelect: () => {
                duplicateAt(active.key, menu.index);
                onClose();
              },
            },
            { kind: "separator" },
            {
              id: "truncate",
              label: t("editor.historyPanel.truncateAfter"),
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
