import { useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  Brush,
  Crop,
  Download,
  FlipHorizontal,
  FlipVertical,
  Hand,
  Keyboard,
  ListRestart,
  MousePointer2,
  Pipette,
  QrCode,
  Redo2,
  RotateCcw,
  RotateCw,
  Search,
  Shapes,
  Sparkles,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { GROUP_LABELS, TOOLS } from "../tools";
import { useEditor } from "../editor-context";
import { useFiles } from "../files";
import { useToolMode } from "../tool-mode-context";
import { useAgent } from "../agent/agent-context";
import { rotateDocument } from "../lib/rotate";
import { saveAll, saveFile } from "../lib/download";

export interface PaletteCommand {
  id: string;
  label: string;
  group: string;
  keywords?: string;
  shortcut?: string;
  icon?: LucideIcon;
  disabled?: boolean;
  run: () => void | Promise<void>;
}

function normalizeVi(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .trim();
}

export default function CommandPalette({
  open,
  onClose,
  onOpenHistory,
  onOpenHelp,
  activeExportFile,
}: {
  open: boolean;
  onClose: () => void;
  onOpenHistory: () => void;
  onOpenHelp: () => void;
  activeExportFile: File | null;
}) {
  const { openTool } = useEditor();
  const { pending, active, undoPending, redoPending, replacePending } = useFiles();
  const { setMode } = useToolMode();
  const { toggle: toggleAgent } = useAgent();

  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setCursor(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [open]);

  const commands = useMemo<PaletteCommand[]>(() => {
    const hasDoc = Boolean(active);
    const canUndo = Boolean(active && active.cursor > 0);
    const canRedo = Boolean(active && active.cursor < active.history.length - 1);

    const runRotate = (kind: "rotL" | "rotR" | "flipH" | "flipV", label: string) => {
      if (!active) return;
      void rotateDocument(active, kind).then(({ file, transform }) => {
        replacePending(active.key, file, false, label, transform);
      });
    };

    const toolCmds: PaletteCommand[] = TOOLS.filter((tool) => !tool.hidden).map(
      (tool) => ({
        id: `tool:${tool.id}`,
        label: tool.title,
        group: GROUP_LABELS[tool.group],
        keywords: `${tool.id} ${tool.short} ${tool.blurb}`,
        run: () => openTool(tool.id),
      }),
    );

    const quickCmds: PaletteCommand[] = [
      {
        id: "action:straighten",
        label: "Nắn thẳng ảnh (Straighten)",
        group: "Công cụ nhanh",
        keywords: "straighten xoay goc nghieng chan troi",
        icon: Crop,
        run: () => {
          openTool("crop");
          window.setTimeout(
            () =>
              window.dispatchEvent(
                new CustomEvent("it:crop-tab", { detail: "straighten" }),
              ),
            30,
          );
        },
      },
      {
        id: "action:perspective",
        label: "Chỉnh phối cảnh 4 góc (Perspective)",
        group: "Công cụ nhanh",
        keywords: "perspective phoi canh duoi thang tai lieu 4 goc",
        icon: Crop,
        run: () => {
          openTool("crop");
          window.setTimeout(
            () =>
              window.dispatchEvent(
                new CustomEvent("it:crop-tab", { detail: "perspective" }),
              ),
            30,
          );
        },
      },
      {
        id: "action:qr",
        label: "Tạo & chèn mã QR",
        group: "Công cụ nhanh",
        keywords: "qr code ma qr barcode link",
        icon: QrCode,
        disabled: !hasDoc,
        run: () => {
          openTool("edit");
          window.setTimeout(
            () => window.dispatchEvent(new CustomEvent("it:open-qr")),
            30,
          );
        },
      },
      {
        id: "mode:eyedropper",
        label: "Hút màu trên ảnh (Eyedropper)",
        group: "Chế độ Edit",
        keywords: "eyedropper color picker hut mau hex palette",
        shortcut: "I",
        icon: Pipette,
        run: () => {
          openTool("edit");
          setMode("eyedropper");
        },
      },
      {
        id: "mode:select",
        label: "Chế độ Chọn",
        group: "Chế độ Edit",
        shortcut: "V",
        icon: MousePointer2,
        run: () => setMode("select"),
      },
      {
        id: "mode:brush",
        label: "Chế độ Vẽ tay",
        group: "Chế độ Edit",
        shortcut: "B",
        icon: Brush,
        run: () => {
          openTool("edit");
          setMode("brush");
        },
      },
      {
        id: "mode:shape",
        label: "Chế độ Vẽ hình",
        group: "Chế độ Edit",
        shortcut: "S",
        icon: Shapes,
        run: () => {
          openTool("edit");
          setMode("shape");
        },
      },
      {
        id: "mode:pan",
        label: "Chế độ Di chuyển canvas",
        group: "Chế độ Edit",
        shortcut: "H",
        icon: Hand,
        run: () => setMode("pan"),
      },
      {
        id: "edit:undo",
        label: "Hoàn tác",
        group: "Chỉnh sửa",
        shortcut: "Ctrl/Cmd+Z",
        icon: Undo2,
        disabled: !canUndo,
        run: () => {
          if (active) undoPending(active.key);
        },
      },
      {
        id: "edit:redo",
        label: "Làm lại",
        group: "Chỉnh sửa",
        shortcut: "Ctrl/Cmd+Shift+Z",
        icon: Redo2,
        disabled: !canRedo,
        run: () => {
          if (active) redoPending(active.key);
        },
      },
      {
        id: "edit:rot-left",
        label: "Xoay trái 90°",
        group: "Chỉnh sửa",
        icon: RotateCcw,
        disabled: !hasDoc,
        run: () => runRotate("rotL", "Xoay trái 90°"),
      },
      {
        id: "edit:rot-right",
        label: "Xoay phải 90°",
        group: "Chỉnh sửa",
        icon: RotateCw,
        disabled: !hasDoc,
        run: () => runRotate("rotR", "Xoay phải 90°"),
      },
      {
        id: "edit:flip-h",
        label: "Lật ngang",
        group: "Chỉnh sửa",
        icon: FlipHorizontal,
        disabled: !hasDoc,
        run: () => runRotate("flipH", "Lật ngang"),
      },
      {
        id: "edit:flip-v",
        label: "Lật dọc",
        group: "Chỉnh sửa",
        icon: FlipVertical,
        disabled: !hasDoc,
        run: () => runRotate("flipV", "Lật dọc"),
      },
      {
        id: "file:download",
        label: "Tải ảnh hiện tại",
        group: "Tệp & Xuất",
        shortcut: "Ctrl/Cmd+S",
        icon: Download,
        disabled: !activeExportFile && !active,
        run: () => {
          const f = activeExportFile ?? active?.file;
          if (f) saveFile(f);
        },
      },
      {
        id: "file:download-zip",
        label: "Tải tất cả ảnh (.zip)",
        group: "Tệp & Xuất",
        shortcut: "Ctrl/Cmd+Shift+S",
        icon: Archive,
        disabled: pending.length === 0,
        run: () => void saveAll(pending.map((item) => item.file)),
      },
      {
        id: "view:agent",
        label: "Mở/đóng Trợ lý AI (Gemini)",
        group: "Giao diện",
        keywords: "ai assistant gemini agent",
        shortcut: "Ctrl/Cmd+K",
        icon: Sparkles,
        run: () => toggleAgent(),
      },
      {
        id: "view:history",
        label: "Mở lịch sử chỉnh sửa",
        group: "Giao diện",
        icon: ListRestart,
        run: onOpenHistory,
      },
      {
        id: "view:shortcuts",
        label: "Mở bảng phím tắt",
        group: "Giao diện",
        shortcut: "?",
        icon: Keyboard,
        run: onOpenHelp,
      },
    ];

    return [...quickCmds, ...toolCmds];
  }, [
    active,
    activeExportFile,
    openTool,
    pending,
    redoPending,
    replacePending,
    setMode,
    toggleAgent,
    undoPending,
    onOpenHelp,
    onOpenHistory,
  ]);

  const filtered = useMemo(() => {
    const q = normalizeVi(query);
    if (!q) return commands;
    const tokens = q.split(/\s+/).filter(Boolean);
    return commands.filter((cmd) => {
      const hay = normalizeVi(`${cmd.label} ${cmd.group} ${cmd.keywords ?? ""}`);
      return tokens.every((tok) => hay.includes(tok));
    });
  }, [commands, query]);

  useEffect(() => {
    setCursor(0);
  }, [query]);

  if (!open) return null;

  function runCommand(cmd: PaletteCommand | undefined) {
    if (!cmd || cmd.disabled) return;
    onClose();
    void cmd.run();
  }

  return (
    <div
      className="shortcut-overlay cmd-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Bảng lệnh nhanh"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="cmd-palette">
        <div className="cmd-input-wrap">
          <Search size={15} className="cmd-search-icon" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            className="cmd-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm công cụ, lệnh layer, phím tắt… (hỗ trợ không dấu)"
            aria-label="Tìm lệnh"
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                onClose();
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                setCursor((i) => (filtered.length ? (i + 1) % filtered.length : 0));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setCursor((i) =>
                  filtered.length ? (i - 1 + filtered.length) % filtered.length : 0,
                );
              } else if (e.key === "Enter") {
                e.preventDefault();
                runCommand(filtered[cursor]);
              }
            }}
          />
          <kbd className="cmd-esc">Esc</kbd>
        </div>

        <div className="cmd-list" role="listbox" aria-label="Danh sách lệnh">
          {filtered.length === 0 ? (
            <div className="cmd-empty">Không tìm thấy lệnh phù hợp.</div>
          ) : (
            filtered.map((cmd, idx) => (
              <button
                key={cmd.id}
                type="button"
                role="option"
                aria-selected={idx === cursor}
                disabled={cmd.disabled}
                className={`cmd-item${idx === cursor ? " active" : ""}`}
                onMouseEnter={() => setCursor(idx)}
                onClick={() => runCommand(cmd)}
              >
                <span className="cmd-item-left">
                  {cmd.icon && <cmd.icon size={14} aria-hidden="true" />}
                  <span className="cmd-item-label">{cmd.label}</span>
                  <span className="cmd-item-group">{cmd.group}</span>
                </span>
                {cmd.shortcut && <kbd className="cmd-kbd">{cmd.shortcut}</kbd>}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
