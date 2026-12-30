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
import NumberInput from "./NumberInput";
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
import { useI18n } from "../i18n/I18nProvider";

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

const TAB_IDS: DesignDrawerTab[] = ["templates", "pages", "brand", "data", "io"];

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
  const { t } = useI18n();
  const files = useFiles();
  const { notify } = useStatus();
  const active = files.active;
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("all");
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
      if (category !== "all" && template.category !== category) return false;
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
    if (active?.title) {
      setSaveName((prev) => prev || t("panels.design.templates.nameSuffix", { title: active.title! }));
    }
  }, [active?.title, t]);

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
      notify(t("panels.design.templates.createdToast", { name: template.name }), "success");
      onClose();
    } catch (err) {
      notify(err instanceof Error ? err.message : t("panels.design.templates.useError"), "error");
    } finally {
      setBusy(false);
    }
  }

  async function saveCurrentAsTemplate() {
    if (!active) {
      notify(t("panels.design.templates.noDesignToSave"), "info");
      return;
    }
    const name = saveName.trim();
    if (!name) {
      notify(t("panels.design.templates.enterNamePrompt"), "info");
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
      notify(t("panels.design.templates.savedToast", { name: template.name }), "success");
      setShowSave(false);
      setView("mine");
      setSelectedId(template.id);
    } catch (err) {
      notify(err instanceof Error ? err.message : t("panels.design.templates.saveError"), "error");
    } finally {
      setBusy(false);
    }
  }

  async function removeTemplate(template: TemplateDef) {
    if (template.source !== "user") return;
    if (!window.confirm(t("panels.design.templates.deleteConfirm", { name: template.name }))) return;
    await deleteUserTemplate(template.id);
    await reloadTemplates();
    notify(t("panels.design.templates.deletedToast"), "success");
  }

  async function exportTemplate(template: TemplateDef) {
    setBusy(true);
    try {
      const bytes = await buildDesignFile({ kind: "template", name: template.name, template });
      downloadBlob(
        new Blob([bytes.slice().buffer as ArrayBuffer], { type: "application/zip" }),
        designFileName(template.name),
      );
      notify(t("panels.design.templates.exportedToast"), "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : t("panels.design.templates.exportError"), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="design-section template-section">
      <div className="design-row template-toolbar">
        <div className="seg-tabs design-subtabs" role="tablist" aria-label={t("panels.design.templates.libraryAria")}>
          <button
            type="button"
            role="tab"
            aria-selected={view === "all"}
            className={`seg-tab${view === "all" ? " active" : ""}`}
            onClick={() => setView("all")}
          >
            {t("panels.design.templates.all")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === "mine"}
            className={`seg-tab${view === "mine" ? " active" : ""}`}
            onClick={() => setView("mine")}
          >
            {t("panels.design.templates.mine")}
          </button>
        </div>
        <div className="template-search">
          <Search size={14} aria-hidden="true" />
          <input
            className="input"
            type="search"
            placeholder={t("panels.design.templates.searchPlaceholder")}
            aria-label={t("panels.design.templates.searchAria")}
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
          <Save size={13} /> {t("panels.design.templates.saveBtn")}
        </button>
      </div>

      {showSave && (
        <div className="design-card save-template-form">
          <div className="field">
            <label htmlFor="tpl-save-name">{t("panels.design.templates.saveNameLabel")}</label>
            <input
              id="tpl-save-name"
              className="input"
              aria-label={t("panels.design.templates.saveNameLabel")}
              maxLength={80}
              value={saveName}
              onChange={(e) => setSaveName(e.target.value)}
              placeholder={t("panels.design.templates.saveNamePlaceholder")}
            />
          </div>
          <div className="field">
            <label htmlFor="tpl-save-cat">{t("panels.design.templates.saveCategoryLabel")}</label>
            <select
              id="tpl-save-cat"
              className="select"
              aria-label={t("panels.design.templates.saveCategoryAria")}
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
            aria-label={t("panels.design.templates.saveConfirmAria")}
            disabled={busy}
            onClick={() => void saveCurrentAsTemplate()}
          >
            <Save size={13} /> {t("panels.design.templates.saveSubmit")}
          </button>
        </div>
      )}

      <div className="chip-row" role="group" aria-label={t("panels.design.templates.categoriesAria")}>
        {["all", ...TEMPLATE_CATEGORIES].map((item) => (
          <button
            key={item}
            type="button"
            className={`chip${category === item ? " active" : ""}`}
            aria-pressed={category === item}
            onClick={() => setCategory(item)}
          >
            {item === "all" ? t("panels.design.allCategories") : item}
          </button>
        ))}
      </div>

      <div className="template-layout">
        <div className="template-grid">
          {filtered.length === 0 && (
            <div className="hint">
              {view === "mine"
                ? t("panels.design.templates.emptyMine")
                : t("panels.design.templates.emptySearch")}
            </div>
          )}
          {filtered.map((template) => (
            <button
              key={template.id}
              type="button"
              className={`template-card${selected?.id === template.id ? " active" : ""}`}
              aria-label={t("panels.design.templates.cardAria", { name: template.name })}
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
                  {" · "}
                  {selected.source === "builtin"
                    ? t("panels.design.templates.sourceBuiltin")
                    : t("panels.design.templates.sourceMine")}
                </div>
                {selected.placeholders.length > 0 && (
                  <div className="hint">
                    {t("panels.design.templates.placeholdersLabel", {
                      list: selected.placeholders.map((p) => `{{${p.key}}}`).join(", "),
                    })}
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
                  <Check size={13} /> {t("panels.design.templates.useBtn")}
                </button>
                {selected.source === "user" && (
                  <>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={busy}
                      onClick={() => void exportTemplate(selected)}
                    >
                      <Download size={13} /> {t("panels.design.templates.exportBtn")}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      onClick={() => void removeTemplate(selected)}
                    >
                      <Trash2 size={13} /> {t("panels.common.delete")}
                    </button>
                  </>
                )}
              </div>
            </>
          ) : (
            <div className="hint">{t("panels.design.templates.selectPrompt")}</div>
          )}
        </div>
      </div>
      {selectedLayer && (
        <div className="hint">
          {t("panels.design.templates.tipNonDestructive")}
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
  const { t } = useI18n();
  const { notify } = useStatus();
  const [userResources, setUserResources] = useState<ResourceDef[]>([]);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("all");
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
      if (category !== "all" && resource.category !== category) return false;
      if (!q) return true;
      return normalizeSearch(`${resource.name} ${resource.tags.join(" ")} ${resource.category}`).includes(q);
    });
  }, [all, query, category]);

  async function uploadResource(file: File) {
    if (file.size > 1024 * 1024) {
      notify(t("panels.design.resources.svgTooLarge"), "error");
      return;
    }
    setBusy(true);
    try {
      const raw = await file.text();
      const sanitized = sanitizeSvgText(raw);
      const record = await saveUserResourceSvg({
        name: file.name.replace(/\.svg$/i, ""),
        category: "shape",
        tags: ["mine"],
        svg: sanitized.svg,
      });
      if (userResources.length >= 50) throw new Error(t("panels.design.resources.maxResourcesError"));
      await saveUserResource(record as ResourceRecord);
      setReloadTick((v) => v + 1);
      notify(t("panels.design.resources.addedToast", { name: record.name }), "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : t("panels.design.resources.importError"), "error");
    } finally {
      setBusy(false);
    }
  }

  async function remove(resource: ResourceDef) {
    if (resource.builtin) return;
    if (!window.confirm(t("panels.design.resources.deleteConfirm", { name: resource.name }))) return;
    await deleteUserResource(resource.id);
    setReloadTick((v) => v + 1);
    notify(t("panels.design.resources.deletedToast"), "success");
  }

  return (
    <div className="design-section resource-section">
      <div className="design-row">
        <div className="template-search">
          <Search size={14} aria-hidden="true" />
          <input
            className="input"
            type="search"
            placeholder={t("panels.design.resources.searchPlaceholder")}
            aria-label={t("panels.design.resources.searchAria")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <label className="btn btn-sm" style={{ cursor: "pointer" }}>
          <Upload size={13} /> {t("panels.design.resources.uploadSvg")}
          <input
            type="file"
            accept=".svg,image/svg+xml"
            className="sr-only"
            aria-label={t("panels.design.resources.uploadSvgAria")}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void uploadResource(file);
              e.target.value = "";
            }}
          />
        </label>
      </div>
      <div className="chip-row" role="group" aria-label={t("panels.design.resources.categoriesAria")}>
        {["all", ...RESOURCE_CATEGORIES.map((c) => c.id)].map((id) => (
          <button
            key={id}
            type="button"
            className={`chip${category === id ? " active" : ""}`}
            onClick={() => setCategory(id)}
          >
            {id === "all"
              ? t("panels.design.allCategories")
              : RESOURCE_CATEGORIES.find((c) => c.id === id)?.label ?? id}
          </button>
        ))}
      </div>
      <div className="resource-grid">
        {filtered.map((resource) => (
          <div className="resource-card" key={resource.id}>
            <button
              type="button"
              className="resource-insert"
              aria-label={t("panels.design.resources.insertAria", { name: resource.name })}
              disabled={busy}
              onClick={() => {
                void (async () => {
                  try {
                    await onInsertResource(resource);
                    notify(t("panels.design.resources.insertedToast", { name: resource.name }), "success");
                    onClose();
                  } catch (err) {
                    notify(
                      err instanceof Error ? err.message : t("panels.design.resources.insertError"),
                      "error",
                    );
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
                aria-label={t("panels.design.resources.deleteAria", { name: resource.name })}
                onClick={() => void remove(resource)}
              >
                <X size={11} />
              </button>
            )}
          </div>
        ))}
        {filtered.length === 0 && <div className="hint">{t("panels.design.resources.empty")}</div>}
      </div>
      <div className="hint">
        {t("panels.design.resources.hint")}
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
  const { t } = useI18n();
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
      notify(t("panels.design.brand.addedColorToast"), "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : t("panels.design.brand.addColorError"), "error");
    }
  }

  async function handleAddFont() {
    try {
      const font = fonts.find((item) => item.id === fontId);
      const next = addBrandFont(brandKit, fontName || font?.label || fontId, fontId, fontRole);
      await persist(next);
      setFontName("");
      notify(t("panels.design.brand.addedFontToast"), "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : t("panels.design.brand.addFontError"), "error");
    }
  }

  async function handleLogoFile(file: File) {
    setBusy(true);
    try {
      const next = await addBrandLogo(brandKit, file);
      await persist(next);
      notify(t("panels.design.brand.addedLogoToast"), "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : t("panels.design.brand.addLogoError"), "error");
    } finally {
      setBusy(false);
    }
  }

  const selectedInfo = selectedLayer
    ? t("panels.design.brand.selectedLayerInfo", {
        name: String(selectedLayer.name ?? selectedLayer.text ?? selectedLayer.type ?? "layer"),
      })
    : t("panels.design.brand.noLayerInfo");

  return (
    <div className="design-section brand-section">
      <div className="hint">{selectedInfo}</div>

      <div className="design-card">
        <div className="design-card-title">
          {t("panels.design.brand.colorsTitle", { count: brandKit.colors.length })}
        </div>
        <div className="field">
          <div className="design-inline">
            <input
              className="input"
              placeholder={t("panels.design.brand.colorNamePlaceholder")}
              aria-label={t("panels.design.brand.colorNameAria")}
              value={colorName}
              onChange={(e) => setColorName(e.target.value)}
            />
            <input
              type="color"
              aria-label={t("panels.design.brand.colorPickerAria")}
              value={colorHex}
              onChange={(e) => setColorHex(e.target.value)}
              style={{ width: 42, height: 34, padding: 2 }}
            />
            <input
              className="input"
              aria-label={t("panels.design.brand.colorHexAria")}
              value={colorHex}
              onChange={(e) => setColorHex(e.target.value)}
              style={{ width: 96 }}
            />
            <button type="button" className="btn btn-sm btn-primary" onClick={() => void handleAddColor()}>
              <Plus size={13} /> {t("panels.design.brand.addColor")}
            </button>
          </div>
        </div>
        <div className="brand-swatches">
          {brandKit.colors.length === 0 && (
            <span className="hint">{t("panels.design.brand.emptyColors")}</span>
          )}
          {brandKit.colors.map((color) => (
            <div className="brand-swatch-wrap" key={color.id}>
              <button
                type="button"
                className="brand-swatch"
                style={{ background: color.hex }}
                title={`${color.name} · ${color.hex}`}
                aria-label={t("panels.design.brand.applyColorAria", {
                  name: color.name,
                  hex: color.hex,
                })}
                onClick={() => onApplyBrandColor(color.hex)}
              />
              <button
                type="button"
                className="brand-swatch-del"
                aria-label={t("panels.design.brand.deleteColorAria", { name: color.name })}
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
        <div className="design-card-title">
          {t("panels.design.brand.fontsTitle", { count: brandKit.fonts.length })}
        </div>
        <div className="field">
          <div className="design-inline">
            <input
              className="input"
              placeholder={t("panels.design.brand.fontNamePlaceholder")}
              aria-label={t("panels.design.brand.fontNameAria")}
              value={fontName}
              onChange={(e) => setFontName(e.target.value)}
            />
            <select
              className="select"
              aria-label={t("panels.design.brand.fontSelectAria")}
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
              aria-label={t("panels.design.brand.fontRoleAria")}
              value={fontRole}
              onChange={(e) => setFontRole(e.target.value as "heading" | "body")}
            >
              <option value="heading">{t("panels.design.brand.roleHeading")}</option>
              <option value="body">{t("panels.design.brand.roleBody")}</option>
            </select>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => void handleAddFont()}>
              <Plus size={13} /> {t("panels.design.brand.addFont")}
            </button>
          </div>
        </div>
        <div className="brand-list">
          {brandKit.fonts.length === 0 && (
            <span className="hint">{t("panels.design.brand.emptyFonts")}</span>
          )}
          {brandKit.fonts.map((font) => (
            <div className="brand-row" key={font.id}>
              <Type size={14} aria-hidden="true" />
              <span className="grow">
                {font.name} <span className="hint">({font.fontId}{font.role ? ` · ${font.role}` : ""})</span>
              </span>
              <button
                type="button"
                className="btn btn-sm"
                aria-label={t("panels.design.brand.applyFontAria", { name: font.name })}
                onClick={() => onApplyBrandFont(font.fontId)}
              >
                {t("panels.design.brand.applyFontBtn")}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                aria-label={t("panels.design.brand.deleteFontAria", { name: font.name })}
                onClick={() => void persist(removeBrandFont(brandKit, font.id))}
              >
                <Trash2 size={12} />
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="design-card">
        <div className="design-card-title">
          {t("panels.design.brand.logosTitle", { count: brandKit.logos.length })}
        </div>
        <label className="btn btn-sm" style={{ cursor: "pointer" }}>
          <Upload size={13} /> {t("panels.design.brand.uploadLogo")}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            className="sr-only"
            aria-label={t("panels.design.brand.uploadLogoAria")}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleLogoFile(file);
              e.target.value = "";
            }}
          />
        </label>
        <div className="brand-logo-list">
          {brandKit.logos.length === 0 && (
            <span className="hint">{t("panels.design.brand.emptyLogos")}</span>
          )}
          {brandKit.logos.map((logo) => (
            <div className="brand-logo-row" key={logo.id}>
              <BrandLogoPreview logo={logo} />
              <span className="grow">{logo.name}</span>
              <button
                type="button"
                className="btn btn-sm"
                aria-label={t("panels.design.brand.insertLogoAria", { name: logo.name })}
                disabled={busy}
                onClick={() => {
                  void (async () => {
                    try {
                      await onInsertBrandLogo(logo);
                      notify(t("panels.design.brand.insertedLogoToast", { name: logo.name }), "success");
                    } catch (err) {
                      notify(
                        err instanceof Error ? err.message : t("panels.design.brand.insertLogoError"),
                        "error",
                      );
                    }
                  })();
                }}
              >
                <ImagePlus size={13} /> {t("panels.design.brand.insertBtn")}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                aria-label={t("panels.design.brand.deleteLogoAria", { name: logo.name })}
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
  const { t } = useI18n();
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
        name: t("panels.design.pages.defaultPageName"),
        width: newW,
        height: newH,
        kind: bgKind,
        color: bgColor,
      });
      files.addDesignDocument({
        name: `design-${newW}x${newH}`,
        title: t("panels.design.pages.newDesignTitle"),
        pages: [seed],
      });
      notify(t("panels.design.pages.createdToast", { w: newW, h: newH }), "success");
      onClose();
    } catch (err) {
      notify(err instanceof Error ? err.message : t("panels.design.pages.createError"), "error");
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
      notify(err instanceof Error ? err.message : t("panels.design.pages.previewError"), "error");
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
      notify(
        scope === "all"
          ? t("panels.design.pages.resizedToastAll")
          : t("panels.design.pages.resizedToastCurrent"),
        "success",
      );
      onClose();
    } catch (err) {
      notify(err instanceof Error ? err.message : t("panels.design.pages.resizeError"), "error");
    } finally {
      setResizing(false);
    }
  }

  return (
    <div className="design-section pages-section">
      <div className="design-card">
        <div className="design-card-title">{t("panels.design.pages.createTitle")}</div>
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
            <label htmlFor="new-design-w">{t("panels.design.pages.widthLabel")}</label>
            <NumberInput
              id="new-design-w"
              className="input"
              min={16}
              max={8192}
              value={newW}
              onChange={setNewW}
            />
          </div>
          <div className="field">
            <label htmlFor="new-design-h">{t("panels.design.pages.heightLabel")}</label>
            <NumberInput
              id="new-design-h"
              className="input"
              min={16}
              max={8192}
              value={newH}
              onChange={setNewH}
            />
          </div>
          <div className="field">
            <label htmlFor="new-design-bg">{t("panels.design.pages.bgLabel")}</label>
            <select
              id="new-design-bg"
              className="select"
              value={bgKind}
              onChange={(e) => setBgKind(e.target.value as "solid" | "transparent")}
            >
              <option value="solid">{t("panels.design.pages.bgSolid")}</option>
              <option value="transparent">{t("panels.design.pages.bgTransparent")}</option>
            </select>
          </div>
          {bgKind === "solid" && (
            <div className="field">
              <label htmlFor="new-design-color">{t("panels.design.pages.bgColorLabel")}</label>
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
            <Plus size={13} /> {t("panels.design.pages.createBtn")}
          </button>
        </div>
      </div>

      {active && activePage && (
        <div className="design-card">
          <div className="design-card-title">
            {t("panels.design.pages.currentPageTitle", {
              name: activePage.name,
              w: activePage.width || "?",
              h: activePage.height || "?",
            })}
          </div>
          {!active.isDesign && (
            <div className="hint">{t("panels.design.pages.nonDesignHint")}</div>
          )}
          {active.isDesign && (
          <div className="design-actions">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                const id = files.addPage(active.key);
                if (id) notify(t("panels.design.pages.addedPageToast"), "success");
                else notify(t("panels.design.pages.maxPagesWarn"), "warn");
              }}
            >
              <Plus size={13} /> {t("panels.design.pages.addPage")}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                const id = files.addPage(active.key, { duplicateOf: activePage.id });
                if (id) notify(t("panels.design.pages.duplicatedPageToast"), "success");
                else notify(t("panels.design.pages.maxPagesWarn"), "warn");
              }}
            >
              <Copy size={13} /> {t("panels.design.pages.duplicatePage")}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-danger"
              disabled={active.pages.length <= 1}
              onClick={() => {
                if (window.confirm(t("panels.design.pages.deletePageConfirm", { name: activePage.name }))) {
                  files.deletePage(active.key, activePage.id);
                  notify(t("panels.design.pages.deletedPageToast"), "success");
                }
              }}
            >
              <Trash2 size={13} /> {t("panels.design.pages.deletePage")}
            </button>
          </div>
          )}
        </div>
      )}

      <div className="design-card">
        <div className="design-card-title">{t("panels.design.pages.magicResizeTitle")}</div>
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
            <label htmlFor="resize-w">{t("panels.design.pages.newWidth")}</label>
            <NumberInput
              id="resize-w"
              className="input"
              min={16}
              max={8192}
              value={resizeW}
              onChange={(next) => {
                setResizeW(next);
                setPreview(null);
              }}
            />
          </div>
          <div className="field">
            <label htmlFor="resize-h">{t("panels.design.pages.newHeight")}</label>
            <NumberInput
              id="resize-h"
              className="input"
              min={16}
              max={8192}
              value={resizeH}
              onChange={(next) => {
                setResizeH(next);
                setPreview(null);
              }}
            />
          </div>
          <div className="field">
            <label htmlFor="resize-scope">{t("panels.design.pages.scopeLabel")}</label>
            <select
              id="resize-scope"
              className="select"
              value={scope}
              onChange={(e) => setScope(e.target.value as "page" | "all")}
            >
              <option value="page">{t("panels.design.pages.scopeCurrent")}</option>
              <option value="all">{t("panels.design.pages.scopeAll")}</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="resize-layout">{t("panels.design.pages.layoutLabel")}</label>
            <select
              id="resize-layout"
              className="select"
              value={layout}
              onChange={(e) => setLayout(e.target.value as "smart" | "uniform" | "stretch")}
            >
              <option value="smart">{t("panels.design.pages.layoutSmart")}</option>
              <option value="uniform">{t("panels.design.pages.layoutUniform")}</option>
              <option value="stretch">{t("panels.design.pages.layoutStretch")}</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="resize-bgmode">{t("panels.design.pages.bgModeLabel")}</label>
            <select
              id="resize-bgmode"
              className="select"
              value={bgMode}
              onChange={(e) => setBgMode(e.target.value as "cover" | "contain" | "stretch")}
            >
              <option value="cover">{t("panels.design.pages.bgCover")}</option>
              <option value="contain">{t("panels.design.pages.bgContain")}</option>
              <option value="stretch">{t("panels.design.pages.bgStretch")}</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="resize-fill">{t("panels.design.pages.fillColorLabel")}</label>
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
            <Sparkles size={13} />{" "}
            {previewBusy ? t("panels.design.pages.previewBusy") : t("panels.design.pages.previewBtn")}
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={!activePage || resizing}
            onClick={() => void applyResize()}
          >
            <WandSparkles size={13} />{" "}
            {resizing ? t("panels.common.applying") : t("panels.common.apply")}
          </button>
        </div>
        {preview && (
          <div className="magic-preview">
            <img src={preview} alt={t("panels.design.pages.previewAlt")} />
          </div>
        )}
      </div>
    </div>
  );
}

/* --------------------------------------------------------------------- Data */

function DataPanel({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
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
      setParseError(t("panels.design.data.csvTooLarge"));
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
      setParseError(err instanceof Error ? err.message : t("panels.design.data.csvInvalid"));
    }
  }

  async function handleFile(file: File) {
    if (file.size > 2 * 1024 * 1024) {
      setParseError(t("panels.design.data.csvTooLarge"));
      return;
    }
    setFileName(file.name);
    const text = await file.text();
    analyze(text);
  }

  async function runMerge() {
    if (!active || !activePage) {
      notify(t("panels.design.data.noDesignToast"), "info");
      return;
    }
    if (!parsed) {
      notify(t("panels.design.data.needCsvToast"), "info");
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
          ? t("panels.design.data.missingColsWarn", {
              cols: result.missingPlaceholders.join(", "),
            })
          : "";
      notify(
        t("panels.design.data.mergedToast", { count: result.rowCount, extra }),
        "success",
      );
      onClose();
    } catch (err) {
      const message = err instanceof Error ? err.message : t("panels.design.data.mergeError");
      notify(message, controller.signal.aborted ? "info" : "error");
    } finally {
      abortRef.current = null;
      setMerging(false);
      setProgress(null);
    }
  }

  return (
    <div className="design-section data-section">
      <div className="design-card">
        <div className="design-card-title">{t("panels.design.data.title")}</div>
        <div className="hint">
          {t("panels.design.data.hint", { token: t("panels.design.data.placeholderToken") })}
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
            {t("panels.design.data.noPlaceholdersNotice", {
              token: t("panels.design.data.placeholderToken"),
            })}
          </div>
        )}
        <div className="design-inline">
          <label className="btn btn-sm" style={{ cursor: "pointer" }}>
            <Upload size={13} /> {t("panels.design.data.pickCsv")}
            <input
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              aria-label={t("panels.design.data.pickCsvAria")}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleFile(file);
                e.target.value = "";
              }}
            />
          </label>
          <span className="hint">{fileName || t("panels.design.data.orPasteHint")}</span>
        </div>
        <textarea
          className="input csv-textarea"
          rows={5}
          aria-label={t("panels.design.data.textareaAria")}
          placeholder={t("panels.design.data.textareaPlaceholder")}
          value={csvText}
          onChange={(e) => analyze(e.target.value)}
        />
        {parseError && <div className="notice error">{parseError}</div>}
        {parsed && (
          <>
            <div className="hint">
              {t("panels.design.data.summary", {
                rows: parsed.rows.length,
                cols: parsed.headers.length,
                delimiter:
                  parsed.delimiter === "\t"
                    ? t("panels.design.data.delimiterTab")
                    : parsed.delimiter,
              })}
              {missingHeaders.length > 0 &&
                t("panels.design.data.missingColsInline", {
                  cols: missingHeaders.join(", "),
                })}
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
              <div className="hint">
                {t("panels.design.data.showingFirst20", { total: parsed.rows.length })}
              </div>
            )}
            {parsed.rows.length > 200 && (
              <div className="notice">
                {t("panels.design.data.largeNotice", { count: parsed.rows.length })}
              </div>
            )}
          </>
        )}
        {merging && (
          <div className="merge-progress">
            <div className="hint">
              {t("panels.design.data.mergingProgress", {
                done: progress?.done ?? 0,
                total: progress?.total ?? 0,
              })}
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
              <Sparkles size={13} /> {t("panels.design.data.mergeBtn")}
            </button>
          )}
          {merging && (
            <button
              type="button"
              className="btn btn-sm btn-danger"
              onClick={() => abortRef.current?.abort()}
            >
              {t("panels.common.cancel")}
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
  const { t } = useI18n();
  const files = useFiles();
  const { notify } = useStatus();
  const active = files.active;
  const activePage = activePageOf(active);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string>("");

  async function exportItDesign() {
    if (!active) return;
    setBusy(true);
    setStatus(t("panels.design.io.packingStatus"));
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
      notify(t("panels.design.io.exportedDesignToast"), "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : t("panels.design.io.exportDesignError"), "error");
    } finally {
      setBusy(false);
      setStatus("");
    }
  }

  async function importItDesign(file: File) {
    setBusy(true);
    setStatus(t("panels.design.io.readingStatus"));
    try {
      if (file.size > 100 * 1024 * 1024) throw new Error(t("panels.design.io.fileTooLarge"));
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
          t("panels.design.io.importedDesignToast", {
            name: imported.name,
            count: imported.pages.length,
          }) +
            (imported.missingAssets
              ? t("panels.design.io.missingAssetsSuffix", { count: imported.missingAssets })
              : ""),
          imported.missingAssets ? "warn" : "success",
        );
      } else if (imported.kind === "template" && imported.template) {
        await saveUserTemplate(imported.template);
        await onTemplateImported();
        notify(t("panels.design.io.importedTemplateToast", { name: imported.name }), "success");
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : t("panels.design.io.importError"), "error");
    } finally {
      setBusy(false);
      setStatus("");
    }
  }

  async function exportSvg(allPages: boolean) {
    if (!active || !activePage) return;
    setBusy(true);
    setStatus(t("panels.design.io.buildingSvgStatus"));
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
          let name = `${safeName(page.name || `page-${i + 1}`)}.svg`;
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
      notify(t("panels.design.io.exportedSvgToast"), "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : t("panels.design.io.exportSvgError"), "error");
    } finally {
      setBusy(false);
      setStatus("");
    }
  }

  return (
    <div className="design-section io-section">
      {status && <div className="notice">{status}</div>}
      <div className="design-card">
        <div className="design-card-title">{t("panels.design.io.itdesignTitle")}</div>
        <div className="hint">{t("panels.design.io.itdesignHint")}</div>
        <div className="design-actions">
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy || !active}
            onClick={() => void exportItDesign()}
          >
            <Download size={13} /> {t("panels.design.io.exportItdesign")}
          </button>
          <label className="btn btn-sm" style={{ cursor: "pointer" }}>
            <Upload size={13} /> {t("panels.design.io.importItdesign")}
            <input
              type="file"
              accept=".itdesign,application/zip"
              className="sr-only"
              aria-label={t("panels.design.io.importItdesignAria")}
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
        <div className="design-card-title">{t("panels.design.io.svgTitle")}</div>
        <div className="hint">{t("panels.design.io.svgHint")}</div>
        <div className="design-actions">
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy || !activePage}
            onClick={() => void exportSvg(false)}
          >
            <Download size={13} /> {t("panels.design.io.exportSvgPage")}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy || !active || active.pages.length < 1}
            onClick={() => void exportSvg(true)}
          >
            <Download size={13} /> {t("panels.design.io.exportSvgAll")}
          </button>
          <label className="btn btn-sm" style={{ cursor: "pointer" }}>
            <Upload size={13} /> {t("panels.design.io.importSvg")}
            <input
              type="file"
              accept=".svg,image/svg+xml"
              className="sr-only"
              aria-label={t("panels.design.io.importSvgAria")}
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
        <div className="design-card-title">{t("panels.design.io.channelPresetsTitle")}</div>
        <div className="hint">
          {t("panels.design.io.channelPresetsHintBefore")}
          <strong>{t("panels.design.io.channelPresetsDownloadLabel")}</strong>
          {t("panels.design.io.channelPresetsHintAfter")}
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
  const { t } = useI18n();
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
        aria-label={t("panels.design.dialogTitle")}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="design-drawer-head">
          <div className="design-drawer-title">
            <Sparkles size={16} aria-hidden="true" /> {t("panels.design.dialogTitle")}
          </div>
          <button
            type="button"
            className="zoom-btn"
            aria-label={t("panels.design.closeAria")}
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>
        <div className="seg-tabs design-tabs" role="tablist" aria-label={t("panels.design.tabsAria")}>
          {TAB_IDS.map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={`seg-tab${tab === id ? " active" : ""}`}
              onClick={() => setTab(id)}
            >
              {t(`panels.design.tabs.${id}`)}
            </button>
          ))}
        </div>
        <div className="design-drawer-body">
          {tab === "templates" && (
            <>
              <div className="seg-tabs design-subtabs" role="tablist" aria-label={t("panels.design.subtabsAria")}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={resourceView === "templates"}
                  className={`seg-tab${resourceView === "templates" ? " active" : ""}`}
                  onClick={() => setResourceView("templates")}
                >
                  <Folder size={13} /> {t("panels.design.subtabTemplates")}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={resourceView === "resources"}
                  className={`seg-tab${resourceView === "resources" ? " active" : ""}`}
                  onClick={() => setResourceView("resources")}
                >
                  <ImagePlus size={13} /> {t("panels.design.subtabResources")}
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
