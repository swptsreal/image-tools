import { useI18n } from "../i18n/I18nProvider";

interface Props {
  onAccept: () => void;
  onCancel: () => void;
}

export default function AgentConsent({ onAccept, onCancel }: Props) {
  const { t } = useI18n();
  return (
    <div className="agent-consent">
      <h3>{t("agent.consent.title")}</h3>
      <p>
        {t("agent.consent.introBefore")}
        <strong>Google Gemini</strong>
        {t("agent.consent.introAfter")}
      </p>
      <ul>
        <li>{t("agent.consent.bulletThumb")}</li>
        <li>
          {t("agent.consent.bulletFullBefore")}
          <strong>{t("agent.consent.bulletFullStrong")}</strong>
          {t("agent.consent.bulletFullAfter")}
        </li>
        <li>{t("agent.consent.bulletPrompt")}</li>
      </ul>
      <p className="agent-muted">{t("agent.consent.privacyNote")}</p>
      <div className="agent-row end">
        <button type="button" className="btn btn-sm btn-ghost" onClick={onCancel}>
          {t("agent.consent.later")}
        </button>
        <button type="button" className="btn btn-primary" onClick={onAccept}>
          {t("agent.consent.accept")}
        </button>
      </div>
    </div>
  );
}
