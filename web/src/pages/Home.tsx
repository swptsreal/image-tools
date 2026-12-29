import { useEffect, useRef, useState, type MouseEvent } from "react";
import { ChevronDown, Layers, ShieldCheck, Sparkles, Zap } from "lucide-react";
import { api, formatBytes, type ApiJob } from "../api";
import { useFiles } from "../files";
import { useEditor } from "../editor-context";
import { usePanelStatus } from "../status-context";
import {
  GROUP_ORDER,
  type ToolDef,
  type ToolGroup,
} from "../tools";
import { useTools } from "../i18n/useTools";
import { useI18n } from "../i18n/I18nProvider";
import { EN_FAQ } from "../../../shared/i18n/data-en";
import { VI_FAQ } from "../../../shared/i18n/data-vi";
import { ToolIcon } from "../icons";
import { BrandLockup } from "../components/BrandLogo";
import PageFooter from "../components/PageFooter";

const HIGHLIGHTS = [
  { key: "privacy", icon: ShieldCheck },
  { key: "layers", icon: Layers },
  { key: "free", icon: Zap },
  { key: "ai", icon: Sparkles },
] as const;

export default function Home() {
  const [jobs, setJobs] = useState<ApiJob[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const { openTool } = useEditor();
  const { addFiles } = useFiles();
  const inputRef = useRef<HTMLInputElement>(null);
  const { t, locale, formatDate, path: localize } = useI18n();
  const allTools = useTools();
  const faq = locale === "en" ? EN_FAQ : VI_FAQ;

  usePanelStatus({
    busy: jobs === null,
    busyMessage: t("home.loadingRecent"),
    error,
  });

  useEffect(() => {
    api
      .listJobs(6)
      .then((next) => {
        setJobs(next);
        setError(null);
      })
      .catch((err: unknown) => {
        setJobs([]);
        setError(err instanceof Error ? err.message : t("home.errorRecent"));
      });
  }, [t]);

  function open(e: MouseEvent<HTMLAnchorElement>, tool: ToolDef) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    openTool(tool.id);
  }

  function ingest(files: FileList | File[] | null) {
    if (!files || files.length === 0) return;
    addFiles(files);
    openTool("compress");
  }

  return (
    <div className="launcher">
      <div className="launcher-hero">
        <div>
          <div className="home-brand-row">
            <BrandLockup markSize={28} />
            <span className="home-pill">{t("common.freeNoLogin")}</span>
          </div>
          <h1>
            {t("home.heroTitleLine1", { count: allTools.length })}
            <br />
            {t("home.heroTitleLine2")}
          </h1>
          <p>{t("home.heroDesc")}</p>
          <div className="home-design-cta">
            <button
              type="button"
              className="btn btn-primary"
              aria-label={t("home.ctaDesign")}
              onClick={() => {
                try {
                  localStorage.setItem("it_design_open", "pages");
                } catch {
                  /* ignore */
                }
                openTool("edit");
              }}
            >
              {t("home.ctaDesign")}
            </button>
            <button
              type="button"
              className="btn"
              aria-label={t("home.ctaTemplates")}
              onClick={() => {
                try {
                  localStorage.setItem("it_design_open", "templates");
                } catch {
                  /* ignore */
                }
                openTool("edit");
              }}
            >
              {t("home.ctaTemplates")}
            </button>
          </div>
        </div>

        <div
          className={`dropzone${over ? " over" : ""}`}
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") inputRef.current?.click();
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            ingest(e.dataTransfer.files);
          }}
        >
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            onChange={(e) => {
              ingest(e.target.files);
              e.target.value = "";
            }}
          />
          <div className="dropzone-title">{t("home.dropTitle")}</div>
          <div className="dropzone-sub">{t("home.dropSub")}</div>
        </div>
      </div>

      <section className="home-highlights" aria-label={t("home.highlightsAria")}>
        {HIGHLIGHTS.map(({ key, icon: Icon }) => (
          <div className="home-hl-card" key={key}>
            <span className="home-hl-icon" aria-hidden="true">
              <Icon size={16} strokeWidth={1.85} />
            </span>
            <div>
              <h2>{t(`home.highlights.${key}.title`)}</h2>
              <p>{t(`home.highlights.${key}.desc`)}</p>
            </div>
          </div>
        ))}
      </section>

      {GROUP_ORDER.map((group: ToolGroup) => {
        const tools = allTools.filter((tool) => tool.group === group && !tool.hidden);
        const subTools = allTools.filter((tool) => tool.group === group && Boolean(tool.hidden));
        const totalInGroup = tools.length + subTools.length;
        if (totalInGroup === 0) return null;
        return (
          <section key={group}>
            <div className="cat-head">
              <div className="cat-meta">
                <h2 className="cat-title">{t(`groups.${group}`)}</h2>
                <span className="cat-count">{t("home.toolsCount", { count: totalInGroup })}</span>
              </div>
              <p className="cat-desc">{t(`groups.descriptions.${group}`)}</p>
            </div>
            <div className="tool-grid">
              {tools.map((tool) => (
                <a
                  key={tool.id}
                  href={localize(tool.path)}
                  className="tool-card"
                  onClick={(e) => open(e, tool)}
                >
                  <span className="tool-card-icon">
                    <ToolIcon id={tool.id} size={16} />
                  </span>
                  <span style={{ minWidth: 0, textAlign: "left" }}>
                    <h3>
                      {tool.title}
                      {tool.badge && <span className="badge">{tool.badge}</span>}
                    </h3>
                    <p>{tool.blurb}</p>
                  </span>
                </a>
              ))}
            </div>
            {subTools.length > 0 && (
              <div
                className="subtool-strip"
                aria-label={t("home.groupAria", { group: t(`groups.${group}`) })}
              >
                <span className="subtool-label">{t("home.quickAccess")}</span>
                {subTools.map((sub) => (
                  <a
                    key={sub.id}
                    href={localize(sub.path)}
                    className="subtool-pill"
                    title={sub.blurb}
                    onClick={(e) => open(e, sub)}
                  >
                    <ToolIcon id={sub.id} size={13} />
                    <span>{sub.title}</span>
                    {sub.badge && <span className="subtool-badge">{sub.badge}</span>}
                  </a>
                ))}
              </div>
            )}
          </section>
        );
      })}

      <div className="card">
        <div className="card-title">{t("home.recentTitle")}</div>
        {jobs === null && (
          <div className="empty" aria-hidden="true">
            &nbsp;
          </div>
        )}
        {jobs !== null && jobs.length === 0 && (
          <div className="empty">{t("home.recentEmpty")}</div>
        )}
        {jobs !== null && jobs.length > 0 && (
          <div className="list">
            {jobs.map((job) => (
              <div className="list-row" key={job.id}>
                <span className="badge">{allTools.find((tool) => tool.id === job.tool)?.short ?? job.tool}</span>
                <span className="grow mono muted">
                  {formatDate(job.createdAt, { dateStyle: "short", timeStyle: "short" })}
                </span>
                <span className="mono muted">
                  {formatBytes(job.inBytes)} → {formatBytes(job.outBytes)}
                </span>
                <a className="btn btn-sm" href={job.downloadUrl}>
                  {t("home.recentDownload")}
                </a>
              </div>
            ))}
          </div>
        )}
      </div>

      <section className="card home-faq" aria-labelledby="home-faq-title">
        <div className="card-title" id="home-faq-title">
          {t("home.faqTitle")}
        </div>
        <div className="faq-list">
          {faq.map((item) => (
            <details className="faq-item" key={item.question}>
              <summary className="faq-q">
                <span>{item.question}</span>
                <ChevronDown size={15} className="faq-chevron" aria-hidden="true" />
              </summary>
              <p className="faq-a">{item.answer}</p>
            </details>
          ))}
        </div>
      </section>

      <PageFooter />
    </div>
  );
}
