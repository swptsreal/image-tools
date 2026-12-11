import type { ReactNode } from "react";
import LayerDock from "./LayerDock";

interface Props {
  toolbar: ReactNode;
  canvas: ReactNode;
  filmstrip: ReactNode;
  inspector: ReactNode;
}

/** Khung 2 cột dùng chung cho mọi tool trong editor. */
export default function EditorShell({ toolbar, canvas, filmstrip, inspector }: Props) {
  return (
    <div className="editor">
      <div className="editor-main">
        {toolbar}
        {canvas}
        {filmstrip}
      </div>
      <aside className="inspector">
        {inspector}
        <LayerDock />
      </aside>
    </div>
  );
}
