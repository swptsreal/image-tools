import { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";
import { zip } from "fflate";
import EditorShell from "../components/EditorShell";
import EditorCanvas from "../components/EditorCanvas";
import Filmstrip from "../components/Filmstrip";
import { ctx2d, loadBitmap, makeCanvas, toBlob } from "../lib/canvas";
import { formatBytes } from "../api";
import { usePanelStatus } from "../status-context";
import { ClientToolbar, NumberField, toFilmItems, useActiveImage, useFilePicker } from "./common";

interface Result {
  url: string;
  blob: Blob;
  name: string;
  tiles: number;
}

export default function GridPanel() {
  const image = useActiveImage();
  const [cols, setCols] = useState(3);
  const [rows, setRows] = useState(3);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const resultRef = useRef<Result | null>(null);
  const picker = useFilePicker(image.addFiles);
  usePanelStatus({
    busy,
    busyMessage: "Đang tách lưới…",
    error,
    message: result ? `Đã tách ${result.tiles} ô.` : null,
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

  function keepResult(blob: Blob, name: string, tiles: number) {
    if (resultRef.current) URL.revokeObjectURL(resultRef.current.url);
    const next = { url: URL.createObjectURL(blob), blob, name, tiles };
    resultRef.current = next;
    setResult(next);
  }

  async function split() {
    if (!image.active) return;
    setBusy(true);
    setError(null);
    try {
      const bitmap = await loadBitmap(image.active.file);
      const tileWidth = Math.floor(bitmap.width / cols);
      const tileHeight = Math.floor(bitmap.height / rows);
      if (tileWidth < 1 || tileHeight < 1) throw new Error("Lưới quá nhỏ so với ảnh.");

      const files: Record<string, Uint8Array> = {};
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          const canvas = makeCanvas(tileWidth, tileHeight);
          ctx2d(canvas).drawImage(
            bitmap,
            col * tileWidth,
            row * tileHeight,
            tileWidth,
            tileHeight,
            0,
            0,
            tileWidth,
            tileHeight,
          );
          const blob = await toBlob(canvas, "image/png");
          files[`tile-r${row + 1}-c${col + 1}.png`] = new Uint8Array(await blob.arrayBuffer());
        }
      }
      bitmap.close();

      const zipped = await new Promise<Uint8Array>((resolve, reject) => {
        zip(files, { level: 0 }, (err, data) => (err ? reject(err) : resolve(data)));
      });
      keepResult(
        new Blob([zipped.slice().buffer as ArrayBuffer], { type: "application/zip" }),
        `grid-${cols}x${rows}.zip`,
        cols * rows,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tách được ảnh.");
    } finally {
      setBusy(false);
    }
  }

  const lines = (count: number) =>
    Array.from({ length: count - 1 }, (_, index) => ((index + 1) * 100) / count);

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
        >
          {image.active && (
            <svg className="canvas-layer" viewBox="0 0 100 100" preserveAspectRatio="none">
              {lines(cols).map((x) => (
                <line
                  key={`v${x}`}
                  x1={x}
                  y1="0"
                  x2={x}
                  y2="100"
                  stroke="#5b8cff"
                  strokeWidth="0.4"
                />
              ))}
              {lines(rows).map((y) => (
                <line
                  key={`h${y}`}
                  x1="0"
                  y1={y}
                  x2="100"
                  y2={y}
                  stroke="#5b8cff"
                  strokeWidth="0.4"
                />
              ))}
            </svg>
          )}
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
            result ? (
              <div className="film-meta">
                <span className="delta good">Đã tách {result.tiles} ô</span>
                <span>{formatBytes(result.blob.size)}</span>
                <a
                  className="btn btn-sm btn-primary"
                  href={result.url}
                  download={result.name}
                  style={{ marginLeft: "auto" }}
                >
                  <Download size={13} aria-hidden="true" />
                  Tải ZIP
                </a>
              </div>
            ) : null
          }
        />
      }
      inspector={
        <>
          <div className="inspector-head">
            <div className="inspector-title">Tách lưới</div>
            <div className="inspector-sub">Cắt ảnh thành ô đều nhau để đăng carousel.</div>
          </div>

          <div className="inspector-body">
            <NumberField label="Số cột" value={cols} min={1} max={10} onChange={setCols} />
            <NumberField label="Số hàng" value={rows} min={1} max={10} onChange={setRows} />
            <div className="notice">
              Sẽ tạo {cols * rows} ô. Bấm tách để xem kết quả, sau đó tải ZIP khi sẵn sàng.
            </div>
          </div>

          <div className="inspector-actions">
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={split}
              disabled={busy || !image.active}
            >
              {busy ? "Đang cắt…" : `Tách ${cols}×${rows}`}
            </button>
            {picker.input}
          </div>
        </>
      }
    />
  );
}
