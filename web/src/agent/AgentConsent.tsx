interface Props {
  onAccept: () => void;
  onCancel: () => void;
}

export default function AgentConsent({ onAccept, onCancel }: Props) {
  return (
    <div className="agent-consent">
      <h3>Trước khi dùng trợ lý AI</h3>
      <p>
        Trợ lý dùng <strong>Google Gemini</strong> trực tiếp từ trình duyệt của bạn:
      </p>
      <ul>
        <li>Gửi ảnh thu nhỏ ≤1536px + mô tả document để lập kế hoạch.</li>
        <li>Gửi ảnh gốc <strong>chỉ khi</strong> bạn yêu cầu sửa pixel.</li>
        <li>Gửi nội dung prompt của bạn.</li>
      </ul>
      <p className="agent-muted">
        API key lưu mã hoá trên máy, không gửi về server của Image Tools. Gemini trả phí
        không dùng dữ liệu để huấn luyện, lưu request ~55 ngày; ảnh do Gemini tạo có
        SynthID. Free tier có thể dùng dữ liệu để cải thiện sản phẩm và không có quyền
        tạo ảnh.
      </p>
      <div className="agent-row end">
        <button type="button" className="btn btn-sm btn-ghost" onClick={onCancel}>
          Để sau
        </button>
        <button type="button" className="btn btn-primary" onClick={onAccept}>
          Đồng ý & tiếp tục
        </button>
      </div>
    </div>
  );
}
