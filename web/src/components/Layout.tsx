import { NavLink, Outlet } from "react-router-dom";
import type { Me } from "../api";
import { TOOLS } from "../tools";

const ICONS: Record<string, string> = {
  compress: "🗜",
  convert: "⇄",
  "remove-bg": "✂",
  resize: "⤢",
  crop: "⛶",
};

export default function Layout({ me }: { me: Me }) {
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">IT</div>
          <div>
            <div className="brand-name">Image Tools</div>
            <div className="brand-sub">Cloudflare · Images</div>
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
          <span>Lưu kết quả {me.config.fileTtlHours} giờ</span>
          <span>Tối đa {me.config.maxUploadMb}MB/ảnh</span>
          {me.isAdmin && <span>Quyền quản trị</span>}
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="topbar-title">
            {me.config.devBypassAuth ? "Chế độ phát triển — bỏ qua Access" : "Đã xác thực qua Cloudflare Access"}
          </div>
          <div className="user-chip">
            <span className="avatar" aria-hidden="true">
              {me.email.slice(0, 1).toUpperCase()}
            </span>
            <span>{me.email}</span>
          </div>
        </header>
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
