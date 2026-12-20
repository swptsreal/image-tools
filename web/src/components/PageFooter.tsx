import { Link } from "react-router-dom";
import { BrandMark } from "./BrandLogo";

export default function PageFooter() {
  return (
    <footer className="page-footer">
      <div className="footer-brand">
        <Link to="/" className="footer-brand-link" aria-label="Image Tools — Trang chủ">
          <BrandMark size={20} />
          <strong>Image Tools</strong>
        </Link>
        <span>· 27 công cụ xử lý &amp; thiết kế ảnh miễn phí, không cần tài khoản</span>
      </div>
      <nav className="footer-links" aria-label="Liên kết chân trang">
        <Link to="/">Trang chủ</Link>
        <span aria-hidden="true">·</span>
        <Link to="/editor">Editor</Link>
        <span aria-hidden="true">·</span>
        <Link to="/history">Lịch sử</Link>
        <span aria-hidden="true">·</span>
        <Link to="/privacy">Chính sách dữ liệu</Link>
        <span aria-hidden="true">·</span>
        <Link to="/licenses">Giấy phép</Link>
      </nav>
    </footer>
  );
}
