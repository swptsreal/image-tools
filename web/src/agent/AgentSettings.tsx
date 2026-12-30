import { useState } from "react";
import { Check, KeyRound, Loader2, Lock, Trash2, Unlock } from "lucide-react";
import { useI18n } from "../i18n/I18nProvider";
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

const QUALITY_KEYS: Record<AgentQuality, string> = {
  fast: "agent.settings.qualityFast",
  balanced: "agent.settings.qualityBalanced",
  high: "agent.settings.qualityHigh",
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
  const { t } = useI18n();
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
      setError(err instanceof Error ? err.message : t("agent.settings.unlockFailed"));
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
      setProbe(t("agent.settings.savedLocal"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("agent.settings.saveFailed"));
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
        t(
          hasImage ? "agent.settings.probeWithImage" : "agent.settings.probeNoImage",
          { count: models.length },
        ),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : t("agent.settings.probeFailed"));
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
      setProbe(t("agent.settings.cleared"));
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
        <strong>{t("agent.settings.title")}</strong>
        {onClose && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={onClose}>
            {t("agent.panel.close")}
          </button>
        )}
      </div>

      {locked ? (
        <>
          <p className="agent-muted">
            {t("agent.settings.lockedDesc")}
          </p>
          <label className="agent-field">
            <span>{t("agent.settings.passphrase")}</span>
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
              {busy ? <Loader2 className="agent-spin" size={14} /> : <Unlock size={14} />} {t("agent.settings.unlock")}
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => void remove()} disabled={busy}>
              <Trash2 size={13} /> {t("agent.settings.forgotPassphrase")}
            </button>
          </div>
        </>
      ) : (
        <>
          <label className="agent-field">
            <span>{t("agent.settings.apiKey")}</span>
            <input
              type="password"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              placeholder={t("agent.settings.apiKeyPlaceholder")}
              autoComplete="off"
              autoFocus={!stored}
            />
          </label>

          {!unlocked && (
            <label className="agent-field">
              <span>{t("agent.settings.passphraseEncrypt")}</span>
              <input
                type="password"
                value={passphrase}
                onChange={(event) => setPassphrase(event.target.value)}
                placeholder={t("agent.settings.passphrasePlaceholder")}
                autoComplete="new-password"
              />
            </label>
          )}

          <label className="agent-field">
            <span>{t("agent.settings.plannerModel")}</span>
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
            <span>{t("agent.settings.imageQuality")}</span>
            <select value={quality} onChange={(event) => setQuality(event.target.value as AgentQuality)}>
              {(Object.keys(QUALITY_KEYS) as AgentQuality[]).map((value) => (
                <option key={value} value={value}>
                  {t(QUALITY_KEYS[value])}
                </option>
              ))}
            </select>
          </label>

          {(quality === "high" || quality === "balanced") && (
            <label className="agent-field">
              <span>{t("agent.settings.imageSize31")}</span>
              <select value={imageSize} onChange={(event) => setImageSize(event.target.value as GeminiImageSize)}>
                <option value="1K">{t("agent.settings.size1k")}</option>
                <option value="2K">{t("agent.settings.size2k")}</option>
                <option value="4K">{t("agent.settings.size4k")}</option>
              </select>
            </label>
          )}

          <div className="agent-row">
            <button type="button" className="btn btn-primary" onClick={() => void save()} disabled={busy || (!unlocked && (!apiKey.trim() || passphrase.length < 6))}>
              {busy ? <Loader2 className="agent-spin" size={14} /> : <Check size={14} />}
              {unlocked ? t("agent.settings.saveChanges") : t("agent.settings.saveAndUnlock")}
            </button>
            <button type="button" className="btn btn-sm" onClick={() => void test()} disabled={busy || (!unlocked && !apiKey.trim())}>
              <KeyRound size={13} /> {t("agent.settings.testConnection")}
            </button>
            {unlocked && (
              <button type="button" className="btn btn-sm btn-ghost" onClick={lock}>
                <Lock size={13} /> {t("agent.settings.lock")}
              </button>
            )}
          </div>

          {unlocked && (
            <div className="agent-row">
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => void remove()} disabled={busy}>
                <Trash2 size={13} /> {t("agent.settings.deleteKey")}
              </button>
              <span className="agent-muted">
                {t("agent.settings.localStorageNote")}
              </span>
            </div>
          )}
        </>
      )}

      {probe && <div className="agent-notice">{probe}</div>}
      {error && <div className="agent-notice error">{error}</div>}

      <p className="agent-muted" style={{ marginTop: 10 }}>
        {t("agent.settings.billingNote")}
      </p>
    </div>
  );
}
