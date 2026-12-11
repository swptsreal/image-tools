import { useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import EditorShell from "../components/EditorShell";
import EditorCanvas from "../components/EditorCanvas";
import Filmstrip from "../components/Filmstrip";
import { ctx2d, drawContain, drawCover, loadBitmap, makeCanvas, toBlob } from "../lib/canvas";
import { encodeToTarget } from "../lib/encode";
import { formatBytes } from "../api";
import { ClientToolbar, toFilmItems, useActiveImage, useFilePicker } from "./common";

type Fit = "contain" | "cover";

interface Preset {
  id: string;
  label: string;
  description: string;
  width: number;
  height: number;
  fit: Fit;
  background: string;
  /** Chế độ nén theo KB thay vì khung cố định. */
  targetKb?: number;
  maxWidth?: number;
}

const PRESETS: Preset[] = [
  {
    id: "id-34",
    label: "Ảnh thẻ 3×4",
    description: "Khung 354×472, nền trắng, giữ trọn ảnh.",
    width: 354,
    height: 472,
    fit: "contain",
    background: "#FFFFFF",
  },
  {
    id: "id-46",
    label: "Ảnh thẻ 4×6",
    description: "Khung 472×709, nền trắng, giữ trọn ảnh.",
    width: 472,
    height: 709,
    fit: "contain",
    background: "#FFFFFF",
  },
  {
    id: "product",
    label: "Ảnh sản phẩm 1:1",
    description: "Vuông 1200×1200, nền trắng, lề đều.",
    width: 1200,
    height: 1200,
    fit: "contain",
    background: "#FFFFFF",
  },
  {
    id: "social-45",
    label: "Social 4:5",
    description: "1080×1350, phủ kín khung, cắt phần thừa.",
    width: 1080,
    height: 1350,
    fit: "cover",
    background: "#FFFFFF",
  },
  {
    id: "story",
    label: "Story 9:16",
    description: "1080×1920, phủ kín khung dọc.",
    width: 1080,
    height: 1920,
    fit: "cover",
    background: "#0B0D12",
  },
  {
    id: "web",
    label: "Web nhẹ",
    description: "Tối đa 1600px, nén JPEG về ~200KB.",
    width: 1600,
    height: 1600,
    fit: "contain",
    background: "#FFFFFF",
    targetKb: 200,
    maxWidth: 1600,
  },
];

interface Applied {
  name: string;
  size: number;
  width: number;
  height: number;
  label: string;
}

export default function PipelinePanel() {
  const image = useActiveImage();
  const [busy, setBusy] = useState<string | null>(null);
  const [applied, setApplied] = useState<Applied | null>(null);
  const [error, setError] = useState<string | null>(null);
  const token = useRef(0);
  const picker = useFilePicker(image.addFiles);

  async function run(preset: Preset) {
    if (!image.active || busy) return;
    const current = ++token.current;
    setBusy(preset.id);
    setError(null);
    try {
      const source = await image.documentFile();
      if (!source) return;
      const bitmap = await loadBitmap(source);
      const base = image.active.file.name.replace(/\.[^.]+$/, "");

      let canvas: HTMLCanvasElement;
      let blob: Blob;

      if (preset.targetKb) {
        const max = preset.maxWidth ?? 1600;
        const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
        const width = Math.max(1, Math.round(bitmap.width * scale));
        const height = Math.max(1, Math.round(bitmap.height * scale));
        canvas = makeCanvas(width, height);
        const ctx = ctx2d(canvas);
        ctx.fillStyle = preset.background;
        ctx.fillRect(0, 0, width, height);
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(bitmap, 0, 0, width, height);
        const encoded = await encodeToTarget(
          canvas,
          "image/jpeg",
          Math.max(1024, preset.targetKb * 1024),
        );
        blob = encoded.blob;
      } else {
        canvas = makeCanvas(preset.width, preset.height);
        const ctx = ctx2d(canvas);
        ctx.fillStyle = preset.background;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.imageSmoothingQuality = "high";
        if (preset.fit === "cover") {
          drawCover(ctx, bitmap, 0, 0, canvas.width, canvas.height);
        } else {
          const pad = Math.round(Math.min(canvas.width, canvas.height) * 0.04);
          drawContain(
            ctx,
            bitmap,
            pad,
            pad,
            canvas.width - pad * 2,
            canvas.height - pad * 2,
          );
        }
        blob = await toBlob(canvas, "image/jpeg", 0.92);
      }
      bitmap.close();

      const file = new File([blob], `${base}-${preset.id}.jpg`, {
        type: "image/jpeg",
        lastModified: Date.now(),
      });
      if (token.current !== current) return;
      const key = image.active.key;
      image.replacePending(key, file, true, preset.label);
      image.setActiveLayerId(key, null);
      setApplied({
        name: file.name,
        size: file.size,
        width: canvas.width,
        height: canvas.height,
        label: preset.label,
      });
    } catch (err) {
      if (token.current === current) {
        setError(err instanceof Error ? err.message : "Không chạy được preset.");
      }
    } finally {
      if (token.current === current) setBusy(null);
    }
  }

  return (
    <EditorShell
      toolbar={<ClientToolbar />}
      canvas={
        <EditorCanvas
          src={image.active?.url ?? null}
          alt={image.active?.file.name ?? ""}
          maskSrc={image.backgroundMaskUrl}
          onDropFiles={image.addFiles}
          onPick={picker.open}
          processing={Boolean(busy)}
        />
      }
      filmstrip={
        <Filmstrip
          items={toFilmItems(image.pending)}
          activeId={image.activeId}
          onSelect={image.setActiveId}
          onRemove={image.removePending}
          onAdd={picker.open}
          left={applied ? `${applied.label} · ${applied.width}×${applied.height}` : "Một chạm cho ảnh đang chọn"}
          footer={
            applied ? (
              <div className="film-meta">
                <span className="delta good">Đã tạo {applied.name}</span>
                <span>{formatBytes(applied.size)}</span>
              </div>
            ) : null
          }
        />
      }
      inspector={
        <>
          <div className="inspector-head">
            <div className="inspector-title">Quy trình nhanh</div>
            <div className="inspector-sub">
              Chạy chuỗi xử lý phổ biến trong một lần bấm, hoàn toàn ở trình duyệt.
            </div>
          </div>

          <div className="inspector-body">
            <div className="pipeline-grid">
              {PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="pipeline-card"
                  onClick={() => void run(preset)}
                  disabled={Boolean(busy) || !image.active}
                >
                  <span className="pipeline-card-title">
                    <Sparkles size={13} />
                    {preset.label}
                  </span>
                  <span className="pipeline-card-sub">{preset.description}</span>
                  {busy === preset.id && <span className="pipeline-card-busy">Đang xử lý…</span>}
                </button>
              ))}
            </div>

            <div className="notice">
              Preset làm phẳng ảnh + lớp đang hiện rồi ghi vào Background. Dùng
              <strong> Ctrl/Cmd+Z</strong> để quay lại, hoặc LayerDock để bỏ mask.
            </div>
            {error && <div className="notice error">{error}</div>}
            {picker.input}
          </div>
        </>
      }
    />
  );
}
