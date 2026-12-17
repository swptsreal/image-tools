import { useCallback, useEffect, useRef } from "react";
import { useFiles } from "../files";
import { useEditor } from "../editor-context";
import { isBackground } from "../lib/layers";
import { loadImage } from "../lib/image-cache";
import { renderLayers } from "../lib/render-layers";

/** Giới hạn cạnh preview để kéo adjustment mượt trên ảnh lớn (chỉ lớp preview, export không bị ảnh hưởng). */
const MAX_PREVIEW_SIDE = 1600;

/** Vẽ các layer vector lên canvas ở mọi tool (trừ Edit, nơi có overlay riêng). */
export default function DocumentOverlay({
  includeBackground = false,
}: {
  includeBackground?: boolean;
}) {
  const { active } = useFiles();
  const { toolId } = useEditor();
  const ref = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef({ active, includeBackground, toolId });
  stateRef.current = { active, includeBackground, toolId };

  const busyRef = useRef(false);
  const pendingRef = useRef(false);
  const frameRef = useRef<number | null>(null);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    };
  }, []);

  const requestRender = useCallback(() => {
    pendingRef.current = true;
    if (busyRef.current || frameRef.current !== null) return;
    const tick = async () => {
      frameRef.current = null;
      if (!pendingRef.current || !aliveRef.current) return;
      pendingRef.current = false;
      const canvas = ref.current;
      const {
        active: doc,
        includeBackground: includeBg,
        toolId: currentTool,
      } = stateRef.current;
      if (!canvas || !doc || currentTool === "edit") return;
      busyRef.current = true;
      try {
        const background = doc.layers.find(isBackground);
        if (!background) return;
        const image = await loadImage(background.url);
        if (!aliveRef.current) return;
        const maxSide = Math.max(image.naturalWidth, image.naturalHeight, 1);
        const scale = Math.min(1, MAX_PREVIEW_SIDE / maxSide);
        const width = Math.max(1, Math.round(image.naturalWidth * scale));
        const height = Math.max(1, Math.round(image.naturalHeight * scale));
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.clearRect(0, 0, width, height);
        await renderLayers(ctx, doc.layers, doc.groups, scale, includeBg);
      } catch {
        /* bỏ qua lỗi ảnh/mask tạm thời */
      } finally {
        busyRef.current = false;
        if (aliveRef.current && pendingRef.current && frameRef.current === null) {
          frameRef.current = requestAnimationFrame(() => void tick());
        }
      }
    };
    frameRef.current = requestAnimationFrame(() => void tick());
  }, []);

  const layers = active?.layers;
  const groups = active?.groups;
  useEffect(() => {
    if (!active || toolId === "edit") return;
    requestRender();
    // `activeLayerId` đổi khi chọn layer không làm thay đổi layers/groups → không vẽ lại.
  }, [active?.key, layers, groups, includeBackground, toolId, requestRender]);

  if (!active || toolId === "edit") return null;
  return <canvas className="canvas-layer doc-layer" ref={ref} aria-hidden="true" />;
}
