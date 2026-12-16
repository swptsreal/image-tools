import { useEffect, useRef, useState } from "react";
import { Upload, Save, Trash2 } from "lucide-react";
import {
  ADJUSTMENT_LABELS,
  BUILTIN_PRESETS,
  defaultAdjustmentParams,
  loadUserPresets,
  removeUserPreset,
  type AdjustmentKind,
  type AdjustmentParams,
  type AdjustmentPreset,
  type CurvesParams,
  type HslParams,
  type LevelsParams,
  type LutParams,
} from "../lib/adjustments";

/** Trình chỉnh đường cong Curves (5 điểm kéo được). */
export function CurveEditor({
  points,
  onChange,
}: {
  points: [number, number][];
  onChange: (points: [number, number][]) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const dragIndex = useRef<number | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#0d1016";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(255,255,255,0.08)";
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const p = (i / 4) * w;
      const q = (i / 4) * h;
      ctx.beginPath();
      ctx.moveTo(p + 0.5, 0);
      ctx.lineTo(p + 0.5, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, q + 0.5);
      ctx.lineTo(w, q + 0.5);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(w, 0);
    ctx.stroke();
    const sorted = [...points].sort((a, b) => a[0] - b[0]);
    ctx.strokeStyle = "#5b8cff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    sorted.forEach(([x, y], index) => {
      const sx = (x / 255) * (w - 12) + 6;
      const sy = h - ((y / 255) * (h - 12) + 6);
      if (index === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.stroke();
    for (const [x, y] of sorted) {
      const sx = (x / 255) * (w - 12) + 6;
      const sy = h - ((y / 255) * (h - 12) + 6);
      ctx.beginPath();
      ctx.arc(sx, sy, 5, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.strokeStyle = "#5b8cff";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }, [points]);

  const locate = (clientX: number, clientY: number) => {
    const canvas = ref.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * 255;
    const y = (1 - (clientY - rect.top) / rect.height) * 255;
    return {
      x: Math.max(0, Math.min(255, x)),
      y: Math.max(0, Math.min(255, y)),
    };
  };

  return (
    <canvas
      ref={ref}
      width={240}
      height={150}
      className="curve-editor"
      aria-label="Biểu đồ đường cong Curves"
      onPointerDown={(e) => {
        e.stopPropagation();
        const canvas = e.currentTarget;
        const rect = canvas.getBoundingClientRect();
        const px = ((e.clientX - rect.left) / rect.width) * 255;
        const py = (1 - (e.clientY - rect.top) / rect.height) * 255;
        let nearest = 0;
        let best = Infinity;
        points.forEach(([x, y], index) => {
          const d = Math.hypot(x - px, y - py);
          if (d < best) {
            best = d;
            nearest = index;
          }
        });
        if (best > 28) return;
        dragIndex.current = nearest;
        canvas.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const index = dragIndex.current;
        if (index === null) return;
        const pos = locate(e.clientX, e.clientY);
        if (!pos) return;
        const next = points.map((pt, i) => [...pt] as [number, number]);
        const isFirst = index === 0;
        const isLast = index === next.length - 1;
        next[index] = [isFirst ? 0 : isLast ? 255 : pos.x, pos.y];
        if (!isFirst && !isLast) {
          const min = next[index - 1]![0] + 1;
          const max = next[index + 1]![0] - 1;
          next[index]![0] = Math.max(min, Math.min(max, next[index]![0]));
        }
        onChange(next);
      }}
      onPointerUp={() => {
        dragIndex.current = null;
      }}
      onPointerCancel={() => {
        dragIndex.current = null;
      }}
    />
  );
}

export interface AdjustmentInspectorProps {
  adjustment: AdjustmentKind;
  params: AdjustmentParams;
  onPatch: (patch: { adjustment?: AdjustmentKind; params?: AdjustmentParams; name?: string }) => void;
  onImportLut: () => void;
}

/** Panel điều khiển adjustment layer đang chọn. */
export function AdjustmentInspector({
  adjustment,
  params,
  onPatch,
  onImportLut,
}: AdjustmentInspectorProps) {
  return (
    <>
      <div className="field">
        <label>Loại điều chỉnh</label>
        <select
          className="select"
          value={adjustment}
          aria-label="Loại adjustment"
          onChange={(e) => {
            const kind = e.target.value as AdjustmentKind;
            onPatch({ adjustment: kind, params: defaultAdjustmentParams(kind) });
          }}
        >
          {(Object.keys(ADJUSTMENT_LABELS) as AdjustmentKind[]).map((kind) => (
            <option key={kind} value={kind}>
              {ADJUSTMENT_LABELS[kind]}
            </option>
          ))}
        </select>
      </div>

      {adjustment === "curves" && (
        <div className="field">
          <label>Đường cong (kéo các điểm)</label>
          <CurveEditor
            points={(params as CurvesParams).points ?? []}
            onChange={(points) => onPatch({ params: { points } })}
          />
        </div>
      )}

      {adjustment === "levels" && (
        <>
          <div className="field">
            <label>
              Điểm đen vào — {(params as LevelsParams).inBlack ?? 0}
            </label>
            <input
              type="range"
              min={0}
              max={250}
              aria-label="Levels điểm đen vào"
              value={(params as LevelsParams).inBlack ?? 0}
              onChange={(e) =>
                onPatch({
                  params: {
                    ...(params as LevelsParams),
                    inBlack: Number(e.target.value),
                  },
                })
              }
            />
          </div>
          <div className="field">
            <label>
              Điểm trắng vào — {(params as LevelsParams).inWhite ?? 255}
            </label>
            <input
              type="range"
              min={5}
              max={255}
              aria-label="Levels điểm trắng vào"
              value={(params as LevelsParams).inWhite ?? 255}
              onChange={(e) =>
                onPatch({
                  params: {
                    ...(params as LevelsParams),
                    inWhite: Number(e.target.value),
                  },
                })
              }
            />
          </div>
          <div className="field">
            <label>Gamma — {((params as LevelsParams).gamma ?? 1).toFixed(2)}</label>
            <input
              type="range"
              min={0.2}
              max={3}
              step={0.05}
              aria-label="Levels gamma"
              value={(params as LevelsParams).gamma ?? 1}
              onChange={(e) =>
                onPatch({
                  params: {
                    ...(params as LevelsParams),
                    gamma: Number(e.target.value),
                  },
                })
              }
            />
          </div>
          <div className="field">
            <label>
              Điểm đen ra — {(params as LevelsParams).outBlack ?? 0}
            </label>
            <input
              type="range"
              min={0}
              max={255}
              aria-label="Levels điểm đen ra"
              value={(params as LevelsParams).outBlack ?? 0}
              onChange={(e) =>
                onPatch({
                  params: {
                    ...(params as LevelsParams),
                    outBlack: Number(e.target.value),
                  },
                })
              }
            />
          </div>
          <div className="field">
            <label>
              Điểm trắng ra — {(params as LevelsParams).outWhite ?? 255}
            </label>
            <input
              type="range"
              min={0}
              max={255}
              aria-label="Levels điểm trắng ra"
              value={(params as LevelsParams).outWhite ?? 255}
              onChange={(e) =>
                onPatch({
                  params: {
                    ...(params as LevelsParams),
                    outWhite: Number(e.target.value),
                  },
                })
              }
            />
          </div>
        </>
      )}

      {adjustment === "hsl" && (
        <>
          <div className="field">
            <label>Hue — {(params as HslParams).hue ?? 0}°</label>
            <input
              type="range"
              min={-180}
              max={180}
              aria-label="Hue"
              value={(params as HslParams).hue ?? 0}
              onChange={(e) =>
                onPatch({
                  params: { ...(params as HslParams), hue: Number(e.target.value) },
                })
              }
            />
          </div>
          <div className="field">
            <label>Độ bão hoà — {(params as HslParams).saturation ?? 0}%</label>
            <input
              type="range"
              min={-100}
              max={100}
              aria-label="Độ bão hoà"
              value={(params as HslParams).saturation ?? 0}
              onChange={(e) =>
                onPatch({
                  params: {
                    ...(params as HslParams),
                    saturation: Number(e.target.value),
                  },
                })
              }
            />
          </div>
          <div className="field">
            <label>Độ sáng — {(params as HslParams).lightness ?? 0}%</label>
            <input
              type="range"
              min={-100}
              max={100}
              aria-label="Độ sáng"
              value={(params as HslParams).lightness ?? 0}
              onChange={(e) =>
                onPatch({
                  params: {
                    ...(params as HslParams),
                    lightness: Number(e.target.value),
                  },
                })
              }
            />
          </div>
        </>
      )}

      {adjustment === "lut" && (
        <div className="field">
          <label>LUT 3D</label>
          <div className="hint">
            {(params as LutParams).size
              ? `${(params as LutParams).name || "LUT"} · ${(params as LutParams).size}³`
              : "Chưa nhập file .cube"}
          </div>
          <button type="button" className="btn btn-sm" onClick={onImportLut}>
            <Upload size={13} aria-hidden="true" />{" "}
            {(params as LutParams).size ? "Đổi file .cube" : "Nhập file .cube"}
          </button>
        </div>
      )}
    </>
  );
}

/** Hàng nút preset nhanh + lưu preset (dùng ở panel điều chỉnh). */
export function PresetQuickRow({
  onApply,
  onSave,
  currentName,
}: {
  onApply: (preset: AdjustmentPreset) => void;
  onSave: (name: string) => void;
  currentName: string;
}) {
  const [name, setName] = useState(currentName);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    setName(currentName);
  }, [currentName]);
  const userPresets = loadUserPresets();
  void version;
  return (
    <div className="field">
      <label>Preset nhanh</label>
      <div className="preset-row">
        {BUILTIN_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={() => onApply(preset)}
          >
            {preset.name}
          </button>
        ))}
      </div>
      <div className="measure-row">
        <input
          className="input"
          placeholder="Tên preset…"
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-label="Tên preset màu"
        />
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => {
            onSave(name.trim() || "Preset của tôi");
            setVersion((v) => v + 1);
          }}
        >
          <Save size={13} aria-hidden="true" /> Lưu
        </button>
      </div>
      {userPresets.length > 0 && (
        <div className="preset-row">
          {userPresets.map((preset) => (
            <span key={preset.id} className="preset-chip">
              <button type="button" onClick={() => onApply(preset)}>
                {preset.name}
              </button>
              <button
                type="button"
                aria-label={`Xoá preset ${preset.name}`}
                onClick={() => {
                  removeUserPreset(preset.id);
                  setVersion((v) => v + 1);
                }}
              >
                <Trash2 size={11} aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
