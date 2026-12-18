import { useCallback, useEffect, useRef } from "react";
import { useFiles } from "../files";
import { useEditor } from "../editor-context";
import { isBackground } from "../lib/layers";
import { loadImage } from "../lib/image-cache";
import { renderLayers } from "../lib/render-layers";

/** Độ phân giải tối đa khi đứng yên và khi đang kéo slider chỉnh lớp. */
const MAX_PREVIEW_SIDE = 1400;
const MAX_INTERACTIVE_SIDE = 640;
const INTERACTIVE_WINDOW_MS = 260;
const REFINE_DELAY_MS = 220;

/** Vẽ các layer vector/adjustment lên canvas ở mọi tool (trừ Edit, nơi có overlay riêng). */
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
  const refineTimerRef = useRef<number | null>(null);
  const lastRenderAtRef = useRef(0);
  const forceFullRef = useRef(false);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      if (refineTimerRef.current !== null) window.clearTimeout(refineTimerRef.current);
      frameRef.current = null;
      refineTimerRef.current = null;
    };
  }, []);

  const requestRender = useCallback((forceFull = false) => {
    if (forceFull) forceFullRef.current = true;
    pendingRef.current = true;
    if (busyRef.current || frameRef.current !== null) return;
    const tick = async () => {
      frameRef.current = null;
      if (!pendingRef.current || !aliveRef.current) return;
      pendingRef.current = false;
      const useFull = forceFullRef.current;
      forceFullRef.current = false;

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

        const hasVisibleAdjust = doc.layers.some(
          (layer) => !isBackground(layer) && !layer.hidden && layer.type === "adjust",
        );
        const now = performance.now();
        const rapid = !useFull && now - lastRenderAtRef.current < INTERACTIVE_WINDOW_MS;
        lastRenderAtRef.current = now;

        const targetMax =
          hasVisibleAdjust && rapid ? MAX_INTERACTIVE_SIDE : MAX_PREVIEW_SIDE;
        const maxSide = Math.max(image.naturalWidth, image.naturalHeight, 1);
        const scale = Math.min(1, targetMax / maxSide);
        const width = Math.max(1, Math.round(image.naturalWidth * scale));
        const height = Math.max(1, Math.round(image.naturalHeight * scale));
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return;
        ctx.clearRect(0, 0, width, height);
        await renderLayers(ctx, doc.layers, doc.groups, scale, includeBg);

        if (refineTimerRef.current !== null) {
          window.clearTimeout(refineTimerRef.current);
          refineTimerRef.current = null;
        }
        if (hasVisibleAdjust && rapid && aliveRef.current) {
          refineTimerRef.current = window.setTimeout(() => {
            refineTimerRef.current = null;
            if (aliveRef.current) requestRender(true);
          }, REFINE_DELAY_MS);
        }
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
    requestRender(false);
    // `activeLayerId` đổi khi chọn layer không làm thay đổi layers/groups → không vẽ lại.
  }, [active?.key, layers, groups, includeBackground, toolId, requestRender]);

  if (!active || toolId === "edit") return null;
  return <canvas className="canvas-layer doc-layer" ref={ref} aria-hidden="true" />;
}
