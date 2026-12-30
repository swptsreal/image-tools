import { useEffect, useRef, useState } from "react";
import { Upload, Save, Trash2 } from "lucide-react";
import {
  BUILTIN_PRESETS,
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
import { useI18n } from "../i18n/I18nProvider";

/** Trình chỉnh đường cong Curves (5 điểm kéo được). */
export function CurveEditor({
  points,
  onChange,
}: {
  points: [number, number][];
  onChange: (points: [number, number][]) => void;
}) {
  const { t } = useI18n();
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
      aria-label={t("editor.inspectorExtras.curveAria")}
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

function AdjRange({
  label,
  ariaLabel,
  value,
  min,
  max,
  step = 1,
  format,
  onChange,
}: {
  label: string;
  ariaLabel: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  format?: (val: number) => string;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState(value);
  const draggingRef = useRef(false);

  useEffect(() => {
    if (!draggingRef.current) setDraft(value);
  }, [value]);

  const shown = format ? format(draft) : String(draft);
  return (
    <div className="field adj-field">
      <div className="adj-field-head">
        <label>{label}</label>
        <span className="adj-value">{shown}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        aria-label={ariaLabel}
        value={draft}
        onPointerDown={() => {
          draggingRef.current = true;
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
        }}
        onChange={(e) => {
          const next = Number(e.target.value);
          setDraft(next);
          onChange(next);
        }}
      />
    </div>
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
  const { t } = useI18n();
  const levels = params as LevelsParams;
  const hsl = params as HslParams;
  const lut = params as LutParams;
  return (
    <div className="adj-controls">
      {adjustment === "curves" && (
        <div className="field adj-curve-field">
          <label>{t("editor.inspectorExtras.curveLabel")}</label>
          <CurveEditor
            points={(params as CurvesParams).points ?? []}
            onChange={(points) => onPatch({ params: { points } })}
          />
        </div>
      )}

      {adjustment === "levels" && (
        <div className="adj-slider-list">
          <AdjRange
            label={t("editor.inspectorExtras.levelsInBlack")}
            ariaLabel={t("editor.inspectorExtras.levelsInBlackAria")}
            value={levels.inBlack ?? 0}
            min={0}
            max={250}
            onChange={(value) => onPatch({ params: { ...levels, inBlack: value } })}
          />
          <AdjRange
            label={t("editor.inspectorExtras.levelsInWhite")}
            ariaLabel={t("editor.inspectorExtras.levelsInWhiteAria")}
            value={levels.inWhite ?? 255}
            min={5}
            max={255}
            onChange={(value) => onPatch({ params: { ...levels, inWhite: value } })}
          />
          <AdjRange
            label={t("editor.inspectorExtras.levelsGamma")}
            ariaLabel={t("editor.inspectorExtras.levelsGammaAria")}
            value={levels.gamma ?? 1}
            min={0.2}
            max={3}
            step={0.05}
            format={(v) => v.toFixed(2)}
            onChange={(value) => onPatch({ params: { ...levels, gamma: value } })}
          />
          <AdjRange
            label={t("editor.inspectorExtras.levelsOutBlack")}
            ariaLabel={t("editor.inspectorExtras.levelsOutBlackAria")}
            value={levels.outBlack ?? 0}
            min={0}
            max={255}
            onChange={(value) => onPatch({ params: { ...levels, outBlack: value } })}
          />
          <AdjRange
            label={t("editor.inspectorExtras.levelsOutWhite")}
            ariaLabel={t("editor.inspectorExtras.levelsOutWhiteAria")}
            value={levels.outWhite ?? 255}
            min={0}
            max={255}
            onChange={(value) => onPatch({ params: { ...levels, outWhite: value } })}
          />
        </div>
      )}

      {adjustment === "hsl" && (
        <div className="adj-slider-list">
          <AdjRange
            label={t("editor.inspectorExtras.hslHue")}
            ariaLabel={t("editor.inspectorExtras.hslHue")}
            value={hsl.hue ?? 0}
            min={-180}
            max={180}
            format={(v) => `${v}°`}
            onChange={(value) => onPatch({ params: { ...hsl, hue: value } })}
          />
          <AdjRange
            label={t("editor.inspectorExtras.hslSaturation")}
            ariaLabel={t("editor.inspectorExtras.hslSaturation")}
            value={hsl.saturation ?? 0}
            min={-100}
            max={100}
            format={(v) => `${v}%`}
            onChange={(value) => onPatch({ params: { ...hsl, saturation: value } })}
          />
          <AdjRange
            label={t("editor.inspectorExtras.hslLightness")}
            ariaLabel={t("editor.inspectorExtras.hslLightness")}
            value={hsl.lightness ?? 0}
            min={-100}
            max={100}
            format={(v) => `${v}%`}
            onChange={(value) => onPatch({ params: { ...hsl, lightness: value } })}
          />
        </div>
      )}

      {adjustment === "lut" && (
        <div className="field adj-lut-field">
          <div className="adj-lut-name">
            {lut.size ? `${lut.name || "LUT"} · ${lut.size}³` : t("editor.inspectorExtras.lutEmpty")}
          </div>
          <button type="button" className="btn btn-sm" onClick={onImportLut}>
            <Upload size={13} aria-hidden="true" />{" "}
            {lut.size ? t("editor.inspectorExtras.lutChange") : t("editor.inspectorExtras.lutImport")}
          </button>
        </div>
      )}
    </div>
  );
}

/** Chọn preset màu (built-in + người dùng). */
export function PresetQuickRow({
  onApply,
  version = 0,
}: {
  onApply: (preset: AdjustmentPreset) => void;
  version?: number;
}) {
  const { t } = useI18n();
  const [localVersion, setLocalVersion] = useState(0);
  const [selectedId, setSelectedId] = useState("");
  const userPresets = loadUserPresets();
  void version;
  void localVersion;
  const selectedUser = userPresets.find((preset) => preset.id === selectedId) ?? null;

  function applyById(id: string) {
    setSelectedId(id);
    if (!id) return;
    const preset = [...BUILTIN_PRESETS, ...userPresets].find((item) => item.id === id);
    if (preset) onApply(preset);
  }

  return (
    <div className="field preset-select-field">
      <label htmlFor="adj-preset-select">{t("editor.inspectorExtras.presetLabel")}</label>
      <div className="measure-row">
        <select
          id="adj-preset-select"
          className="select"
          aria-label={t("editor.inspectorExtras.presetSelectAria")}
          value={selectedId}
          onChange={(e) => applyById(e.target.value)}
        >
          <option value="">{t("editor.inspectorExtras.presetPlaceholder")}</option>
          <optgroup label={t("editor.inspectorExtras.presetBuiltin")}>
            {BUILTIN_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.name}
              </option>
            ))}
          </optgroup>
          {userPresets.length > 0 && (
            <optgroup label={t("editor.inspectorExtras.presetUser")}>
              {userPresets.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.name}
                </option>
              ))}
            </optgroup>
          )}
        </select>
        {selectedUser && (
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            aria-label={t("editor.inspectorExtras.presetDeleteAria", { name: selectedUser.name })}
            title={t("editor.inspectorExtras.presetDeleteTitle")}
            onClick={() => {
              removeUserPreset(selectedUser.id);
              setLocalVersion((v) => v + 1);
              setSelectedId("");
            }}
          >
            <Trash2 size={13} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}

/** Lưu lớp điều chỉnh hiện tại thành preset màu mới. */
export function PresetSaveRow({
  onSave,
  currentName,
}: {
  onSave: (name: string) => void;
  currentName: string;
}) {
  const { t } = useI18n();
  const [name, setName] = useState(currentName);
  useEffect(() => {
    setName(currentName);
  }, [currentName]);

  return (
    <div className="field preset-save-field">
      <label htmlFor="adj-preset-name">{t("editor.inspectorExtras.savePresetLabel")}</label>
      <div className="measure-row">
        <input
          id="adj-preset-name"
          className="input"
          placeholder={t("editor.inspectorExtras.savePresetPlaceholder")}
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-label={t("editor.inspectorExtras.savePresetAria")}
        />
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => onSave(name.trim() || t("editor.inspectorExtras.savePresetFallback"))}
        >
          <Save size={13} aria-hidden="true" /> {t("editor.inspectorExtras.save")}
        </button>
      </div>
    </div>
  );
}
