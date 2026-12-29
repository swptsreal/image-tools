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
        id: "mode:clone",
        label: "Clone Stamp (Nhân bản điểm ảnh)",
        group: "Retouch v2.6",
        keywords: "clone stamp nhan ban sao chep retouch",
        shortcut: "C",
        icon: Stamp,
        run: () => openTool("clone"),
      },
      {
        id: "mode:heal",
        label: "Spot Healing (Vá mụn / khuyết điểm)",
        group: "Retouch v2.6",
        keywords: "spot heal healing va mun xoa day dien retouch",
        shortcut: "J",
        icon: Bandage,
        run: () => openTool("retouch"),
      },
      {
        id: "action:genfill",
        label: "Generative Fill theo vùng chọn",
        group: "AI & Retouch",
        keywords: "generative fill genfill dien ai vung chon migan",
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
        label: "Thay nền nâng cao (Bokeh / Studio / AI)",
        group: "AI & Retouch",
        keywords: "thay nen replace background bokeh studio",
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
        label: "Retouch chân dung (Mịn da, sáng mắt, xoá mắt đỏ)",
        group: "AI & Retouch",
        keywords: "portrait chan dung min da trang rang sang mat red eye",
        icon: Sparkles,
        run: () => openTool("portrait"),
      },
      {
        id: "action:batch",
        label: "Batch Recipe (Xử lý hàng loạt)",
        group: "AI & Retouch",
        keywords: "batch recipe hang loat zip shopee watermark",
        icon: ListChecks,
        run: () => openTool("batch"),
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
              label: "Vùng chọn chữ nhật",
              group: "Vùng chọn (Edit)",
              keywords: "marquee rect chon vung hinh chu nhat",
              icon: SquareDashedMousePointer,
              shortcut: "M",
              run: () => setMode("marquee"),
            },
            {
              id: "selection:ellipse",
              label: "Vùng chọn ellipse",
              group: "Vùng chọn (Edit)",
              keywords: "ellipse oval chon vung hinh bau duc",
              icon: CircleDashed,
              shortcut: "Shift+M",
              run: () => setMode("ellipse"),
            },
            {
              id: "selection:lasso",
              label: "Vùng chọn lasso (tự do)",
              group: "Vùng chọn (Edit)",
              keywords: "lasso chon vung tu do",
              icon: Lasso,
              shortcut: "L",
              run: () => setMode("lasso"),
            },
            {
              id: "selection:wand",
              label: "Magic wand (chọn theo màu)",
              group: "Vùng chọn (Edit)",
              keywords: "magic wand chon mau tuong dong",
              icon: WandSparkles,
              shortcut: "W",
              run: () => setMode("wand"),
            },
            {
              id: "selection:select-all",
              label: "Chọn toàn bộ ảnh",
              group: "Vùng chọn (Edit)",
              keywords: "select all chon tat ca",
              icon: MousePointer2,
              shortcut: "Ctrl/Cmd+A",
              run: () => editAction("select-all"),
            },
            {
              id: "selection:deselect",
              label: "Bỏ chọn vùng",
              group: "Vùng chọn (Edit)",
              keywords: "deselect bo chon huy vung chon",
              icon: MousePointer2,
              shortcut: "Esc",
              run: () => editAction("deselect"),
            },
            {
              id: "selection:fill",
              label: "Tô màu vùng chọn",
              group: "Vùng chọn (Edit)",
              keywords: "fill to mau vung chon",
              icon: PaintBucket,
              run: () => editAction("fill"),
            },
            {
              id: "selection:gradient",
              label: "Tô chuyển sắc vùng chọn",
              group: "Vùng chọn (Edit)",
              keywords: "gradient chuyen sac vung chon",
              icon: PaintBucket,
              run: () => editAction("gradient"),
            },
            {
              id: "selection:delete",
              label: "Xoá vùng chọn (tạo layer mask)",
              group: "Vùng chọn (Edit)",
              keywords: "xoa vung chon delete mask",
              icon: Scissors,
              run: () => editAction("delete-selection"),
            },
            {
              id: "selection:mask",
              label: "Tạo mask từ vùng chọn",
              group: "Vùng chọn (Edit)",
              keywords: "mask tu vung chon layer mask",
              icon: Scissors,
              run: () => editAction("mask-from-selection"),
            },
            {
              id: "selection:copy",
              label: "Sao chép vùng chọn",
              group: "Vùng chọn (Edit)",
              keywords: "copy chep vung chon",
              shortcut: "Ctrl/Cmd+C",
              run: () => editAction("copy-selection"),
            },
            {
              id: "selection:cut",
              label: "Cắt vùng chọn",
              group: "Vùng chọn (Edit)",
              keywords: "cut cat vung chon",
              shortcut: "Ctrl/Cmd+X",
              run: () => editAction("cut-selection"),
            },
            {
              id: "selection:paste",
              label: "Dán vùng chọn",
              group: "Vùng chọn (Edit)",
              keywords: "paste dan vung chon",
              shortcut: "Ctrl/Cmd+V",
              run: () => editAction("paste-selection"),
            },
            {
              id: "layer:merge-down",
              label: "Gộp xuống (Merge down)",
              group: "Layer (Edit)",
              keywords: "merge down gop xuong layer",
              icon: Archive,
              shortcut: "Ctrl/Cmd+E",
              run: () => editAction("merge-down"),
            },
            {
              id: "font:upload",
              label: "Tải lên font chữ",
              group: "Chữ (Edit)",
              keywords: "font upload tai len ttf otf woff",
              icon: Shapes,
              run: () => editAction("upload-font"),
            },
            {
              id: "view:rulers",
              label: "Bật/tắt thước px",
              group: "Hiển thị (Edit)",
              keywords: "ruler thuoc px hien an",
              icon: Ruler,
              run: () => editAction("toggle-rulers"),
            },
            {
              id: "view:grid",
              label: "Bật/tắt lưới",
              group: "Hiển thị (Edit)",
              keywords: "grid luoi o vuong",
              icon: Grid3x3,
              run: () => editAction("toggle-grid"),
            },
            {
              id: "view:clear-guides",
              label: "Xoá tất cả guide",
              group: "Hiển thị (Edit)",
              keywords: "guide duong can chinh xoa clear",
              icon: Ruler,
              run: () => editAction("clear-guides"),
            },
            {
              id: "design:templates",
              label: "Mở thư viện mẫu",
              group: "Thiết kế (Edit)",
              keywords: "thu vien mau template gallery mau thiet ke",
              icon: Sparkles,
              run: () => editAction("open-design-templates"),
            },
            {
              id: "design:resources",
              label: "Thư viện tài nguyên",
              group: "Thiết kế (Edit)",
              keywords: "thu vien tai nguyen icon khung nen resource",
              icon: Shapes,
              run: () => editAction("open-design-resources"),
            },
            {
              id: "design:new",
              label: "Tạo thiết kế mới",
              group: "Thiết kế (Edit)",
              keywords: "tao thiet ke moi blank design artboard",
              icon: WandSparkles,
              run: () => editAction("new-design"),
            },
            {
              id: "design:pages",
              label: "Trang & Magic Resize",
              group: "Thiết kế (Edit)",
              keywords: "trang magic resize doi kich thuoc multi page",
              icon: WandSparkles,
              run: () => editAction("open-design-pages"),
            },
            {
              id: "design:add-page",
              label: "Thêm trang trống",
              group: "Thiết kế (Edit)",
              keywords: "them trang add page",
              icon: WandSparkles,
              shortcut: "Ctrl/Cmd+Alt+N",
              run: () => editAction("add-page"),
            },
            {
              id: "design:duplicate-page",
              label: "Nhân bản trang",
              group: "Thiết kế (Edit)",
              keywords: "nhan ban trang duplicate page",
              icon: WandSparkles,
              run: () => editAction("duplicate-page"),
            },
            {
              id: "design:delete-page",
              label: "Xoá trang hiện tại",
              group: "Thiết kế (Edit)",
              keywords: "xoa trang delete page",
              icon: WandSparkles,
              run: () => editAction("delete-page"),
            },
            {
              id: "design:next-page",
              label: "Trang sau",
              group: "Thiết kế (Edit)",
              keywords: "trang sau next page",
              icon: WandSparkles,
              shortcut: "Alt+PageDown",
              run: () => editAction("next-page"),
            },
            {
              id: "design:prev-page",
              label: "Trang trước",
              group: "Thiết kế (Edit)",
              keywords: "trang truoc prev page",
              icon: WandSparkles,
              shortcut: "Alt+PageUp",
              run: () => editAction("prev-page"),
            },
            {
              id: "design:brand",
              label: "Mở Brand Kit",
              group: "Thiết kế (Edit)",
              keywords: "brand kit thuong hieu mau font logo",
              icon: Sparkles,
              run: () => editAction("open-design-brand"),
            },
            {
              id: "design:merge-csv",
              label: "Trộn dữ liệu CSV",
              group: "Thiết kế (Edit)",
              keywords: "tron csv data merge du lieu hang loat",
              icon: SlidersHorizontal,
              run: () => editAction("merge-csv"),
            },
            {
              id: "design:import-svg",
              label: "Nhập SVG",
              group: "Thiết kế (Edit)",
              keywords: "nhap svg import vector",
              icon: Shapes,
              run: () => editAction("import-svg"),
            },
            {
              id: "design:export-svg",
              label: "Xuất SVG",
              group: "Thiết kế (Edit)",
              keywords: "xuat svg export vector",
              icon: Download,
              run: () => editAction("export-svg"),
            },
            {
              id: "design:io",
              label: "Nhập/Xuất thiết kế .itdesign",
              group: "Thiết kế (Edit)",
              keywords: "nhap xuat design itdesign json template",
              icon: Download,
              run: () => editAction("open-design-io"),
            },
            {
              id: "design:text-path",
              label: "Chữ trên đường cong",
              group: "Thiết kế (Edit)",
              keywords: "chu tren duong cong text path arc circle curve",
              icon: Sparkles,
              run: () => editAction("text-path"),
            },
            {
              id: "design:export-instagram",
              label: "Xuất Instagram Vuông",
              group: "Xuất preset (Edit)",
              keywords: "xuat instagram vuong social 1080",
              icon: Download,
              run: () => openExport({ presetId: "instagram-square", format: "jpeg" }),
            },
            {
              id: "design:export-shopee",
              label: "Xuất Shopee / Lazada",
              group: "Xuất preset (Edit)",
              keywords: "xuat shopee lazada san thuong mai 1000",
              icon: Download,
              run: () => openExport({ presetId: "shopee", format: "jpeg" }),
            },
            {
              id: "design:export-pdf",
              label: "Xuất PDF nhiều trang (A4)",
              group: "Xuất preset (Edit)",
              keywords: "xuat pdf nhieu trang in a4 300 dpi",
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
              label: "Thêm lớp điều chỉnh Curves",
              group: "Lớp điều chỉnh",
              keywords: "curves duong cong adjustment dieu chinh mau",
              icon: SlidersHorizontal,
              run: () => editAction("add-adjustment"),
            },
            {
              id: "adjust:levels",
              label: "Thêm lớp điều chỉnh Levels",
              group: "Lớp điều chỉnh",
              keywords: "levels muc do sang tuong phan adjustment",
              icon: SlidersHorizontal,
              run: () => editAction("add-adjustment-levels"),
            },
            {
              id: "adjust:hsl",
              label: "Thêm lớp điều chỉnh HSL",
              group: "Lớp điều chỉnh",
              keywords: "hsl hue saturation lightness mau sac",
              icon: SlidersHorizontal,
              run: () => editAction("add-adjustment-hsl"),
            },
            {
              id: "adjust:lut",
              label: "Nhập LUT .cube",
              group: "Lớp điều chỉnh",
              keywords: "lut cube 3d look up table import",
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
