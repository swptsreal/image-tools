import { useState } from "react";
import { Check, KeyRound, Loader2, Lock, Trash2, Unlock } from "lucide-react";
import {
  clearConfig,
  lockConfig,
  saveConfig,
  unlockConfig,
  updateConfig,
} from "./key-store";
import { listModels } from "./providers/gemini";
import {
  DEFAULT_GEMINI_CONFIG,
  PLANNER_MODELS,
  type AgentQuality,
  type GeminiConfig,
  type GeminiImageSize,
} from "./types";

interface Props {
  config: GeminiConfig | null;
  stored: boolean;
  unlocked: boolean;
  onSaved: (config: GeminiConfig) => void;
  onLocked: () => void;
  onCleared: () => void;
  onClose?: () => void;
}

const QUALITY_LABELS: Record<AgentQuality, string> = {
  fast: "Nhanh & rẻ — 2.5 (1K)",
  balanced: "Cân bằng — 2.5, tự lên 3.1 khi có chữ",
  high: "Chất lượng cao — 3.1 (1K/2K/4K)",
};

export default function AgentSettings({
  config,
  stored,
  unlocked,
  onSaved,
  onLocked,
  onCleared,
  onClose,
}: Props) {
  const [apiKey, setApiKey] = useState(config?.apiKey ?? "");
  const [passphrase, setPassphrase] = useState("");
  const [plannerModel, setPlannerModel] = useState(
    config?.plannerModel ?? DEFAULT_GEMINI_CONFIG.plannerModel,
  );
  const [quality, setQuality] = useState<AgentQuality>(config?.quality ?? "balanced");
  const [imageSize, setImageSize] = useState<GeminiImageSize>(config?.imageSize ?? "1K");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [probe, setProbe] = useState<string | null>(null);

  const locked = stored && !unlocked;

  function currentConfig(): GeminiConfig {
    return {
      apiKey: (apiKey.trim() || (unlocked ? config?.apiKey ?? "" : "")).trim(),
      plannerModel: plannerModel.trim() || DEFAULT_GEMINI_CONFIG.plannerModel,
      quality,
      imageSize,
    };
  }

  async function unlock() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const next = await unlockConfig(passphrase);
      setPassphrase("");
      onSaved(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không mở khoá được.");
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const next = currentConfig();
      if (unlocked) {
        await updateConfig(next);
        onSaved(next);
      } else {
        await saveConfig(next, passphrase);
        setPassphrase("");
        onSaved(next);
      }
      setProbe("Đã lưu key trên máy.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không lưu được key.");
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setProbe(null);
    try {
      const models = await listModels(currentConfig());
      const hasImage = models.includes("gemini-2.5-flash-image");
      setProbe(
        `${models.length} model khả dụng${hasImage ? " · có model ảnh" : " · KHÔNG thấy model ảnh"}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không kiểm tra được kết nối.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (busy) return;
    setBusy(true);
    try {
      await clearConfig();
      onCleared();
      setProbe("Đã xoá key khỏi máy.");
    } finally {
      setBusy(false);
    }
  }

  function lock() {
    lockConfig();
    onLocked();
  }

  return (
    <div className="agent-settings">
      <div className="agent-settings-head">
        <strong>Cấu hình Gemini</strong>
        {onClose && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={onClose}>
            Đóng
          </button>
        )}
      </div>

      {locked ? (
        <>
          <p className="agent-muted">
            Key đã lưu mã hoá. Nhập passphrase để mở khoá trong phiên này.
          </p>
          <label className="agent-field">
            <span>Passphrase</span>
            <input
              type="password"
              value={passphrase}
              onChange={(event) => setPassphrase(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void unlock();
              }}
              autoFocus
            />
          </label>
          <div className="agent-row">
            <button type="button" className="btn btn-primary" onClick={() => void unlock()} disabled={busy || !passphrase}>
              {busy ? <Loader2 className="agent-spin" size={14} /> : <Unlock size={14} />} Mở khoá
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => void remove()} disabled={busy}>
              <Trash2 size={13} /> Quên passphrase
            </button>
          </div>
        </>
      ) : (
        <>
          <label className="agent-field">
            <span>Gemini API key</span>
            <input
              type="password"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              placeholder="AIza… hoặc AQ.…"
              autoComplete="off"
              autoFocus={!stored}
            />
          </label>

          {!unlocked && (
            <label className="agent-field">
              <span>Passphrase (mã hoá key trên máy)</span>
              <input
                type="password"
                value={passphrase}
                onChange={(event) => setPassphrase(event.target.value)}
                placeholder="Ít nhất 6 ký tự"
                autoComplete="new-password"
              />
            </label>
          )}

          <label className="agent-field">
            <span>Planner model</span>
            <input
              list="agent-planner-models"
              value={plannerModel}
              onChange={(event) => setPlannerModel(event.target.value)}
            />
            <datalist id="agent-planner-models">
              {PLANNER_MODELS.map((model) => (
                <option key={model} value={model} />
              ))}
            </datalist>
          </label>

          <label className="agent-field">
            <span>Chất lượng ảnh</span>
            <select value={quality} onChange={(event) => setQuality(event.target.value as AgentQuality)}>
              {(Object.keys(QUALITY_LABELS) as AgentQuality[]).map((value) => (
                <option key={value} value={value}>
                  {QUALITY_LABELS[value]}
                </option>
              ))}
            </select>
          </label>

          {(quality === "high" || quality === "balanced") && (
            <label className="agent-field">
              <span>Kích thước ảnh 3.1</span>
              <select value={imageSize} onChange={(event) => setImageSize(event.target.value as GeminiImageSize)}>
                <option value="1K">1K — rẻ</option>
                <option value="2K">2K — in ấn</option>
                <option value="4K">4K — chất lượng cao</option>
              </select>
            </label>
          )}

          <div className="agent-row">
            <button type="button" className="btn btn-primary" onClick={() => void save()} disabled={busy || (!unlocked && (!apiKey.trim() || passphrase.length < 6))}>
              {busy ? <Loader2 className="agent-spin" size={14} /> : <Check size={14} />}
              {unlocked ? "Lưu thay đổi" : "Lưu & mở khoá"}
            </button>
            <button type="button" className="btn btn-sm" onClick={() => void test()} disabled={busy || (!unlocked && !apiKey.trim())}>
              <KeyRound size={13} /> Kiểm tra kết nối
            </button>
            {unlocked && (
              <button type="button" className="btn btn-sm btn-ghost" onClick={lock}>
                <Lock size={13} /> Khoá
              </button>
            )}
          </div>

          {unlocked && (
            <div className="agent-row">
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => void remove()} disabled={busy}>
                <Trash2 size={13} /> Xoá key
              </button>
              <span className="agent-muted">
                Key lưu mã hoá trong IndexedDB; không gửi về server.
              </span>
            </div>
          )}
        </>
      )}

      {probe && <div className="agent-notice">{probe}</div>}
      {error && <div className="agent-notice error">{error}</div>}

      <p className="agent-muted" style={{ marginTop: 10 }}>
        Gemini trả phí: ảnh không dùng để huấn luyện, lưu ~55 ngày, có SynthID. Free tier
        không có quyền tạo ảnh.
      </p>
    </div>
  );
}
