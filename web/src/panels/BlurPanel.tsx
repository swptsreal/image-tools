import { useEffect, useRef, useState } from "react";
import EditorShell from "../components/EditorShell";
import EditorCanvas from "../components/EditorCanvas";
import Filmstrip from "../components/Filmstrip";
import { ctx2d, loadBitmap, makeCanvas, toBlob } from "../lib/canvas";
import { ClientToolbar, toFilmItems, useActiveImage, useFilePicker } from "./common";
import { reportError } from "../api";

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
  kind: "face" | "text";
}

const PADDING = 0.15;
const MIN_TEXT_CONFIDENCE = 55;

export default function BlurPanel() {
  const image = useActiveImage({ layerTarget: true });
  const [boxes, setBoxes] = useState<Box[] | null>(null);
  const [blurText, setBlurText] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [strength, setStrength] = useState(14);
  const [error, setError] = useState<string | null>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [done, setDone] = useState(false);

  const overlayRef = useRef<HTMLCanvasElement>(null);
  const picker = useFilePicker(image.addFiles);

  useEffect(() => {
    setBoxes(null);
    setError(null);
    setDone(false);
  }, [image.activeId]);

  useEffect(() => {
    const canvas = overlayRef.current;
    if (!canvas || !size) return;
    canvas.width = size.w;
    canvas.height = size.h;
    const ctx = ctx2d(canvas);
    ctx.clearRect(0, 0, size.w, size.h);
    if (!boxes) return;
    ctx.lineWidth = Math.max(2, size.w / 400);
    for (const box of boxes) {
      ctx.strokeStyle = box.kind === "face" ? "#f87171" : "#fbbf24";
      ctx.strokeRect(box.x, box.y, box.width, box.height);
    }
  }, [boxes, size]);

  async function detect() {
    if (!image.active) return;
    setBusy(true);
    setError(null);
    setBoxes(null);

    try {
      const source = await image.targetFile();
      if (!source) return;
      const bitmap = await loadBitmap(source);
      const found: Box[] = [];

      setStatus("Đang phát hiện khuôn mặt…");
      const { FaceDetector, FilesetResolver } = await import("@mediapipe/tasks-vision");
      const fileset = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm",
      );
      const detector = await FaceDetector.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: "/models/blaze_face_short_range.tflite" },
        runningMode: "IMAGE",
        minDetectionConfidence: 0.4,
      });
      const result = detector.detect(bitmap);
      for (const detection of result.detections ?? []) {
        const rect = detection.boundingBox;
        if (!rect) continue;
        const padX = rect.width * PADDING;
        const padY = rect.height * PADDING;
        found.push({
          x: Math.max(0, rect.originX - padX),
          y: Math.max(0, rect.originY - padY),
          width: Math.min(bitmap.width, rect.width + padX * 2),
          height: Math.min(bitmap.height, rect.height + padY * 2),
          kind: "face",
        });
      }
      detector.close();

      if (blurText) {
        setStatus("Đang đọc chữ (10–30 giây)…");
        const { createWorker } = await import("tesseract.js");
        const worker = await createWorker("vie", 1);
        const { data } = await worker.recognize(image.active.file, {}, { blocks: true, tsv: true, text: true });
        await worker.terminate();

        const words = collectWords(data);
        for (const word of words) {
          const text = word.text.trim();
          if (!text || word.confidence < MIN_TEXT_CONFIDENCE) continue;
          const { x0, y0, x1, y1 } = word.bbox;
          const padX = (x1 - x0) * 0.1;
          const padY = (y1 - y0) * 0.1;
          found.push({
            x: Math.max(0, x0 - padX),
            y: Math.max(0, y0 - padY),
            width: Math.min(bitmap.width, x1 - x0 + padX * 2),
            height: Math.min(bitmap.height, y1 - y0 + padY * 2),
            kind: "text",
          });
        }
      }

      bitmap.close();
      setBoxes(found);
      setStatus(null);
    } catch (err) {
      reportError("blur", err);
      setError(err instanceof Error ? err.message : "Không phát hiện được.");
      setStatus(null);
    } finally {
      setBusy(false);
    }
  }

  function pixelate(
    ctx: CanvasRenderingContext2D,
    source: CanvasImageSource,
    x: number,
    y: number,
    width: number,
    height: number,
    block: number,
  ) {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    const tiny = makeCanvas(Math.max(1, Math.floor(w / block)), Math.max(1, Math.floor(h / block)));
    const tinyCtx = ctx2d(tiny);
    tinyCtx.imageSmoothingEnabled = false;
    tinyCtx.drawImage(source, x, y, w, h, 0, 0, tiny.width, tiny.height);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(tiny, 0, 0, tiny.width, tiny.height, x, y, w, h);
    ctx.imageSmoothingEnabled = true;
  }

  async function apply() {
    if (!image.active || !boxes) return;
    setBusy(true);
    setError(null);
    try {
      const source = await image.targetFile();
      if (!source) return;
      const bitmap = await loadBitmap(source);
      const canvas = makeCanvas(bitmap.width, bitmap.height);
      const ctx = ctx2d(canvas);
      ctx.drawImage(bitmap, 0, 0);
      for (const box of boxes) {
        pixelate(ctx, bitmap, box.x, box.y, box.width, box.height, strength);
      }
      bitmap.close();
      const blob = await toBlob(canvas, "image/png");
      const base = image.active.file.name.replace(/\.[^.]+$/, "");
      const file = new File([blob], `${base}-blur.png`, {
        type: "image/png",
        lastModified: Date.now(),
      });
      image.commitTarget(file, undefined, "Làm mờ");
      setBoxes(null);
      setDone(true);
    } catch (err) {
      reportError("blur-apply", err);
      setError(err instanceof Error ? err.message : "Không làm mờ được.");
    } finally {
      setBusy(false);
    }
  }

  const faces = boxes?.filter((box) => box.kind === "face").length ?? 0;
  const texts = boxes?.filter((box) => box.kind === "text").length ?? 0;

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
          onImageSize={setSize}
          processing={busy}
        >
          <canvas className="canvas-layer" ref={overlayRef} />
        </EditorCanvas>
      }
      filmstrip={
        <Filmstrip
          items={toFilmItems(image.pending)}
          activeId={image.activeId}
          onSelect={image.setActiveId}
          onRemove={image.removePending}
          onAdd={picker.open}
          left={`${image.pending.length} ảnh`}
          footer={
            done ? (
              <div className="film-meta">
                <span className="delta good">Đã áp dụng làm mờ</span>
              </div>
            ) : null
          }
        />
      }
      inspector={
        <>
          <div className="inspector-head">
            <div className="inspector-title">Làm mờ khuôn mặt &amp; chữ</div>
            <div className="inspector-sub">Phát hiện và làm mờ trước khi chia sẻ ảnh.</div>
          </div>

          <div className="inspector-body">
            <label className="checkbox">
              <input
                type="checkbox"
                checked={blurText}
                onChange={(e) => setBlurText(e.target.checked)}
                disabled={busy}
              />
              <span>
                Làm mờ cả chữ (OCR)
                <span className="hint" style={{ display: "block" }}>
                  Đọc chữ rồi làm mờ từng từ. Chậm hơn.
                </span>
              </span>
            </label>

            <div className="field">
              <label htmlFor="blur-strength">Độ mờ</label>
              <select
                id="blur-strength"
                className="select"
                value={strength}
                onChange={(e) => setStrength(Number(e.target.value))}
              >
                <option value={8}>Nhẹ</option>
                <option value={14}>Vừa</option>
                <option value={22}>Mạnh</option>
              </select>
            </div>

            {status && (
              <div className="notice">
                <span className="spin" aria-hidden="true" />
                {status}
              </div>
            )}
            {error && <div className="notice error">{error}</div>}
            {boxes && (
              <div className="notice">
                {boxes.length === 0
                  ? "Không tìm thấy gì để làm mờ."
                  : `${faces} khuôn mặt, ${texts} vùng chữ. Khung đỏ = mặt, vàng = chữ.`}
              </div>
            )}
            {boxes && boxes.length > 0 && (
              <div className="notice warn">AI có thể bỏ sót — kiểm tra lại trước khi chia sẻ.</div>
            )}
          </div>

          <div className="inspector-actions">
            <button type="button" className="btn btn-primary btn-block" onClick={detect} disabled={busy || !image.active}>
              {busy ? "Đang xử lý…" : "Phát hiện"}
            </button>
            <button
              type="button"
              className="btn btn-block"
              onClick={apply}
              disabled={busy || !boxes || boxes.length === 0}
            >
              Làm mờ
            </button>
            {picker.input}
          </div>
        </>
      }
    />
  );
}

interface Word {
  text: string;
  confidence: number;
  bbox: { x0: number; y0: number; x1: number; y1: number };
}

function collectWords(data: unknown): Word[] {
  const record = data as {
    words?: Word[];
    blocks?: { paragraphs?: { lines?: { words?: Word[] }[] }[] }[];
    tsv?: string;
  };

  if (Array.isArray(record.words) && record.words.length > 0) return record.words;

  const words: Word[] = [];
  for (const block of record.blocks ?? []) {
    for (const paragraph of block.paragraphs ?? []) {
      for (const line of paragraph.lines ?? []) {
        for (const word of line.words ?? []) words.push(word);
      }
    }
  }
  if (words.length > 0) return words;

  if (typeof record.tsv === "string") {
    for (const line of record.tsv.split("\n").slice(1)) {
      const cols = line.split("\t");
      if (cols.length < 12 || cols[0] !== "5") continue;
      const text = cols.slice(11).join("\t").trim();
      if (!text) continue;
      const left = Number(cols[6]);
      const top = Number(cols[7]);
      const width = Number(cols[8]);
      const height = Number(cols[9]);
      const confidence = Number(cols[10]);
      if (![left, top, width, height, confidence].every(Number.isFinite)) continue;
      words.push({ text, confidence, bbox: { x0: left, y0: top, x1: left + width, y1: top + height } });
    }
  }
  return words;
}
