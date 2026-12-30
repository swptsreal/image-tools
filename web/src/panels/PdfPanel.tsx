import { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";
import EditorShell from "../components/EditorShell";
import EditorCanvas from "../components/EditorCanvas";
import Filmstrip from "../components/Filmstrip";
import ToolGroupTabs from "../components/ToolGroupTabs";
import { formatBytes } from "../api";
import { usePanelStatus } from "../status-context";
import { ClientToolbar, toFilmItems, useActiveImage, useFilePicker } from "./common";
import { useI18n } from "../i18n/I18nProvider";

interface Result {
  url: string;
  blob: Blob;
  name: string;
  pages: number;
}

export default function PdfPanel() {
  const { t } = useI18n();
  const image = useActiveImage();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const resultRef = useRef<Result | null>(null);
  const picker = useFilePicker(image.addFiles);
  usePanelStatus({
    busy,
    busyMessage: t("panels.pdf.busyMessage"),
    error,
    message: result ? t("panels.pdf.doneStatus", { pages: result.pages }) : null,
  });

  useEffect(
    () => () => {
      if (resultRef.current) URL.revokeObjectURL(resultRef.current.url);
    },
    [],
  );

  async function build() {
    if (image.pending.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const { imagesToPdf } = await import("../lib/pdf");
      const pages = image.pending.length;
      const files = await image.pendingTargetFiles();
      const bytes = await imagesToPdf(files);
      const blob = new Blob([bytes.slice().buffer as ArrayBuffer], {
        type: "application/pdf",
      });
      if (resultRef.current) URL.revokeObjectURL(resultRef.current.url);
      const next = {
        url: URL.createObjectURL(blob),
        blob,
        name: `images-${Date.now()}.pdf`,
        pages,
      };
      resultRef.current = next;
      setResult(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("panels.pdf.buildError"));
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
          left={t("panels.pdf.filmstripLeft", { count: image.pending.length })}
          footer={
            result ? (
              <div className="film-meta">
                <span className="delta good">
                  {t("panels.pdf.doneBadge", { pages: result.pages })}
                </span>
                <span>{formatBytes(result.blob.size)}</span>
                <a
                  className="btn btn-sm btn-primary"
                  href={result.url}
                  download={result.name}
                  style={{ marginLeft: "auto" }}
                >
                  <Download size={13} aria-hidden="true" />
                  {t("panels.pdf.downloadPdf")}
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
            <p className="inspector-desc">{t("panels.pdf.desc")}</p>
            <div className="notice">{t("panels.pdf.privacyNotice")}</div>
          </div>

          <div className="inspector-actions">
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={build}
              disabled={busy || image.pending.length === 0}
            >
              {busy
                ? t("panels.pdf.creatingBtn")
                : t("panels.pdf.createBtn", { count: image.pending.length })}
            </button>
            {picker.input}
          </div>
        </>
      }
    />
  );
}
