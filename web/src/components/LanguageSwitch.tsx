import { useI18n } from "../i18n/I18nProvider";

export default function LanguageSwitch() {
  const { locale, switchLocale, t } = useI18n();
  return (
    <div className="lang-switch" role="group" aria-label={t("common.language")}>
      <button
        type="button"
        className={`lang-btn${locale === "en" ? " active" : ""}`}
        aria-pressed={locale === "en"}
        title={t("common.english")}
        onClick={() => switchLocale("en")}
      >
        EN
      </button>
      <button
        type="button"
        className={`lang-btn${locale === "vi" ? " active" : ""}`}
        aria-pressed={locale === "vi"}
        title={t("common.vietnamese")}
        onClick={() => switchLocale("vi")}
      >
        VI
      </button>
    </div>
  );
}
