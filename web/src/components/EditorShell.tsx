import { useEffect, useState, type ReactNode } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import LayerDock from "./LayerDock";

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
        <button
          type="button"
          className="inspector-fab"
          onClick={() => setOpen((value) => !value)}
          aria-label={open ? "Đóng bảng công cụ" : "Mở bảng công cụ"}
          aria-expanded={open}
          aria-controls="editor-inspector"
          title="Công cụ & layer"
        >
          <SlidersHorizontal size={17} aria-hidden="true" />
          <span>Công cụ</span>
        </button>
      </div>

      {open && (
        <button
          type="button"
          className="inspector-backdrop"
          aria-label="Đóng bảng công cụ"
          onClick={() => setOpen(false)}
        />
      )}

      <aside
        id="editor-inspector"
        className={`inspector${open ? " open" : ""}`}
        aria-label="Bảng công cụ"
      >
        <button
          type="button"
          className="inspector-close"
          onClick={() => setOpen(false)}
          aria-label="Đóng bảng công cụ"
          title="Đóng"
        >
          <X size={17} aria-hidden="true" />
        </button>
        {inspector}
        <LayerDock />
      </aside>
    </div>
  );
}
