import type { ReactNode } from "react";
import { useState, type MouseEvent as ReactMouseEvent } from "react";
import { ChevronDown, ChevronUp, Copy, Download, ImagePlus, PenTool, Redo2, Trash2, Undo2, X } from "lucide-react";
import { useFiles } from "../files";
import { useEditor } from "../editor-context";
import { useI18n } from "../i18n/I18nProvider";
import ContextMenu from "./ContextMenu";

export interface FilmItem {
  key: string;
  url: string;
  name: string;
  done?: boolean;
}

interface Props {
  items: FilmItem[];
  activeId: string | null;
  onSelect: (key: string) => void;
  onRemove: (key: string) => void;
  onAdd: () => void;
  left?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  /** Thêm ảnh trong khay thành layer của document đang mở (chỉ Edit). */
  onAddToLayer?: (key: string) => void;
}

export default function Filmstrip({
  items,
  activeId,
  onSelect,
  onRemove,
  onAdd,
  left,
  actions,
  footer,
  onAddToLayer,
}: Props) {
  const { t } = useI18n();
  const { pending, undoPending, redoPending, setActiveKey } = useFiles();
  const { openTool } = useEditor();
  const [menu, setMenu] = useState<{ x: number; y: number; key: string } | null>(null);
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem("it_filmstrip_collapsed") === "1";
    } catch {
      return false;
    }
  });
  const current = pending.find((item) => item.key === activeId) ?? null;
  const canUndo = Boolean(current && current.cursor > 0);
  const canRedo = Boolean(current && current.cursor < current.history.length - 1);
  const menuItem = menu ? pending.find((item) => item.key === menu.key) ?? null : null;

  function openMenu(event: ReactMouseEvent, key: string) {
    event.preventDefault();
    event.stopPropagation();
    setMenu({ x: event.clientX, y: event.clientY, key });
  }

  function downloadItem() {
    if (!menuItem) return;
    const link = document.createElement("a");
    link.href = menuItem.url;
    link.download = menuItem.file.name;
    link.click();
  }

  async function copyItem() {
    if (!menuItem) return;
    try {
      const blob = await fetch(menuItem.url).then((response) => response.blob());
      await navigator.clipboard.write([
        new ClipboardItem({ [blob.type || "image/png"]: blob }),
      ]);
    } catch {
      /* clipboard không khả dụng */
    }
  }

  function toggleCollapsed() {
    setCollapsed((value) => {
      const next = !value;
      try {
        localStorage.setItem("it_filmstrip_collapsed", next ? "1" : "0");
      } catch {
        /* bỏ qua */
      }
      return next;
    });
  }

  return (
    <div className={`filmstrip${collapsed ? " collapsed" : ""}`}>
      <div className="film-head">
        <span>{left}</span>
        <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button
            type="button"
            className="zoom-btn"
            onClick={() => current && undoPending(current.key)}
            disabled={!canUndo}
            title={t("editor.actions.undo")}
            aria-label={t("editor.actions.undo")}
          >
            <Undo2 size={14} />
          </button>
          <button
            type="button"
            className="zoom-btn"
            onClick={() => current && redoPending(current.key)}
            disabled={!canRedo}
            title={t("editor.actions.redo")}
            aria-label={t("editor.actions.redo")}
          >
            <Redo2 size={14} />
          </button>
          {actions}
          <button
            type="button"
            className="zoom-btn film-toggle"
            onClick={toggleCollapsed}
            title={collapsed ? t("editor.filmstrip.expand") : t("editor.filmstrip.collapse")}
            aria-label={collapsed ? t("editor.filmstrip.expand") : t("editor.filmstrip.collapse")}
            aria-expanded={!collapsed}
          >
            {collapsed ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
          </button>
        </span>
      </div>

      <div className="film-row">
        <button
          type="button"
          className="film-item"
          onClick={onAdd}
          title={t("editor.filmstrip.addImages")}
          aria-label={t("editor.filmstrip.addImages")}
          style={{
            display: "grid",
            placeItems: "center",
            color: "var(--muted)",
            fontSize: 18,
            borderStyle: "dashed",
          }}
        >
          +
        </button>

        {items.map((item) => (
          <div
            key={item.key}
            className={`film-item${activeId === item.key ? " active" : ""}`}
            onClick={() => onSelect(item.key)}
            title={item.name}
            draggable
            onContextMenu={(event) => openMenu(event, item.key)}
            onDragStart={(e) => {
              e.dataTransfer.setData("application/x-film-key", item.key);
              e.dataTransfer.effectAllowed = "copy";
            }}
          >
            <img src={item.url} alt={item.name} />
            {item.done && <span className="film-dot" aria-hidden="true" />}
            <button
              type="button"
              className="film-x"
              onClick={(e) => {
                e.stopPropagation();
                onRemove(item.key);
              }}
              aria-label={t("editor.filmstrip.removeItem", { name: item.name })}
            >
              <X size={10} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>

      {footer}

      {menuItem && (
        <ContextMenu
          x={menu!.x}
          y={menu!.y}
          onClose={() => setMenu(null)}
          items={[
            {
              id: "edit",
              label: t("editor.filmstrip.openInEdit"),
              icon: PenTool,
              onSelect: () => {
                setActiveKey(menuItem.key);
                openTool("edit");
              },
            },
            ...(onAddToLayer
              ? [
                  {
                    id: "add-layer",
                    label: t("editor.filmstrip.addAsLayer"),
                    icon: ImagePlus,
                    onSelect: () => onAddToLayer(menuItem.key),
                  },
                ]
              : []),
            { kind: "separator" as const },
            {
              id: "download",
              label: t("editor.filmstrip.downloadThisImage"),
              icon: Download,
              onSelect: downloadItem,
            },
            {
              id: "copy",
              label: t("editor.filmstrip.copyImage"),
              icon: Copy,
              onSelect: () => void copyItem(),
            },
            { kind: "separator" },
            {
              id: "remove",
              label: t("editor.filmstrip.removeFromTray"),
              icon: Trash2,
              danger: true,
              onSelect: () => onRemove(menuItem.key),
            },
          ]}
        />
      )}
    </div>
  );
}
