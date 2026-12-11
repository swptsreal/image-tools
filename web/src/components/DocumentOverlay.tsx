import { useEffect, useRef } from "react";
import { useFiles } from "../files";
import { useEditor } from "../editor-context";
import { isBackground } from "../lib/layers";
import { loadImage } from "../lib/image-cache";
import { renderLayers } from "../lib/render-layers";

/** Vẽ các layer vector lên canvas ở mọi tool (trừ Edit, nơi có overlay riêng). */
export default function DocumentOverlay({
  includeBackground = false,
}: {
  includeBackground?: boolean;
}) {
  const { active } = useFiles();
  const { toolId } = useEditor();
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!active || toolId === "edit") return;
    const canvas = ref.current;
    if (!canvas) return;
    let cancelled = false;

    (async () => {
      const background = active.layers.find(isBackground);
      if (!background) return;
      const image = await loadImage(background.url);
      if (cancelled) return;
      if (
        canvas.width !== image.naturalWidth ||
        canvas.height !== image.naturalHeight
      ) {
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      // Nền đã do EditorCanvas vẽ; only vẽ nền tại đây khi cần blend mode đúng.
      await renderLayers(ctx, active.layers, active.groups, 1, includeBackground);
    })().catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [active, toolId, includeBackground]);

  if (!active || toolId === "edit") return null;
  return <canvas className="canvas-layer doc-layer" ref={ref} aria-hidden="true" />;
}
