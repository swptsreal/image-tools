import { useEffect, useRef, useState } from "react";
import type { HistogramData } from "../lib/color-analysis";
import { useI18n } from "../i18n/I18nProvider";

interface Props {
  data: HistogramData | null;
}

export default function Histogram({ data }: Props) {
  const { t } = useI18n();
  const [mode, setMode] = useState<"rgb" | "luma">("rgb");
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Đường chia 25 / 50 / 75%
    ctx.strokeStyle = "rgba(255,255,255,0.08)";
    ctx.lineWidth = 1;
    for (const frac of [0.25, 0.5, 0.75]) {
      const x = Math.round(w * frac) + 0.5;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }

    if (!data || data.total === 0) return;

    const drawChannel = (bins: Uint32Array, peak: number, fill: string, stroke: string) => {
      const cap = Math.max(1, peak);
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let i = 0; i < 256; i++) {
        const x = (i / 255) * w;
        const norm = Math.sqrt(Math.min(1, bins[i]! / cap));
        const y = h - norm * (h - 4);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();

      ctx.beginPath();
      for (let i = 0; i < 256; i++) {
        const x = (i / 255) * w;
        const norm = Math.sqrt(Math.min(1, bins[i]! / cap));
        const y = h - norm * (h - 4);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1;
      ctx.stroke();
    };

    if (mode === "rgb") {
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      drawChannel(data.r, data.maxRgb, "rgba(239, 68, 68, 0.35)", "rgba(248, 113, 113, 0.9)");
      drawChannel(data.g, data.maxRgb, "rgba(34, 197, 94, 0.35)", "rgba(74, 222, 128, 0.9)");
      drawChannel(data.b, data.maxRgb, "rgba(59, 130, 246, 0.35)", "rgba(96, 165, 250, 0.9)");
      ctx.restore();
    } else {
      drawChannel(data.luma, data.maxLuma, "rgba(226, 232, 240, 0.28)", "rgba(248, 250, 252, 0.92)");
    }
  }, [data, mode]);

  return (
    <div
      className="histogram-box"
      data-mean={data ? Math.round(data.meanLuma) : 0}
      data-mode={mode}
    >
      <div className="histogram-head">
        <span>{t("editor.histogram.title")}</span>
        <div className="histogram-tabs" role="tablist" aria-label={t("editor.histogram.modeAria")}>
          <button
            type="button"
            className={`histogram-tab${mode === "rgb" ? " active" : ""}`}
            onClick={() => setMode("rgb")}
          >
            {t("editor.histogram.rgb")}
          </button>
          <button
            type="button"
            className={`histogram-tab${mode === "luma" ? " active" : ""}`}
            onClick={() => setMode("luma")}
          >
            {t("editor.histogram.luma")}
          </button>
        </div>
      </div>
      <canvas
        ref={canvasRef}
        width={240}
        height={68}
        className="histogram-canvas"
        aria-label={t("editor.histogram.canvasAria")}
      />
    </div>
  );
}
