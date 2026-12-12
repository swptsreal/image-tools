import { useEditor } from "../editor-context";

/**
 * Hai cách nén dùng chung một mục "Nén ảnh": server (Cloudflare) và theo KB
 * (trình duyệt). Tab đổi tool tại chỗ, URL không đổi.
 */
export default function CompressTabs() {
  const { toolId, openTool } = useEditor();
  if (toolId !== "compress" && toolId !== "target-kb") return null;
  const active = toolId === "target-kb" ? "target-kb" : "compress";

  return (
    <div className="seg-tabs compress-tabs" role="tablist" aria-label="Cách nén ảnh">
      <button
        type="button"
        role="tab"
        aria-selected={active === "compress"}
        className={`seg-tab${active === "compress" ? " active" : ""}`}
        onClick={() => openTool("compress")}
      >
        Nén ảnh
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={active === "target-kb"}
        className={`seg-tab${active === "target-kb" ? " active" : ""}`}
        onClick={() => openTool("target-kb")}
      >
        Nén theo KB
      </button>
    </div>
  );
}
