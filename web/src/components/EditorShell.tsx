import { useEffect, useState, type ReactNode } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import LayerDock from "./LayerDock";
import StatusFooter from "./StatusFooter";
import { useI18n } from "../i18n/I18nProvider";

interface Props {
  toolbar: ReactNode;
  canvas: ReactNode;
  filmstrip: ReactNode;
  inspector: ReactNode;
}

/**
 * Khung 2 cột dùng chung cho mọi tool trong editor.
 * Trên tablet/mobile, inspector trở thành bottom sheet mở bằng nút “Công cụ”.
 */
export default function EditorShell({ toolbar, canvas, filmstrip, inspector }: Props) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className={`editor${open ? " inspector-open" : ""}`}>
      <div className="editor-main">
        {toolbar}
        {canvas}
        {filmstrip}
        <StatusFooter />
        <button
          type="button"
          className="inspector-fab"
          onClick={() => setOpen((value) => !value)}
          aria-label={open ? t("editor.shell.closeToolsPanel") : t("editor.shell.openToolsPanel")}
          aria-expanded={open}
          aria-controls="editor-inspector"
          title={t("editor.shell.toolsAndLayers")}
        >
          <SlidersHorizontal size={17} aria-hidden="true" />
          <span>{t("editor.shell.toolsLabel")}</span>
        </button>
      </div>

      {open && (
        <button
          type="button"
          className="inspector-backdrop"
          aria-label={t("editor.shell.closeToolsPanel")}
          onClick={() => setOpen(false)}
        />
      )}

      <aside
        id="editor-inspector"
        className={`inspector${open ? " open" : ""}`}
        aria-label={t("editor.shell.toolsPanelAria")}
      >
        <button
          type="button"
          className="inspector-close"
          onClick={() => setOpen(false)}
          aria-label={t("editor.shell.closeToolsPanel")}
          title={t("common.close")}
        >
          <X size={17} aria-hidden="true" />
        </button>
        {inspector}
        <LayerDock />
      </aside>
    </div>
  );
}
