import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { Command, History, Infinity as InfinityIcon, Keyboard, ListRestart, WandSparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAppState } from "../state";
import { useEditor } from "../editor-context";
import { useFiles, type PendingFile } from "../files";
import { isBackground } from "../lib/layers";
import { backgroundFile, flattenDocument } from "../lib/render-layers";
import { usePreview } from "../preview-context";
import { useShortcuts } from "../shortcuts-context";
import { useToolMode } from "../tool-mode-context";
import { GROUP_ORDER, QUICK_TOOL_IDS, hubToolIdOf, isEditorPath } from "../tools";
import { useTools } from "../i18n/useTools";
import { useI18n } from "../i18n/I18nProvider";
import LanguageSwitch from "./LanguageSwitch";
import { usePageMeta } from "../seo";
import { ToolIcon } from "../icons";
import { BrandMark } from "./BrandLogo";
import DownloadButton from "./DownloadButton";
import ShortcutHelp from "./ShortcutHelp";
import HistoryPanel from "./HistoryPanel";
import CommandPalette from "./CommandPalette";
import AgentPanel from "../agent/AgentPanel";
import { useAgent } from "../agent/agent-context";
import StatusFooter from "./StatusFooter";
import { saveAll, saveFile } from "../lib/download";

export default function Layout() {
  const { state } = useAppState();
  const { t, path: localize, basePath } = useI18n();
  const tools = useTools();
  const { toolId, openTool } = useEditor();
  const activeHubId = hubToolIdOf(toolId);
  const { pending, active, undoPending, redoPending, setActiveKey } = useFiles();
  const { previewFile } = usePreview();
  const { setMode } = useToolMode();
  const { toggle: toggleAgent } = useAgent();
  const location = useLocation();
  const [helpOpen, setHelpOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const { usage } = state;

  const activeIndex = active ? pending.findIndex((item) => item.key === active.key) : -1;

  useShortcuts(
    "global",
    [
      {
        keys: "mod+z",
        label: t("editor.shortcuts.global.undo"),
        handler: () => active && undoPending(active.key),
      },
      {
        keys: "mod+shift+z",
        label: t("editor.shortcuts.global.redo"),
        handler: () => active && redoPending(active.key),
      },
      {
        keys: "mod+y",
        label: t("editor.shortcuts.global.redo"),
        handler: () => active && redoPending(active.key),
      },
      {
        keys: "mod+s",
        label: t("editor.shortcuts.global.downloadCurrent"),
        handler: () => {
          const file = previewFile ?? active?.file;
          if (file) saveFile(file);
        },
      },
      {
        keys: "mod+shift+s",
        label: t("editor.shortcuts.global.downloadAll"),
        handler: () => void saveAll(pending.map((item) => item.file)),
      },
      {
        keys: "mod+k",
        label: t("editor.shortcuts.global.toggleAgent"),
        allowInInput: true,
        handler: () => {
          if (isEditorPath(location.pathname)) toggleAgent();
        },
      },
      {
        keys: "mod+shift+p",
        label: t("editor.shortcuts.global.togglePalette"),
        allowInInput: true,
        handler: () => setPaletteOpen((value) => !value),
      },
      {
        keys: "alt+arrowleft",
        label: t("editor.shortcuts.global.prevImage"),
        handler: () => {
          if (activeIndex > 0) setActiveKey(pending[activeIndex - 1]!.key);
        },
      },
      {
        keys: "alt+arrowright",
        label: t("editor.shortcuts.global.nextImage"),
        handler: () => {
          if (activeIndex >= 0 && activeIndex < pending.length - 1) {
            setActiveKey(pending[activeIndex + 1]!.key);
          }
        },
      },
      {
        keys: "?",
        label: t("editor.shortcuts.global.toggleHelp"),
        handler: () => setHelpOpen((value) => !value),
      },
      { keys: "v", label: t("editor.shortcuts.global.selectMode"), handler: () => setMode("select") },
      {
        keys: "b",
        label: t("editor.shortcuts.global.brushMode"),
        handler: () => {
          if (toolId === "edit") setMode("brush");
        },
      },
      {
        keys: "c",
        label: t("editor.shortcuts.global.cloneStamp"),
        handler: () => openTool("clone"),
      },
      {
        keys: "j",
        label: t("editor.shortcuts.global.spotHealing"),
        handler: () => openTool("retouch"),
      },
      {
        keys: "s",
        label: t("editor.shortcuts.global.shapeMode"),
        handler: () => {
          if (toolId === "edit") setMode("shape");
        },
      },
      {
        keys: "i",
        label: t("editor.shortcuts.global.eyedropper"),
        handler: () => {
          if (toolId === "edit") setMode("eyedropper");
        },
      },
      {
        keys: "m",
        label: t("editor.shortcuts.global.marquee"),
        handler: () => {
          if (toolId === "edit") setMode("marquee");
        },
      },
      {
        keys: "shift+m",
        label: t("editor.shortcuts.global.ellipse"),
        handler: () => {
          if (toolId === "edit") setMode("ellipse");
        },
      },
      {
        keys: "l",
        label: t("editor.shortcuts.global.lasso"),
        handler: () => {
          if (toolId === "edit") setMode("lasso");
        },
      },
      {
        keys: "w",
        label: t("editor.shortcuts.global.wand"),
        handler: () => {
          if (toolId === "edit") setMode("wand");
        },
      },
      { keys: "h", label: t("editor.shortcuts.global.panMode"), handler: () => setMode("pan") },
      ...QUICK_TOOL_IDS.map((id, index) => ({
        keys: `alt+${index + 1}`,
        label: `${t("shell.open")} ${tools.find((tool) => tool.id === id)?.title ?? id}`,
        handler: () => openTool(id),
      })),
    ],
    0,
  );

  useShortcuts(
    "help",
    helpOpen
      ? [
          {
            keys: "escape",
            label: t("editor.shortcuts.global.closeHelp"),
            allowInInput: true,
            handler: () => setHelpOpen(false),
          },
        ]
      : [],
    50,
  );

  const isEditor = isEditorPath(location.pathname);
  const activeTool = tools.find((tool) => tool.id === toolId);

  usePageMeta(location.pathname, toolId);

  function openDesignTools() {
    if (isEditor && toolId === "edit") {
      window.dispatchEvent(new CustomEvent("it:open-design", { detail: { tab: "templates" } }));
      return;
    }
    try {
      localStorage.setItem("it_design_open", "templates");
    } catch {
      /* bỏ qua */
    }
    openTool("edit");
  }

  const title = isEditor
    ? (activeTool?.title ?? t("shell.pageEditor"))
    : basePath === "/history"
      ? t("shell.pageHistory")
      : basePath === "/privacy"
        ? t("shell.pagePrivacy")
        : basePath === "/licenses"
          ? t("shell.pageLicenses")
          : t("shell.pageHome");

  const remainingLabel =
    usage.remaining === null
      ? t("shell.quotaUnlimited")
      : t("shell.quotaRemaining", { remaining: usage.remaining, limit: usage.limit });

  // Header tải đúng ảnh đã áp mask / layer (kể cả kết quả AI), không chỉ file gốc.
  // Gộp debounce + bỏ qua thay đổi chỉ chọn layer để không flatten lại toàn ảnh liên tục.
  const [exportActive, setExportActive] = useState<File | null>(null);
  const [exportAll, setExportAll] = useState<{ blob: Blob; name: string }[]>([]);
  const exportDepsRef = useRef<{
    activeKey: string | null;
    items: { key: string; file: File; layers: unknown; groups: unknown }[];
  } | null>(null);
  const exportTimerRef = useRef<number | null>(null);
  const exportTokenRef = useRef(0);

  useEffect(() => {
    const refs = pending.map((item) => ({
      key: item.key,
      file: item.file,
      layers: item.layers,
      groups: item.groups,
    }));
    const prev = exportDepsRef.current;
    const sameContent =
      prev !== null &&
      prev.activeKey === (active?.key ?? null) &&
      prev.items.length === refs.length &&
      refs.every((item, index) => {
        const before = prev.items[index];
        return (
          Boolean(before) &&
          before!.key === item.key &&
          before!.file === item.file &&
          before!.layers === item.layers &&
          before!.groups === item.groups
        );
      });
    if (sameContent) return;
    exportDepsRef.current = { activeKey: active?.key ?? null, items: refs };
    exportTokenRef.current += 1;
    const token = exportTokenRef.current;
    if (exportTimerRef.current !== null) {
      window.clearTimeout(exportTimerRef.current);
      exportTimerRef.current = null;
    }
    if (!active) {
      setExportActive(null);
      setExportAll([]);
      return;
    }
    exportTimerRef.current = window.setTimeout(() => {
      exportTimerRef.current = null;
      if (exportTokenRef.current !== token) return;
      async function exportFile(item: PendingFile): Promise<File> {
        const background = item.layers.find(isBackground);
        if (!background) return item.file;
        const hasVisibleOverlay = item.layers.some(
          (layer) => !isBackground(layer) && !layer.hidden,
        );
        if (hasVisibleOverlay || background.hidden) return flattenDocument(item);
        if (background.maskUrl) return backgroundFile(item);
        return item.file;
      }
      const activeDoc = active!;
      void exportFile(activeDoc)
        .then(async (activeFile) => {
          if (exportTokenRef.current !== token) return;
          setExportActive(activeFile);
          if (pending.length <= 1) {
            setExportAll([{ blob: activeFile, name: activeFile.name }]);
            return;
          }
          const items = await Promise.all(
            pending.map(async (item) => {
              if (item.key === activeDoc.key) {
                return { blob: activeFile, name: activeFile.name };
              }
              try {
                const file = await exportFile(item);
                return { blob: file, name: file.name };
              } catch {
                return { blob: item.file, name: item.file.name };
              }
            }),
          );
          if (exportTokenRef.current === token) setExportAll(items);
        })
        .catch(() => {
          if (exportTokenRef.current === token) setExportActive(null);
        });
    }, 550);
  }, [active, pending]);

  useEffect(
    () => () => {
      if (exportTimerRef.current !== null) {
        window.clearTimeout(exportTimerRef.current);
      }
      exportTokenRef.current += 1;
    },
    [],
  );

  return (
    <div className="app">
      <aside className="rail">
        <NavLink to={localize("/")} className="rail-brand" title={`Image Tools — ${t("shell.home")}`} aria-label={`Image Tools — ${t("shell.home")}`}>
          <BrandMark size={34} />
        </NavLink>

        <button
          type="button"
          className="rail-btn rail-design-btn"
          onClick={openDesignTools}
          title={t("shell.design")}
          aria-label={t("shell.design")}
        >
          <WandSparkles size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>

        {GROUP_ORDER.map((group) => {
          const groupTools = tools.filter(
            (tool) =>
              tool.group === group &&
              !tool.hidden &&
              !QUICK_TOOL_IDS.includes(tool.id),
          );
          if (groupTools.length === 0) return null;
          return (
            <div className="rail-group" key={group}>
              {groupTools.map((tool) => (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => openTool(tool.id)}
                  title={`${t(`groups.${group}`)} · ${tool.title}`}
                  aria-label={tool.title}
                  aria-pressed={isEditor && activeHubId === tool.id}
                  className={`rail-btn${isEditor && activeHubId === tool.id ? " active" : ""}`}
                >
                  <ToolIcon id={tool.id} size={18} />
                </button>
              ))}
            </div>
          );
        })}

        <div className="rail-group rail-foot">
          <NavLink
            to={localize("/history")}
            title={t("shell.history")}
            aria-label={t("shell.history")}
            className={({ isActive }) => `rail-btn${isActive ? " active" : ""}`}
          >
            <History size={18} strokeWidth={1.75} />
          </NavLink>
        </div>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <div className="crumb">
            <Link to={localize("/")} className="crumb-brand">
              Image Tools
            </Link>
            <span>/</span>
            {isEditor ? (
              <h1 className="crumb-title">{title}</h1>
            ) : (
              <span className="crumb-title">{title}</span>
            )}
          </div>
          <div className="top-actions">
            <button
              type="button"
              className="zoom-btn"
              onClick={() => setPaletteOpen(true)}
              title={t("shell.commandPalette")}
              aria-label={t("shell.commandPalette")}
            >
              <Command size={15} />
            </button>
            <button
              type="button"
              className="zoom-btn"
              onClick={() => setHistoryOpen(true)}
              title={t("shell.historyPanel")}
              aria-label={t("shell.historyPanel")}
            >
              <ListRestart size={15} />
            </button>
            <button
              type="button"
              className="zoom-btn"
              onClick={() => setHelpOpen(true)}
              title={t("shell.shortcuts")}
              aria-label={t("shell.shortcuts")}
            >
              <Keyboard size={15} />
            </button>
            <LanguageSwitch />
            {isEditor && active && (
              <DownloadButton
                file={previewFile ?? exportActive ?? active.file}
                all={exportAll.length > 0 ? exportAll : pending.map((item) => ({ blob: item.file, name: item.file.name }))}
                doc={active}
                compact
                placement="down"
              />
            )}
            <div className="quota-chip" title={t("shell.quotaTitle")}>
              <InfinityIcon size={13} strokeWidth={2} aria-hidden="true" />
              {remainingLabel}
            </div>
          </div>
        </header>

        <div className={`page-area${isEditor ? " flush" : ""}`}>
          <Outlet />
        </div>

        {!isEditor && <StatusFooter />}
      </div>

      <ShortcutHelp open={helpOpen} onClose={() => setHelpOpen(false)} />
      <HistoryPanel open={historyOpen} onClose={() => setHistoryOpen(false)} />
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onOpenHistory={() => setHistoryOpen(true)}
        onOpenHelp={() => setHelpOpen(true)}
        activeExportFile={previewFile ?? exportActive ?? active?.file ?? null}
      />
      {isEditor && <AgentPanel />}
    </div>
  );
}
