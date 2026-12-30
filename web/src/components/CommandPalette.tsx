import { useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  Bandage,
  Brush,
  CircleDashed,
  Crop,
  Download,
  Eraser,
  FlipHorizontal,
  FlipVertical,
  Grid3x3,
  Hand,
  Keyboard,
  Lasso,
  ListChecks,
  ListRestart,
  MousePointer2,
  PaintBucket,
  Pipette,
  QrCode,
  Redo2,
  RotateCcw,
  RotateCw,
  Ruler,
  Scissors,
  Search,
  Shapes,
  SlidersHorizontal,
  Sparkles,
  SquareDashedMousePointer,
  Stamp,
  Undo2,
  WandSparkles,
  type LucideIcon,
} from "lucide-react";
import { useEditor } from "../editor-context";
import { useTools } from "../i18n/useTools";
import { useI18n } from "../i18n/I18nProvider";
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
    .replace(/[\u0111\u0110]/g, "d")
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
  const { openTool, toolId } = useEditor();
  const { pending, active, undoPending, redoPending, replacePending } = useFiles();
  const { setMode } = useToolMode();
  const { toggle: toggleAgent } = useAgent();

  const { t } = useI18n();
  const allTools = useTools();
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

    const toolCmds: PaletteCommand[] = allTools.filter(
      (tool) => tool.id !== "convert",
    ).map((tool) => ({
      id: `tool:${tool.id}`,
      label: tool.title,
      group: t(`groups.${tool.group}`),
      keywords: `${tool.id} ${tool.short} ${tool.blurb}`,
      run: () => openTool(tool.id),
    }));

    const quickCmds: PaletteCommand[] = [
      {
        id: "action:straighten",
        label: t("editor.commands.items.straighten"),
        group: t("editor.commands.groups.quickTools"),
        keywords: t("editor.commands.items.straightenKw"),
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
        label: t("editor.commands.items.perspective"),
        group: t("editor.commands.groups.quickTools"),
        keywords: t("editor.commands.items.perspectiveKw"),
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
        label: t("editor.commands.items.qr"),
        group: t("editor.commands.groups.quickTools"),
        keywords: t("editor.commands.items.qrKw"),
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
        label: t("editor.commands.items.eyedropper"),
        group: t("editor.commands.groups.editMode"),
        keywords: t("editor.commands.items.eyedropperKw"),
        shortcut: "I",
        icon: Pipette,
        run: () => {
          openTool("edit");
          setMode("eyedropper");
        },
      },
      {
        id: "mode:select",
        label: t("editor.commands.items.select"),
        group: t("editor.commands.groups.editMode"),
        shortcut: "V",
        icon: MousePointer2,
        run: () => setMode("select"),
      },
      {
        id: "mode:brush",
        label: t("editor.commands.items.brush"),
        group: t("editor.commands.groups.editMode"),
        shortcut: "B",
        icon: Brush,
        run: () => {
          openTool("edit");
          setMode("brush");
        },
      },
      {
        id: "mode:clone",
        label: t("editor.commands.items.clone"),
        group: t("editor.commands.groups.retouch"),
        keywords: t("editor.commands.items.cloneKw"),
        shortcut: "C",
        icon: Stamp,
        run: () => openTool("clone"),
      },
      {
        id: "mode:heal",
        label: t("editor.commands.items.heal"),
        group: t("editor.commands.groups.retouch"),
        keywords: t("editor.commands.items.healKw"),
        shortcut: "J",
        icon: Bandage,
        run: () => openTool("retouch"),
      },
      {
        id: "action:genfill",
        label: t("editor.commands.items.genfill"),
        group: t("editor.commands.groups.aiRetouch"),
        keywords: t("editor.commands.items.genfillKw"),
        icon: Sparkles,
        disabled: !hasDoc,
        run: () => {
          openTool("edit");
          window.setTimeout(
            () => window.dispatchEvent(new CustomEvent("it:open-genfill")),
            30,
          );
        },
      },
      {
        id: "action:replace-bg",
        label: t("editor.commands.items.replaceBg"),
        group: t("editor.commands.groups.aiRetouch"),
        keywords: t("editor.commands.items.replaceBgKw"),
        icon: Eraser,
        run: () => {
          openTool("remove-bg");
          window.setTimeout(
            () =>
              window.dispatchEvent(
                new CustomEvent("it:bg-tab", { detail: "replace" }),
              ),
            30,
          );
        },
      },
      {
        id: "action:portrait",
        label: t("editor.commands.items.portrait"),
        group: t("editor.commands.groups.aiRetouch"),
        keywords: t("editor.commands.items.portraitKw"),
        icon: Sparkles,
        run: () => openTool("portrait"),
      },
      {
        id: "action:batch",
        label: t("editor.commands.items.batch"),
        group: t("editor.commands.groups.aiRetouch"),
        keywords: t("editor.commands.items.batchKw"),
        icon: ListChecks,
        run: () => openTool("batch"),
      },
      {
        id: "mode:shape",
        label: t("editor.commands.items.shape"),
        group: t("editor.commands.groups.editMode"),
        shortcut: "S",
        icon: Shapes,
        run: () => {
          openTool("edit");
          setMode("shape");
        },
      },
      {
        id: "mode:pan",
        label: t("editor.commands.items.pan"),
        group: t("editor.commands.groups.editMode"),
        shortcut: "H",
        icon: Hand,
        run: () => setMode("pan"),
      },
      {
        id: "edit:undo",
        label: t("editor.commands.items.undo"),
        group: t("editor.commands.groups.editing"),
        shortcut: "Ctrl/Cmd+Z",
        icon: Undo2,
        disabled: !canUndo,
        run: () => {
          if (active) undoPending(active.key);
        },
      },
      {
        id: "edit:redo",
        label: t("editor.commands.items.redo"),
        group: t("editor.commands.groups.editing"),
        shortcut: "Ctrl/Cmd+Shift+Z",
        icon: Redo2,
        disabled: !canRedo,
        run: () => {
          if (active) redoPending(active.key);
        },
      },
      {
        id: "edit:rot-left",
        label: t("editor.commands.items.rotLeft"),
        group: t("editor.commands.groups.editing"),
        icon: RotateCcw,
        disabled: !hasDoc,
        run: () => runRotate("rotL", t("editor.actions.rotateLeft")),
      },
      {
        id: "edit:rot-right",
        label: t("editor.commands.items.rotRight"),
        group: t("editor.commands.groups.editing"),
        icon: RotateCw,
        disabled: !hasDoc,
        run: () => runRotate("rotR", t("editor.actions.rotateRight")),
      },
      {
        id: "edit:flip-h",
        label: t("editor.commands.items.flipH"),
        group: t("editor.commands.groups.editing"),
        icon: FlipHorizontal,
        disabled: !hasDoc,
        run: () => runRotate("flipH", t("editor.actions.flipHorizontal")),
      },
      {
        id: "edit:flip-v",
        label: t("editor.commands.items.flipV"),
        group: t("editor.commands.groups.editing"),
        icon: FlipVertical,
        disabled: !hasDoc,
        run: () => runRotate("flipV", t("editor.actions.flipVertical")),
      },
      {
        id: "file:download",
        label: t("editor.commands.items.download"),
        group: t("editor.commands.groups.fileExport"),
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
        label: t("editor.commands.items.downloadZip"),
        group: t("editor.commands.groups.fileExport"),
        shortcut: "Ctrl/Cmd+Shift+S",
        icon: Archive,
        disabled: pending.length === 0,
        run: () => void saveAll(pending.map((item) => item.file)),
      },
      {
        id: "view:agent",
        label: t("editor.commands.items.agent"),
        group: t("editor.commands.groups.view"),
        keywords: t("editor.commands.items.agentKw"),
        shortcut: "Ctrl/Cmd+K",
        icon: Sparkles,
        run: () => toggleAgent(),
      },
      {
        id: "view:history",
        label: t("editor.commands.items.history"),
        group: t("editor.commands.groups.view"),
        icon: ListRestart,
        run: onOpenHistory,
      },
      {
        id: "view:shortcuts",
        label: t("editor.commands.items.shortcuts"),
        group: t("editor.commands.groups.view"),
        shortcut: "?",
        icon: Keyboard,
        run: onOpenHelp,
      },
    ];

    const editAction = (action: string) => {
      window.dispatchEvent(new CustomEvent("it:compose-action", { detail: action }));
    };
    const openExport = (detail: Record<string, unknown>) => {
      window.dispatchEvent(new CustomEvent("it:open-export", { detail }));
    };

    const composeCmds: PaletteCommand[] =
      toolId === "edit"
        ? [
            {
              id: "selection:marquee",
              label: t("editor.commands.items.marquee"),
              group: t("editor.commands.groups.selection"),
              keywords: t("editor.commands.items.marqueeKw"),
              icon: SquareDashedMousePointer,
              shortcut: "M",
              run: () => setMode("marquee"),
            },
            {
              id: "selection:ellipse",
              label: t("editor.commands.items.ellipse"),
              group: t("editor.commands.groups.selection"),
              keywords: t("editor.commands.items.ellipseKw"),
              icon: CircleDashed,
              shortcut: "Shift+M",
              run: () => setMode("ellipse"),
            },
            {
              id: "selection:lasso",
              label: t("editor.commands.items.lasso"),
              group: t("editor.commands.groups.selection"),
              keywords: t("editor.commands.items.lassoKw"),
              icon: Lasso,
              shortcut: "L",
              run: () => setMode("lasso"),
            },
            {
              id: "selection:wand",
              label: t("editor.commands.items.wand"),
              group: t("editor.commands.groups.selection"),
              keywords: t("editor.commands.items.wandKw"),
              icon: WandSparkles,
              shortcut: "W",
              run: () => setMode("wand"),
            },
            {
              id: "selection:select-all",
              label: t("editor.commands.items.selectAll"),
              group: t("editor.commands.groups.selection"),
              keywords: t("editor.commands.items.selectAllKw"),
              icon: MousePointer2,
              shortcut: "Ctrl/Cmd+A",
              run: () => editAction("select-all"),
            },
            {
              id: "selection:deselect",
              label: t("editor.commands.items.deselect"),
              group: t("editor.commands.groups.selection"),
              keywords: t("editor.commands.items.deselectKw"),
              icon: MousePointer2,
              shortcut: "Esc",
              run: () => editAction("deselect"),
            },
            {
              id: "selection:fill",
              label: t("editor.commands.items.fill"),
              group: t("editor.commands.groups.selection"),
              keywords: t("editor.commands.items.fillKw"),
              icon: PaintBucket,
              run: () => editAction("fill"),
            },
            {
              id: "selection:gradient",
              label: t("editor.commands.items.gradient"),
              group: t("editor.commands.groups.selection"),
              keywords: t("editor.commands.items.gradientKw"),
              icon: PaintBucket,
              run: () => editAction("gradient"),
            },
            {
              id: "selection:delete",
              label: t("editor.commands.items.deleteSelection"),
              group: t("editor.commands.groups.selection"),
              keywords: t("editor.commands.items.deleteSelectionKw"),
              icon: Scissors,
              run: () => editAction("delete-selection"),
            },
            {
              id: "selection:mask",
              label: t("editor.commands.items.maskSelection"),
              group: t("editor.commands.groups.selection"),
              keywords: t("editor.commands.items.maskSelectionKw"),
              icon: Scissors,
              run: () => editAction("mask-from-selection"),
            },
            {
              id: "selection:copy",
              label: t("editor.commands.items.copySelection"),
              group: t("editor.commands.groups.selection"),
              keywords: t("editor.commands.items.copySelectionKw"),
              shortcut: "Ctrl/Cmd+C",
              run: () => editAction("copy-selection"),
            },
            {
              id: "selection:cut",
              label: t("editor.commands.items.cutSelection"),
              group: t("editor.commands.groups.selection"),
              keywords: t("editor.commands.items.cutSelectionKw"),
              shortcut: "Ctrl/Cmd+X",
              run: () => editAction("cut-selection"),
            },
            {
              id: "selection:paste",
              label: t("editor.commands.items.pasteSelection"),
              group: t("editor.commands.groups.selection"),
              keywords: t("editor.commands.items.pasteSelectionKw"),
              shortcut: "Ctrl/Cmd+V",
              run: () => editAction("paste-selection"),
            },
            {
              id: "layer:merge-down",
              label: t("editor.commands.items.mergeDown"),
              group: t("editor.commands.groups.layer"),
              keywords: t("editor.commands.items.mergeDownKw"),
              icon: Archive,
              shortcut: "Ctrl/Cmd+E",
              run: () => editAction("merge-down"),
            },
            {
              id: "font:upload",
              label: t("editor.commands.items.uploadFont"),
              group: t("editor.commands.groups.text"),
              keywords: t("editor.commands.items.uploadFontKw"),
              icon: Shapes,
              run: () => editAction("upload-font"),
            },
            {
              id: "view:rulers",
              label: t("editor.commands.items.rulers"),
              group: t("editor.commands.groups.display"),
              keywords: t("editor.commands.items.rulersKw"),
              icon: Ruler,
              run: () => editAction("toggle-rulers"),
            },
            {
              id: "view:grid",
              label: t("editor.commands.items.grid"),
              group: t("editor.commands.groups.display"),
              keywords: t("editor.commands.items.gridKw"),
              icon: Grid3x3,
              run: () => editAction("toggle-grid"),
            },
            {
              id: "view:clear-guides",
              label: t("editor.commands.items.clearGuides"),
              group: t("editor.commands.groups.display"),
              keywords: t("editor.commands.items.clearGuidesKw"),
              icon: Ruler,
              run: () => editAction("clear-guides"),
            },
            {
              id: "design:templates",
              label: t("editor.commands.items.templates"),
              group: t("editor.commands.groups.design"),
              keywords: t("editor.commands.items.templatesKw"),
              icon: Sparkles,
              run: () => editAction("open-design-templates"),
            },
            {
              id: "design:resources",
              label: t("editor.commands.items.resources"),
              group: t("editor.commands.groups.design"),
              keywords: t("editor.commands.items.resourcesKw"),
              icon: Shapes,
              run: () => editAction("open-design-resources"),
            },
            {
              id: "design:new",
              label: t("editor.commands.items.newDesign"),
              group: t("editor.commands.groups.design"),
              keywords: t("editor.commands.items.newDesignKw"),
              icon: WandSparkles,
              run: () => editAction("new-design"),
            },
            {
              id: "design:pages",
              label: t("editor.commands.items.pages"),
              group: t("editor.commands.groups.design"),
              keywords: t("editor.commands.items.pagesKw"),
              icon: WandSparkles,
              run: () => editAction("open-design-pages"),
            },
            {
              id: "design:add-page",
              label: t("editor.commands.items.addPage"),
              group: t("editor.commands.groups.design"),
              keywords: t("editor.commands.items.addPageKw"),
              icon: WandSparkles,
              shortcut: "Ctrl/Cmd+Alt+N",
              run: () => editAction("add-page"),
            },
            {
              id: "design:duplicate-page",
              label: t("editor.commands.items.duplicatePage"),
              group: t("editor.commands.groups.design"),
              keywords: t("editor.commands.items.duplicatePageKw"),
              icon: WandSparkles,
              run: () => editAction("duplicate-page"),
            },
            {
              id: "design:delete-page",
              label: t("editor.commands.items.deletePage"),
              group: t("editor.commands.groups.design"),
              keywords: t("editor.commands.items.deletePageKw"),
              icon: WandSparkles,
              run: () => editAction("delete-page"),
            },
            {
              id: "design:next-page",
              label: t("editor.commands.items.nextPage"),
              group: t("editor.commands.groups.design"),
              keywords: t("editor.commands.items.nextPageKw"),
              icon: WandSparkles,
              shortcut: "Alt+PageDown",
              run: () => editAction("next-page"),
            },
            {
              id: "design:prev-page",
              label: t("editor.commands.items.prevPage"),
              group: t("editor.commands.groups.design"),
              keywords: t("editor.commands.items.prevPageKw"),
              icon: WandSparkles,
              shortcut: "Alt+PageUp",
              run: () => editAction("prev-page"),
            },
            {
              id: "design:brand",
              label: t("editor.commands.items.brand"),
              group: t("editor.commands.groups.design"),
              keywords: t("editor.commands.items.brandKw"),
              icon: Sparkles,
              run: () => editAction("open-design-brand"),
            },
            {
              id: "design:merge-csv",
              label: t("editor.commands.items.mergeCsv"),
              group: t("editor.commands.groups.design"),
              keywords: t("editor.commands.items.mergeCsvKw"),
              icon: SlidersHorizontal,
              run: () => editAction("merge-csv"),
            },
            {
              id: "design:import-svg",
              label: t("editor.commands.items.importSvg"),
              group: t("editor.commands.groups.design"),
              keywords: t("editor.commands.items.importSvgKw"),
              icon: Shapes,
              run: () => editAction("import-svg"),
            },
            {
              id: "design:export-svg",
              label: t("editor.commands.items.exportSvg"),
              group: t("editor.commands.groups.design"),
              keywords: t("editor.commands.items.exportSvgKw"),
              icon: Download,
              run: () => editAction("export-svg"),
            },
            {
              id: "design:io",
              label: t("editor.commands.items.designIo"),
              group: t("editor.commands.groups.design"),
              keywords: t("editor.commands.items.designIoKw"),
              icon: Download,
              run: () => editAction("open-design-io"),
            },
            {
              id: "design:text-path",
              label: t("editor.commands.items.textPath"),
              group: t("editor.commands.groups.design"),
              keywords: t("editor.commands.items.textPathKw"),
              icon: Sparkles,
              run: () => editAction("text-path"),
            },
            {
              id: "design:export-instagram",
              label: t("editor.commands.items.exportInstagram"),
              group: t("editor.commands.groups.exportPreset"),
              keywords: t("editor.commands.items.exportInstagramKw"),
              icon: Download,
              run: () => openExport({ presetId: "instagram-square", format: "jpeg" }),
            },
            {
              id: "design:export-shopee",
              label: t("editor.commands.items.exportShopee"),
              group: t("editor.commands.groups.exportPreset"),
              keywords: t("editor.commands.items.exportShopeeKw"),
              icon: Download,
              run: () => openExport({ presetId: "shopee", format: "jpeg" }),
            },
            {
              id: "design:export-pdf",
              label: t("editor.commands.items.exportPdf"),
              group: t("editor.commands.groups.exportPreset"),
              keywords: t("editor.commands.items.exportPdfKw"),
              icon: Download,
              run: () => openExport({ presetId: "a4-print", format: "pdf", scope: "all", bleedMm: 0 }),
            },
          ]
        : [];

    const adjustCmds: PaletteCommand[] =
      toolId === "adjust"
        ? [
            {
              id: "adjust:curves",
              label: t("editor.commands.items.curves"),
              group: t("editor.commands.groups.adjustment"),
              keywords: t("editor.commands.items.curvesKw"),
              icon: SlidersHorizontal,
              run: () => editAction("add-adjustment"),
            },
            {
              id: "adjust:levels",
              label: t("editor.commands.items.levels"),
              group: t("editor.commands.groups.adjustment"),
              keywords: t("editor.commands.items.levelsKw"),
              icon: SlidersHorizontal,
              run: () => editAction("add-adjustment-levels"),
            },
            {
              id: "adjust:hsl",
              label: t("editor.commands.items.hsl"),
              group: t("editor.commands.groups.adjustment"),
              keywords: t("editor.commands.items.hslKw"),
              icon: SlidersHorizontal,
              run: () => editAction("add-adjustment-hsl"),
            },
            {
              id: "adjust:lut",
              label: t("editor.commands.items.lut"),
              group: t("editor.commands.groups.adjustment"),
              keywords: t("editor.commands.items.lutKw"),
              icon: SlidersHorizontal,
              run: () => editAction("import-lut"),
            },
          ]
        : [];

    return [...adjustCmds, ...composeCmds, ...quickCmds, ...toolCmds];
  }, [
    active,
    activeExportFile,
    openTool,
    pending,
    redoPending,
    replacePending,
    setMode,
    toggleAgent,
    toolId,
    undoPending,
    onOpenHelp,
    onOpenHistory,
    allTools,
    t,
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
      aria-label={t("palette.aria")}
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
            placeholder={t("palette.placeholder")}
            aria-label={t("palette.searchAria")}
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

        <div className="cmd-list" role="listbox" aria-label={t("palette.listAria")}>
          {filtered.length === 0 ? (
            <div className="cmd-empty">{t("palette.empty")}</div>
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
