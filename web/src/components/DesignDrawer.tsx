import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  Folder,
  ImagePlus,
  Plus,
  Save,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Type,
  Upload,
  WandSparkles,
  X,
} from "lucide-react";
import { strToU8, zipSync } from "fflate";
import { useFiles } from "../files";
import { useStatus } from "../status-context";
import { downloadBlob } from "../lib/canvas";
import { isBackground, type Layer } from "../lib/layers";
import {
  createBlankPageSeed,
  validatePageSize,
  type DesignPageSeed,
  type DocPage,
} from "../lib/pages";
import {
  BUILTIN_TEMPLATES,
  TEMPLATE_CATEGORIES,
  listAllTemplates,
  makeTemplateThumbnail,
  materializeTemplatePages,
  normalizeSearch,
  paintTemplatePreview,
  templateFromPages,
  type TemplateDef,
} from "../lib/templates";
import {
  deleteUserResource,
  deleteUserTemplate,
  listUserResources,
  listUserTemplates,
  saveBrandKit,
  saveUserResource,
  saveUserTemplate,
  type BrandKit,
  type BrandLogo,
  type ResourceRecord,
} from "../lib/library";
import { addBrandColor, addBrandFont, addBrandLogo, brandLogoUrl, removeBrandColor, removeBrandFont, removeBrandLogo } from "../lib/brand-kit";
import { listFonts } from "../lib/fonts";
import { parseCsv } from "../lib/csv";
import { collectPlaceholders, mergeCsvPages } from "../lib/data-merge";
import { previewMagicResize, magicResizePage } from "../lib/magic-resize";
import { sanitizeSvgText } from "../lib/svg-sanitize";
import {
  BUILTIN_RESOURCES,
  RESOURCE_CATEGORIES,
  resourcePreviewUrl,
  resolveResourceSvg,
  saveUserResourceSvg,
  type ResourceDef,
} from "../lib/resources";
import { exportSvgPage } from "../lib/svg-export";
import { buildDesignFile, designFileName, parseDesignFile } from "../lib/design-file";

export type DesignDrawerTab = "templates" | "pages" | "brand" | "data" | "io";
export type DesignResourceView = "templates" | "resources";

interface Props {
  open: boolean;
  initialTab: DesignDrawerTab;
  initialResourceView?: DesignResourceView;
  onClose: () => void;
  brandKit: BrandKit;
  onBrandKitChange: (kit: BrandKit) => void;
  selectedLayer: Record<string, unknown> | null;
  onApplyBrandColor: (hex: string) => void;
  onApplyBrandFont: (fontId: string) => void;
  onInsertBrandLogo: (logo: BrandLogo) => Promise<void>;
  onInsertResource: (resource: ResourceDef) => Promise<void>;
  onImportSvgFile: (file: File) => Promise<void>;
}

const TABS: { id: DesignDrawerTab; label: string }[] = [
  { id: "templates", label: "Mẫu" },
  { id: "pages", label: "Trang & kích thước" },
  { id: "brand", label: "Brand" },
  { id: "data", label: "Dữ liệu" },
  { id: "io", label: "Nhập/Xuất" },
];

const SIZE_PRESETS: { label: string; width: number; height: number }[] = [
  { label: "1:1 · 1080×1080", width: 1080, height: 1080 },
  { label: "4:5 · 1080×1350", width: 1080, height: 1350 },
  { label: "9:16 · 1080×1920", width: 1080, height: 1920 },
  { label: "16:9 · 1920×1080", width: 1920, height: 1080 },
  { label: "Facebook · 1200×630", width: 1200, height: 630 },
  { label: "A4 300DPI · 2480×3508", width: 2480, height: 3508 },
];

function activePageOf(doc: { pages: DocPage[]; activePageId: string } | null): DocPage | null {
  if (!doc) return null;
  return doc.pages.find((page) => page.id === doc.activePageId) ?? doc.pages[0] ?? null;
}

function safeName(name: string): string {
  return (
    name
      .normalize("NFC")
      .replace(/\.[^.]+$/, "")
      .replace(/[\\/:*?"<>|]+/g, "-")
      .replace(/\s+/g, "-")
      .slice(0, 50) || "design"
  );
}

/* ------------------------------------------------------------- Template card */

function TemplateCanvas({
  template,
  maxSize,
  className,
}: {
  template: TemplateDef;
  maxSize: number;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (template.thumbnail) return;
    const canvas = ref.current;
    if (!canvas) return;
    let cancelled = false;
    void paintTemplatePreview(canvas, template, maxSize).then(() => {
      if (cancelled) return;
    });
    return () => {
      cancelled = true;
    };
  }, [template, maxSize]);
  if (template.thumbnail) {
    return <img className={className} src={template.thumbnail} alt={template.name} />;
  }
  return <canvas ref={ref} className={className ?? "template-preview-canvas"} />;
}

/* ---------------------------------------------------------------- Templates */

function TemplatesSection({
  userTemplates,
  reloadTemplates,
  selectedLayer,
  onClose,
}: {
  userTemplates: TemplateDef[];
  reloadTemplates: () => Promise<void>;
  selectedLayer: Record<string, unknown> | null;
  onClose: () => void;
}) {
  const files = useFiles();
  const { notify } = useStatus();
  const active = files.active;
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("Tất cả");
  const [view, setView] = useState<"all" | "mine">("all");
  const [selectedId, setSelectedId] = useState<string>(BUILTIN_TEMPLATES[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [showSave, setShowSave] = useState(false);
  const [saveName, setSaveName] = useState("");
  const [saveCategory, setSaveCategory] = useState<string>(TEMPLATE_CATEGORIES[0]!);

  const all = useMemo(() => listAllTemplates(userTemplates), [userTemplates]);
  const filtered = useMemo(() => {
    const q = normalizeSearch(query);
    const tokens = q.split(/\s+/).filter(Boolean);
    return all.filter((template) => {
      if (view === "mine" && template.source !== "user") return false;
      if (category !== "Tất cả" && template.category !== category) return false;
      if (tokens.length === 0) return true;
      const hay = normalizeSearch(
        `${template.name} ${template.category} ${(template.tags ?? []).join(" ")}`,
      );
      return tokens.every((token) => hay.includes(token));
    });
  }, [all, query, category, view]);

  const selected = filtered.find((template) => template.id === selectedId) ?? filtered[0] ?? null;

  useEffect(() => {
    if (selected && selected.id !== selectedId) setSelectedId(selected.id);
  }, [selected, selectedId]);

  useEffect(() => {
    if (active?.title) setSaveName((prev) => prev || `${active.title} (mẫu)`);
  }, [active?.title]);

  async function useTemplate(template: TemplateDef) {
    if (busy) return;
    setBusy(true);
    try {
      const pages = await materializeTemplatePages(template);
      files.addDesignDocument({
        name: template.name,
        title: template.name,
        pages,
        activePageId: pages[0]?.id,
      });
      notify(`Đã tạo thiết kế từ mẫu “${template.name}”.`, "success");
      onClose();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Không dùng được mẫu.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function saveCurrentAsTemplate() {
    if (!active) {
      notify("Chưa có thiết kế để lưu thành mẫu.", "info");
      return;
    }
    const name = saveName.trim();
    if (!name) {
      notify("Hãy nhập tên mẫu.", "info");
      return;
    }
    setBusy(true);
    try {
      const base = await templateFromPages(
        active.pages.map((page) => ({
          name: page.name,
          width: page.width || 1080,
          height: page.height || 1080,
          background: page.background,
          layers: page.layers,
          groups: page.groups,
          guides: page.guides,
        })),
        { name, category: saveCategory, tags: [saveCategory] },
      );
      const thumbnail = await makeTemplateThumbnail(base);
      const template: TemplateDef = { ...base, thumbnail };
      await saveUserTemplate(template);
      await reloadTemplates();
      notify(`Đã lưu mẫu “${template.name}” vào Của tôi.`, "success");
      setShowSave(false);
      setView("mine");
      setSelectedId(template.id);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Không lưu được mẫu.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function removeTemplate(template: TemplateDef) {
    if (template.source !== "user") return;
    if (!window.confirm(`Xoá mẫu “${template.name}”?`)) return;
    await deleteUserTemplate(template.id);
    await reloadTemplates();
    notify("Đã xoá mẫu.", "success");
  }

  async function exportTemplate(template: TemplateDef) {
    setBusy(true);
    try {
      const bytes = await buildDesignFile({ kind: "template", name: template.name, template });
      downloadBlob(
        new Blob([bytes.slice().buffer as ArrayBuffer], { type: "application/zip" }),
        designFileName(template.name),
      );
      notify("Đã xuất mẫu .itdesign.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Không xuất được mẫu.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="design-section template-section">
      <div className="design-row template-toolbar">
        <div className="seg-tabs design-subtabs" role="tablist" aria-label="Thư viện mẫu">
          <button
            type="button"
            role="tab"
            aria-selected={view === "all"}
            className={`seg-tab${view === "all" ? " active" : ""}`}
            onClick={() => setView("all")}
          >
            Tất cả mẫu
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === "mine"}
            className={`seg-tab${view === "mine" ? " active" : ""}`}
            onClick={() => setView("mine")}
          >
            Của tôi
          </button>
        </div>
        <div className="template-search">
          <Search size={14} aria-hidden="true" />
          <input
            className="input"
            type="search"
            placeholder="Tìm mẫu: sale, story, menu…"
            aria-label="Tìm mẫu thiết kế"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => setShowSave((v) => !v)}
          disabled={!active}
        >
          <Save size={13} /> Lưu thành mẫu
        </button>
      </div>

      {showSave && (
        <div className="design-card save-template-form">
          <div className="field">
            <label htmlFor="tpl-save-name">Tên mẫu</label>
            <input
              id="tpl-save-name"
              className="input"
              aria-label="Tên mẫu"
              maxLength={80}
              value={saveName}
              onChange={(e) => setSaveName(e.target.value)}
              placeholder="VD: Mẫu khuyến mãi của shop"
            />
          </div>
          <div className="field">
            <label htmlFor="tpl-save-cat">Danh mục</label>
            <select
              id="tpl-save-cat"
              className="select"
              aria-label="Danh mục mẫu"
              value={saveCategory}
              onChange={(e) => setSaveCategory(e.target.value)}
            >
              {TEMPLATE_CATEGORIES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            aria-label="Xác nhận lưu mẫu"
            disabled={busy}
            onClick={() => void saveCurrentAsTemplate()}
          >
            <Save size={13} /> Lưu mẫu
          </button>
        </div>
      )}

      <div className="chip-row" role="group" aria-label="Danh mục mẫu">
        {["Tất cả", ...TEMPLATE_CATEGORIES].map((item) => (
          <button
            key={item}
            type="button"
            className={`chip${category === item ? " active" : ""}`}
            aria-pressed={category === item}
            onClick={() => setCategory(item)}
          >
            {item}
          </button>
        ))}
      </div>

      <div className="template-layout">
        <div className="template-grid">
          {filtered.length === 0 && (
            <div className="hint">
              {view === "mine"
                ? "Chưa có mẫu nào trong Của tôi. Bấm “Lưu thành mẫu” để tạo."
                : "Không tìm thấy mẫu phù hợp."}
            </div>
          )}
          {filtered.map((template) => (
            <button
              key={template.id}
              type="button"
              className={`template-card${selected?.id === template.id ? " active" : ""}`}
              aria-label={`Mẫu ${template.name}`}
              onClick={() => setSelectedId(template.id)}
              onDoubleClick={() => void useTemplate(template)}
            >
              <div className="template-thumb">
                <TemplateCanvas template={template} maxSize={180} />
              </div>
              <span className="template-card-name">{template.name}</span>
              <span className="template-card-meta">
                {template.category} · {template.size.width}×{template.size.height}
              </span>
            </button>
          ))}
        </div>

        <div className="template-detail">
          {selected ? (
            <>
              <TemplateCanvas
                key={selected.id}
                template={selected}
                maxSize={340}
                className="template-big-canvas"
              />
              <div className="field">
                <strong>{selected.name}</strong>
                <div className="hint">
                  {selected.category} · {selected.size.width}×{selected.size.height}px
                  {selected.source === "builtin" ? " · Có sẵn" : " · Của tôi"}
                </div>
                {selected.placeholders.length > 0 && (
                  <div className="hint">
                    Placeholder: {selected.placeholders.map((p) => `{{${p.key}}}`).join(", ")}
                  </div>
                )}
              </div>
              <div className="design-actions">
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={busy}
                  onClick={() => void useTemplate(selected)}
                >
                  <Check size={13} /> Dùng mẫu
                </button>
                {selected.source === "user" && (
                  <>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={busy}
                      onClick={() => void exportTemplate(selected)}
                    >
                      <Download size={13} /> Xuất .itdesign
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      onClick={() => void removeTemplate(selected)}
                    >
                      <Trash2 size={13} /> Xoá
                    </button>
                  </>
                )}
              </div>
            </>
          ) : (
            <div className="hint">Chọn một mẫu để xem trước.</div>
          )}
        </div>
      </div>
      {selectedLayer && (
        <div className="hint">
          Mẹo: dùng mẫu sẽ tạo thiết kế mới trong khay, không ghi đè thiết kế đang mở.
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- Resources */

function ResourcesSection({
  onInsertResource,
  onClose,
}: {
  onInsertResource: (resource: ResourceDef) => Promise<void>;
  onClose: () => void;
}) {
  const { notify } = useStatus();
  const [userResources, setUserResources] = useState<ResourceDef[]>([]);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("Tất cả");
  const [busy, setBusy] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const rows = await listUserResources();
      const resolved: ResourceDef[] = [];
      for (const row of rows) {
        const svg = await resolveResourceSvg(row);
        resolved.push({ ...row, svg });
      }
      if (!cancelled) setUserResources(resolved);
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadTick]);

  const all = useMemo(() => [...BUILTIN_RESOURCES, ...userResources], [userResources]);
  const filtered = useMemo(() => {
    const q = normalizeSearch(query);
    return all.filter((resource) => {
      if (category !== "Tất cả" && resource.category !== category) return false;
      if (!q) return true;
      return normalizeSearch(`${resource.name} ${resource.tags.join(" ")} ${resource.category}`).includes(q);
    });
  }, [all, query, category]);

  async function uploadResource(file: File) {
    if (file.size > 1024 * 1024) {
      notify("SVG vượt quá 1MB.", "error");
      return;
    }
    setBusy(true);
    try {
      const raw = await file.text();
      const sanitized = sanitizeSvgText(raw);
      const record = await saveUserResourceSvg({
        name: file.name.replace(/\.svg$/i, ""),
        category: "shape",
        tags: ["cua toi"],
        svg: sanitized.svg,
      });
      if (userResources.length >= 50) throw new Error("Chỉ lưu tối đa 50 tài nguyên.");
      await saveUserResource(record as ResourceRecord);
      setReloadTick((v) => v + 1);
      notify(`Đã thêm tài nguyên “${record.name}”.`, "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Không nhập được SVG.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function remove(resource: ResourceDef) {
    if (resource.builtin) return;
    if (!window.confirm(`Xoá tài nguyên “${resource.name}”?`)) return;
    await deleteUserResource(resource.id);
    setReloadTick((v) => v + 1);
    notify("Đã xoá tài nguyên.", "success");
  }

  return (
    <div className="design-section resource-section">
      <div className="design-row">
        <div className="template-search">
          <Search size={14} aria-hidden="true" />
          <input
            className="input"
            type="search"
            placeholder="Tìm icon, khung, nền…"
            aria-label="Tìm tài nguyên"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <label className="btn btn-sm" style={{ cursor: "pointer" }}>
          <Upload size={13} /> Tải SVG lên
          <input
            type="file"
            accept=".svg,image/svg+xml"
            className="sr-only"
            aria-label="Tải lên tài nguyên SVG"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void uploadResource(file);
              e.target.value = "";
            }}
          />
        </label>
      </div>
      <div className="chip-row" role="group" aria-label="Danh mục tài nguyên">
        {["Tất cả", ...RESOURCE_CATEGORIES.map((c) => c.id)].map((id) => (
          <button
            key={id}
            type="button"
            className={`chip${category === id ? " active" : ""}`}
            onClick={() => setCategory(id)}
          >
            {id === "Tất cả" ? "Tất cả" : RESOURCE_CATEGORIES.find((c) => c.id === id)?.label ?? id}
          </button>
        ))}
      </div>
      <div className="resource-grid">
        {filtered.map((resource) => (
          <div className="resource-card" key={resource.id}>
            <button
              type="button"
              className="resource-insert"
              aria-label={`Chèn ${resource.name}`}
              disabled={busy}
              onClick={() => {
                void (async () => {
                  try {
                    await onInsertResource(resource);
                    notify(`Đã chèn ${resource.name}.`, "success");
                    onClose();
                  } catch (err) {
                    notify(err instanceof Error ? err.message : "Không chèn được tài nguyên.", "error");
                  }
                })();
              }}
            >
              <img src={resourcePreviewUrl(resource, "#f97316")} alt="" />
              <span>{resource.name}</span>
            </button>
            {!resource.builtin && (
              <button
                type="button"
                className="resource-del"
                aria-label={`Xoá ${resource.name}`}
                onClick={() => void remove(resource)}
              >
                <X size={11} />
              </button>
            )}
          </div>
        ))}
        {filtered.length === 0 && <div className="hint">Không tìm thấy tài nguyên phù hợp.</div>}
      </div>
      <div className="hint">
        Icon và hình trang trí có thể đổi màu sau khi chèn (layer sticker/hình). SVG tải lên được lưu local.
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- Brand Kit */

function BrandLogoPreview({ logo }: { logo: BrandLogo }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void brandLogoUrl(logo).then((value) => {
      if (alive) setUrl(value);
    });
    return () => {
      alive = false;
    };
  }, [logo.ref]);
  return url ? <img className="brand-logo-img" src={url} alt={logo.name} /> : <span className="hint">…</span>;
}

function BrandPanel({
  brandKit,
  onBrandKitChange,
  selectedLayer,
  onApplyBrandColor,
  onApplyBrandFont,
  onInsertBrandLogo,
}: {
  brandKit: BrandKit;
  onBrandKitChange: (kit: BrandKit) => void;
  selectedLayer: Record<string, unknown> | null;
  onApplyBrandColor: (hex: string) => void;
  onApplyBrandFont: (fontId: string) => void;
  onInsertBrandLogo: (logo: BrandLogo) => Promise<void>;
}) {
  const { notify } = useStatus();
  const [colorName, setColorName] = useState("");
  const [colorHex, setColorHex] = useState("#F97316");
  const [fontName, setFontName] = useState("");
  const [fontId, setFontId] = useState("be-vietnam-pro");
  const [fontRole, setFontRole] = useState<"heading" | "body">("heading");
  const [busy, setBusy] = useState(false);
  const fonts = useMemo(() => listFonts(), []);

  async function persist(next: BrandKit) {
    await saveBrandKit(next);
    onBrandKitChange(next);
  }

  async function handleAddColor() {
    try {
      const next = addBrandColor(brandKit, colorName || colorHex, colorHex);
      await persist(next);
      setColorName("");
      notify("Đã thêm màu thương hiệu.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Không thêm màu.", "error");
    }
  }

  async function handleAddFont() {
    try {
      const font = fonts.find((item) => item.id === fontId);
      const next = addBrandFont(brandKit, fontName || font?.label || fontId, fontId, fontRole);
      await persist(next);
      setFontName("");
      notify("Đã thêm font thương hiệu.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Không thêm font.", "error");
    }
  }

  async function handleLogoFile(file: File) {
    setBusy(true);
    try {
      const next = await addBrandLogo(brandKit, file);
      await persist(next);
      notify("Đã thêm logo thương hiệu.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Không thêm được logo.", "error");
    } finally {
      setBusy(false);
    }
  }

  const selectedInfo = selectedLayer
    ? `Layer đang chọn: ${String(selectedLayer.name ?? selectedLayer.text ?? selectedLayer.type ?? "layer")}`
    : "Chưa chọn layer nào — hãy chọn text/shape để áp màu/font.";

  return (
    <div className="design-section brand-section">
      <div className="hint">{selectedInfo}</div>

      <div className="design-card">
        <div className="design-card-title">Màu thương hiệu ({brandKit.colors.length}/30)</div>
        <div className="field">
          <div className="design-inline">
            <input
              className="input"
              placeholder="Tên màu (VD: Cam chính)"
              aria-label="Tên màu thương hiệu"
              value={colorName}
              onChange={(e) => setColorName(e.target.value)}
            />
            <input
              type="color"
              aria-label="Chọn màu thương hiệu"
              value={colorHex}
              onChange={(e) => setColorHex(e.target.value)}
              style={{ width: 42, height: 34, padding: 2 }}
            />
            <input
              className="input"
              aria-label="Mã màu thương hiệu"
              value={colorHex}
              onChange={(e) => setColorHex(e.target.value)}
              style={{ width: 96 }}
            />
            <button type="button" className="btn btn-sm btn-primary" onClick={() => void handleAddColor()}>
              <Plus size={13} /> Thêm màu
            </button>
          </div>
        </div>
        <div className="brand-swatches">
          {brandKit.colors.length === 0 && <span className="hint">Chưa có màu thương hiệu.</span>}
          {brandKit.colors.map((color) => (
            <div className="brand-swatch-wrap" key={color.id}>
              <button
                type="button"
                className="brand-swatch"
                style={{ background: color.hex }}
                title={`${color.name} · ${color.hex}`}
                aria-label={`Áp màu ${color.name} ${color.hex}`}
                onClick={() => onApplyBrandColor(color.hex)}
              />
              <button
                type="button"
                className="brand-swatch-del"
                aria-label={`Xoá màu ${color.name}`}
                onClick={() => void persist(removeBrandColor(brandKit, color.id))}
              >
                <X size={10} />
              </button>
              <span className="brand-swatch-name">{color.name}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="design-card">
        <div className="design-card-title">Font thương hiệu ({brandKit.fonts.length}/10)</div>
        <div className="field">
          <div className="design-inline">
            <input
              className="input"
              placeholder="Tên font (tuỳ chọn)"
              aria-label="Tên font thương hiệu"
              value={fontName}
              onChange={(e) => setFontName(e.target.value)}
            />
            <select
              className="select"
              aria-label="Chọn font thương hiệu"
              value={fontId}
              onChange={(e) => setFontId(e.target.value)}
            >
              {fonts.map((font) => (
                <option key={font.id} value={font.id}>
                  {font.label}
                </option>
              ))}
            </select>
            <select
              className="select"
              aria-label="Vai trò font"
              value={fontRole}
              onChange={(e) => setFontRole(e.target.value as "heading" | "body")}
            >
              <option value="heading">Tiêu đề</option>
              <option value="body">Thân bài</option>
            </select>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => void handleAddFont()}>
              <Plus size={13} /> Thêm font
            </button>
          </div>
        </div>
        <div className="brand-list">
          {brandKit.fonts.length === 0 && <span className="hint">Chưa có font thương hiệu.</span>}
          {brandKit.fonts.map((font) => (
            <div className="brand-row" key={font.id}>
              <Type size={14} aria-hidden="true" />
              <span className="grow">
                {font.name} <span className="hint">({font.fontId}{font.role ? ` · ${font.role}` : ""})</span>
              </span>
              <button
                type="button"
                className="btn btn-sm"
                aria-label={`Áp font ${font.name}`}
                onClick={() => onApplyBrandFont(font.fontId)}
              >
                Áp
              </button>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                aria-label={`Xoá font ${font.name}`}
                onClick={() => void persist(removeBrandFont(brandKit, font.id))}
              >
                <Trash2 size={12} />
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="design-card">
        <div className="design-card-title">Logo thương hiệu ({brandKit.logos.length}/10)</div>
        <label className="btn btn-sm" style={{ cursor: "pointer" }}>
          <Upload size={13} /> Tải logo lên
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            className="sr-only"
            aria-label="Tải lên logo thương hiệu"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleLogoFile(file);
              e.target.value = "";
            }}
          />
        </label>
        <div className="brand-logo-list">
          {brandKit.logos.length === 0 && <span className="hint">Chưa có logo thương hiệu.</span>}
          {brandKit.logos.map((logo) => (
            <div className="brand-logo-row" key={logo.id}>
              <BrandLogoPreview logo={logo} />
              <span className="grow">{logo.name}</span>
              <button
                type="button"
                className="btn btn-sm"
                aria-label={`Chèn logo ${logo.name}`}
                disabled={busy}
                onClick={() => {
                  void (async () => {
                    try {
                      await onInsertBrandLogo(logo);
                      notify(`Đã chèn logo ${logo.name}.`, "success");
                    } catch (err) {
                      notify(err instanceof Error ? err.message : "Không chèn được logo.", "error");
                    }
                  })();
                }}
              >
                <ImagePlus size={13} /> Chèn
              </button>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                aria-label={`Xoá logo ${logo.name}`}
                onClick={() => void persist(removeBrandLogo(brandKit, logo.id))}
              >
                <Trash2 size={12} />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------- Pages */

function PagesPanel({ onClose }: { onClose: () => void }) {
  const files = useFiles();
  const { notify } = useStatus();
  const active = files.active;
  const activePage = activePageOf(active);
  const [newW, setNewW] = useState(1080);
  const [newH, setNewH] = useState(1080);
  const [bgKind, setBgKind] = useState<"solid" | "transparent">("solid");
  const [bgColor, setBgColor] = useState("#ffffff");
  const [busy, setBusy] = useState(false);

  const [resizeW, setResizeW] = useState(1080);
  const [resizeH, setResizeH] = useState(1080);
  const [scope, setScope] = useState<"page" | "all">("page");
  const [layout, setLayout] = useState<"smart" | "uniform" | "stretch">("smart");
  const [bgMode, setBgMode] = useState<"cover" | "contain" | "stretch">("cover");
  const [fillColor, setFillColor] = useState("#ffffff");
  const [preview, setPreview] = useState<string | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [resizing, setResizing] = useState(false);

  useEffect(() => {
    if (activePage && activePage.width && activePage.height) {
      setResizeW(activePage.width);
      setResizeH(activePage.height);
    }
  }, [activePage?.id, activePage?.width, activePage?.height]);

  async function createBlank() {
    const error = validatePageSize(newW, newH);
    if (error) {
      notify(error, "error");
      return;
    }
    setBusy(true);
    try {
      const seed = await createBlankPageSeed({
        name: "Trang 1",
        width: newW,
        height: newH,
        kind: bgKind,
        color: bgColor,
      });
      files.addDesignDocument({
        name: `thiet-ke-${newW}x${newH}`,
        title: "Thiết kế mới",
        pages: [seed],
      });
      notify(`Đã tạo thiết kế ${newW}×${newH}.`, "success");
      onClose();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Không tạo được thiết kế.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function doPreview() {
    if (!activePage) return;
    const error = validatePageSize(resizeW, resizeH);
    if (error) {
      notify(error, "error");
      return;
    }
    setPreviewBusy(true);
    try {
      const url = await previewMagicResize(
        activePage,
        resizeW,
        resizeH,
        { layout, backgroundMode: bgMode, fillColor },
        320,
      );
      setPreview(url);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Không tạo được xem trước.", "error");
    } finally {
      setPreviewBusy(false);
    }
  }

  async function applyResize() {
    if (!active || !activePage) return;
    const error = validatePageSize(resizeW, resizeH);
    if (error) {
      notify(error, "error");
      return;
    }
    setResizing(true);
    try {
      const options = { layout, backgroundMode: bgMode, fillColor };
      const pages: DocPage[] = [];
      for (const page of active.pages) {
        if (scope === "all" || page.id === activePage.id) {
          pages.push(await magicResizePage(page, resizeW, resizeH, options));
        } else {
          pages.push(page);
        }
      }
      files.replacePages(active.key, pages, active.activePageId, "Magic Resize");
      try {
        window.dispatchEvent(
          new CustomEvent("it:page-resized", {
            detail: {
              key: active.key,
              pageId: activePage.id,
              sx: resizeW / Math.max(1, activePage.width || resizeW),
              sy: resizeH / Math.max(1, activePage.height || resizeH),
            },
          }),
        );
      } catch {
        /* bỏ qua */
      }
      setPreview(null);
      notify(`Đã đổi kích thước ${scope === "all" ? "tất cả trang" : "trang hiện tại"}.`, "success");
      onClose();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Không đổi được kích thước.", "error");
    } finally {
      setResizing(false);
    }
  }

  return (
    <div className="design-section pages-section">
      <div className="design-card">
        <div className="design-card-title">Tạo thiết kế mới</div>
        <div className="chip-row">
          {SIZE_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              className={`chip${newW === preset.width && newH === preset.height ? " active" : ""}`}
              onClick={() => {
                setNewW(preset.width);
                setNewH(preset.height);
              }}
            >
              {preset.label}
            </button>
          ))}
        </div>
        <div className="design-inline">
          <div className="field">
            <label htmlFor="new-design-w">Rộng (px)</label>
            <input
              id="new-design-w"
              className="input"
              type="number"
              min={16}
              max={8192}
              value={newW}
              onChange={(e) => setNewW(Number(e.target.value) || 0)}
            />
          </div>
          <div className="field">
            <label htmlFor="new-design-h">Cao (px)</label>
            <input
              id="new-design-h"
              className="input"
              type="number"
              min={16}
              max={8192}
              value={newH}
              onChange={(e) => setNewH(Number(e.target.value) || 0)}
            />
          </div>
          <div className="field">
            <label htmlFor="new-design-bg">Nền</label>
            <select
              id="new-design-bg"
              className="select"
              value={bgKind}
              onChange={(e) => setBgKind(e.target.value as "solid" | "transparent")}
            >
              <option value="solid">Màu nền</option>
              <option value="transparent">Trong suốt</option>
            </select>
          </div>
          {bgKind === "solid" && (
            <div className="field">
              <label htmlFor="new-design-color">Màu nền</label>
              <input
                id="new-design-color"
                type="color"
                value={bgColor}
                onChange={(e) => setBgColor(e.target.value)}
                style={{ width: 44, height: 32, padding: 2 }}
              />
            </div>
          )}
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={busy}
            onClick={() => void createBlank()}
          >
            <Plus size={13} /> Tạo thiết kế
          </button>
        </div>
      </div>

      {active && activePage && (
        <div className="design-card">
          <div className="design-card-title">
            Trang hiện tại: {activePage.name} · {activePage.width || "?"}×{activePage.height || "?"}px
          </div>
          {!active.isDesign && (
            <div className="hint">
              Ảnh thường chỉ có 1 trang — PageBar chỉ hiển thị với thiết kế được tạo từ công cụ Thiết kế. Hãy tạo thiết kế mới hoặc dùng mẫu để có nhiều trang.
            </div>
          )}
          {active.isDesign && (
          <div className="design-actions">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                const id = files.addPage(active.key);
                if (id) notify("Đã thêm trang trống.", "success");
                else notify("Đã đạt giới hạn 100 trang.", "warn");
              }}
            >
              <Plus size={13} /> Thêm trang
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                const id = files.addPage(active.key, { duplicateOf: activePage.id });
                if (id) notify("Đã nhân bản trang.", "success");
                else notify("Đã đạt giới hạn 100 trang.", "warn");
              }}
            >
              <Copy size={13} /> Nhân bản trang
            </button>
            <button
              type="button"
              className="btn btn-sm btn-danger"
              disabled={active.pages.length <= 1}
              onClick={() => {
                if (window.confirm(`Xoá trang “${activePage.name}”?`)) {
                  files.deletePage(active.key, activePage.id);
                  notify("Đã xoá trang.", "success");
                }
              }}
            >
              <Trash2 size={13} /> Xoá trang
            </button>
          </div>
          )}
        </div>
      )}

      <div className="design-card">
        <div className="design-card-title">Magic Resize</div>
        <div className="chip-row">
          {SIZE_PRESETS.slice(0, 5).map((preset) => (
            <button
              key={preset.label}
              type="button"
              className={`chip${resizeW === preset.width && resizeH === preset.height ? " active" : ""}`}
              onClick={() => {
                setResizeW(preset.width);
                setResizeH(preset.height);
                setPreview(null);
              }}
            >
              {preset.label}
            </button>
          ))}
        </div>
        <div className="design-inline">
          <div className="field">
            <label htmlFor="resize-w">Rộng mới</label>
            <input
              id="resize-w"
              className="input"
              type="number"
              min={16}
              max={8192}
              value={resizeW}
              onChange={(e) => {
                setResizeW(Number(e.target.value) || 0);
                setPreview(null);
              }}
            />
          </div>
          <div className="field">
            <label htmlFor="resize-h">Cao mới</label>
            <input
              id="resize-h"
              className="input"
              type="number"
              min={16}
              max={8192}
              value={resizeH}
              onChange={(e) => {
                setResizeH(Number(e.target.value) || 0);
                setPreview(null);
              }}
            />
          </div>
          <div className="field">
            <label htmlFor="resize-scope">Phạm vi</label>
            <select
              id="resize-scope"
              className="select"
              value={scope}
              onChange={(e) => setScope(e.target.value as "page" | "all")}
            >
              <option value="page">Trang hiện tại</option>
              <option value="all">Tất cả trang</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="resize-layout">Bố cục</label>
            <select
              id="resize-layout"
              className="select"
              value={layout}
              onChange={(e) => setLayout(e.target.value as "smart" | "uniform" | "stretch")}
            >
              <option value="smart">Thông minh (neo tỉ lệ)</option>
              <option value="uniform">Scale đều</option>
              <option value="stretch">Kéo giãn</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="resize-bgmode">Nền</label>
            <select
              id="resize-bgmode"
              className="select"
              value={bgMode}
              onChange={(e) => setBgMode(e.target.value as "cover" | "contain" | "stretch")}
            >
              <option value="cover">Phủ kín (cover)</option>
              <option value="contain">Vừa khung (contain)</option>
              <option value="stretch">Kéo giãn</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="resize-fill">Màu tô (contain)</label>
            <input
              id="resize-fill"
              type="color"
              value={fillColor}
              onChange={(e) => setFillColor(e.target.value)}
              style={{ width: 44, height: 32, padding: 2 }}
            />
          </div>
        </div>
        <div className="design-actions">
          <button
            type="button"
            className="btn btn-sm"
            disabled={!activePage || previewBusy}
            onClick={() => void doPreview()}
          >
            <Sparkles size={13} /> {previewBusy ? "Đang xem trước…" : "Xem trước"}
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={!activePage || resizing}
            onClick={() => void applyResize()}
          >
            <WandSparkles size={13} /> {resizing ? "Đang áp dụng…" : "Áp dụng"}
          </button>
        </div>
        {preview && (
          <div className="magic-preview">
            <img src={preview} alt="Xem trước Magic Resize" />
          </div>
        )}
      </div>
    </div>
  );
}

/* --------------------------------------------------------------------- Data */

function DataPanel({ onClose }: { onClose: () => void }) {
  const files = useFiles();
  const { notify } = useStatus();
  const active = files.active;
  const activePage = activePageOf(active);
  const [csvText, setCsvText] = useState("");
  const [fileName, setFileName] = useState("");
  const [parsed, setParsed] = useState<ReturnType<typeof parseCsv> | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [merging, setMerging] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const templateLayers = useMemo(
    () => (activePage?.layers ?? []).filter((layer) => !isBackground(layer)) as Layer[],
    [activePage],
  );
  const placeholders = useMemo(() => collectPlaceholders(templateLayers), [templateLayers]);
  const missingHeaders = useMemo(() => {
    if (!parsed) return [] as string[];
    const headers = new Set(parsed.headers);
    return placeholders.filter((key) => !headers.has(key));
  }, [parsed, placeholders]);

  function analyze(text: string) {
    setCsvText(text);
    setParseError(null);
    if (text.length > 2 * 1024 * 1024) {
      setParsed(null);
      setParseError("CSV vượt quá 2MB.");
      return;
    }
    if (!text.trim()) {
      setParsed(null);
      return;
    }
    try {
      setParsed(parseCsv(text));
    } catch (err) {
      setParsed(null);
      setParseError(err instanceof Error ? err.message : "CSV không hợp lệ.");
    }
  }

  async function handleFile(file: File) {
    if (file.size > 2 * 1024 * 1024) {
      setParseError("CSV vượt quá 2MB.");
      return;
    }
    setFileName(file.name);
    const text = await file.text();
    analyze(text);
  }

  async function runMerge() {
    if (!active || !activePage) {
      notify("Chưa có thiết kế để trộn dữ liệu.", "info");
      return;
    }
    if (!parsed) {
      notify("Hãy chọn hoặc dán CSV hợp lệ trước.", "info");
      return;
    }
    const bgLayer = activePage.layers.find(isBackground);
    const bgFile = bgLayer?.file ?? activePage.background.file ?? active.file;
    setMerging(true);
    setProgress({ done: 0, total: parsed.rows.length });
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const result = await mergeCsvPages(
        {
          width: activePage.width || 1080,
          height: activePage.height || 1080,
          file: bgFile,
          background: activePage.background,
          layers: templateLayers,
          groups: activePage.groups,
          guides: activePage.guides,
          grid: activePage.grid,
        },
        parsed,
        {
          signal: controller.signal,
          onProgress: (done, total) => setProgress({ done, total }),
        },
      );
      const title = `${active.title ?? active.file.name.replace(/\.[^.]+$/, "")} (CSV)`;
      files.addDesignDocument({
        name: title,
        title,
        pages: result.pages,
        activePageId: result.pages[0]?.id,
      });
      const extra =
        result.missingPlaceholders.length > 0
          ? ` Cảnh báo: thiếu cột ${result.missingPlaceholders.join(", ")}.`
          : "";
      notify(`Đã trộn CSV thành ${result.rowCount} trang.${extra}`, "success");
      onClose();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Không trộn được dữ liệu.";
      notify(message, message.includes("huỷ") ? "info" : "error");
    } finally {
      abortRef.current = null;
      setMerging(false);
      setProgress(null);
    }
  }

  return (
    <div className="design-section data-section">
      <div className="design-card">
        <div className="design-card-title">Trộn dữ liệu (CSV) vào trang đang chọn</div>
        <div className="hint">
          Dùng placeholder dạng <code>{"{{Tên cột}}"}</code> trong layer chữ của trang mẫu. Mỗi dòng CSV tạo
          một trang mới; thiết kế gốc không bị sửa.
        </div>
        {placeholders.length > 0 ? (
          <div className="chip-row">
            {placeholders.map((key) => (
              <span
                key={key}
                className={`chip${parsed && !parsed.headers.includes(key) ? " warn" : ""}`}
              >
                {`{{${key}}}`}
              </span>
            ))}
          </div>
        ) : (
          <div className="notice">
            Trang hiện tại chưa có placeholder. Hãy thêm chữ chứa <code>{"{{Tên cột}}"}</code>.
          </div>
        )}
        <div className="design-inline">
          <label className="btn btn-sm" style={{ cursor: "pointer" }}>
            <Upload size={13} /> Chọn file CSV
            <input
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              aria-label="Chọn file CSV"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleFile(file);
                e.target.value = "";
              }}
            />
          </label>
          <span className="hint">{fileName || "hoặc dán bên dưới"}</span>
        </div>
        <textarea
          className="input csv-textarea"
          rows={5}
          aria-label="Dữ liệu CSV"
          placeholder={"Tên;Giá\nÁo thun;199.000đ\nQuần jean;299.000đ"}
          value={csvText}
          onChange={(e) => analyze(e.target.value)}
        />
        {parseError && <div className="notice error">{parseError}</div>}
        {parsed && (
          <>
            <div className="hint">
              {parsed.rows.length} dòng · {parsed.headers.length} cột · phân cách “{parsed.delimiter === "\t" ? "Tab" : parsed.delimiter}”
              {missingHeaders.length > 0 && ` · Thiếu cột: ${missingHeaders.join(", ")}`}
            </div>
            <div className="csv-table-wrap">
              <table className="csv-table">
                <thead>
                  <tr>
                    {parsed.headers.map((header) => (
                      <th key={header}>{header}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {parsed.rows.slice(0, 20).map((row, rowIndex) => (
                    <tr key={rowIndex}>
                      {parsed.headers.map((_, cellIndex) => (
                        <td key={cellIndex}>{row[cellIndex] ?? ""}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {parsed.rows.length > 20 && (
              <div className="hint">Đang hiển thị 20/{parsed.rows.length} dòng đầu.</div>
            )}
            {parsed.rows.length > 200 && (
              <div className="notice">
                {parsed.rows.length} trang sẽ được tạo — có thể mất vài giây trên thiết bị yếu.
              </div>
            )}
          </>
        )}
        {merging && (
          <div className="merge-progress">
            <div className="hint">
              Đang trộn {progress?.done ?? 0}/{progress?.total ?? 0} trang…
            </div>
            <progress value={progress?.done ?? 0} max={progress?.total ?? 1} />
          </div>
        )}
        <div className="design-actions">
          {!merging && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!parsed || !activePage}
              onClick={() => void runMerge()}
            >
              <Sparkles size={13} /> Trộn dữ liệu
            </button>
          )}
          {merging && (
            <button
              type="button"
              className="btn btn-sm btn-danger"
              onClick={() => abortRef.current?.abort()}
            >
              Huỷ
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------------- IO */

function IOPanel({
  onImportSvgFile,
  onTemplateImported,
}: {
  onImportSvgFile: (file: File) => Promise<void>;
  onTemplateImported: () => Promise<void>;
}) {
  const files = useFiles();
  const { notify } = useStatus();
  const active = files.active;
  const activePage = activePageOf(active);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string>("");

  async function exportItDesign() {
    if (!active) return;
    setBusy(true);
    setStatus("Đang đóng gói .itdesign…");
    try {
      const name = active.title ?? active.file.name.replace(/\.[^.]+$/, "");
      const bytes = await buildDesignFile({
        kind: "design",
        name,
        pages: active.pages,
        activePageId: active.activePageId,
      });
      downloadBlob(
        new Blob([bytes.slice().buffer as ArrayBuffer], { type: "application/zip" }),
        designFileName(name),
      );
      notify("Đã xuất thiết kế .itdesign.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Không xuất được thiết kế.", "error");
    } finally {
      setBusy(false);
      setStatus("");
    }
  }

  async function importItDesign(file: File) {
    setBusy(true);
    setStatus("Đang đọc .itdesign…");
    try {
      if (file.size > 100 * 1024 * 1024) throw new Error("File vượt quá 100MB.");
      const bytes = new Uint8Array(await file.arrayBuffer());
      const imported = await parseDesignFile(bytes);
      if (imported.kind === "design" && imported.pages) {
        files.addDesignDocument({
          name: imported.name,
          title: imported.name,
          pages: imported.pages,
          activePageId: imported.activePageId,
        });
        notify(
          `Đã nhập thiết kế “${imported.name}” (${imported.pages.length} trang).` +
            (imported.missingAssets ? ` Thiếu ${imported.missingAssets} ảnh.` : ""),
          imported.missingAssets ? "warn" : "success",
        );
      } else if (imported.kind === "template" && imported.template) {
        await saveUserTemplate(imported.template);
        await onTemplateImported();
        notify(`Đã nhập mẫu “${imported.name}” vào Của tôi.`, "success");
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : "Không nhập được file.", "error");
    } finally {
      setBusy(false);
      setStatus("");
    }
  }

  async function exportSvg(allPages: boolean) {
    if (!active || !activePage) return;
    setBusy(true);
    setStatus("Đang tạo SVG…");
    try {
      const base = safeName(active.title ?? active.file.name);
      if (!allPages) {
        const svg = await exportSvgPage({
          ...activePage,
          width: activePage.width || undefined,
          height: activePage.height || undefined,
        });
        downloadBlob(
          new Blob([svg], { type: "image/svg+xml;charset=utf-8" }),
          `${base}-${safeName(activePage.name)}.svg`,
        );
      } else {
        const entries: Record<string, Uint8Array> = {};
        const used = new Set<string>();
        for (let i = 0; i < active.pages.length; i++) {
          const page = active.pages[i]!;
          const svg = await exportSvgPage({
            ...page,
            width: page.width || undefined,
            height: page.height || undefined,
          });
          let name = `${safeName(page.name || `trang-${i + 1}`)}.svg`;
          let n = 2;
          while (used.has(name)) {
            name = name.replace(/\.svg$/, `-${n++}.svg`);
          }
          used.add(name);
          entries[name] = strToU8(svg);
        }
        const zipped = zipSync(entries, { level: 6 });
        downloadBlob(
          new Blob([zipped.slice().buffer as ArrayBuffer], { type: "application/zip" }),
          `${base}-svg.zip`,
        );
      }
      notify("Đã xuất SVG.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Không xuất được SVG.", "error");
    } finally {
      setBusy(false);
      setStatus("");
    }
  }

  return (
    <div className="design-section io-section">
      {status && <div className="notice">{status}</div>}
      <div className="design-card">
        <div className="design-card-title">Thiết kế .itdesign</div>
        <div className="hint">Gói JSON + ảnh trong một file ZIP, dùng chung cho thiết kế và mẫu.</div>
        <div className="design-actions">
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy || !active}
            onClick={() => void exportItDesign()}
          >
            <Download size={13} /> Xuất thiết kế .itdesign
          </button>
          <label className="btn btn-sm" style={{ cursor: "pointer" }}>
            <Upload size={13} /> Nhập .itdesign
            <input
              type="file"
              accept=".itdesign,application/zip"
              className="sr-only"
              aria-label="Nhập file thiết kế .itdesign"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void importItDesign(file);
                e.target.value = "";
              }}
            />
          </label>
        </div>
      </div>
      <div className="design-card">
        <div className="design-card-title">SVG</div>
        <div className="hint">
          Xuất SVG dùng vector cho text/hình cơ bản; layer phức tạp (adjustment, mask, style…) được nhúng
          raster để giữ đúng hình.
        </div>
        <div className="design-actions">
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy || !activePage}
            onClick={() => void exportSvg(false)}
          >
            <Download size={13} /> Xuất SVG trang này
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy || !active || active.pages.length < 1}
            onClick={() => void exportSvg(true)}
          >
            <Download size={13} /> Xuất SVG tất cả trang (.zip)
          </button>
          <label className="btn btn-sm" style={{ cursor: "pointer" }}>
            <Upload size={13} /> Nhập SVG
            <input
              type="file"
              accept=".svg,image/svg+xml"
              className="sr-only"
              aria-label="Nhập file SVG"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                void (async () => {
                  try {
                    await onImportSvgFile(file);
                  } finally {
                    // reset input sau khi xử lý
                  }
                })();
                e.target.value = "";
              }}
            />
          </label>
        </div>
      </div>
      <div className="design-card">
        <div className="design-card-title">Preset xuất theo kênh</div>
        <div className="hint">
          Mở nút <strong>Tải xuống</strong> trên thanh trên để chọn preset Instagram, TikTok, YouTube,
          Shopee, Facebook, A4 300 DPI kèm bleed, PDF nhiều trang hoặc ZIP ảnh.
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------- Drawer */

export default function DesignDrawer({
  open,
  initialTab,
  initialResourceView = "templates",
  onClose,
  brandKit,
  onBrandKitChange,
  selectedLayer,
  onApplyBrandColor,
  onApplyBrandFont,
  onInsertBrandLogo,
  onInsertResource,
  onImportSvgFile,
}: Props) {
  const [tab, setTab] = useState<DesignDrawerTab>(initialTab);
  const [resourceView, setResourceView] = useState<DesignResourceView>(initialResourceView);
  const [userTemplates, setUserTemplates] = useState<TemplateDef[]>([]);

  const reloadTemplates = async () => {
    setUserTemplates(await listUserTemplates());
  };

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setResourceView(initialResourceView);
    void reloadTemplates();
  }, [open, initialTab, initialResourceView]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="design-drawer-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="design-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Thiết kế"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="design-drawer-head">
          <div className="design-drawer-title">
            <Sparkles size={16} aria-hidden="true" /> Thiết kế
          </div>
          <button type="button" className="zoom-btn" aria-label="Đóng bảng thiết kế" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="seg-tabs design-tabs" role="tablist" aria-label="Nhóm thiết kế">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className={`seg-tab${tab === item.id ? " active" : ""}`}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="design-drawer-body">
          {tab === "templates" && (
            <>
              <div className="seg-tabs design-subtabs" role="tablist" aria-label="Mẫu hoặc tài nguyên">
                <button
                  type="button"
                  role="tab"
                  aria-selected={resourceView === "templates"}
                  className={`seg-tab${resourceView === "templates" ? " active" : ""}`}
                  onClick={() => setResourceView("templates")}
                >
                  <Folder size={13} /> Mẫu thiết kế
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={resourceView === "resources"}
                  className={`seg-tab${resourceView === "resources" ? " active" : ""}`}
                  onClick={() => setResourceView("resources")}
                >
                  <ImagePlus size={13} /> Tài nguyên
                </button>
              </div>
              {resourceView === "templates" ? (
                <TemplatesSection
                  userTemplates={userTemplates}
                  reloadTemplates={reloadTemplates}
                  selectedLayer={selectedLayer}
                  onClose={onClose}
                />
              ) : (
                <ResourcesSection onInsertResource={onInsertResource} onClose={onClose} />
              )}
            </>
          )}
          {tab === "pages" && <PagesPanel onClose={onClose} />}
          {tab === "brand" && (
            <BrandPanel
              brandKit={brandKit}
              onBrandKitChange={onBrandKitChange}
              selectedLayer={selectedLayer}
              onApplyBrandColor={onApplyBrandColor}
              onApplyBrandFont={onApplyBrandFont}
              onInsertBrandLogo={onInsertBrandLogo}
            />
          )}
          {tab === "data" && <DataPanel onClose={onClose} />}
          {tab === "io" && (
            <IOPanel
              onImportSvgFile={onImportSvgFile}
              onTemplateImported={async () => {
                await reloadTemplates();
                setTab("templates");
                setResourceView("templates");
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
