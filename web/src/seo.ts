import { useEffect } from "react";
import { TOOLS, isEditorPath, toolByPath, type ToolGroup } from "./tools";

export const SITE_ORIGIN = "https://image-tools.sonpt.dev";
export const DEFAULT_ROBOTS = "index, follow, max-image-preview:large, max-snippet:-1";
export const NOINDEX_ROBOTS = "noindex, follow";

export interface ClientPageMeta {
  title: string;
  description: string;
  canonical: string;
  robots: string;
}

export const GROUP_DESCRIPTIONS: Record<ToolGroup, string> = {
  basic: "Nén ảnh, đổi định dạng, resize, cắt ảnh, chỉnh màu LUT và thiết kế đa lớp.",
  ai: "Tách & thay nền, tăng độ nét 2×/4×, xoá vật thể và retouch chân dung bằng AI.",
  special: "Chuẩn hoá ảnh thẻ 3×4/4×6, ảnh sản phẩm sàn TMĐT và che thông tin nhạy cảm.",
  docs: "Chuyển đổi và xử lý tài liệu trực tiếp trên trình duyệt.",
  utils: "Ghép ảnh PDF, OCR tiếng Việt, tạo favicon ICO, tách lưới, ghép ảnh và xử lý hàng loạt.",
};

export const HOME_FAQ: { question: string; answer: string }[] = [
  {
    question: "Image Tools có miễn phí và có đóng watermark không?",
    answer:
      "Hoàn toàn miễn phí, không cần đăng ký tài khoản và không chèn bất kỳ watermark nào lên ảnh xuất ra. Các công cụ chạy trên trình duyệt không giới hạn lượt; các tác vụ AI dùng GPU Cloudflare có hạn mức miễn phí hàng ngày và tự đặt lại lúc 00:00 UTC.",
  },
  {
    question: "Ảnh tải lên có bị lưu trữ hay dùng để huấn luyện AI không?",
    answer:
      "Không. Phần lớn công cụ xử lý trực tiếp trên trình duyệt — ảnh không rời khỏi thiết bị của bạn. Với các công cụ dùng GPU Cloudflare (xoá nền AI, tăng độ nét AI, nén/chuyển đổi máy chủ), ảnh gốc bị xoá ngay sau khi xử lý và ảnh kết quả tự động xoá sau tối đa 24 giờ.",
  },
  {
    question: "Những công cụ nào chạy hoàn toàn trên máy mà không tốn lượt?",
    answer:
      "Nén ảnh theo KB, cắt ảnh, nắn thẳng, chỉnh phối cảnh, chỉnh màu & lớp điều chỉnh Curves/HSL/LUT, thiết kế đa lớp (Edit), Clone Stamp, Vá mụn, Retouch chân dung, Làm mờ khuôn mặt, Che thông tin, Ghép ảnh PDF, OCR tiếng Việt, Xuất ICO/BMP, Tách lưới, Ghép ảnh và Batch Recipe client đều chạy 100% cục bộ.",
  },
  {
    question: "Ứng dụng hỗ trợ những định dạng ảnh và xuất file nào?",
    answer:
      "Hỗ trợ đọc JPG, PNG, WebP, AVIF, SVG và ảnh HEIC từ iPhone. Bạn có thể xuất JPG, PNG, WebP, AVIF, ICO, BMP, SVG, tài liệu PDF nhiều trang (gồm khổ in 300 DPI), gói ZIP tải hàng loạt và định dạng dự án .itdesign.",
  },
  {
    question: "Làm sao để dùng Trợ lý AI chỉnh ảnh theo yêu cầu?",
    answer:
      "Mở Editor và nhấn Ctrl/Cmd+K để mở Trợ lý AI. Bạn dùng Google Gemini API key cá nhân (BYOK); key được mã hoá bằng passphrase và chỉ lưu trong trình duyệt, gọi trực tiếp Google Gemini API mà không đi qua máy chủ Image Tools.",
  },
  {
    question: "Image Tools có tạo được ảnh thẻ chuẩn in và ảnh sản phẩm Shopee/TikTok không?",
    answer:
      "Có. Công cụ Ảnh thẻ tự tách nền, thay nền trắng/xanh/đỏ, cắt đúng khổ 3×4, 4×6, 2×3 hoặc hộ chiếu và xuất sẵn khổ giấy in PDF 10×15 cm chuẩn 300 DPI. Công cụ Ảnh sản phẩm tự đưa về nền trắng 1:1 chuẩn Shopee, Lazada, Tiki (1000×1000) và TikTok Shop (1080×1080).",
  },
];

const TOOL_META_BY_ID: Record<string, { title: string; description: string }> = {
  edit: {
    title: "Chỉnh sửa & thiết kế ảnh đa lớp online miễn phí | Image Tools",
    description:
      "Chỉnh ảnh trực tiếp trên trình duyệt: thêm chữ, chữ cong, logo, mã QR, hình dạng, sticker, 4 loại bút vẽ, layer mask, mẫu thiết kế đa trang và Brand Kit — miễn phí, 0 lượt.",
  },
  compress: {
    title: "Nén ảnh JPG, PNG, WebP, AVIF online giữ độ nét | Image Tools",
    description:
      "Giảm dung lượng ảnh nhanh chóng mà vẫn giữ độ nét. Hỗ trợ xuất JPEG, WebP, AVIF và tự động loại bỏ EXIF/GPS bảo vệ quyền riêng tư.",
  },
  "target-kb": {
    title: "Nén ảnh theo KB (100KB, 200KB, 500KB) trên trình duyệt | Image Tools",
    description:
      "Đặt chính xác dung lượng mục tiêu theo KB để nộp hồ sơ, cổng dịch vụ công hay đăng web. Nén cục bộ 100% trên trình duyệt, không gửi ảnh đi đâu.",
  },
  convert: {
    title: "Đổi định dạng ảnh JPG, PNG, WebP, AVIF, HEIC miễn phí | Image Tools",
    description:
      "Chuyển đổi qua lại giữa JPG, PNG, WebP, AVIF và chuyển ảnh HEIC từ iPhone sang định dạng phổ biến, tuỳ chọn giữ hoặc xoá EXIF.",
  },
  resize: {
    title: "Đổi kích thước ảnh (Resize) online đúng pixel | Image Tools",
    description:
      "Resize ảnh theo chiều rộng, chiều cao hoặc tỉ lệ khung (scale-down, contain, cover, pad) kèm preset ảnh thẻ, Instagram, Facebook, YouTube.",
  },
  "canvas-size": {
    title: "Đổi kích thước khung Canvas không kéo giãn ảnh | Image Tools",
    description:
      "Mở rộng hoặc thu hẹp vùng canvas theo pixel với điểm neo 9 hướng, giữ nguyên độ nét ảnh gốc và toàn bộ các layer trên trình duyệt.",
  },
  crop: {
    title: "Cắt ảnh online, nắn thẳng đường chân trời & phối cảnh | Image Tools",
    description:
      "Kéo khung cắt ảnh tự do hoặc theo tỉ lệ chuẩn, xoay nắn thẳng -45° đến +45° và chỉnh phối cảnh 4 góc trực tiếp trên trình duyệt — 0 lượt.",
  },
  trim: {
    title: "Cắt viền trắng & viền đồng màu tự động cho ảnh | Image Tools",
    description:
      "Tự động loại bỏ khoảng trắng hoặc nền đồng màu dư thừa quanh ảnh scan, logo và ảnh sản phẩm với độ nhạy màu tuỳ chỉnh.",
  },
  adjust: {
    title: "Chỉnh màu ảnh online: Filter, Curves, Levels, HSL & LUT | Image Tools",
    description:
      "Chỉnh độ sáng, tương phản, bão hoà, nhiệt độ màu, xem Histogram RGB, dùng lớp điều chỉnh Curves/Levels/HSL và nhập file màu LUT .cube ngay trên trình duyệt.",
  },
  "remove-bg": {
    title: "Xoá nền ảnh bằng AI miễn phí — Xuất PNG trong suốt | Image Tools",
    description:
      "Tách chủ thể khỏi nền chính xác bằng AI BiRefNet, xuất PNG trong suốt không watermark hoặc thay nền màu, gradient, bokeh và nền studio ngay trên trình duyệt.",
  },
  upscale: {
    title: "Tăng độ nét & làm rõ ảnh mờ 2×, 4× bằng AI miễn phí | Image Tools",
    description:
      "Phóng to ảnh 2× hoặc 4× bằng AI ESRGAN, khôi phục chi tiết sắc nét cho ảnh nhỏ, ảnh cũ hoặc ảnh bị mờ mà không cần đăng nhập.",
  },
  "id-photo": {
    title: "Tạo ảnh thẻ 3×4, 4×6, hộ chiếu online & xuất PDF in 300 DPI | Image Tools",
    description:
      "Tự tách nền, đổi phông trắng/xanh/đỏ, căn khuôn mặt đúng chuẩn 3×4, 4×6, 2×3, hộ chiếu và ghép sẵn trang PDF 10×15 cm để mang đi in ngay.",
  },
  "product-photo": {
    title: "Tạo ảnh sản phẩm nền trắng 1:1 chuẩn Shopee, Lazada, TikTok | Image Tools",
    description:
      "Tách nền bằng AI và căn giữa sản phẩm trên nền trắng chuẩn 1000×1000 (Shopee, Lazada, Tiki) hoặc 1080×1080 (TikTok Shop) không làm méo hình.",
  },
  inpaint: {
    title: "Xoá vật thể thừa, xoá người trong ảnh bằng AI miễn phí | Image Tools",
    description:
      "Tô vùng vật thể hoặc chữ cần xoá, AI tự động lấp đầy hài hoà với phông nền xung quanh trực tiếp trên trình duyệt — không cần tài khoản.",
  },
  clone: {
    title: "Clone Stamp online — Nhân bản vùng ảnh không phá ảnh gốc | Image Tools",
    description:
      "Lấy mẫu bằng Alt + Click để nhân bản chi tiết hoặc che khuyết điểm trên ảnh. Mọi nét vẽ lưu vào layer Retouch riêng, dễ hoàn tác.",
  },
  retouch: {
    title: "Vá mụn, xoá vết bẩn & dây điện online (Spot Healing) | Image Tools",
    description:
      "Chấm hoặc kéo để xoá mụn, vết bụi, dây điện với thuật toán tự hoà màu biên trên layer Retouch không phá ảnh gốc, chạy 100% tại trình duyệt.",
  },
  portrait: {
    title: "Retouch chân dung online: mịn da, sáng mặt, xoá mắt đỏ | Image Tools",
    description:
      "Làm mịn da giữ chi tiết, sáng khuôn mặt/mắt, trắng răng, xoá mắt đỏ và xoá phông chân dung ngay trên trình duyệt bằng MediaPipe.",
  },
  "face-blur": {
    title: "Làm mờ khuôn mặt tự động trong ảnh trước khi chia sẻ | Image Tools",
    description:
      "AI MediaPipe tự phát hiện và làm mờ khuôn mặt trực tiếp trên máy bạn — ảnh không gửi lên máy chủ, bảo mật tuyệt đối và không tốn lượt.",
  },
  redact: {
    title: "Che thông tin nhạy cảm, biển số, số điện thoại trên ảnh | Image Tools",
    description:
      "Che nhanh số điện thoại, CCCD, địa chỉ, biển số xe bằng hộp đen, ô mosaic hoặc làm mờ trực tiếp trên trình duyệt — ảnh không rời thiết bị.",
  },
  "image-to-pdf": {
    title: "Ghép nhiều ảnh thành 1 file PDF A4 online miễn phí | Image Tools",
    description:
      "Chuyển và ghép nhiều ảnh JPG, PNG, WebP thành một file PDF A4 gọn nhẹ ngay trên trình duyệt, không tải ảnh lên máy chủ, không watermark.",
  },
  ocr: {
    title: "Trích chữ từ ảnh (OCR tiếng Việt) online miễn phí | Image Tools",
    description:
      "Nhận diện và copy văn bản tiếng Việt, tiếng Anh từ ảnh chụp tài liệu, hoá đơn, ảnh màn hình ngay trên trình duyệt bằng Tesseract.js.",
  },
  "icon-export": {
    title: "Tạo Favicon .ico nhiều kích thước & xuất ảnh BMP online | Image Tools",
    description:
      "Chuyển ảnh PNG/JPG/SVG thành favicon.ico đa kích thước cho website hoặc ảnh BMP 24-bit trực tiếp trên trình duyệt, miễn phí 100%.",
  },
  "grid-split": {
    title: "Tách ảnh thành lưới 3×3 & carousel Instagram tải về ZIP | Image Tools",
    description:
      "Cắt một bức ảnh lớn thành nhiều ô đều nhau để đăng lưới profile hoặc carousel Instagram và tải toàn bộ về trong một file ZIP.",
  },
  collage: {
    title: "Ghép nhiều ảnh thành 1 bức theo lưới online miễn phí | Image Tools",
    description:
      "Sắp xếp nhiều ảnh vào bố cục lưới tuỳ chỉnh khoảng cách, bo góc và màu nền ngay trên trình duyệt mà không cần cài phần mềm.",
  },
  canvas: {
    title: "Thêm nền màu, lề, khung viền & bóng đổ cho ảnh online | Image Tools",
    description:
      "Đổi tỉ lệ khung 1:1, 4:5, 16:9, thêm nền màu, viền, bo góc và bóng đổ đẹp mắt cho ảnh sản phẩm hoặc bài đăng mạng xã hội.",
  },
  utilities: {
    title: "Tiện ích ảnh online: PDF, OCR, ICO/BMP, tách lưới & ghép ảnh | Image Tools",
    description:
      "Tổng hợp 6 tiện ích ảnh chạy hoàn toàn trên trình duyệt: ghép ảnh PDF, trích chữ OCR tiếng Việt, tạo favicon ICO, tách lưới, ghép ảnh và tạo khung.",
  },
  batch: {
    title: "Xử lý ảnh hàng loạt (Batch Recipe) & xuất file ZIP | Image Tools",
    description:
      "Tạo chuỗi thao tác tự động (resize, chỉnh màu, watermark, nén KB, xoá nền) để xử lý hàng loạt nhiều ảnh cùng lúc và tải về file ZIP.",
  },
};

export function resolveClientMeta(pathname: string, activeToolId: string): ClientPageMeta {
  if (pathname === "/") {
    return {
      title: `Image Tools — ${TOOLS.length} công cụ xử lý & thiết kế ảnh miễn phí trên trình duyệt`,
      description:
        "27 công cụ xử lý ảnh miễn phí, không cần đăng nhập, không watermark: xoá nền AI, nén ảnh theo KB, ảnh thẻ 3×4, OCR tiếng Việt, ghép ảnh PDF, chỉnh màu LUT và thiết kế đa lớp ngay trên trình duyệt.",
      canonical: `${SITE_ORIGIN}/`,
      robots: DEFAULT_ROBOTS,
    };
  }

  if (pathname === "/privacy") {
    return {
      title: "Chính sách dữ liệu & quyền riêng tư | Image Tools",
      description:
        "Chính sách dữ liệu và quyền riêng tư của Image Tools: xử lý cục bộ trên trình duyệt là mặc định, ảnh gửi tới Cloudflare GPU tự động xoá sau 24 giờ, không tài khoản, không theo dõi.",
      canonical: `${SITE_ORIGIN}/privacy`,
      robots: DEFAULT_ROBOTS,
    };
  }

  if (pathname === "/licenses") {
    return {
      title: "Giấy phép mã nguồn mở & bên thứ ba | Image Tools",
      description:
        "Danh sách thư viện, font chữ và mô hình AI mã nguồn mở được sử dụng trong Image Tools cùng thông tin giấy phép đầy đủ.",
      canonical: `${SITE_ORIGIN}/licenses`,
      robots: DEFAULT_ROBOTS,
    };
  }

  if (pathname === "/history") {
    return {
      title: "Lịch sử xử lý ảnh | Image Tools",
      description:
        "Xem và tải lại các kết quả xử lý ảnh gần đây trên trình duyệt của bạn. Tệp trên máy chủ được giữ tối đa 24 giờ rồi tự xoá.",
      canonical: `${SITE_ORIGIN}/history`,
      robots: NOINDEX_ROBOTS,
    };
  }

  // /editor và /edit cùng là studio Edit — canonical về /edit.
  if (pathname === "/editor" || pathname === "/edit") {
    const entry = TOOL_META_BY_ID.edit!;
    return {
      title: entry.title,
      description: entry.description,
      canonical: `${SITE_ORIGIN}/edit`,
      robots: DEFAULT_ROBOTS,
    };
  }

  // /utilities đang dùng chung PdfPanel với /image-to-pdf — canonical về /image-to-pdf.
  if (pathname === "/utilities") {
    const entry = TOOL_META_BY_ID["image-to-pdf"]!;
    return {
      title: entry.title,
      description: entry.description,
      canonical: `${SITE_ORIGIN}/image-to-pdf`,
      robots: DEFAULT_ROBOTS,
    };
  }

  if (isEditorPath(pathname)) {
    const pathTool = toolByPath(pathname);
    const tool = pathTool ?? TOOLS.find((t) => t.id === activeToolId);
    const entry = tool ? TOOL_META_BY_ID[tool.id] : undefined;
    if (tool && entry) {
      return {
        title: entry.title,
        description: entry.description,
        canonical: `${SITE_ORIGIN}${pathname === "/editor" ? "/editor" : tool.path}`,
        robots: DEFAULT_ROBOTS,
      };
    }
    return {
      title: "Trình chỉnh sửa ảnh trực tuyến miễn phí | Image Tools",
      description:
        "Trình chỉnh sửa ảnh thống nhất trên trình duyệt: 27 công cụ nén, cắt, chỉnh màu LUT, xoá nền AI, vẽ tay, layer mask, mẫu thiết kế đa trang và xuất ZIP/PDF miễn phí.",
      canonical: `${SITE_ORIGIN}/editor`,
      robots: DEFAULT_ROBOTS,
    };
  }

  return {
    title: `Image Tools — ${TOOLS.length} công cụ xử lý & thiết kế ảnh miễn phí trên trình duyệt`,
    description:
      "27 công cụ xử lý ảnh và thiết kế đa lớp miễn phí ngay trên trình duyệt, không cần đăng nhập, không watermark.",
    canonical: `${SITE_ORIGIN}/`,
    robots: NOINDEX_ROBOTS,
  };
}

function setMetaTag(selector: string, content: string) {
  const el = document.querySelector(selector);
  if (el) el.setAttribute("content", content);
}

/** Đồng bộ title, description, canonical, robots và OG tags khi điều hướng trong SPA. */
export function usePageMeta(pathname: string, activeToolId: string) {
  useEffect(() => {
    const meta = resolveClientMeta(pathname, activeToolId);
    document.title = meta.title;
    setMetaTag('meta[name="description"]', meta.description);
    setMetaTag('meta[name="robots"]', meta.robots);
    setMetaTag('meta[property="og:title"]', meta.title);
    setMetaTag('meta[property="og:description"]', meta.description);
    setMetaTag('meta[property="og:url"]', meta.canonical);
    setMetaTag('meta[name="twitter:title"]', meta.title);
    setMetaTag('meta[name="twitter:description"]', meta.description);
    const canonical = document.querySelector('link[rel="canonical"]');
    if (canonical) canonical.setAttribute("href", meta.canonical);
  }, [pathname, activeToolId]);
}
