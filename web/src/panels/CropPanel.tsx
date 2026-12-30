import { useEffect, useMemo, useRef, useState } from "react";
import EditorShell from "../components/EditorShell";
import EditorCanvas from "../components/EditorCanvas";
import Filmstrip from "../components/Filmstrip";
import InspectorTabs from "../components/InspectorTabs";
import { ctx2d, loadBitmap, makeCanvas, toBlob } from "../lib/canvas";
import {
  DEFAULT_CORNERS,
  isValidQuad,
  perspectiveDimensions,
  renderPerspective,
  renderStraighten,
  straightenDimensions,
  type NormPoint,
  type QuadCorners,
} from "../lib/perspective";
import {
  ClientToolbar,
  toFilmItems,
  useActiveImage,
  useFilePicker,
} from "./common";
import { usePanelStatus } from "../status-context";
import { usePreview } from "../preview-context";
import { useI18n } from "../i18n/I18nProvider";

type CropTab = "crop" | "straighten" | "perspective";

interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Corner = "nw" | "ne" | "sw" | "se";
type DragMode = "move" | Corner;

const FULL: CropRect = { x: 0, y: 0, w: 1, h: 1 };

const ASPECTS: { id: string; label?: string; ratio: number | null }[] = [
  { id: "free", ratio: null },
  { id: "1:1", label: "1:1", ratio: 1 },
  { id: "4:3", label: "4:3", ratio: 4 / 3 },
  { id: "3:4", label: "3:4", ratio: 3 / 4 },
  { id: "16:9", label: "16:9", ratio: 16 / 9 },
  { id: "9:16", label: "9:16", ratio: 9 / 16 },
  { id: "4:5", label: "4:5", ratio: 4 / 5 },
];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function lerpPt(a: NormPoint, b: NormPoint, t: number): NormPoint {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

export default function CropPanel() {
  const { t } = useI18n();
  const image = useActiveImage({ layerTarget: true });
  const { setPreviewFile } = usePreview();
  const [tab, setTab] = useState<CropTab>("crop");

  // Crop state
  const [crop, setCrop] = useState<CropRect>({
    x: 0.08,
    y: 0.08,
    w: 0.84,
    h: 0.84,
  });
  const [aspect, setAspect] = useState("free");
  const [grid, setGrid] = useState(true);
  const [drawMode, setDrawMode] = useState(true);

  // Straighten state
  const [angle, setAngle] = useState(0);
  const [autoCrop, setAutoCrop] = useState(true);
  const [bgTransparent, setBgTransparent] = useState(true);
  const [bgColor, setBgColor] = useState("#ffffff");
  const [horizonLine, setHorizonLine] = useState<{
    a: NormPoint;
    b: NormPoint;
  } | null>(null);

  // Perspective state
  const [corners, setCorners] = useState<QuadCorners>(DEFAULT_CORNERS);
  const [perspPreview, setPerspPreview] = useState(false);

  // Shared preview & status
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const previewToken = useRef(0);

  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);

  const busyText =
    tab === "straighten"
      ? t("panels.crop.busyStraighten")
      : tab === "perspective"
        ? t("panels.crop.busyPerspective")
        : t("panels.crop.busyCrop");

  usePanelStatus({
    busy,
    busyMessage: busyText,
    error,
    message: applied ? t("panels.crop.appliedStatus") : null,
  });

  const overlayRef = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{
    mode: DragMode;
    startX: number;
    startY: number;
    crop: CropRect;
  } | null>(null);
  const perspDrag = useRef<number | null>(null);
  const horizonDrag = useRef<NormPoint | null>(null);
  const picker = useFilePicker(image.addFiles);

  useEffect(() => {
    const onTabEvent = (event: Event) => {
      const next = (event as CustomEvent<CropTab>).detail;
      if (next === "crop" || next === "straighten" || next === "perspective") {
        setTab(next);
        setPerspPreview(false);
        setApplied(false);
      }
    };
    window.addEventListener("it:crop-tab", onTabEvent);
    return () => window.removeEventListener("it:crop-tab", onTabEvent);
  }, []);

  const ratioN = (() => {
    const entry = ASPECTS.find((item) => item.id === aspect);
    if (!entry?.ratio || !size) return null;
    return entry.ratio * (size.h / size.w);
  })();

  const clearPreview = () => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = null;
    setPreviewUrl(null);
    setPreviewBlob(null);
  };

  useEffect(() => {
    setCrop({ x: 0.08, y: 0.08, w: 0.84, h: 0.84 });
    setApplied(false);
    setError(null);
    setAspect("free");
    setAngle(0);
    setCorners(DEFAULT_CORNERS);
    setPerspPreview(false);
    setHorizonLine(null);
    clearPreview();
  }, [image.activeId]);

  useEffect(() => () => clearPreview(), []);

  // Live preview cho Straighten (khi góc != 0) và Perspective (khi bật Xem trước).
  useEffect(() => {
    const needStraighten = tab === "straighten" && Math.abs(angle) > 0.01;
    const needPersp = tab === "perspective" && perspPreview && isValidQuad(corners);

    if (!image.active || (!needStraighten && !needPersp)) {
      clearPreview();
      return;
    }

    const current = ++previewToken.current;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const source = await image.targetFile();
          if (!source || previewToken.current !== current) return;
          const bitmap = await loadBitmap(source);
          let outCanvas: HTMLCanvasElement;
          if (needStraighten) {
            const scale = Math.min(1, 1100 / Math.max(bitmap.width, bitmap.height));
            const small = makeCanvas(
              Math.max(1, Math.round(bitmap.width * scale)),
              Math.max(1, Math.round(bitmap.height * scale)),
            );
            ctx2d(small).drawImage(bitmap, 0, 0, small.width, small.height);
            bitmap.close();
            outCanvas = renderStraighten(small, {
              angleDeg: angle,
              autoCrop,
              background: !autoCrop && !bgTransparent ? bgColor : undefined,
            });
          } else {
            outCanvas = renderPerspective(bitmap, corners, 960);
            bitmap.close();
          }
          const blob = await toBlob(outCanvas, "image/png");
          if (previewToken.current !== current) return;
          if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
          const url = URL.createObjectURL(blob);
          previewUrlRef.current = url;
          setPreviewUrl(url);
          setPreviewBlob(blob);
          setError(null);
        } catch (err) {
          if (previewToken.current === current) {
            setError(err instanceof Error ? err.message : t("panels.common.previewError"));
          }
        }
      })();
    }, 90);

    return () => clearTimeout(timer);
  }, [tab, angle, autoCrop, bgTransparent, bgColor, perspPreview, corners, image.active]);

  const previewFile = useMemo(
    () =>
      previewBlob
        ? new File(
            [previewBlob],
            `${image.active?.file.name.replace(/\.[^.]+$/, "") ?? "image"}-preview.png`,
            { type: "image/png" },
          )
        : null,
    [previewBlob, image.active?.file.name],
  );

  useEffect(() => {
    setPreviewFile(previewFile);
    return () => setPreviewFile(null);
  }, [previewFile, setPreviewFile]);

  // Vẽ lớp overlay theo từng tab: Crop / Straighten / Perspective.
  useEffect(() => {
    const canvas = overlayRef.current;
    if (!canvas || !size) return;
    const ctx = ctx2d(canvas);
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    if (tab === "crop") {
      const x = crop.x * w;
      const y = crop.y * h;
      const cw = crop.w * w;
      const ch = crop.h * h;

      ctx.fillStyle = "rgba(6, 9, 14, 0.62)";
      ctx.fillRect(0, 0, w, h);
      ctx.clearRect(x, y, cw, ch);

      ctx.strokeStyle = "#f8fafc";
      ctx.lineWidth = Math.max(1, w / 900);
      ctx.strokeRect(x, y, cw, ch);

      if (grid) {
        ctx.strokeStyle = "rgba(248, 250, 252, 0.45)";
        ctx.lineWidth = Math.max(1, w / 1600);
        for (let i = 1; i < 3; i++) {
          const gx = x + (cw * i) / 3;
          const gy = y + (ch * i) / 3;
          ctx.beginPath();
          ctx.moveTo(gx, y);
          ctx.lineTo(gx, y + ch);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(x, gy);
          ctx.lineTo(x + cw, gy);
          ctx.stroke();
        }
      }

      const handleSize = Math.max(6, Math.round(w * 0.012));
      const pts: [number, number][] = [
        [x, y],
        [x + cw, y],
        [x, y + ch],
        [x + cw, y + ch],
      ];
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#111827";
      ctx.lineWidth = Math.max(1, w / 1200);
      for (const [hx, hy] of pts) {
        ctx.fillRect(hx - handleSize / 2, hy - handleSize / 2, handleSize, handleSize);
        ctx.strokeRect(hx - handleSize / 2, hy - handleSize / 2, handleSize, handleSize);
      }

      ctx.fillStyle = "#f8fafc";
      ctx.font = `600 ${Math.max(11, Math.round(w * 0.014))}px sans-serif`;
      ctx.fillText(
        `${Math.round(crop.w * size.w)}×${Math.round(crop.h * size.h)}`,
        x + 6,
        Math.max(16, y - 8),
      );
      return;
    }

    if (tab === "straighten") {
      // Lưới canh ngang/dọc để dễ nhìn độ thẳng.
      if (grid) {
        ctx.strokeStyle = "rgba(248, 250, 252, 0.35)";
        ctx.lineWidth = Math.max(1, w / 1400);
        for (let i = 1; i < 6; i++) {
          const gx = (w * i) / 6;
          const gy = (h * i) / 6;
          ctx.beginPath();
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx, h);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.lineTo(w, gy);
          ctx.stroke();
        }
      }
      if (horizonLine) {
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = Math.max(2, w / 400);
        ctx.beginPath();
        ctx.moveTo(horizonLine.a.x * w, horizonLine.a.y * h);
        ctx.lineTo(horizonLine.b.x * w, horizonLine.b.y * h);
        ctx.stroke();
        ctx.fillStyle = "#38bdf8";
        for (const p of [horizonLine.a, horizonLine.b]) {
          ctx.beginPath();
          ctx.arc(p.x * w, p.y * h, Math.max(4, w * 0.008), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      return;
    }

    if (tab === "perspective" && !perspPreview) {
      const pts = corners.map((p) => ({ x: p.x * w, y: p.y * h }));
      const valid = isValidQuad(corners);

      // Tối vùng ngoài tứ giác.
      ctx.save();
      ctx.fillStyle = "rgba(6, 9, 14, 0.58)";
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = "destination-out";
      ctx.beginPath();
      ctx.moveTo(pts[0]!.x, pts[0]!.y);
      for (let i = 1; i < 4; i++) ctx.lineTo(pts[i]!.x, pts[i]!.y);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Viền tứ giác + lưới 3×3 nội suy.
      ctx.strokeStyle = valid ? "#38bdf8" : "#ef4444";
      ctx.lineWidth = Math.max(1.5, w / 550);
      ctx.beginPath();
      ctx.moveTo(pts[0]!.x, pts[0]!.y);
      for (let i = 1; i < 4; i++) ctx.lineTo(pts[i]!.x, pts[i]!.y);
      ctx.closePath();
      ctx.stroke();

      if (grid && valid) {
        ctx.strokeStyle = "rgba(56, 189, 248, 0.45)";
        ctx.lineWidth = Math.max(1, w / 1400);
        for (const t of [1 / 3, 2 / 3]) {
          const top = lerpPt(pts[0]!, pts[1]!, t);
          const bot = lerpPt(pts[3]!, pts[2]!, t);
          ctx.beginPath();
          ctx.moveTo(top.x, top.y);
          ctx.lineTo(bot.x, bot.y);
          ctx.stroke();

          const left = lerpPt(pts[0]!, pts[3]!, t);
          const right = lerpPt(pts[1]!, pts[2]!, t);
          ctx.beginPath();
          ctx.moveTo(left.x, left.y);
          ctx.lineTo(right.x, right.y);
          ctx.stroke();
        }
      }

      // 4 tay nắm góc tròn.
      const radius = Math.max(7, w * 0.013);
      const labels = ["1", "2", "3", "4"];
      ctx.font = `700 ${Math.max(10, Math.round(radius * 1.15))}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      pts.forEach((p, idx) => {
        ctx.fillStyle = valid ? "#ffffff" : "#fee2e2";
        ctx.strokeStyle = valid ? "#0284c7" : "#dc2626";
        ctx.lineWidth = Math.max(2, w / 600);
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#0f172a";
        ctx.fillText(labels[idx]!, p.x, p.y + 0.5);
      });
    }
  }, [tab, crop, grid, size, horizonLine, corners, perspPreview]);

  function point(event: React.PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: clamp((event.clientX - rect.left) / rect.width, 0, 1),
      y: clamp((event.clientY - rect.top) / rect.height, 0, 1),
      rect,
    };
  }

  function cornerAt(
    canvas: HTMLCanvasElement,
    event: React.PointerEvent<HTMLCanvasElement>,
  ) {
    const rect = canvas.getBoundingClientRect();
    const px = ((event.clientX - rect.left) / rect.width) * canvas.width;
    const py = ((event.clientY - rect.top) / rect.height) * canvas.height;
    const threshold = Math.max(10, canvas.width * 0.018);
    const list: { mode: Corner; x: number; y: number }[] = [
      { mode: "nw", x: crop.x * canvas.width, y: crop.y * canvas.height },
      {
        mode: "ne",
        x: (crop.x + crop.w) * canvas.width,
        y: crop.y * canvas.height,
      },
      {
        mode: "sw",
        x: crop.x * canvas.width,
        y: (crop.y + crop.h) * canvas.height,
      },
      {
        mode: "se",
        x: (crop.x + crop.w) * canvas.width,
        y: (crop.y + crop.h) * canvas.height,
      },
    ];
    for (const item of list) {
      if (Math.abs(px - item.x) <= threshold && Math.abs(py - item.y) <= threshold) {
        return item.mode;
      }
    }
    return null;
  }

  function perspCornerAt(
    canvas: HTMLCanvasElement,
    event: React.PointerEvent<HTMLCanvasElement>,
  ): number | null {
    const rect = canvas.getBoundingClientRect();
    const px = ((event.clientX - rect.left) / rect.width) * canvas.width;
    const py = ((event.clientY - rect.top) / rect.height) * canvas.height;
    const threshold = Math.max(14, canvas.width * 0.025);
    let best: number | null = null;
    let bestDist = threshold;
    corners.forEach((c, idx) => {
      const d = Math.hypot(px - c.x * canvas.width, py - c.y * canvas.height);
      if (d <= bestDist) {
        bestDist = d;
        best = idx;
      }
    });
    return best;
  }

  function normalize(rect: CropRect): CropRect {
    const x = clamp(rect.x, 0, 1);
    const y = clamp(rect.y, 0, 1);
    const w = clamp(rect.w, 0.02, 1 - x);
    const h = clamp(rect.h, 0.02, 1 - y);
    return { x, y, w, h };
  }

  function onDown(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!size) return;

    if (tab === "straighten") {
      event.stopPropagation();
      event.currentTarget.setPointerCapture(event.pointerId);
      const p = point(event);
      horizonDrag.current = { x: p.x, y: p.y };
      setHorizonLine({ a: { x: p.x, y: p.y }, b: { x: p.x, y: p.y } });
      return;
    }

    if (tab === "perspective") {
      if (perspPreview) return;
      const idx = perspCornerAt(event.currentTarget, event);
      if (idx === null) return;
      event.stopPropagation();
      event.currentTarget.setPointerCapture(event.pointerId);
      perspDrag.current = idx;
      return;
    }

    if (!drawMode) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const p = point(event);
    const corner = cornerAt(event.currentTarget, event);
    const inside =
      p.x >= crop.x &&
      p.x <= crop.x + crop.w &&
      p.y >= crop.y &&
      p.y <= crop.y + crop.h;

    if (corner) {
      drag.current = { mode: corner, startX: p.x, startY: p.y, crop };
      return;
    }
    if (inside) {
      drag.current = { mode: "move", startX: p.x, startY: p.y, crop };
      return;
    }

    drag.current = {
      mode: "se",
      startX: p.x,
      startY: p.y,
      crop: { x: p.x, y: p.y, w: 0.02, h: 0.02 },
    };
    setCrop({ x: p.x, y: p.y, w: 0.02, h: 0.02 });
  }

  function onMove(event: React.PointerEvent<HTMLCanvasElement>) {
    if (tab === "straighten") {
      const start = horizonDrag.current;
      if (!start) return;
      const p = point(event);
      setHorizonLine({ a: start, b: { x: p.x, y: p.y } });
      return;
    }

    if (tab === "perspective") {
      const idx = perspDrag.current;
      if (idx === null) {
        if (!perspPreview) {
          const hit = perspCornerAt(event.currentTarget, event);
          event.currentTarget.style.cursor = hit !== null ? "grab" : "default";
        }
        return;
      }
      const p = point(event);
      setCorners((prev) => {
        const next = [...prev] as QuadCorners;
        next[idx] = { x: p.x, y: p.y };
        return next;
      });
      setApplied(false);
      return;
    }

    const start = drag.current;
    if (!start) {
      if (drawMode) {
        const corner = cornerAt(event.currentTarget, event);
        event.currentTarget.style.cursor = corner
          ? corner === "nw" || corner === "se"
            ? "nwse-resize"
            : "nesw-resize"
          : "crosshair";
      }
      return;
    }

    const p = point(event);
    if (start.mode === "move") {
      const dx = p.x - start.startX;
      const dy = p.y - start.startY;
      setCrop({
        x: clamp(start.crop.x + dx, 0, 1 - start.crop.w),
        y: clamp(start.crop.y + dy, 0, 1 - start.crop.h),
        w: start.crop.w,
        h: start.crop.h,
      });
      return;
    }

    const anchorX =
      start.mode === "nw" || start.mode === "sw"
        ? start.crop.x + start.crop.w
        : start.crop.x;
    const anchorY =
      start.mode === "nw" || start.mode === "ne"
        ? start.crop.y + start.crop.h
        : start.crop.y;

    let x = Math.min(p.x, anchorX);
    let y = Math.min(p.y, anchorY);
    let w = Math.abs(p.x - anchorX);
    let h = Math.abs(p.y - anchorY);

    if (ratioN) {
      if (w / Math.max(h, 1e-6) > ratioN) h = w / ratioN;
      else w = h * ratioN;
      const maxW =
        start.mode === "nw" || start.mode === "sw" ? anchorX : 1 - anchorX;
      const maxH =
        start.mode === "nw" || start.mode === "ne" ? anchorY : 1 - anchorY;
      const limit = Math.min(
        1,
        maxW / Math.max(w, 1e-6),
        maxH / Math.max(h, 1e-6),
      );
      w *= limit;
      h *= limit;
      x = start.mode === "nw" || start.mode === "sw" ? anchorX - w : anchorX;
      y = start.mode === "nw" || start.mode === "ne" ? anchorY - h : anchorY;
    } else {
      w = Math.min(w, 1 - x);
      h = Math.min(h, 1 - y);
    }

    setCrop(normalize({ x, y, w, h }));
  }

  function onUp() {
    if (tab === "straighten" && horizonDrag.current && horizonLine && size) {
      const dx = (horizonLine.b.x - horizonLine.a.x) * size.w;
      const dy = (horizonLine.b.y - horizonLine.a.y) * size.h;
      if (Math.hypot(dx, dy) > 12) {
        let deg = -(Math.atan2(dy, dx) * 180) / Math.PI;
        // Đưa về gần góc ngang hoặc dọc gần nhất trong [-45, 45].
        while (deg > 45) deg -= 90;
        while (deg < -45) deg += 90;
        const rounded = Math.round(clamp(angle + deg, -45, 45) * 2) / 2;
        setAngle(rounded);
        setApplied(false);
      }
      horizonDrag.current = null;
      setHorizonLine(null);
      return;
    }
    perspDrag.current = null;
    drag.current = null;
    setApplied(false);
  }

  function chooseAspect(id: string) {
    setAspect(id);
    const entry = ASPECTS.find((item) => item.id === id);
    if (!entry?.ratio || !size) return;
    const rn = entry.ratio * (size.h / size.w);
    let w = 1;
    let h = 1;
    if (rn >= 1) h = 1 / rn;
    else w = rn;
    setCrop({ x: (1 - w) / 2, y: (1 - h) / 2, w, h });
  }

  async function applyCrop() {
    if (!image.active || !size) return;
    setBusy(true);
    setError(null);
    try {
      const source = await image.targetFile();
      if (!source || !size) return;
      const bitmap = await loadBitmap(source);
      const sx = Math.round(crop.x * bitmap.width);
      const sy = Math.round(crop.y * bitmap.height);
      const sw = Math.max(1, Math.round(crop.w * bitmap.width));
      const sh = Math.max(1, Math.round(crop.h * bitmap.height));
      const canvas = makeCanvas(
        Math.min(sw, bitmap.width - sx),
        Math.min(sh, bitmap.height - sy),
      );
      const ctx = ctx2d(canvas);
      ctx.drawImage(
        bitmap,
        sx,
        sy,
        canvas.width,
        canvas.height,
        0,
        0,
        canvas.width,
        canvas.height,
      );
      bitmap.close();

      const sourceType = image.active.file.type;
      const type =
        sourceType === "image/jpeg" || sourceType === "image/webp"
          ? sourceType
          : "image/png";
      const ext =
        type === "image/jpeg" ? "jpg" : type === "image/webp" ? "webp" : "png";
      const blob = await toBlob(
        canvas,
        type,
        type === "image/png" ? undefined : 0.93,
      );
      const base = image.active.file.name.replace(/\.[^.]+$/, "");
      const file = new File([blob], `${base}-crop.${ext}`, {
        type,
        lastModified: Date.now(),
      });
      image.commitTarget(file, { dx: -sx, dy: -sy }, t("panels.crop.historyCrop"));
      setApplied(true);
      setCrop(FULL);
      setAspect("free");
    } catch (err) {
      setError(err instanceof Error ? err.message : t("panels.crop.errCrop"));
    } finally {
      setBusy(false);
    }
  }

  async function applyStraighten() {
    if (!image.active || Math.abs(angle) < 0.01) return;
    setBusy(true);
    setError(null);
    try {
      const source = await image.targetFile();
      if (!source) return;
      const bitmap = await loadBitmap(source);
      const canvas = renderStraighten(bitmap, {
        angleDeg: angle,
        autoCrop,
        background: !autoCrop && !bgTransparent ? bgColor : undefined,
      });
      bitmap.close();

      const keepAlpha = !autoCrop && bgTransparent;
      const sourceType = image.active.file.type;
      const type =
        !keepAlpha && (sourceType === "image/jpeg" || sourceType === "image/webp")
          ? sourceType
          : "image/png";
      const ext =
        type === "image/jpeg" ? "jpg" : type === "image/webp" ? "webp" : "png";
      const blob = await toBlob(
        canvas,
        type,
        type === "image/png" ? undefined : 0.93,
      );
      const base = image.active.file.name.replace(/\.[^.]+$/, "");
      const file = new File([blob], `${base}-straighten.${ext}`, {
        type,
        lastModified: Date.now(),
      });
      image.commitTarget(file, undefined, t("panels.crop.historyStraighten"));
      setApplied(true);
      setAngle(0);
      clearPreview();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("panels.crop.errStraighten"));
    } finally {
      setBusy(false);
    }
  }

  async function applyPerspective() {
    if (!image.active || !isValidQuad(corners)) return;
    setBusy(true);
    setError(null);
    try {
      const source = await image.targetFile();
      if (!source) return;
      const bitmap = await loadBitmap(source);
      const canvas = renderPerspective(bitmap, corners);
      bitmap.close();

      const sourceType = image.active.file.type;
      const type =
        sourceType === "image/jpeg" || sourceType === "image/webp"
          ? sourceType
          : "image/png";
      const ext =
        type === "image/jpeg" ? "jpg" : type === "image/webp" ? "webp" : "png";
      const blob = await toBlob(
        canvas,
        type,
        type === "image/png" ? undefined : 0.93,
      );
      const base = image.active.file.name.replace(/\.[^.]+$/, "");
      const file = new File([blob], `${base}-perspective.${ext}`, {
        type,
        lastModified: Date.now(),
      });
      image.commitTarget(file, undefined, t("panels.crop.historyPerspective"));
      setApplied(true);
      setCorners(DEFAULT_CORNERS);
      setPerspPreview(false);
      clearPreview();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("panels.crop.errPerspective"));
    } finally {
      setBusy(false);
    }
  }

  const straightenOut = size
    ? straightenDimensions(size.w, size.h, angle, autoCrop)
    : null;
  const perspOut = size ? perspectiveDimensions(size.w, size.h, corners) : null;
  const quadValid = isValidQuad(corners);

  const canvasInteractive =
    (tab === "crop" && drawMode) ||
    tab === "straighten" ||
    (tab === "perspective" && !perspPreview);

  return (
    <EditorShell
      toolbar={<ClientToolbar />}
      canvas={
        <EditorCanvas
          src={previewUrl ?? image.targetImage?.url ?? image.active?.url ?? null}
          maskSrc={
            previewUrl || image.targetImage ? undefined : image.backgroundMaskUrl
          }
          showDocumentOverlay={!image.targetImage && !previewUrl}
          alt={image.active?.file.name ?? ""}
          onDropFiles={image.addFiles}
          onPick={picker.open}
          onImageSize={(next) => {
            if (!previewUrl) setSize(next);
            const canvas = overlayRef.current;
            if (canvas && (canvas.width !== next.w || canvas.height !== next.h)) {
              canvas.width = next.w;
              canvas.height = next.h;
            }
          }}
          processing={busy}
        >
          <canvas
            ref={overlayRef}
            className="canvas-layer"
            style={{
              pointerEvents: canvasInteractive ? "auto" : "none",
              touchAction: "none",
              cursor:
                tab === "straighten" || (tab === "crop" && drawMode)
                  ? "crosshair"
                  : "default",
            }}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
          />
        </EditorCanvas>
      }
      filmstrip={
        <Filmstrip
          items={toFilmItems(image.pending)}
          activeId={image.activeId}
          onSelect={image.setActiveId}
          onRemove={image.removePending}
          onAdd={picker.open}
          left={t("panels.common.imagesCount", { count: image.pending.length })}
          footer={
            applied ? (
              <div className="film-meta">
                <span className="delta good">
                  {tab === "straighten"
                    ? t("panels.crop.doneStraighten")
                    : tab === "perspective"
                      ? t("panels.crop.donePerspective")
                      : t("panels.crop.doneCrop")}
                </span>
              </div>
            ) : null
          }
        />
      }
      inspector={
        <>
          <InspectorTabs
            tabs={[
              { id: "crop", label: t("panels.crop.tabCrop") },
              { id: "straighten", label: t("panels.crop.tabStraighten") },
              { id: "perspective", label: t("panels.crop.tabPerspective") },
            ]}
            activeId={tab}
            onSelect={(id) => {
              if (id === "crop") {
                setTab("crop");
                setPerspPreview(false);
                clearPreview();
              } else if (id === "straighten") {
                setTab("straighten");
                setPerspPreview(false);
              } else if (id === "perspective") {
                setTab("perspective");
                clearPreview();
              }
            }}
            ariaLabel={t("panels.crop.tabsAria")}
            srToolTitle={t("panels.crop.srTitle")}
          />

          <div className="inspector-body">
            <p className="inspector-desc">
              {tab === "crop" && t("panels.crop.descCrop")}
              {tab === "straighten" && t("panels.crop.descStraighten")}
              {tab === "perspective" && t("panels.crop.descPerspective")}
            </p>
            {tab === "crop" && (
              <>
                <div className="field">
                  <label>{t("panels.crop.ratioLabel")}</label>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {ASPECTS.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={`btn btn-sm${aspect === item.id ? " btn-primary" : " btn-ghost"}`}
                        onClick={() => chooseAspect(item.id)}
                      >
                        {item.label ?? t("panels.crop.aspectFree")}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={grid}
                    onChange={(e) => setGrid(e.target.checked)}
                  />
                  <span>{t("panels.crop.showGrid3x3")}</span>
                </label>

                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={drawMode}
                    onChange={(e) => setDrawMode(e.target.checked)}
                  />
                  <span>
                    {t("panels.crop.cropMode")}
                    <span className="hint" style={{ display: "block" }}>
                      {t("panels.crop.cropModeHint")}
                    </span>
                  </span>
                </label>

                {size && (
                  <div className="notice">
                    {t("panels.crop.selectionLabel")}{" "}
                    <b>
                      {Math.round(crop.w * size.w)}×{Math.round(crop.h * size.h)}
                    </b>
                    <div className="hint">
                      {t("panels.crop.originalSize", { w: size.w, h: size.h })}
                    </div>
                  </div>
                )}
              </>
            )}

            {tab === "straighten" && (
              <>
                <div className="field">
                  <label htmlFor="straighten-angle">
                    {t("panels.crop.angleLabel", {
                      angle: angle > 0 ? `+${angle.toFixed(1)}` : angle.toFixed(1),
                    })}
                  </label>
                  <input
                    id="straighten-angle"
                    type="range"
                    min={-45}
                    max={45}
                    step={0.5}
                    value={angle}
                    onChange={(e) => {
                      setAngle(Number(e.target.value));
                      setApplied(false);
                    }}
                  />
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
                    {[-5, -1, 0, 1, 5].map((delta) => (
                      <button
                        key={delta}
                        type="button"
                        className="btn btn-sm btn-ghost"
                        onClick={() => {
                          setAngle(
                            delta === 0 ? 0 : clamp(Math.round((angle + delta) * 2) / 2, -45, 45),
                          );
                          setApplied(false);
                        }}
                      >
                        {delta === 0 ? "0°" : delta > 0 ? `+${delta}°` : `${delta}°`}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={autoCrop}
                    onChange={(e) => setAutoCrop(e.target.checked)}
                  />
                  <span>
                    {t("panels.crop.autoCropEdges")}
                    <span className="hint" style={{ display: "block" }}>
                      {t("panels.crop.autoCropHint")}
                    </span>
                  </span>
                </label>

                {!autoCrop && (
                  <div className="field">
                    <label className="checkbox">
                      <input
                        type="checkbox"
                        checked={bgTransparent}
                        onChange={(e) => setBgTransparent(e.target.checked)}
                      />
                      <span>{t("panels.common.transparentPng")}</span>
                    </label>
                    {!bgTransparent && (
                      <input
                        type="color"
                        value={bgColor}
                        onChange={(e) => setBgColor(e.target.value)}
                        className="qr-color"
                        aria-label={t("panels.crop.straightenBgColorAria")}
                      />
                    )}
                  </div>
                )}

                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={grid}
                    onChange={(e) => setGrid(e.target.checked)}
                  />
                  <span>{t("panels.crop.showAlignGrid")}</span>
                </label>

                {straightenOut && (
                  <div className="notice">
                    {t("panels.crop.straightenedSize")}{" "}
                    <b>
                      {straightenOut.width}×{straightenOut.height}
                    </b>
                    <div className="hint">
                      {t("panels.crop.straightenTip")}
                    </div>
                  </div>
                )}
              </>
            )}

            {tab === "perspective" && (
              <>
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={perspPreview}
                    disabled={!quadValid}
                    onChange={(e) => setPerspPreview(e.target.checked)}
                  />
                  <span>{t("panels.crop.perspPreviewLabel")}</span>
                </label>

                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={grid}
                    onChange={(e) => setGrid(e.target.checked)}
                  />
                  <span>{t("panels.crop.showFrameGrid")}</span>
                </label>

                {!quadValid && (
                  <div className="notice" style={{ color: "#ffb3b3" }}>
                    {t("panels.crop.invalidQuad")}
                  </div>
                )}

                {perspOut && quadValid && (
                  <div className="notice">
                    {t("panels.crop.estimatedSize")}{" "}
                    <b>
                      {perspOut.width}×{perspOut.height}
                    </b>
                    <div className="hint">
                      {t("panels.crop.perspTip")}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="inspector-actions">
            {tab === "crop" && (
              <>
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  onClick={() => void applyCrop()}
                  disabled={busy || !image.active || !size}
                >
                  {busy ? t("panels.crop.croppingBtn") : t("panels.crop.cropBtn")}
                </button>
                <button
                  type="button"
                  className="btn btn-block"
                  onClick={() => {
                    setCrop(FULL);
                    setAspect("free");
                    setApplied(false);
                  }}
                  disabled={busy}
                >
                  {t("panels.crop.selectFullBtn")}
                </button>
              </>
            )}

            {tab === "straighten" && (
              <>
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  onClick={() => void applyStraighten()}
                  disabled={busy || !image.active || Math.abs(angle) < 0.01}
                >
                  {busy ? t("panels.crop.straighteningBtn") : t("panels.crop.applyStraightenBtn")}
                </button>
                <button
                  type="button"
                  className="btn btn-block"
                  onClick={() => {
                    setAngle(0);
                    setApplied(false);
                    clearPreview();
                  }}
                  disabled={busy || angle === 0}
                >
                  {t("panels.crop.resetZeroBtn")}
                </button>
              </>
            )}

            {tab === "perspective" && (
              <>
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  onClick={() => void applyPerspective()}
                  disabled={busy || !image.active || !quadValid}
                >
                  {busy ? t("panels.crop.perspApplyingBtn") : t("panels.crop.applyPerspBtn")}
                </button>
                <button
                  type="button"
                  className="btn btn-block"
                  onClick={() => {
                    setCorners(DEFAULT_CORNERS);
                    setPerspPreview(false);
                    setApplied(false);
                    clearPreview();
                  }}
                  disabled={busy}
                >
                  {t("panels.crop.resetCornersBtn")}
                </button>
              </>
            )}
            {picker.input}
          </div>
        </>
      }
    />
  );
}
