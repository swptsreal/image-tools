import { useEffect, useRef, useState, type MouseEvent } from "react";
import { ChevronDown, Layers, ShieldCheck, Sparkles, Zap } from "lucide-react";
import { api, formatBytes, type ApiJob } from "../api";
import { useFiles } from "../files";
import { useEditor } from "../editor-context";
import { usePanelStatus } from "../status-context";
import {
  GROUP_LABELS,
  GROUP_ORDER,
  TOOLS,
  hiddenToolsByGroup,
  toolLabel,
  toolsByGroup,
  type ToolDef,
} from "../tools";
import { GROUP_DESCRIPTIONS, HOME_FAQ } from "../seo";
import { ToolIcon } from "../icons";
import { BrandLockup } from "../components/BrandLogo";
import PageFooter from "../components/PageFooter";

const HIGHLIGHTS = [
  {
    icon: ShieldCheck,
    title: "Riêng tư mặc định",
    desc: "Phần lớn công cụ xử lý 100% tại trình duyệt — ảnh không rời máy bạn. Tác vụ GPU Cloudflare tự xoá sau 24 giờ.",
  },
  {
    icon: Layers,
    title: "Từ sửa nhanh đến thiết kế",
    desc: "Đủ nén KB, ảnh thẻ 3×4, OCR, PDF đến Layer Mask, Curves/LUT, Multi-page, Brand Kit và trộn dữ liệu CSV.",
  },
  {
    icon: Zap,
    title: "Miễn phí · Không watermark",
    desc: "Mở lên là dùng ngay, không cần tài khoản hay cài đặt. Xuất lẻ hoặc tải hàng loạt dạng ZIP và PDF 300 DPI.",
  },
  {
    icon: Sparkles,
    title: "AI cục bộ & Trợ lý Gemini",
    desc: "Tách nền BiRefNet, tăng nét ESRGAN, retouch MediaPipe và tuỳ chọn Trợ lý AI dùng Gemini API key cá nhân.",
  },
];

export default function Home() {
  const [jobs, setJobs] = useState<ApiJob[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const { openTool } = useEditor();
  const { addFiles } = useFiles();
  const inputRef = useRef<HTMLInputElement>(null);

  usePanelStatus({
    busy: jobs === null,
    busyMessage: "Đang tải ảnh gần đây…",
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
        setError(err instanceof Error ? err.message : "Không tải được ảnh gần đây.");
      });
  }, []);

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
            <span className="home-pill">Miễn phí · Không đăng nhập · Không watermark</span>
          </div>
          <h1>
            {TOOLS.length} công cụ xử lý &amp; thiết kế ảnh,
            <br />
            chạy ngay trên trình duyệt
          </h1>
          <p>
            Nén ảnh theo KB, xoá nền AI, tạo ảnh thẻ 3×4, ảnh sản phẩm sàn TMĐT, trích chữ OCR
            tiếng Việt, ghép ảnh PDF đến studio thiết kế đa lớp — ưu tiên xử lý cục bộ trên máy
            bạn, an toàn và tức thì.
          </p>
          <div className="home-design-cta">
            <button
              type="button"
              className="btn btn-primary"
              aria-label="Bắt đầu thiết kế mới"
              onClick={() => {
                try {
                  localStorage.setItem("it_design_open", "pages");
                } catch {
                  /* bỏ qua */
                }
                openTool("edit");
              }}
            >
              Tạo thiết kế mới
            </button>
            <button
              type="button"
              className="btn"
              aria-label="Mở thư viện mẫu từ trang chủ"
              onClick={() => {
                try {
                  localStorage.setItem("it_design_open", "templates");
                } catch {
                  /* bỏ qua */
                }
                openTool("edit");
              }}
            >
              Thư viện mẫu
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
          <div className="dropzone-title">Thả ảnh để bắt đầu</div>
          <div className="dropzone-sub">Hỗ trợ JPG, PNG, WebP, AVIF, HEIC, SVG · Mở ngay trong editor</div>
        </div>
      </div>

      <section className="home-highlights" aria-label="Điểm nổi bật của Image Tools">
        {HIGHLIGHTS.map((item) => {
          const Icon = item.icon;
          return (
            <div className="home-hl-card" key={item.title}>
              <span className="home-hl-icon" aria-hidden="true">
                <Icon size={16} strokeWidth={1.85} />
              </span>
              <div>
                <h2>{item.title}</h2>
                <p>{item.desc}</p>
              </div>
            </div>
          );
        })}
      </section>

      {GROUP_ORDER.map((group) => {
        const tools = toolsByGroup(group);
        const subTools = hiddenToolsByGroup(group);
        const totalInGroup = tools.length + subTools.length;
        if (totalInGroup === 0) return null;
        return (
          <section key={group}>
            <div className="cat-head">
              <div className="cat-meta">
                <h2 className="cat-title">{GROUP_LABELS[group]}</h2>
                <span className="cat-count">{totalInGroup} công cụ</span>
              </div>
              <p className="cat-desc">{GROUP_DESCRIPTIONS[group]}</p>
            </div>
            <div className="tool-grid">
              {tools.map((tool) => (
                <a
                  key={tool.id}
                  href={tool.path}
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
              <div className="subtool-strip" aria-label={`Công cụ mở rộng trong nhóm ${GROUP_LABELS[group]}`}>
                <span className="subtool-label">Truy cập nhanh:</span>
                {subTools.map((sub) => (
                  <a
                    key={sub.id}
                    href={sub.path}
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
        <div className="card-title">Gần đây</div>
        {jobs === null && (
          <div className="empty" aria-hidden="true">
            &nbsp;
          </div>
        )}
        {jobs !== null && jobs.length === 0 && (
          <div className="empty">Chưa có ảnh nào. Chọn một công cụ ở trên để bắt đầu.</div>
        )}
        {jobs !== null && jobs.length > 0 && (
          <div className="list">
            {jobs.map((job) => (
              <div className="list-row" key={job.id}>
                <span className="badge">{toolLabel(job.tool)}</span>
                <span className="grow mono muted">
                  {new Date(job.createdAt).toLocaleString("vi-VN")}
                </span>
                <span className="mono muted">
                  {formatBytes(job.inBytes)} → {formatBytes(job.outBytes)}
                </span>
                <a className="btn btn-sm" href={job.downloadUrl}>
                  Tải
                </a>
              </div>
            ))}
          </div>
        )}
      </div>

      <section className="card home-faq" aria-labelledby="home-faq-title">
        <div className="card-title" id="home-faq-title">
          Câu hỏi thường gặp
        </div>
        <div className="faq-list">
          {HOME_FAQ.map((item) => (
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
