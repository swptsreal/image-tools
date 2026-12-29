import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Download } from "lucide-react";
import { zip } from "fflate";
import EditorShell from "../components/EditorShell";
import EditorCanvas from "../components/EditorCanvas";
import Filmstrip from "../components/Filmstrip";
import ToolGroupTabs from "../components/ToolGroupTabs";
import { ctx2d, downloadBlob, loadBitmap, makeCanvas, toBlob } from "../lib/canvas";
import { formatBytes } from "../api";
import { usePanelStatus } from "../status-context";
import { useI18n } from "../i18n/I18nProvider";
import { ClientToolbar, NumberField, toFilmItems, useActiveImage, useFilePicker } from "./common";

const GRID_FORMATS = {
  png: { label: "PNG", ext: "png", mime: "image/png" },
  jpeg: { label: "JPEG", ext: "jpg", mime: "image/jpeg" },
  webp: { label: "WebP", ext: "webp", mime: "image/webp" },
} as const;

type GridFormat = keyof typeof GRID_FORMATS;

const MIN_LINE_GAP = 1;
const QUALITY = 0.92;

interface Result {
  url: string;
  blob: Blob;
  name: string;
  tiles: number;
}

function evenLines(count: number): number[] {
  return Array.from(
    { length: Math.max(0, count - 1) },
    (_, index) => ((index + 1) * 100) / count,
  );
}

function toPixelBounds(lines: number[], size: number): number[] {
  const bounds = [0];
  for (let index = 0; index < lines.length; index++) {
    const min = bounds[bounds.length - 1]! + 1;
    const max = size - (lines.length - index);
    const raw = Math.round((Math.max(0, Math.min(100, lines[index]!)) / 100) * size);
    bounds.push(Math.max(min, Math.min(max, raw)));
  }
  bounds.push(size);
  return bounds;
}

export default function GridPanel() {
  const image = useActiveImage();
  const [cols, setCols] = useState(3);
  const [rows, setRows] = useState(3);
  const [format, setFormat] = useState<GridFormat>("png");
  const [vLines, setVLines] = useState<number[]>(() => evenLines(3));
  const [hLines, setHLines] = useState<number[]>(() => evenLines(3));
  const [dragging, setDragging] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const resultRef = useRef<Result | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const dragLineRef = useRef<{ axis: "v" | "h"; index: number } | null>(null);
  const picker = useFilePicker(image.addFiles);
  const { t } = useI18n();

  usePanelStatus({
    busy,
    busyMessage: t("grid.busyMessage"),
    error,
    message: result ? t("grid.doneMessage", { count: result.tiles }) : null,
  });

  useEffect(() => {
    setVLines(evenLines(cols));
  }, [cols]);

  useEffect(() => {
    setHLines(evenLines(rows));
  }, [rows]);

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

  function setLinePosition(axis: "v" | "h", index: number, percent: number) {
    const update = (prev: number[]) => {
      const min = index === 0 ? 0 : prev[index - 1]! + MIN_LINE_GAP;
      const max = index === prev.length - 1 ? 100 : prev[index + 1]! - MIN_LINE_GAP;
      const clamped = Math.max(min, Math.min(max, percent));
      const next = [...prev];
      next[index] = Math.round(clamped * 100) / 100;
      return next;
    };
    if (axis === "v") setVLines(update);
    else setHLines(update);
  }

  function startLineDrag(
    axis: "v" | "h",
    index: number,
    event: ReactPointerEvent<HTMLDivElement>,
  ) {
    if (!image.active) return;
    event.preventDefault();
    event.stopPropagation();
    dragLineRef.current = { axis, index };
    setDragging(`${axis}-${index}`);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* bỏ qua */
    }
  }

  function moveLineDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragLineRef.current;
    if (!drag) return;
    const rect = gridRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    event.preventDefault();
    event.stopPropagation();
    const percent =
      drag.axis === "v"
        ? ((event.clientX - rect.left) / rect.width) * 100
        : ((event.clientY - rect.top) / rect.height) * 100;
    setLinePosition(drag.axis, drag.index, percent);
  }

  function endLineDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (!dragLineRef.current) return;
    dragLineRef.current = null;
    setDragging(null);
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      /* bỏ qua */
    }
    event.stopPropagation();
  }

  function nudgeLine(
    axis: "v" | "h",
    index: number,
    event: ReactKeyboardEvent<HTMLDivElement>,
  ) {
    const current = (axis === "v" ? vLines : hLines)[index] ?? 0;
    const step = event.shiftKey ? 5 : 1;
    let delta = 0;
    if (axis === "v") {
      if (event.key === "ArrowLeft") delta = -step;
      else if (event.key === "ArrowRight") delta = step;
    } else if (event.key === "ArrowUp") delta = -step;
    else if (event.key === "ArrowDown") delta = step;
    if (!delta) return;
    event.preventDefault();
    event.stopPropagation();
    setLinePosition(axis, index, current + delta);
  }

  async function split() {
    if (!image.active || busy) return;
    setBusy(true);
    setError(null);
    const fmt = GRID_FORMATS[format];
    try {
      const bitmap = await loadBitmap(image.active.file);
      try {
        if (bitmap.width < cols || bitmap.height < rows) {
          throw new Error(t("grid.smallError"));
        }
        const xBounds = toPixelBounds(vLines, bitmap.width);
        const yBounds = toPixelBounds(hLines, bitmap.height);
        const tileCols = xBounds.length - 1;
        const tileRows = yBounds.length - 1;
        const files: Record<string, Uint8Array> = {};
        for (let row = 0; row < tileRows; row++) {
          for (let col = 0; col < tileCols; col++) {
            const x0 = xBounds[col]!;
            const x1 = xBounds[col + 1]!;
            const y0 = yBounds[row]!;
            const y1 = yBounds[row + 1]!;
            const width = x1 - x0;
            const height = y1 - y0;
            const canvas = makeCanvas(width, height);
            const ctx = ctx2d(canvas);
            if (fmt.mime === "image/jpeg") {
              ctx.fillStyle = "#FFFFFF";
              ctx.fillRect(0, 0, width, height);
            }
            ctx.drawImage(bitmap, x0, y0, width, height, 0, 0, width, height);
            const blob = await toBlob(
              canvas,
              fmt.mime,
              fmt.mime === "image/png" ? undefined : QUALITY,
            );
            if (blob.type && blob.type !== fmt.mime) {
              throw new Error(t("grid.browserUnsupported", { label: fmt.label }));
            }
            files[`tile-r${row + 1}-c${col + 1}.${fmt.ext}`] = new Uint8Array(
              await blob.arrayBuffer(),
            );
          }
        }
        const zipped = await new Promise<Uint8Array>((resolve, reject) => {
          zip(files, { level: 0 }, (err, data) =>
            err ? reject(err) : resolve(data),
          );
        });
        const zipBlob = new Blob([zipped.slice().buffer as ArrayBuffer], {
          type: "application/zip",
        });
        const name = `grid-${cols}x${rows}.zip`;
        keepResult(zipBlob, name, tileCols * tileRows);
        downloadBlob(zipBlob, name);
      } finally {
        bitmap.close();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t("grid.splitError"));
    } finally {
      setBusy(false);
    }
  }

  const gridLines = image.active ? (
    <div
      ref={gridRef}
      className="grid-overlay"
      aria-label={t("grid.gridAria")}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      {vLines.map((x, index) => {
        const key = `v-${index}`;
        return (
          <div
            key={key}
            className={`grid-line grid-line-v${dragging === key ? " dragging" : ""}`}
            style={{ left: `${x}%` }}
            role="separator"
            aria-orientation="vertical"
            aria-label={t("grid.verticalLine", { index: index + 1 })}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(x)}
            tabIndex={0}
            data-grid-line="v"
            onPointerDown={(event) => startLineDrag("v", index, event)}
            onPointerMove={moveLineDrag}
            onPointerUp={endLineDrag}
            onPointerCancel={endLineDrag}
            onKeyDown={(event) => nudgeLine("v", index, event)}
          >
            <span className="grid-line-bar" aria-hidden="true" />
          </div>
        );
      })}
      {hLines.map((y, index) => {
        const key = `h-${index}`;
        return (
          <div
            key={key}
            className={`grid-line grid-line-h${dragging === key ? " dragging" : ""}`}
            style={{ top: `${y}%` }}
            role="separator"
            aria-orientation="horizontal"
            aria-label={t("grid.horizontalLine", { index: index + 1 })}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(y)}
            tabIndex={0}
            data-grid-line="h"
            onPointerDown={(event) => startLineDrag("h", index, event)}
            onPointerMove={moveLineDrag}
            onPointerUp={endLineDrag}
            onPointerCancel={endLineDrag}
            onKeyDown={(event) => nudgeLine("h", index, event)}
          >
            <span className="grid-line-bar" aria-hidden="true" />
          </div>
        );
      })}
    </div>
  ) : null;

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
          {gridLines}
        </EditorCanvas>
      }
      filmstrip={
        <Filmstrip
          items={toFilmItems(image.pending)}
          activeId={image.activeId}
          onSelect={image.setActiveId}
          onRemove={image.removePending}
          onAdd={picker.open}
          left={t("grid.photosCount", { count: image.pending.length })}
          footer={
            result ? (
              <div className="film-meta">
                <span className="delta good">
                  {t("grid.extracted", { count: result.tiles })}
                </span>
                <span>{formatBytes(result.blob.size)}</span>
                <a
                  className="btn btn-sm btn-primary"
                  href={result.url}
                  download={result.name}
                  title={t("grid.downloadZipAgain")}
                  style={{ marginLeft: "auto" }}
                >
                  <Download size={13} aria-hidden="true" />
                  {t("grid.downloadZip")}
                </a>
              </div>
            ) : null
          }
        />
      }
      inspector={
        <>
          <ToolGroupTabs />

          <div className="inspector-body">
            <p className="inspector-desc">{t("grid.description")}</p>
            <NumberField label={t("grid.columns")} value={cols} min={1} max={10} onChange={setCols} />
            <NumberField label={t("grid.rows")} value={rows} min={1} max={10} onChange={setRows} />
            <div className="field">
              <label htmlFor="grid-format">{t("grid.formatLabel")}</label>
              <select
                id="grid-format"
                className="select"
                value={format}
                onChange={(event) => setFormat(event.target.value as GridFormat)}
              >
                {(Object.keys(GRID_FORMATS) as GridFormat[]).map((key) => (
                  <option key={key} value={key}>
                    {GRID_FORMATS[key].label}
                  </option>
                ))}
              </select>
            </div>
            <div className="notice">
              {t("grid.notice", {
                count: cols * rows,
                format: GRID_FORMATS[format].label,
              })}
            </div>
          </div>

          <div className="inspector-actions">
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={split}
              disabled={busy || !image.active}
              title={t("grid.splitTitle")}
            >
              {busy
                ? t("grid.splitting")
                : t("grid.splitButton", { cols, rows })}
            </button>
            {picker.input}
          </div>
        </>
      }
    />
  );
}
