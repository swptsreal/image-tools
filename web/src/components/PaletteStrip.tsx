import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import {
  loadRecentColors,
  subscribeRecentColors,
  type PaletteSwatch,
} from "../lib/color-analysis";
import { useI18n } from "../i18n/I18nProvider";

interface Props {
  swatches: PaletteSwatch[];
  /** Nếu truyền vào (ví dụ trong Edit), click màu sẽ áp vào layer/bút đang chọn và copy HEX. */
  onPickColor?: (hex: string) => void;
  showRecent?: boolean;
  label?: string;
}

export default function PaletteStrip({
  swatches,
  onPickColor,
  showRecent = false,
  label,
}: Props) {
  const { t } = useI18n();
  const resolvedLabel = label ?? t("editor.paletteStrip.defaultLabel");
  const [copied, setCopied] = useState<string | null>(null);
  const [recent, setRecent] = useState<string[]>(() => loadRecentColors());

  useEffect(() => {
    if (!showRecent) return;
    return subscribeRecentColors(setRecent);
  }, [showRecent]);

  function select(hex: string) {
    onPickColor?.(hex);
    try {
      void navigator.clipboard?.writeText(hex)?.catch(() => undefined);
    } catch {
      /* bỏ qua nếu không có quyền clipboard */
    }
    setCopied(hex);
    window.setTimeout(() => {
      setCopied((prev) => (prev === hex ? null : prev));
    }, 1200);
  }

  if (swatches.length === 0 && (!showRecent || recent.length === 0)) return null;

  return (
    <div className="palette-box">
      {swatches.length > 0 && (
        <>
          <div className="palette-head">
            <span>{resolvedLabel}</span>
            {copied && <span className="palette-copied">{copied}</span>}
          </div>
          <div className="palette-swatches" role="list" aria-label={resolvedLabel}>
            {swatches.map((swatch) => (
              <button
                key={swatch.hex}
                type="button"
                className="palette-swatch"
                style={{ background: swatch.hex }}
                title={
                  onPickColor
                    ? t("editor.paletteStrip.swatchPickTitle", {
                        hex: swatch.hex,
                        percent: swatch.percent,
                      })
                    : t("editor.paletteStrip.swatchCopyTitle", {
                        hex: swatch.hex,
                        percent: swatch.percent,
                      })
                }
                aria-label={t("editor.paletteStrip.swatchAria", { hex: swatch.hex })}
                data-hex={swatch.hex}
                onClick={() => select(swatch.hex)}
              >
                {copied === swatch.hex && <Check size={11} className="palette-check" />}
              </button>
            ))}
          </div>
        </>
      )}

      {showRecent && recent.length > 0 && (
        <div className="palette-recent">
          <div className="palette-head">
            <span>{t("editor.paletteStrip.recentLabel")}</span>
          </div>
          <div className="palette-swatches" role="list" aria-label={t("editor.paletteStrip.recentAria")}>
            {recent.map((hex) => (
              <button
                key={hex}
                type="button"
                className="palette-swatch"
                style={{ background: hex }}
                title={t("editor.paletteStrip.recentTitle", { hex })}
                aria-label={t("editor.paletteStrip.recentSwatchAria", { hex })}
                data-hex={hex}
                onClick={() => select(hex)}
              >
                {copied === hex && <Check size={11} className="palette-check" />}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
