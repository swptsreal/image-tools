import { useEffect, useState } from "react";
import EditorShell from "../components/EditorShell";
import EditorCanvas from "../components/EditorCanvas";
import Filmstrip from "../components/Filmstrip";
import ToolGroupTabs from "../components/ToolGroupTabs";
import { ctx2d, downloadBlob, drawContain, loadBitmap, makeCanvas, toBlob } from "../lib/canvas";
import { usePanelStatus } from "../status-context";
import { ClientToolbar, NumberField, toFilmItems, useActiveImage, useFilePicker } from "./common";
import { useI18n } from "../i18n/I18nProvider";

export default function CollagePanel() {
  const { t } = useI18n();
  const image = useActiveImage();
  const [cols, setCols] = useState(2);
  const [gap, setGap] = useState(12);
  const [width, setWidth] = useState(1200);
  const [background, setBackground] = useState("#FFFFFF");
  const [format, setFormat] = useState<"png" | "jpeg">("jpeg");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const picker = useFilePicker(image.addFiles);
  usePanelStatus({
    busy,
    busyMessage: t("panels.collage.busyMessage"),
    error,
    message: result
      ? t("panels.collage.doneStatus", { count: image.pending.length })
      : null,
  });

  useEffect(() => {
    setResult((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }, [image.pending.length, cols, gap, width, background, format]);

  async function build() {
    if (image.pending.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const files = await image.pendingTargetFiles();
      const bitmaps = await Promise.all(files.map((file) => loadBitmap(file)));
      const rows = Math.ceil(bitmaps.length / cols);
      const cell = Math.floor((width - gap * (cols - 1)) / cols);
      const height = rows * cell + gap * (rows - 1);

      const canvas = makeCanvas(width, height);
      const ctx = ctx2d(canvas);
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, width, height);
      ctx.imageSmoothingQuality = "high";

      bitmaps.forEach((bitmap, index) => {
        const col = index % cols;
        const row = Math.floor(index / cols);
        drawContain(ctx, bitmap, col * (cell + gap), row * (cell + gap), cell, cell);
        bitmap.close();
      });

      const blob = await toBlob(canvas, format === "png" ? "image/png" : "image/jpeg", 0.92);
      setResult((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(blob);
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : t("panels.collage.buildError"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <EditorShell
      toolbar={<ClientToolbar />}
      canvas={
        <EditorCanvas
          src={result ?? image.active?.url ?? null}
          alt={t("panels.collage.resultAlt")}
          onDropFiles={image.addFiles}
          onPick={picker.open}
          processing={busy}
        />
      }
      filmstrip={
        <Filmstrip
          items={toFilmItems(image.pending)}
          activeId={image.activeId}
          onSelect={image.setActiveId}
          onRemove={image.removePending}
          onAdd={picker.open}
          left={t("panels.collage.filmstripLeft", { count: image.pending.length })}
          footer={
            result ? (
              <div className="film-meta">
                <span>{t("panels.collage.createdLabel")}</span>
                <a
                  className="btn btn-sm btn-primary"
                  href={result}
                  download={`collage.${format === "png" ? "png" : "jpg"}`}
                  style={{ marginLeft: "auto" }}
                >
                  {t("panels.common.download")}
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
            <p className="inspector-desc">{t("panels.collage.desc")}</p>
            <NumberField label={t("panels.collage.colsLabel")} value={cols} min={1} max={6} onChange={setCols} />
            <NumberField label={t("panels.collage.widthLabel")} value={width} min={400} max={3000} step={100} onChange={setWidth} />
            <NumberField label={t("panels.collage.gapLabel")} value={gap} min={0} max={80} onChange={setGap} />

            <div className="field">
              <label>{t("panels.common.backgroundColor")}</label>
              <input
                type="color"
                value={background}
                onChange={(e) => setBackground(e.target.value.toUpperCase())}
                style={{
                  width: 46,
                  height: 34,
                  padding: 2,
                  background: "var(--surface-2)",
                  border: "1px solid var(--border)",
                  borderRadius: 7,
                }}
              />
            </div>

            <div className="field">
              <label>{t("panels.common.format")}</label>
              <select
                className="select"
                value={format}
                onChange={(e) => setFormat(e.target.value as "png" | "jpeg")}
              >
                <option value="jpeg">JPEG</option>
                <option value="png">PNG</option>
              </select>
            </div>
          </div>

          <div className="inspector-actions">
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={build}
              disabled={busy || image.pending.length === 0}
            >
              {busy
                ? t("panels.collage.buildingBtn")
                : t("panels.collage.buildBtn", { count: image.pending.length })}
            </button>
            {picker.input}
          </div>
        </>
      }
    />
  );
}
