import { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";
import EditorShell from "../components/EditorShell";
import EditorCanvas from "../components/EditorCanvas";
import Filmstrip from "../components/Filmstrip";
import {
  buildBmp,
  buildIco,
  ctx2d,
  drawContain,
  loadBitmap,
  makeCanvas,
  toBlob,
} from "../lib/canvas";
import { formatBytes } from "../api";
import { usePanelStatus } from "../status-context";
import { ClientToolbar, toFilmItems, useActiveImage, useFilePicker } from "./common";

const ICO_SIZES = [16, 32, 48, 64, 128, 256];

interface Result {
  url: string;
  blob: Blob;
  name: string;
}

export default function IconPanel() {
  const image = useActiveImage();
  const [sizes, setSizes] = useState<number[]>([16, 32, 48, 256]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const resultRef = useRef<Result | null>(null);
  const picker = useFilePicker(image.addFiles);
  usePanelStatus({
    busy,
    busyMessage: "Đang tạo file icon…",
    error,
    message: result ? `Đã tạo ${result.name}.` : null,
  });

  useEffect(() => {
    setResult((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      resultRef.current = null;
      return null;
    });
  }, [image.activeId]);

  useEffect(
    () => () => {
      if (resultRef.current) URL.revokeObjectURL(resultRef.current.url);
    },
    [],
  );

  function toggle(size: number) {
    setSizes((prev) =>
      prev.includes(size)
        ? prev.filter((value) => value !== size)
        : [...prev, size].sort((a, b) => a - b),
    );
  }

  function keepResult(blob: Blob, name: string) {
    if (resultRef.current) URL.revokeObjectURL(resultRef.current.url);
    const next = { url: URL.createObjectURL(blob), blob, name };
    resultRef.current = next;
    setResult(next);
  }

  async function exportIco() {
    if (!image.active || sizes.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const bitmap = await loadBitmap(image.active.file);
      const entries: { size: number; png: Uint8Array }[] = [];
      for (const size of [...sizes].sort((a, b) => a - b)) {
        const canvas = makeCanvas(size, size);
        const ctx = ctx2d(canvas);
        ctx.imageSmoothingQuality = "high";
        drawContain(ctx, bitmap, 0, 0, size, size);
        const blob = await toBlob(canvas, "image/png");
        entries.push({ size, png: new Uint8Array(await blob.arrayBuffer()) });
      }
      bitmap.close();
      const ico = buildIco(entries);
      keepResult(new Blob([ico.buffer as ArrayBuffer], { type: "image/x-icon" }), "favicon.ico");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tạo được ICO.");
    } finally {
      setBusy(false);
    }
  }

  async function exportBmp() {
    if (!image.active) return;
    setBusy(true);
    setError(null);
    try {
      const bitmap = await loadBitmap(image.active.file);
      const canvas = makeCanvas(bitmap.width, bitmap.height);
      ctx2d(canvas).drawImage(bitmap, 0, 0);
      bitmap.close();
      const bmp = buildBmp(canvas);
      keepResult(new Blob([bmp.buffer as ArrayBuffer], { type: "image/bmp" }), "image.bmp");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tạo được BMP.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <EditorShell
      toolbar={<ClientToolbar />}
      canvas={
        <EditorCanvas
src={image.active?.url ?? null}
          maskSrc={image.backgroundMaskUrl}
          alt={image.active?.file.name ?? ""}
          onDropFiles={image.addFiles}
          onPick={picker.open}
        />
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
            result ? (
              <div className="film-meta">
                <span className="delta good">Đã tạo {result.name}</span>
                <span>{formatBytes(result.blob.size)}</span>
                <a
                  className="btn btn-sm btn-primary"
                  href={result.url}
                  download={result.name}
                  style={{ marginLeft: "auto" }}
                >
                  <Download size={13} aria-hidden="true" />
                  Tải xuống
                </a>
              </div>
            ) : null
          }
        />
      }
      inspector={
        <>
          <div className="inspector-head">
            <div className="inspector-title">Xuất ICO / BMP</div>
            <div className="inspector-sub">
              Tạo favicon nhiều kích thước hoặc ảnh BMP 24-bit. Chạy trên trình duyệt, không tự tải.
            </div>
          </div>

          <div className="inspector-body">
            <div className="field">
              <label>Kích thước ICO</label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {ICO_SIZES.map((size) => (
                  <label key={size} className="checkbox" style={{ gap: 6 }}>
                    <input
                      type="checkbox"
                      checked={sizes.includes(size)}
                      onChange={() => toggle(size)}
                    />
                    <span className="mono">{size}px</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="notice">
              Ảnh nên vuông và có nền trong suốt nếu làm favicon. Kết quả hiện bên dưới filmstrip
              để bạn tải khi sẵn sàng.
            </div>
          </div>

          <div className="inspector-actions">
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={exportIco}
              disabled={busy || !image.active || sizes.length === 0}
            >
              {busy ? "Đang tạo…" : "Tạo favicon.ico"}
            </button>
            <button
              type="button"
              className="btn btn-block"
              onClick={exportBmp}
              disabled={busy || !image.active}
            >
              Tạo .bmp
            </button>
            {picker.input}
          </div>
        </>
      }
    />
  );
}
