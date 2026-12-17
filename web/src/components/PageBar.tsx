import { useEffect, useRef, useState } from "react";
import { Copy, Plus, Trash2, X, WandSparkles } from "lucide-react";
import type { DocPage } from "../lib/pages";
import ContextMenu from "./ContextMenu";

interface Props {
  pages: DocPage[];
  activePageId: string;
  onSelect: (pageId: string) => void;
  onAdd: () => void;
  onDuplicate: (pageId: string) => void;
  onDelete: (pageId: string) => void;
  onRename: (pageId: string, name: string) => void;
  onReorder: (fromId: string, toIndex: number) => void;
  onOpenDesign: (tab?: "pages" | "templates") => void;
  onExportPage?: (pageId: string) => void;
  onExportAllPdf?: () => void;
}

export default function PageBar({
  pages,
  activePageId,
  onSelect,
  onAdd,
  onDuplicate,
  onDelete,
  onRename,
  onReorder,
  onOpenDesign,
  onExportPage,
  onExportAllPdf,
}: Props) {
  const [menu, setMenu] = useState<{ x: number; y: number; pageId: string } | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [sheetOpen, setSheetOpen] = useState(false);
  const dragId = useRef<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editingId) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [editingId]);

  useEffect(() => {
    if (!activePageId) return;
    setEditingId((current) => (current && !pages.some((p) => p.id === current) ? null : current));
  }, [pages, activePageId]);

  const activeIndex = Math.max(0, pages.findIndex((page) => page.id === activePageId));
  const active = pages[activeIndex] ?? pages[0];

  function beginRename(page: DocPage) {
    setEditingId(page.id);
    setDraft(page.name);
    setMenu(null);
  }

  function commitRename() {
    if (!editingId) return;
    const name = draft.trim();
    if (name) onRename(editingId, name);
    setEditingId(null);
  }

  function renderChip(page: DocPage, index: number) {
    const isActive = page.id === activePageId;
    if (editingId === page.id) {
      return (
        <input
          key={page.id}
          ref={inputRef}
          className="page-chip-input"
          value={draft}
          aria-label="Tên trang"
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitRename}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commitRename();
            } else if (e.key === "Escape") {
              e.preventDefault();
              setEditingId(null);
            }
          }}
        />
      );
    }
    return (
      <button
        key={page.id}
        type="button"
        className={`page-chip${isActive ? " active" : ""}`}
        aria-label={`Trang ${index + 1}: ${page.name}`}
        aria-current={isActive ? "page" : undefined}
        draggable
        onClick={() => {
          onSelect(page.id);
          setSheetOpen(false);
        }}
        onDoubleClick={() => beginRename(page)}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setMenu({ x: e.clientX, y: e.clientY, pageId: page.id });
        }}
        onDragStart={(e) => {
          dragId.current = page.id;
          e.dataTransfer.setData("application/x-page-id", page.id);
          e.dataTransfer.effectAllowed = "move";
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          const from = dragId.current || e.dataTransfer.getData("application/x-page-id");
          dragId.current = null;
          if (!from || from === page.id) return;
          onReorder(from, index);
        }}
      >
        <span className="page-chip-num">{index + 1}</span>
        <span className="page-chip-name">{page.name}</span>
      </button>
    );
  }

  const menuPage = menu ? pages.find((page) => page.id === menu.pageId) : null;
  const menuIndex = menu ? pages.findIndex((page) => page.id === menu.pageId) : -1;

  return (
    <>
      <div
        className={`page-bar${sheetOpen ? " open" : ""}`}
        role="navigation"
        aria-label="Trang thiết kế"
        onPointerDown={(e) => e.stopPropagation()}
        onPointerUp={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="page-bar-toggle"
          aria-label={`Trang ${activeIndex + 1}/${pages.length}`}
          onClick={() => setSheetOpen((value) => !value)}
        >
          Trang {activeIndex + 1}/{pages.length}
        </button>
        <div className="page-bar-main">
          <button
            type="button"
            className="page-nav"
            aria-label="Trang trước"
            disabled={activeIndex <= 0}
            onClick={() => onSelect(pages[activeIndex - 1]!.id)}
          >
            ‹
          </button>
          <div className="page-list" role="list" aria-label="Danh sách trang">
            {pages.map(renderChip)}
          </div>
          <button
            type="button"
            className="page-nav"
            aria-label="Trang sau"
            disabled={activeIndex >= pages.length - 1}
            onClick={() => onSelect(pages[activeIndex + 1]!.id)}
          >
            ›
          </button>
          <button
            type="button"
            className="page-add"
            aria-label="Thêm trang"
            title="Thêm trang"
            onClick={() => onAdd()}
          >
            <Plus size={14} aria-hidden="true" />
          </button>
        </div>
        <div className="page-bar-sheet" role="dialog" aria-label="Danh sách trang">
          <div className="page-bar-sheet-head">
            <strong>{active?.name ?? "Trang"}</strong>
            <button
              type="button"
              className="zoom-btn"
              aria-label="Đóng danh sách trang"
              onClick={() => setSheetOpen(false)}
            >
              <X size={14} />
            </button>
          </div>
          <div className="page-bar-sheet-list">
            {pages.map((page, index) => (
              <button
                key={page.id}
                type="button"
                className={`page-sheet-item${page.id === activePageId ? " active" : ""}`}
                onClick={() => {
                  onSelect(page.id);
                  setSheetOpen(false);
                }}
              >
                <span className="page-chip-num">{index + 1}</span>
                <span>{page.name}</span>
              </button>
            ))}
          </div>
          <div className="page-bar-sheet-actions">
            <button type="button" className="btn btn-sm" onClick={() => onAdd()}>
              <Plus size={13} /> Thêm trang
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={!active}
              onClick={() => {
                if (active) onDuplicate(active.id);
                setSheetOpen(false);
              }}
            >
              <Copy size={13} /> Nhân bản
            </button>
            <button
              type="button"
              className="btn btn-sm btn-danger"
              disabled={pages.length <= 1 || !active}
              onClick={() => {
                if (active && window.confirm(`Xoá "${active.name}"?`)) {
                  onDelete(active.id);
                  setSheetOpen(false);
                }
              }}
            >
              <Trash2 size={13} /> Xoá
            </button>
          </div>
        </div>
      </div>
      {menu && menuPage && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          items={[
            {
              id: "dup",
              label: "Nhân bản trang",
              icon: Copy,
              onSelect: () => onDuplicate(menuPage.id),
            },
            {
              id: "rename",
              label: "Đổi tên trang",
              onSelect: () => beginRename(menuPage),
            },
            {
              id: "move-left",
              label: "Di chuyển sang trái",
              disabled: menuIndex <= 0,
              onSelect: () => onReorder(menuPage.id, menuIndex - 1),
            },
            {
              id: "move-right",
              label: "Di chuyển sang phải",
              disabled: menuIndex >= pages.length - 1,
              onSelect: () => onReorder(menuPage.id, menuIndex + 1),
            },
            { kind: "separator" },
            {
              id: "resize",
              label: "Magic Resize…",
              icon: WandSparkles,
              onSelect: () => onOpenDesign("pages"),
            },
            ...(onExportPage
              ? [
                  {
                    id: "export-page",
                    label: "Xuất trang PNG",
                    onSelect: () => onExportPage(menuPage.id),
                  },
                ]
              : []),
            ...(onExportAllPdf
              ? [
                  {
                    id: "export-pdf",
                    label: "Xuất tất cả PDF",
                    onSelect: () => onExportAllPdf(),
                  },
                ]
              : []),
            { kind: "separator" },
            {
              id: "delete",
              label: "Xoá trang",
              icon: Trash2,
              danger: true,
              disabled: pages.length <= 1,
              onSelect: () => {
                if (pages.length <= 1) return;
                if (window.confirm(`Xoá "${menuPage.name}"?`)) onDelete(menuPage.id);
              },
            },
          ]}
        />
      )}
    </>
  );
}
