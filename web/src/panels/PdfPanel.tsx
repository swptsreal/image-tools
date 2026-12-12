import { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";
import EditorShell from "../components/EditorShell";
import EditorCanvas from "../components/EditorCanvas";
import Filmstrip from "../components/Filmstrip";
import { formatBytes } from "../api";
import { usePanelStatus } from "../status-context";
import { ClientToolbar, toFilmItems, useActiveImage, useFilePicker } from "./common";

interface Result {
  url: string;
  blob: Blob;
  name: string;
  pages: number;
}

export default function PdfPanel() {
  const image = useActiveImage();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const resultRef = useRef<Result | null>(null);
  const picker = useFilePicker(image.addFiles);
  usePanelStatus({
    busy,
    busyMessage: "Đang tạo PDF…",
    error,
    message: result ? `Đã tạo PDF ${result.pages} trang.` : null,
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
      setError(err instanceof Error ? err.message : "Không tạo được PDF.");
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
          left={`${image.pending.length} ảnh · mỗi ảnh một trang`}
          footer={
            result ? (
              <div className="film-meta">
                <span className="delta good">Đã tạo PDF · {result.pages} trang</span>
                <span>{formatBytes(result.blob.size)}</span>
                <a
                  className="btn btn-sm btn-primary"
                  href={result.url}
                  download={result.name}
                  style={{ marginLeft: "auto" }}
                >
                  <Download size={13} aria-hidden="true" />
                  Tải PDF
                </a>
              </div>
            ) : null
          }
        />
      }
      inspector={
        <>
          <div className="inspector-head">
            <div className="inspector-title">Ghép ảnh thành PDF</div>
            <div className="inspector-sub">
              Mỗi ảnh là một trang A4, theo đúng thứ tự trong filmstrip.
            </div>
          </div>

          <div className="inspector-body">
            <div className="notice">
              Chạy hoàn toàn trong trình duyệt — không gửi ảnh lên máy chủ, không tốn lượt.
              PDF chỉ được tải khi bạn bấm nút.
            </div>
          </div>

          <div className="inspector-actions">
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={build}
              disabled={busy || image.pending.length === 0}
            >
              {busy ? "Đang tạo…" : `Tạo PDF (${image.pending.length} ảnh)`}
            </button>
            {picker.input}
          </div>
        </>
      }
    />
  );
}
