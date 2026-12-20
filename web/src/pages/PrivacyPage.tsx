import { TOOLS } from "../tools";
import PageFooter from "../components/PageFooter";

const CONTACT = "admin@sonpt.dev";

const SERVER_TOOLS = TOOLS.filter((tool) => !tool.clientPage);
const CLIENT_TOOLS = TOOLS.filter((tool) => Boolean(tool.clientPage));

export default function PrivacyPage() {
  return (
    <>
      <div className="page-head">
        <h1>Chính sách dữ liệu</h1>
        <p>
          Công cụ này miễn phí và không cần đăng nhập. Nguyên tắc đơn giản: cái gì xử lý được
          trên máy bạn thì không gửi đi đâu cả.
        </p>
      </div>

      <div className="card">
        <div className="card-title">Tool chạy hoàn toàn trên máy bạn</div>
        <p className="muted" style={{ marginTop: 0 }}>
          Ảnh không rời khỏi trình duyệt. Không có request nào chứa nội dung ảnh được gửi đi.
        </p>
        <ul style={{ margin: "10px 0 0", paddingLeft: 20, lineHeight: 1.9 }}>
          {CLIENT_TOOLS.map((tool) => (
            <li key={tool.id}>
              <strong>{tool.title}</strong> — {tool.blurb}
            </li>
          ))}
        </ul>
        <div className="notice" style={{ marginTop: 14 }}>
          Các tool này có thể tải thư viện và model từ CDN (jsDelivr, Hugging Face) lần đầu sử
          dụng. Đó là tải <em>mã chương trình</em>, không phải ảnh của bạn.
        </div>
      </div>

      <div className="card">
        <div className="card-title">Tool gửi ảnh tới Cloudflare</div>
        <p className="muted" style={{ marginTop: 0 }}>
          Để xử lý bằng GPU của Cloudflare, ảnh được gửi lên máy chủ Cloudflare Images. Chúng tôi
          không lưu ảnh lâu hơn mức cần thiết.
        </p>
        <ul style={{ margin: "10px 0 0", paddingLeft: 20, lineHeight: 1.9 }}>
          {SERVER_TOOLS.map((tool) => (
            <li key={tool.id}>
              <strong>{tool.title}</strong> — {tool.blurb}
            </li>
          ))}
        </ul>

        <div className="card-title" style={{ marginTop: 20 }}>
          Thời gian lưu
        </div>
        <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.9 }}>
          <li>
            <strong>Ảnh gốc:</strong> xoá ngay sau khi xử lý xong (hoặc sau 1 giờ nếu xử lý lỗi).
          </li>
          <li>
            <strong>Kết quả:</strong> giữ tối đa 24 giờ để bạn tải lại, sau đó bucket tự xoá bằng
            lifecycle rule.
          </li>
          <li>
            <strong>Thông tin job</strong> (tên tool, dung lượng, thời gian): xoá sau 30 ngày.
          </li>
        </ul>
      </div>

      <div className="card">
        <div className="card-title">Trợ lý AI (Gemini)</div>
        <p className="muted" style={{ marginTop: 0 }}>
          Khi bạn dùng trợ lý AI, ứng dụng gọi <strong>Google Gemini API trực tiếp</strong>{" "}
          bằng API key của bạn. Key được mã hoá bằng passphrase và lưu trong IndexedDB
          trên máy; key không được gửi về server của Image Tools.
        </p>
        <ul style={{ margin: "10px 0 0", paddingLeft: 20, lineHeight: 1.9 }}>
          <li>
            Gửi <strong>ảnh thu nhỏ ≤1536px</strong> + mô tả document (kích thước, layer,
            nhóm) để lập kế hoạch.
          </li>
          <li>
            Gửi <strong>ảnh gốc</strong> chỉ khi bạn yêu cầu sửa pixel bằng model ảnh.
          </li>
          <li>Gửi nội dung prompt của bạn.</li>
          <li>
            Gemini trả phí không dùng dữ liệu để huấn luyện, lưu request khoảng 55 ngày.
            Free tier có thể dùng dữ liệu để cải thiện sản phẩm và không có quyền tạo ảnh.
          </li>
          <li>Ảnh do Gemini tạo có SynthID (watermark vô hình).</li>
        </ul>
      </div>

      <div className="card">
        <div className="card-title">Chúng tôi không làm gì</div>
        <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.9 }}>
          <li>Không dùng ảnh của bạn để huấn luyện model.</li>
          <li>Không bán, không chia sẻ ảnh cho bên thứ ba ngoài Cloudflare (nhà cung cấp hạ tầng).</li>
          <li>Không có tài khoản, không thu thập email, không đặt cookie theo dõi.</li>
          <li>Không đọc nội dung ảnh — không ai xem ảnh của bạn.</li>
        </ul>
      </div>

      <div className="card">
        <div className="card-title">Trình duyệt lưu gì</div>
        <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.9 }}>
          <li>
            Một mã ẩn danh trong <code>localStorage</code> để tách lịch sử giữa các trình duyệt.
            Mã này không phải danh tính, xoá bằng cách xoá dữ liệu trang.
          </li>
          <li>
            Danh sách ảnh và bản đang chỉnh lưu trong <code>IndexedDB</code>
            trên máy bạn. Document không mở sau 7 ngày tự bị xoá; có thể xoá ngay bằng
            “Bỏ tất cả”.
          </li>
          <li>Không có cookie đăng nhập vì không có đăng nhập.</li>
        </ul>
      </div>

      <div className="card">
        <div className="card-title">Quyền của bạn</div>
        <p className="muted" style={{ marginTop: 0 }}>
          Vì không có tài khoản, chúng tôi không thể biết ảnh nào là của bạn. Nếu cần xoá một kết
          quả cụ thể, dùng nút «Xoá» trong Lịch sử — thao tác đó xoá ngay khỏi máy chủ.
        </p>
        <p className="muted">
          Câu hỏi hoặc yêu cầu liên quan dữ liệu: <strong>{CONTACT}</strong>
        </p>
      </div>

      <PageFooter />
    </>
  );
}
