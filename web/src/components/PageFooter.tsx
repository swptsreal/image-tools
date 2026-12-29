import { Link } from "react-router-dom";
import { BrandMark } from "./BrandLogo";
import { useI18n } from "../i18n/I18nProvider";

export default function PageFooter() {
  const { t, path: localize } = useI18n();
  return (
    <footer className="page-footer">
      <div className="footer-brand">
        <Link
          to={localize("/")}
          className="footer-brand-link"
          aria-label={t("footer.homeAria")}
        >
          <BrandMark size={20} />
          <strong>Image Tools</strong>
        </Link>
        <span>{t("shell.footerTagline")}</span>
      </div>
      <nav className="footer-links" aria-label={t("footer.navAria")}>
        <Link to={localize("/")}>{t("footer.home")}</Link>
        <span aria-hidden="true">·</span>
        <Link to={localize("/edit")}>{t("footer.editor")}</Link>
        <span aria-hidden="true">·</span>
        <Link to={localize("/history")}>{t("footer.history")}</Link>
        <span aria-hidden="true">·</span>
        <Link to={localize("/privacy")}>{t("footer.privacy")}</Link>
        <span aria-hidden="true">·</span>
        <Link to={localize("/licenses")}>{t("footer.licenses")}</Link>
      </nav>
    </footer>
  );
}
