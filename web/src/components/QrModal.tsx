import { useEffect, useMemo, useState } from "react";
import { Download, QrCode, X } from "lucide-react";
import {
  DEFAULT_QR_CONFIG,
  renderQrToDataUrl,
  renderQrToSvg,
  type QrConfig,
  type QrEcc,
} from "../lib/qr";
import { useI18n } from "../i18n/I18nProvider";

interface Props {
  open: boolean;
  initial?: QrConfig | null;
  editing?: boolean;
  onClose: () => void;
  onInsert: (config: QrConfig, dataUrl: string) => void;
}

const ECC_OPTIONS: { value: QrEcc; label: string }[] = [
  { value: "L", label: "L (7%)" },
  { value: "M", label: "M (15%)" },
  { value: "Q", label: "Q (25%)" },
  { value: "H", label: "H (30%)" },
];

export default function QrModal({
  open,
  initial,
  editing = false,
  onClose,
  onInsert,
}: Props) {
  const { t } = useI18n();
  const [config, setConfig] = useState<QrConfig>(initial ?? DEFAULT_QR_CONFIG);

  useEffect(() => {
    if (open) {
      setConfig(initial ?? DEFAULT_QR_CONFIG);
    }
  }, [open, initial]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, onClose]);

  const previewUrl = useMemo(() => {
    if (!open || !config.text.trim()) return null;
    try {
      return renderQrToDataUrl({ ...config, renderSize: 512 });
    } catch {
      return null;
    }
  }, [open, config]);

  if (!open) return null;

  function downloadPng() {
    if (!previewUrl) return;
    const link = document.createElement("a");
    link.href = previewUrl;
    link.download = "qrcode.png";
    link.click();
  }

  function downloadSvg() {
    if (!config.text.trim()) return;
    const svg = renderQrToSvg(config);
    const blob = new Blob([svg], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "qrcode.svg";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div
      className="shortcut-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={editing ? t("editor.qrModal.editTitle") : t("editor.qrModal.createTitle")}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="shortcut-modal qr-modal">
        <div className="shortcut-head">
          <strong style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <QrCode size={15} aria-hidden="true" />
            {editing ? t("editor.qrModal.editTitle") : t("editor.qrModal.createTitle")}
          </strong>
          <button
            type="button"
            className="zoom-btn"
            onClick={onClose}
            aria-label={t("common.close")}
          >
            <X size={14} />
          </button>
        </div>

        <div className="qr-grid">
          <div className="qr-preview-wrap">
            {previewUrl ? (
              <img src={previewUrl} alt={t("editor.qrModal.previewAlt")} className="qr-preview-img" />
            ) : (
              <div className="qr-preview-empty">{t("editor.qrModal.previewEmpty")}</div>
            )}
          </div>

          <div className="qr-form">
            <div className="field">
              <label htmlFor="qr-text">{t("editor.qrModal.contentLabel")}</label>
              <textarea
                id="qr-text"
                className="input"
                rows={3}
                value={config.text}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, text: e.target.value }))
                }
                placeholder="https://example.com"
                autoFocus
              />
            </div>

            <div className="qr-row">
              <div className="field">
                <label htmlFor="qr-fg">{t("editor.qrModal.fgLabel")}</label>
                <input
                  id="qr-fg"
                  type="color"
                  value={config.fg}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, fg: e.target.value }))
                  }
                  className="qr-color"
                />
              </div>
              <div className="field">
                <label htmlFor="qr-bg">{t("editor.qrModal.bgLabel")}</label>
                <input
                  id="qr-bg"
                  type="color"
                  value={config.bg}
                  disabled={config.transparentBg}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, bg: e.target.value }))
                  }
                  className="qr-color"
                />
              </div>
              <div className="field" style={{ flex: 1 }}>
                <label htmlFor="qr-ecc">{t("editor.qrModal.eccLabel")}</label>
                <select
                  id="qr-ecc"
                  className="select"
                  value={config.ecc}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, ecc: e.target.value as QrEcc }))
                  }
                >
                  {ECC_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="field">
              <label>{t("editor.qrModal.marginLabel", { margin: config.margin })}</label>
              <input
                type="range"
                min={0}
                max={6}
                step={1}
                value={config.margin}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, margin: Number(e.target.value) }))
                }
              />
            </div>

            <div className="qr-checks">
              <label className="qr-check">
                <input
                  type="checkbox"
                  checked={config.transparentBg}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      transparentBg: e.target.checked,
                    }))
                  }
                />
                <span>{t("editor.qrModal.transparentBg")}</span>
              </label>
              <label className="qr-check">
                <input
                  type="checkbox"
                  checked={config.rounded}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, rounded: e.target.checked }))
                  }
                />
                <span>{t("editor.qrModal.rounded")}</span>
              </label>
            </div>
          </div>
        </div>

        <div className="qr-actions">
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={downloadPng}
            disabled={!previewUrl}
          >
            <Download size={13} aria-hidden="true" />
            {t("editor.qrModal.downloadPng")}
          </button>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={downloadSvg}
            disabled={!previewUrl}
          >
            <Download size={13} aria-hidden="true" />
            {t("editor.qrModal.downloadSvg")}
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            style={{ marginLeft: "auto" }}
            disabled={!previewUrl}
            onClick={() => {
              if (!previewUrl) return;
              onInsert(config, previewUrl);
              onClose();
            }}
          >
            {editing ? t("editor.qrModal.updateLayer") : t("editor.qrModal.insertIntoImage")}
          </button>
        </div>
      </div>
    </div>
  );
}
