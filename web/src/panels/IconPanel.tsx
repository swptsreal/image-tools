import { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";
import EditorShell from "../components/EditorShell";
import EditorCanvas from "../components/EditorCanvas";
import Filmstrip from "../components/Filmstrip";
import ToolGroupTabs from "../components/ToolGroupTabs";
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
import { useI18n } from "../i18n/I18nProvider";

const ICO_SIZES = [16, 32, 48, 64, 128, 256];

interface Result {
  url: string;
  blob: Blob;
  name: string;
}

export default function IconPanel() {
  const { t } = useI18n();
  const image = useActiveImage();
  const [sizes, setSizes] = useState<number[]>([16, 32, 48, 256]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const resultRef = useRef<Result | null>(null);
  const picker = useFilePicker(image.addFiles);
  usePanelStatus({
    busy,
    busyMessage: t("panels.icon.busyMessage"),
    error,
    message: result ? t("panels.icon.doneStatus", { name: result.name }) : null,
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
      setError(err instanceof Error ? err.message : t("panels.icon.icoError"));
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
      setError(err instanceof Error ? err.message : t("panels.icon.bmpError"));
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
          left={t("panels.common.imagesCount", { count: image.pending.length })}
          footer={
            result ? (
              <div className="film-meta">
                <span className="delta good">
                  {t("panels.icon.doneBadge", { name: result.name })}
                </span>
                <span>{formatBytes(result.blob.size)}</span>
                <a
                  className="btn btn-sm btn-primary"
                  href={result.url}
                  download={result.name}
                  style={{ marginLeft: "auto" }}
                >
                  <Download size={13} aria-hidden="true" />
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
            <p className="inspector-desc">{t("panels.icon.desc")}</p>
            <div className="field">
              <label>{t("panels.icon.icoSizesLabel")}</label>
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

            <div className="notice">{t("panels.icon.tipNotice")}</div>
          </div>

          <div className="inspector-actions">
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={exportIco}
              disabled={busy || !image.active || sizes.length === 0}
            >
              {busy ? t("panels.icon.creatingBtn") : t("panels.icon.createIcoBtn")}
            </button>
            <button
              type="button"
              className="btn btn-block"
              onClick={exportBmp}
              disabled={busy || !image.active}
            >
              {t("panels.icon.createBmpBtn")}
            </button>
            {picker.input}
          </div>
        </>
      }
    />
  );
}
