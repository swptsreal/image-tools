import { useEffect, useRef, useState } from "react";
import { Eraser, Loader2, Sparkles, X } from "lucide-react";
import {
  runGeminiGenFill,
  runMiganSelectionRemove,
  type GenFillResult,
} from "../lib/gen-fill";
import type { SelectionMask } from "../lib/selection";
import { getConfig, isUnlocked } from "../agent/key-store";
import { chooseImageModel, imageCost } from "../agent/providers/gemini";
import { useAgent } from "../agent/agent-context";

interface Props {
  open: boolean;
  onClose: () => void;
  getComposite: () => HTMLCanvasElement | null;
  mask: SelectionMask | null;
  onCommit: (result: GenFillResult) => void;
}

const SUGGESTIONS = [
  "Xoá vật thể và lấp nền tự nhiên",
  "Thêm chậu cây nhỏ hợp ánh sáng",
  "Đổi sang bầu trời hoàng hôn nhẹ",
  "Đặt ly cà phê sứ trắng trên mặt bàn",
];

export default function GenFillModal({
  open,
  onClose,
  getComposite,
  mask,
  onCommit,
}: Props) {
  const { setOpen: setAgentOpen } = useAgent();
  const [prompt, setPrompt] = useState("");
  const [feather, setFeather] = useState(4);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [variants, setVariants] = useState<GenFillResult[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      return;
    }
    setError(null);
    setStatus(null);
    setVariants([]);
    setActiveIdx(0);
    return () => {
      abortRef.current?.abort();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy, onClose]);

  if (!open || !mask) return null;

  const config = isUnlocked() ? getConfig() : null;
  const estModel = config ? chooseImageModel(config, prompt || "edit") : null;
  const estCost =
    config && estModel
      ? imageCost(estModel, estModel.includes("3.1") ? config.imageSize : "1K")
      : null;

  async function generateAi() {
    if (!mask || !prompt.trim() || busy) return;
    const cfg = isUnlocked() ? getConfig() : null;
    if (!cfg) {
      setError("Chưa mở khoá Gemini API key. Mở Trợ lý AI để nhập/mở khoá key BYOK.");
      return;
    }
    const composite = getComposite();
    if (!composite) return;

    setBusy(true);
    setError(null);
    setStatus("Đang tạo vùng điền bằng Gemini BYOK…");
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const res = await runGeminiGenFill(
        cfg,
        composite,
        mask,
        prompt.trim(),
        feather,
        ctrl.signal,
      );
      setVariants((prev) => {
        const next = [...prev, res].slice(-3);
        setActiveIdx(next.length - 1);
        return next;
      });
      setStatus(null);
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") {
        setError(err instanceof Error ? err.message : "Không thể điền vùng chọn.");
      }
      setStatus(null);
    } finally {
      setBusy(false);
    }
  }

  async function removeFree() {
    if (!mask || busy) return;
    const composite = getComposite();
    if (!composite) return;
    setBusy(true);
    setError(null);
    try {
      const res = await runMiganSelectionRemove(composite, mask, feather, setStatus);
      setVariants((prev) => {
        const next = [...prev, res].slice(-3);
        setActiveIdx(next.length - 1);
        return next;
      });
      setStatus(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "MI-GAN gặp lỗi khi xoá vùng chọn.");
      setStatus(null);
    } finally {
      setBusy(false);
    }
  }

  const chosen = variants[activeIdx] ?? null;

  return (
    <div
      className="shortcut-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Generative Fill theo vùng chọn"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="shortcut-modal genfill-modal">
        <div className="shortcut-head">
          <strong style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <Sparkles size={15} aria-hidden="true" />
            Generative Fill theo vùng chọn
          </strong>
          <button
            type="button"
            className="zoom-btn"
            onClick={() => {
              abortRef.current?.abort();
              onClose();
            }}
            aria-label="Đóng"
          >
            <X size={14} />
          </button>
        </div>

        <div className="genfill-body">
          <div className="hint">
            Vùng chọn: <b>{mask.w}×{mask.h} px</b> · Chỉ pixel trong vùng chọn thay đổi;
            kết quả tạo thành layer riêng (không phá ảnh gốc).
          </div>

          <div className="field">
            <label htmlFor="genfill-prompt">Mô tả nội dung muốn điền vào vùng chọn</label>
            <textarea
              id="genfill-prompt"
              className="input"
              rows={2}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Ví dụ: xoá người ở hậu cảnh, thêm bó hoa cúc trắng..."
              disabled={busy}
              autoFocus
            />
            <div className="genfill-chips">
              {SUGGESTIONS.map((item) => (
                <button
                  key={item}
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => setPrompt(item)}
                  disabled={busy}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label htmlFor="genfill-feather">Làm mềm viền ghép (Feather) — {feather}px</label>
            <input
              id="genfill-feather"
              type="range"
              min={0}
              max={24}
              step={1}
              value={feather}
              onChange={(e) => setFeather(Number(e.target.value))}
              disabled={busy}
            />
          </div>

          {!config && (
            <div className="agent-notice">
              Chưa có / chưa mở khoá Gemini API key BYOK — bạn vẫn dùng được{" "}
              <b>Xoá vật thể 0đ (MI-GAN)</b>, hoặc{" "}
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                style={{ display: "inline-flex", padding: "1px 6px", marginLeft: 4 }}
                onClick={() => {
                  onClose();
                  setAgentOpen(true);
                }}
              >
                Mở cài đặt AI
              </button>
              .
            </div>
          )}

          {status && (
            <div className="agent-notice" style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Loader2 size={13} className="status-spin" aria-hidden="true" />
              <span>{status}</span>
            </div>
          )}

          {error && <div className="agent-notice error">{error}</div>}

          {variants.length > 0 && (
            <div className="genfill-variants">
              <div className="genfill-variant-tabs" role="tablist" aria-label="Biến thể">
                {variants.map((v, i) => (
                  <button
                    key={`${v.label}-${i}`}
                    type="button"
                    role="tab"
                    aria-selected={i === activeIdx}
                    className={`btn btn-sm${i === activeIdx ? " btn-primary" : " btn-ghost"}`}
                    onClick={() => setActiveIdx(i)}
                  >
                    Biến thể {i + 1} {v.cost ? `(${v.cost})` : ""}
                  </button>
                ))}
              </div>
              {chosen && (
                <div className="genfill-preview-wrap">
                  <img
                    src={chosen.dataUrl}
                    alt="Xem trước vùng điền"
                    className="genfill-preview-img"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        <div className="qr-actions">
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={() => void removeFree()}
            disabled={busy}
            title="Xoá vật thể trong vùng chọn tại trình duyệt, không tốn phí"
          >
            <Eraser size={13} aria-hidden="true" />
            Xoá vật thể 0đ (MI-GAN)
          </button>

          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void generateAi()}
            disabled={busy || !prompt.trim() || !config}
            title={estCost ? `Ước tính ${estCost} trên key Gemini BYOK` : "Cần Gemini API key"}
          >
            <Sparkles size={13} aria-hidden="true" />
            {variants.length > 0 ? "Tạo biến thể mới" : "Điền bằng AI"}
            {estCost ? ` (${estCost})` : ""}
          </button>

          {chosen && (
            <button
              type="button"
              className="btn btn-sm btn-primary"
              style={{ marginLeft: "auto" }}
              onClick={() => {
                onCommit(chosen);
                onClose();
              }}
            >
              Chèn thành layer
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
