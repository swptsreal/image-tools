import PageFooter from "../components/PageFooter";
import { useI18n } from "../i18n/I18nProvider";
import { useTools } from "../i18n/useTools";

const CONTACT = "admin@sonpt.dev";

export default function PrivacyPage() {
  const { t } = useI18n();
  const tools = useTools();
  const serverTools = tools.filter((tool) => !tool.clientPage);
  const clientTools = tools.filter((tool) => Boolean(tool.clientPage));
  return (
    <>
      <div className="page-head">
        <h1>{t("legal.privacy.title")}</h1>
        <p>{t("legal.privacy.intro")}</p>
      </div>

      <div className="card">
        <div className="card-title">{t("legal.privacy.localToolsTitle")}</div>
        <p className="muted" style={{ marginTop: 0 }}>
          {t("legal.privacy.localToolsDesc")}
        </p>
        <ul style={{ margin: "10px 0 0", paddingLeft: 20, lineHeight: 1.9 }}>
          {clientTools.map((tool) => (
            <li key={tool.id}>
              <strong>{tool.title}</strong> — {tool.blurb}
            </li>
          ))}
        </ul>
        <div className="notice" style={{ marginTop: 14 }}>
          {t("legal.privacy.localToolsNotice")}
        </div>
      </div>

      <div className="card">
        <div className="card-title">{t("legal.privacy.serverToolsTitle")}</div>
        <p className="muted" style={{ marginTop: 0 }}>
          {t("legal.privacy.serverToolsDesc")}
        </p>
        <ul style={{ margin: "10px 0 0", paddingLeft: 20, lineHeight: 1.9 }}>
          {serverTools.map((tool) => (
            <li key={tool.id}>
              <strong>{tool.title}</strong> — {tool.blurb}
            </li>
          ))}
        </ul>

        <div className="card-title" style={{ marginTop: 20 }}>
          {t("legal.privacy.retentionTitle")}
        </div>
        <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.9 }}>
          <li>{t("legal.privacy.retentionOriginal")}</li>
          <li>{t("legal.privacy.retentionResult")}</li>
          <li>{t("legal.privacy.retentionJob")}</li>
        </ul>
      </div>

      <div className="card">
        <div className="card-title">{t("legal.privacy.geminiTitle")}</div>
        <p className="muted" style={{ marginTop: 0 }}>
          {t("legal.privacy.geminiDesc")}
        </p>
        <ul style={{ margin: "10px 0 0", paddingLeft: 20, lineHeight: 1.9 }}>
          <li>{t("legal.privacy.geminiContext")}</li>
          <li>{t("legal.privacy.geminiOriginal")}</li>
          <li>{t("legal.privacy.geminiPrompt")}</li>
          <li>{t("legal.privacy.geminiPolicy")}</li>
          <li>{t("legal.privacy.geminiSynthId")}</li>
        </ul>
      </div>

      <div className="card">
        <div className="card-title">{t("legal.privacy.noTitle")}</div>
        <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.9 }}>
          <li>{t("legal.privacy.noList.train")}</li>
          <li>{t("legal.privacy.noList.share")}</li>
          <li>{t("legal.privacy.noList.account")}</li>
          <li>{t("legal.privacy.noList.view")}</li>
        </ul>
      </div>

      <div className="card">
        <div className="card-title">{t("legal.privacy.browserTitle")}</div>
        <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.9 }}>
          <li>{t("legal.privacy.browserAnonymous")}</li>
          <li>{t("legal.privacy.browserIdb")}</li>
          <li>{t("legal.privacy.browserCookies")}</li>
        </ul>
      </div>

      <div className="card">
        <div className="card-title">{t("legal.privacy.rightsTitle")}</div>
        <p className="muted" style={{ marginTop: 0 }}>
          {t("legal.privacy.rightsDesc")}
        </p>
        <p className="muted">
          {t("legal.privacy.contact", { email: CONTACT })}
        </p>
      </div>

      <PageFooter />
    </>
  );
}
