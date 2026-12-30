import { useEffect, useRef, useState } from "react";
import EditorShell from "../components/EditorShell";
import EditorCanvas from "../components/EditorCanvas";
import Filmstrip from "../components/Filmstrip";
import InspectorTabs from "../components/InspectorTabs";
import { ctx2d, loadBitmap, makeCanvas, toBlob } from "../lib/canvas";
import { ClientToolbar, toFilmItems, useActiveImage, useFilePicker } from "./common";
import { reportError } from "../api";
import { usePanelStatus } from "../status-context";
import { useI18n } from "../i18n/I18nProvider";
import { wt } from "../i18n/locale";

const MODEL_URL = "https://huggingface.co/andraniksargsyan/migan/resolve/main/migan_pipeline_v2.onnx";
const ORT_VERSION = "1.31.1";
const ORT_CDN = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VERSION}/dist/`;
const MAX_EDIT = 768;

interface OrtTensor {
  data: Float32Array | Uint8Array;
  type?: string;
  dims?: number[];
}

interface OrtSession {
  inputNames: string[];
  inputMetadata: Array<{ dims?: number[] }>;
  outputNames: string[];
  run(feeds: Record<string, unknown>): Promise<Record<string, OrtTensor>>;
}

interface OrtLike {
  env: { wasm: { wasmPaths: string; numThreads: number } };
  InferenceSession: { create(url: string, options: unknown): Promise<OrtSession> };
  Tensor: new (type: string, data: Float32Array | Uint8Array, dims: number[]) => unknown;
}

interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * onnxruntime-web nhúng wasm ~29MB, vượt giới hạn asset của Workers.
 * Vì vậy tải bản UMD từ CDN thay vì bundle.
 */
async function loadOrt(): Promise<OrtLike> {
  const existing = (globalThis as { ort?: OrtLike }).ort;
  if (existing) return existing;

  await new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `${ORT_CDN}ort.min.js`;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(wt("panels.inpaint.errOrtCdn")));
    document.head.appendChild(script);
  });

  const ort = (globalThis as { ort?: OrtLike }).ort;
  if (!ort) throw new Error(wt("panels.inpaint.errOrtInit"));

  ort.env.wasm.wasmPaths = ORT_CDN;
  ort.env.wasm.numThreads = 1;
  return ort;
}

export default function InpaintPanel() {
  const { t } = useI18n();
  const image = useActiveImage({ layerTarget: true });
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [paintMode, setPaintMode] = useState(true);
  const [brush, setBrush] = useState(36);
  const [hasMask, setHasMask] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [diagnostics, setDiagnostics] = useState<string[]>([]);
  const [done, setDone] = useState(false);
  usePanelStatus({
    busy,
    progress: status,
    error,
    message: done ? t("panels.inpaint.doneStatus") : null,
    warning: !error ? t("panels.inpaint.modelWarning") : null,
  });

  const maskRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const picker = useFilePicker(image.addFiles);

  const preview = (() => {
    if (!natural) return null;
    const scale = Math.min(1, MAX_EDIT / Math.max(natural.w, natural.h));
    return {
      w: Math.max(1, Math.round(natural.w * scale)),
      h: Math.max(1, Math.round(natural.h * scale)),
    };
  })();

  // Ảnh đổi → xoá mask và trạng thái cũ.
  useEffect(() => {
    setHasMask(false);
    setError(null);
    setDiagnostics([]);
    setDone(false);
    setPaintMode(true);
  }, [image.activeId]);

  // Cấp đúng kích thước cho canvas mask khi ảnh đổi.
  useEffect(() => {
    const canvas = maskRef.current;
    if (!canvas || !preview) return;
    if (canvas.width === preview.w && canvas.height === preview.h) return;
    canvas.width = preview.w;
    canvas.height = preview.h;
    ctx2d(canvas).clearRect(0, 0, preview.w, preview.h);
    setHasMask(false);
  }, [preview?.w, preview?.h]);

  function paint(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return;
    const canvas = maskRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const x = ((event.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((event.clientY - rect.top) / rect.height) * canvas.height;

    const ctx = ctx2d(canvas);
    ctx.fillStyle = "rgba(248,113,113,0.6)";
    ctx.beginPath();
    ctx.arc(x, y, (brush / 2) * (canvas.width / rect.width), 0, Math.PI * 2);
    ctx.fill();
    setHasMask(true);
  }

  function clearMask() {
    const canvas = maskRef.current;
    if (!canvas) return;
    ctx2d(canvas).clearRect(0, 0, canvas.width, canvas.height);
    setHasMask(false);
  }

  /** Vùng bao quanh nét tô, tính theo toạ độ canvas xem trước. */
  function maskBounds(canvas: HTMLCanvasElement): Bounds | null {
    const data = ctx2d(canvas).getImageData(0, 0, canvas.width, canvas.height).data;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -1;
    let maxY = -1;

    for (let y = 0; y < canvas.height; y++) {
      for (let x = 0; x < canvas.width; x++) {
        if (data[(y * canvas.width + x) * 4 + 3]! > 10) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (maxX < 0) return null;
    return { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
  }

  async function run() {
    const maskCanvas = maskRef.current;
    if (!maskCanvas || !image.active || !hasMask) return;

    const source = await image.targetFile();
    if (!source) return;

    setBusy(true);
    setError(null);
    setDiagnostics([]);

    try {
      const bounds = maskBounds(maskCanvas);
      if (!bounds) throw new Error(t("panels.inpaint.errNoMask"));

      setStatus(t("panels.inpaint.loadingModel"));
      const ort = await loadOrt();
      const session = await ort.InferenceSession.create(MODEL_URL, {
        executionProviders: ["wasm"],
      });

      const meta = session.inputMetadata;
      const dimsOf = (index: number): number[] => {
        const entry = meta[index];
        return entry?.dims ? [...entry.dims] : [];
      };
      const bitmap = await loadBitmap(source);
      const fullWidth = bitmap.width;
      const fullHeight = bitmap.height;

      const sx = fullWidth / maskCanvas.width;
      const sy = fullHeight / maskCanvas.height;

      let boxX = bounds.x * sx;
      let boxY = bounds.y * sy;
      let boxW = bounds.width * sx;
      let boxH = bounds.height * sy;

      // Nới rộng để model có ngữ cảnh xung quanh.
      const padX = boxW * 0.35;
      const padY = boxH * 0.35;
      boxX = Math.max(0, boxX - padX);
      boxY = Math.max(0, boxY - padY);
      boxW = Math.min(fullWidth - boxX, boxW + padX * 2);
      boxH = Math.min(fullHeight - boxY, boxH + padY * 2);

      setStatus(
        t("panels.inpaint.processingRegion", {
          w: Math.round(boxW),
          h: Math.round(boxH),
        }),
      );

      // Model có input động nên không cần ép về 512 như bản trước.
      const shrink = Math.min(1, 1024 / Math.max(boxW, boxH));
      const mw = Math.max(8, Math.round((boxW * shrink) / 8) * 8);
      const mh = Math.max(8, Math.round((boxH * shrink) / 8) * 8);

      const crop = makeCanvas(mw, mh);
      const cropCtx = ctx2d(crop);
      cropCtx.drawImage(bitmap, boxX, boxY, boxW, boxH, 0, 0, mw, mh);
      const imageData = cropCtx.getImageData(0, 0, mw, mh).data;

      // Mask phải cắt ĐÚNG khung với ảnh (đã nới rộng), không phải bbox của nét tô.
      const maskCrop = makeCanvas(mw, mh);
      const maskCtx = ctx2d(maskCrop);
      maskCtx.drawImage(
        maskCanvas,
        boxX / sx,
        boxY / sy,
        boxW / sx,
        boxH / sy,
        0,
        0,
        mw,
        mh,
      );
      const maskImage = maskCtx.getImageData(0, 0, mw, mh);
      for (let i = 0; i < maskImage.data.length; i += 4) {
        const on = maskImage.data[i + 3]! > 10;
        maskImage.data[i] = 255;
        maskImage.data[i + 1] = 255;
        maskImage.data[i + 2] = 255;
        maskImage.data[i + 3] = on ? 255 : 0;
      }
      maskCtx.putImageData(maskImage, 0, 0);

      let painted = 0;
      for (let i = 0; i < maskImage.data.length; i += 4) {
        if (maskImage.data[i + 3]! > 10) painted++;
      }
      setDiagnostics((prev) => [
        ...prev,
        t("panels.inpaint.diagRegion", {
          w: Math.round(boxW),
          h: Math.round(boxH),
          mw,
          mh,
        }),
        t("panels.inpaint.diagMask", {
          percent: ((painted / (mw * mh)) * 100).toFixed(1),
        }),
      ]);

      // Tensor uint8. Mask đảo: 0 = vùng cần xoá, 255 = giữ lại
      // (theo reference inpaint-web cho đúng pipeline này).
      const plane = mw * mh;
      const channels = dimsOf(0)[1] === 4 ? 4 : 3;
      const pixels = new Uint8Array(channels * plane);

      for (let i = 0; i < plane; i++) {
        pixels[i] = imageData[i * 4]!;
        pixels[plane + i] = imageData[i * 4 + 1]!;
        pixels[plane * 2 + i] = imageData[i * 4 + 2]!;
        if (channels === 4) pixels[plane * 3 + i] = maskImage.data[i * 4 + 3]! > 10 ? 0 : 255;
      }

      const feeds: Record<string, unknown> = {};
      if (session.inputNames.length >= 2) {
        feeds[session.inputNames[0]!] = new ort.Tensor("uint8", pixels, [1, channels, mh, mw]);
        const maskPlane = new Uint8Array(plane);
        for (let i = 0; i < plane; i++) {
          maskPlane[i] = maskImage.data[i * 4 + 3]! > 10 ? 0 : 255;
        }
        feeds[session.inputNames[1]!] = new ort.Tensor("uint8", maskPlane, [1, 1, mh, mw]);
      } else {
        feeds[session.inputNames[0]!] = new ort.Tensor("uint8", pixels, [1, channels, mh, mw]);
      }

      const output = await session.run(feeds);
      const tensor = output[session.outputNames[0]!]!;
      const isUint8 = tensor.type === "uint8" || tensor.data instanceof Uint8Array;
      const outData = tensor.data;

      setDiagnostics((prev) => [
        ...prev,
        t("panels.inpaint.diagOutput", { dims: (tensor.dims ?? []).join(", ") }),
      ]);

      const modelOut = makeCanvas(mw, mh);
      const modelCtx = ctx2d(modelOut);
      const outImage = modelCtx.createImageData(mw, mh);

      for (let i = 0; i < plane; i++) {
        outImage.data[i * 4] = isUint8
          ? (outData as Uint8Array)[i]!
          : clamp255((outData as Float32Array)[i]! * 255);
        outImage.data[i * 4 + 1] = isUint8
          ? (outData as Uint8Array)[plane + i]!
          : clamp255((outData as Float32Array)[plane + i]! * 255);
        outImage.data[i * 4 + 2] = isUint8
          ? (outData as Uint8Array)[plane * 2 + i]!
          : clamp255((outData as Float32Array)[plane * 2 + i]! * 255);
        outImage.data[i * 4 + 3] = 255;
      }
      modelCtx.putImageData(outImage, 0, 0);

      // Ghép lại: giữ nguyên ảnh nền, chỉ thay vùng đã tô.
      const result = makeCanvas(fullWidth, fullHeight);
      const resultCtx = ctx2d(result);
      resultCtx.drawImage(bitmap, 0, 0);
      bitmap.close();

      const patch = makeCanvas(Math.round(boxW), Math.round(boxH));
      const patchCtx = ctx2d(patch);
      patchCtx.drawImage(modelOut, 0, 0, patch.width, patch.height);
      patchCtx.globalCompositeOperation = "destination-in";
      patchCtx.drawImage(maskCrop, 0, 0, patch.width, patch.height);

      resultCtx.drawImage(patch, boxX, boxY);

      const blob = await toBlob(result, "image/png");
      const base = image.active.file.name.replace(/\.[^.]+$/, "");
      const file = new File([blob], `${base}-inpaint.png`, {
        type: "image/png",
        lastModified: Date.now(),
      });
      image.commitTarget(file, undefined, t("panels.inpaint.historyLabel"));
      clearMask();
      setPaintMode(false);
      setDone(true);
      setStatus(null);
    } catch (err) {
      reportError("inpaint", err);
      setError(
        err instanceof Error
          ? t("panels.inpaint.modelFailedWithMsg", { message: err.message })
          : t("panels.inpaint.modelFailed"),
      );
      setStatus(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <EditorShell
      toolbar={<ClientToolbar />}
      canvas={
        <EditorCanvas
src={image.targetImage?.url ?? image.active?.url ?? null}
          maskSrc={image.targetImage ? undefined : image.backgroundMaskUrl}
          showDocumentOverlay={!image.targetImage}
          alt={image.active?.file.name ?? ""}
          onDropFiles={image.addFiles}
          onPick={picker.open}
          onImageSize={setNatural}
          processing={busy}
        >
          <canvas
            ref={maskRef}
            className="canvas-layer"
            style={{
              cursor: paintMode ? "crosshair" : "inherit",
              pointerEvents: paintMode ? "auto" : "none",
              touchAction: "none",
            }}
            onPointerDown={(e) => {
              if (!paintMode) return;
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              drawing.current = true;
              paint(e);
            }}
            onPointerMove={paint}
            onPointerUp={() => {
              drawing.current = false;
            }}
            onPointerCancel={() => {
              drawing.current = false;
            }}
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
            done ? (
              <div className="film-meta">
                <span className="delta good">{t("panels.inpaint.doneBadge")}</span>
              </div>
            ) : null
          }
        />
      }
      inspector={
        <>
          <InspectorTabs
            tabs={[
              {
                id: "inpaint",
                label: t("panels.inpaint.tabLabel"),
                badge: t("panels.inpaint.betaBadge"),
              },
            ]}
            activeId="inpaint"
            ariaLabel={t("panels.inpaint.tabLabel")}
          />

          <div className="inspector-body">
            <p className="inspector-desc">{t("panels.inpaint.desc")}</p>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={paintMode}
                onChange={(e) => setPaintMode(e.target.checked)}
                disabled={busy}
              />
              <span>
                {t("panels.inpaint.paintMode")}
                <span className="hint" style={{ display: "block" }}>
                  {t("panels.inpaint.paintModeHint")}
                </span>
              </span>
            </label>

            <div className="field">
              <label htmlFor="ip-brush">{t("panels.inpaint.brushLabel", { px: brush })}</label>
              <input
                id="ip-brush"
                type="range"
                min={10}
                max={120}
                step={2}
                value={brush}
                onChange={(e) => setBrush(Number(e.target.value))}
                disabled={busy}
              />
            </div>

            <div className="field">
              <button
                type="button"
                className="btn btn-sm"
                onClick={clearMask}
                disabled={busy || !hasMask}
              >
                {t("panels.inpaint.clearMaskBtn")}
              </button>
            </div>

            {diagnostics.length > 0 && (
              <div className="notice">
                <strong>{t("panels.inpaint.modelDiagnosticsTitle")}</strong>
                {diagnostics.map((line) => (
                  <div key={line} className="mono" style={{ fontSize: 11.5 }}>
                    {line}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="inspector-actions">
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={run}
              disabled={busy || !image.active || !hasMask}
            >
              {busy ? t("panels.inpaint.runningBtn") : t("panels.inpaint.runBtn")}
            </button>
            {picker.input}
          </div>
        </>
      }
    />
  );
}

function clamp255(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}
