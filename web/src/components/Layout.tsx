import { NavLink, Outlet } from "react-router-dom";
import { useAppState } from "../state";
import { TOOLS } from "../tools";

const ICONS: Record<string, string> = {
  compress: "🗜",
  convert: "⇄",
  "remove-bg": "✂",
  resize: "⤢",
  crop: "⛶",
};

export default function Layout() {
  const { state } = useAppState();
  const { usage, config } = state;

  const remainingLabel =
    usage.remaining === null ? "Không giới hạn" : `${usage.remaining}/${usage.limit} lượt còn lại`;

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">IT</div>
          <div>
            <div className="brand-name">Image Tools</div>
            <div className="brand-sub">Miễn phí · không cần đăng nhập</div>
          </div>
        </div>

        <nav className="nav-group">
          <div className="nav-label">Công cụ</div>
          {TOOLS.map((tool) => (
            <NavLink
              key={tool.id}
              to={tool.path}
              className={({ isActive }) => `nav-item${isActive ? " active" : ""}`}
            >
              <span className="nav-icon" aria-hidden="true">
                {ICONS[tool.id] ?? "•"}
              </span>
              {tool.short}
            </NavLink>
          ))}
        </nav>

        <nav className="nav-group">
          <div className="nav-label">Khác</div>
          <NavLink
            to="/history"
            className={({ isActive }) => `nav-item${isActive ? " active" : ""}`}
          >
            <span className="nav-icon" aria-hidden="true">
              🕘
            </span>
            Lịch sử
          </NavLink>
        </nav>

        <div className="sidebar-foot">
          <span>{remainingLabel}</span>
          <span>Kết quả lưu {config.fileTtlHours} giờ</span>
          <span>Tối đa {config.maxUploadMb}MB/ảnh</span>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="topbar-title">Công khai · miễn phí · không lưu ảnh lâu dài</div>
          <div className="user-chip">
            <span className="avatar" aria-hidden="true">
              ∞
            </span>
            <span>{remainingLabel}</span>
          </div>
        </header>
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
