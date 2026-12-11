import { NavLink, Outlet, useLocation } from "react-router-dom";
import { History, Infinity as InfinityIcon, Keyboard, ListRestart } from "lucide-react";
import { useEffect, useState } from "react";
import { useAppState } from "../state";
import { useEditor } from "../editor-context";
import { useFiles } from "../files";
import { isBackground } from "../lib/layers";
import { backgroundFile } from "../lib/render-layers";
import { usePreview } from "../preview-context";
import { useShortcuts } from "../shortcuts-context";
import { useToolMode } from "../tool-mode-context";
import { GROUP_LABELS, GROUP_ORDER, QUICK_TOOL_IDS, TOOLS, toolsByGroup } from "../tools";
import { ToolIcon } from "../icons";
import DownloadButton from "./DownloadButton";
import ShortcutHelp from "./ShortcutHelp";
import HistoryPanel from "./HistoryPanel";
import { saveAll, saveFile } from "../lib/download";

const PAGE_TITLES: Record<string, string> = {
  "/history": "Lịch sử",
  "/privacy": "Dữ liệu",
  "/licenses": "Giấy phép",
};

export default function Layout() {
  const { state } = useAppState();
  const { toolId, openTool } = useEditor();
  const { pending, active, undoPending, redoPending, setActiveKey } = useFiles();
  const { previewFile } = usePreview();
  const { setMode } = useToolMode();
  const location = useLocation();
  const [helpOpen, setHelpOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const { usage } = state;

  const activeIndex = active ? pending.findIndex((item) => item.key === active.key) : -1;

  useShortcuts(
    "global",
    [
      {
        keys: "mod+z",
        label: "Hoàn tác",
        handler: () => active && undoPending(active.key),
      },
      {
        keys: "mod+shift+z",
        label: "Làm lại",
        handler: () => active && redoPending(active.key),
      },
      {
        keys: "mod+y",
        label: "Làm lại",
        handler: () => active && redoPending(active.key),
      },
      {
        keys: "mod+s",
        label: "Tải ảnh hiện tại",
        handler: () => {
          const file = previewFile ?? active?.file;
          if (file) saveFile(file);
        },
      },
      {
        keys: "mod+shift+s",
        label: "Tải tất cả (.zip)",
        handler: () => void saveAll(pending.map((item) => item.file)),
      },
      {
        keys: "alt+arrowleft",
        label: "Ảnh trước",
        handler: () => {
          if (activeIndex > 0) setActiveKey(pending[activeIndex - 1]!.key);
        },
      },
      {
        keys: "alt+arrowright",
        label: "Ảnh sau",
        handler: () => {
          if (activeIndex >= 0 && activeIndex < pending.length - 1) {
            setActiveKey(pending[activeIndex + 1]!.key);
          }
        },
      },
      {
        keys: "?",
        label: "Mở/đóng phím tắt",
        handler: () => setHelpOpen((value) => !value),
      },
      { keys: "v", label: "Chế độ chọn", handler: () => setMode("select") },
      {
        keys: "b",
        label: "Chế độ vẽ tay (Edit)",
        handler: () => {
          if (toolId === "edit") setMode("brush");
        },
      },
      { keys: "h", label: "Chế độ di chuyển", handler: () => setMode("pan") },
      ...QUICK_TOOL_IDS.map((id, index) => ({
        keys: `alt+${index + 1}`,
        label: `Mở ${TOOLS.find((tool) => tool.id === id)?.title ?? id}`,
        handler: () => openTool(id),
      })),
    ],
    0,
  );

  useShortcuts(
    "help",
    [
      {
        keys: "escape",
        label: "Đóng phím tắt",
        allowInInput: true,
        handler: () => setHelpOpen(false),
      },
    ],
    50,
  );

  const isEditor = location.pathname === "/editor";
  const activeTool = TOOLS.find((tool) => tool.id === toolId);

  const title = isEditor
    ? (activeTool?.title ?? "Editor")
    : (PAGE_TITLES[location.pathname] ?? "Trang chủ");

  const remainingLabel =
    usage.remaining === null ? "Không giới hạn" : `${usage.remaining}/${usage.limit} lượt`;

  // Header tải đúng ảnh đã áp mask xoá nền, kể cả khi chưa commit.
  const [maskedActive, setMaskedActive] = useState<File | null>(null);
  const [maskedAll, setMaskedAll] = useState<{ blob: Blob; name: string }[]>([]);
  useEffect(() => {
    let cancelled = false;
    const bg = active?.layers.find(isBackground);
    if (!active || !bg?.maskUrl) {
      setMaskedActive(null);
    } else {
      backgroundFile(active)
        .then((file) => {
          if (!cancelled) setMaskedActive(file);
        })
        .catch(() => {
          if (!cancelled) setMaskedActive(null);
        });
    }

    Promise.all(
      pending.map(async (item) => {
        const itemBg = item.layers.find(isBackground);
        if (!itemBg?.maskUrl) return { blob: item.file, name: item.file.name };
        try {
          const file = await backgroundFile(item);
          return { blob: file, name: file.name };
        } catch {
          return { blob: item.file, name: item.file.name };
        }
      }),
    ).then((items) => {
      if (!cancelled) setMaskedAll(items);
    });

    return () => {
      cancelled = true;
    };
  }, [active, pending]);

  return (
    <div className="app">
      <aside className="rail">
        <NavLink to="/" className="rail-brand" title="Trang chủ">
          IT
        </NavLink>

        {GROUP_ORDER.map((group) => {
          const tools = toolsByGroup(group).filter(
            (tool) => !QUICK_TOOL_IDS.includes(tool.id),
          );
          if (tools.length === 0) return null;
          return (
            <div className="rail-group" key={group}>
              {tools.map((tool) => (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => openTool(tool.id)}
                  title={`${GROUP_LABELS[group]} · ${tool.title}`}
                  aria-label={tool.title}
                  aria-pressed={isEditor && toolId === tool.id}
                  className={`rail-btn${isEditor && toolId === tool.id ? " active" : ""}`}
                >
                  <ToolIcon id={tool.id} size={18} />
                </button>
              ))}
            </div>
          );
        })}

        <div className="rail-group rail-foot">
          <NavLink
            to="/history"
            title="Lịch sử"
            aria-label="Lịch sử"
            className={({ isActive }) => `rail-btn${isActive ? " active" : ""}`}
          >
            <History size={18} strokeWidth={1.75} />
          </NavLink>
        </div>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <div className="crumb">
            <span>Image Tools</span>
            <span>/</span>
            <b>{title}</b>
          </div>
          <div className="top-actions">
            <button
              type="button"
              className="zoom-btn"
              onClick={() => setHistoryOpen(true)}
              title="Lịch sử chỉnh sửa"
              aria-label="Lịch sử chỉnh sửa"
            >
              <ListRestart size={15} />
            </button>
            <button
              type="button"
              className="zoom-btn"
              onClick={() => setHelpOpen(true)}
              title="Phím tắt (?)"
              aria-label="Phím tắt"
            >
              <Keyboard size={15} />
            </button>
            {isEditor && active && (
              <DownloadButton
                file={previewFile ?? maskedActive ?? active.file}
                all={maskedAll.length > 0 ? maskedAll : pending.map((item) => ({ blob: item.file, name: item.file.name }))}
                compact
                placement="down"
              />
            )}
            <div className="quota-chip" title="Lượt xử lý còn lại hôm nay">
              <InfinityIcon size={13} strokeWidth={2} aria-hidden="true" />
              {remainingLabel}
            </div>
          </div>
        </header>

        <div className={`page-area${isEditor ? " flush" : ""}`}>
          <Outlet />
        </div>
      </div>

      <ShortcutHelp open={helpOpen} onClose={() => setHelpOpen(false)} />
      <HistoryPanel open={historyOpen} onClose={() => setHistoryOpen(false)} />
    </div>
  );
}
