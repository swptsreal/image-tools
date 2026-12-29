export const SITE_ORIGIN = "https://image-tools.sonpt.dev";
export const SITE_NAME = "Image Tools";
export const OG_IMAGE_URL = `${SITE_ORIGIN}/og-image.png`;
export const DEFAULT_ROBOTS = "index, follow, max-image-preview:large, max-snippet:-1";
export const NOINDEX_ROBOTS = "noindex, follow";
export const SEO_LAST_MODIFIED = "2026-12-29";

export interface PageSeo {
  path: string;
  heading: string;
  title: string;
  description: string;
  robots: string;
  canonical: string;
  ogType: "website" | "article";
  jsonLd: Record<string, unknown>;
}

interface ToolSeoEntry {
  path: string;
  name: string;
  title: string;
  description: string;
  category: string;
}

export const FAQ_ITEMS: { question: string; answer: string }[] = [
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

export const TOOL_SEO_ENTRIES: ToolSeoEntry[] = [
  {
    path: "/edit",
    name: "Edit — Studio chỉnh sửa & thiết kế ảnh đa lớp",
    title: "Chỉnh sửa & thiết kế ảnh đa lớp online miễn phí | Image Tools",
    description:
      "Chỉnh ảnh trực tiếp trên trình duyệt: thêm chữ, chữ cong, logo, mã QR, hình dạng, sticker, 4 loại bút vẽ, layer mask, mẫu thiết kế đa trang và Brand Kit — miễn phí, 0 lượt.",
    category: "Xử lý & Thiết kế ảnh",
  },
  {
    path: "/compress-image",
    name: "Nén ảnh online",
    title: "Nén ảnh JPG, PNG, WebP, AVIF online giữ độ nét | Image Tools",
    description:
      "Giảm dung lượng ảnh nhanh chóng mà vẫn giữ độ nét. Hỗ trợ xuất JPEG, WebP, AVIF và tự động loại bỏ EXIF/GPS bảo vệ quyền riêng tư.",
    category: "Xử lý ảnh",
  },
  {
    path: "/compress-to-size",
    name: "Nén ảnh theo dung lượng KB",
    title: "Nén ảnh theo KB (100KB, 200KB, 500KB) trên trình duyệt | Image Tools",
    description:
      "Đặt chính xác dung lượng mục tiêu theo KB để nộp hồ sơ, cổng dịch vụ công hay đăng web. Nén cục bộ 100% trên trình duyệt, không gửi ảnh đi đâu.",
    category: "Xử lý ảnh",
  },
  {
    path: "/convert-image",
    name: "Đổi định dạng ảnh",
    title: "Đổi định dạng ảnh JPG, PNG, WebP, AVIF, HEIC miễn phí | Image Tools",
    description:
      "Chuyển đổi qua lại giữa JPG, PNG, WebP, AVIF và chuyển ảnh HEIC từ iPhone sang định dạng phổ biến, tuỳ chọn giữ hoặc xoá EXIF.",
    category: "Xử lý ảnh",
  },
  {
    path: "/resize-image",
    name: "Đổi kích thước ảnh (Resize & Transform)",
    title: "Đổi kích thước ảnh (Resize) online đúng pixel | Image Tools",
    description:
      "Resize ảnh theo chiều rộng, chiều cao hoặc tỉ lệ khung (scale-down, contain, cover, pad) kèm preset ảnh thẻ, Instagram, Facebook, YouTube.",
    category: "Xử lý ảnh",
  },
  {
    path: "/canvas-size",
    name: "Chỉnh kích thước Canvas",
    title: "Đổi kích thước khung Canvas không kéo giãn ảnh | Image Tools",
    description:
      "Mở rộng hoặc thu hẹp vùng canvas theo pixel với điểm neo 9 hướng, giữ nguyên độ nét ảnh gốc và toàn bộ các layer trên trình duyệt.",
    category: "Xử lý ảnh",
  },
  {
    path: "/crop-image",
    name: "Cắt ảnh, nắn thẳng & phối cảnh",
    title: "Cắt ảnh online, nắn thẳng đường chân trời & phối cảnh | Image Tools",
    description:
      "Kéo khung cắt ảnh tự do hoặc theo tỉ lệ chuẩn, xoay nắn thẳng -45° đến +45° và chỉnh phối cảnh 4 góc trực tiếp trên trình duyệt — 0 lượt.",
    category: "Xử lý ảnh",
  },
  {
    path: "/trim-image",
    name: "Cắt viền trắng tự động",
    title: "Cắt viền trắng & viền đồng màu tự động cho ảnh | Image Tools",
    description:
      "Tự động loại bỏ khoảng trắng hoặc nền đồng màu dư thừa quanh ảnh scan, logo và ảnh sản phẩm với độ nhạy màu tuỳ chỉnh.",
    category: "Xử lý ảnh",
  },
  {
    path: "/adjust-image",
    name: "Chỉnh màu, bộ lọc & LUT",
    title: "Chỉnh màu ảnh online: Filter, Curves, Levels, HSL & LUT | Image Tools",
    description:
      "Chỉnh độ sáng, tương phản, bão hoà, nhiệt độ màu, xem Histogram RGB, dùng lớp điều chỉnh Curves/Levels/HSL và nhập file màu LUT .cube ngay trên trình duyệt.",
    category: "Xử lý ảnh",
  },
  {
    path: "/remove-background",
    name: "Xoá nền & thay nền ảnh AI",
    title: "Xoá nền ảnh bằng AI miễn phí — Xuất PNG trong suốt | Image Tools",
    description:
      "Tách chủ thể khỏi nền chính xác bằng AI BiRefNet, xuất PNG trong suốt không watermark hoặc thay nền màu, gradient, bokeh và nền studio ngay trên trình duyệt.",
    category: "Công cụ AI",
  },
  {
    path: "/upscale",
    name: "Tăng độ nét ảnh bằng AI (Upscale)",
    title: "Tăng độ nét & làm rõ ảnh mờ 2×, 4× bằng AI miễn phí | Image Tools",
    description:
      "Phóng to ảnh 2× hoặc 4× bằng AI ESRGAN, khôi phục chi tiết sắc nét cho ảnh nhỏ, ảnh cũ hoặc ảnh bị mờ mà không cần đăng nhập.",
    category: "Công cụ AI",
  },
  {
    path: "/id-photo",
    name: "Tạo ảnh thẻ 3×4, 4×6 & hộ chiếu",
    title: "Tạo ảnh thẻ 3×4, 4×6, hộ chiếu online & xuất PDF in 300 DPI | Image Tools",
    description:
      "Tự tách nền, đổi phông trắng/xanh/đỏ, căn khuôn mặt đúng chuẩn 3×4, 4×6, 2×3, hộ chiếu và ghép sẵn trang PDF 10×15 cm để mang đi in ngay.",
    category: "Chuyên dụng",
  },
  {
    path: "/product-photo",
    name: "Tạo ảnh sản phẩm Shopee, Lazada, TikTok",
    title: "Tạo ảnh sản phẩm nền trắng 1:1 chuẩn Shopee, Lazada, TikTok | Image Tools",
    description:
      "Tách nền bằng AI và căn giữa sản phẩm trên nền trắng chuẩn 1000×1000 (Shopee, Lazada, Tiki) hoặc 1080×1080 (TikTok Shop) không làm méo hình.",
    category: "Chuyên dụng",
  },
  {
    path: "/inpaint",
    name: "Xoá vật thể thừa trong ảnh (AI)",
    title: "Xoá vật thể thừa, xoá người trong ảnh bằng AI miễn phí | Image Tools",
    description:
      "Tô vùng vật thể hoặc chữ cần xoá, AI tự động lấp đầy hài hoà với phông nền xung quanh trực tiếp trên trình duyệt — không cần tài khoản.",
    category: "Công cụ AI",
  },
  {
    path: "/clone",
    name: "Clone Stamp — Nhân bản vùng ảnh",
    title: "Clone Stamp online — Nhân bản vùng ảnh không phá ảnh gốc | Image Tools",
    description:
      "Lấy mẫu bằng Alt + Click để nhân bản chi tiết hoặc che khuyết điểm trên ảnh. Mọi nét vẽ lưu vào layer Retouch riêng, dễ hoàn tác.",
    category: "Xử lý ảnh",
  },
  {
    path: "/retouch",
    name: "Vá mụn & xoá khuyết điểm (Spot Healing)",
    title: "Vá mụn, xoá vết bẩn & dây điện online (Spot Healing) | Image Tools",
    description:
      "Chấm hoặc kéo để xoá mụn, vết bụi, dây điện với thuật toán tự hoà màu biên trên layer Retouch không phá ảnh gốc, chạy 100% tại trình duyệt.",
    category: "Công cụ AI",
  },
  {
    path: "/portrait-retouch",
    name: "Retouch chân dung",
    title: "Retouch chân dung online: mịn da, sáng mặt, xoá mắt đỏ | Image Tools",
    description:
      "Làm mịn da giữ chi tiết, sáng khuôn mặt/mắt, trắng răng, xoá mắt đỏ và xoá phông chân dung ngay trên trình duyệt bằng MediaPipe.",
    category: "Công cụ AI",
  },
  {
    path: "/face-blur",
    name: "Làm mờ khuôn mặt tự động",
    title: "Làm mờ khuôn mặt tự động trong ảnh trước khi chia sẻ | Image Tools",
    description:
      "AI MediaPipe tự phát hiện và làm mờ khuôn mặt trực tiếp trên máy bạn — ảnh không gửi lên máy chủ, bảo mật tuyệt đối và không tốn lượt.",
    category: "Công cụ AI",
  },
  {
    path: "/redact",
    name: "Che thông tin nhạy cảm",
    title: "Che thông tin nhạy cảm, biển số, số điện thoại trên ảnh | Image Tools",
    description:
      "Che nhanh số điện thoại, CCCD, địa chỉ, biển số xe bằng hộp đen, ô mosaic hoặc làm mờ trực tiếp trên trình duyệt — ảnh không rời thiết bị.",
    category: "Chuyên dụng",
  },
  {
    path: "/image-to-pdf",
    name: "Ghép nhiều ảnh thành PDF",
    title: "Ghép nhiều ảnh thành 1 file PDF A4 online miễn phí | Image Tools",
    description:
      "Chuyển và ghép nhiều ảnh JPG, PNG, WebP thành một file PDF A4 gọn nhẹ ngay trên trình duyệt, không tải ảnh lên máy chủ, không watermark.",
    category: "Tiện ích",
  },
  {
    path: "/ocr",
    name: "Trích xuất chữ từ ảnh (OCR tiếng Việt)",
    title: "Trích chữ từ ảnh (OCR tiếng Việt) online miễn phí | Image Tools",
    description:
      "Nhận diện và copy văn bản tiếng Việt, tiếng Anh từ ảnh chụp tài liệu, hoá đơn, ảnh màn hình ngay trên trình duyệt bằng Tesseract.js.",
    category: "Tiện ích",
  },
  {
    path: "/icon-export",
    name: "Tạo Favicon .ico & xuất BMP",
    title: "Tạo Favicon .ico nhiều kích thước & xuất ảnh BMP online | Image Tools",
    description:
      "Chuyển ảnh PNG/JPG/SVG thành favicon.ico đa kích thước cho website hoặc ảnh BMP 24-bit trực tiếp trên trình duyệt, miễn phí 100%.",
    category: "Tiện ích",
  },
  {
    path: "/grid-split",
    name: "Tách ảnh thành lưới Instagram",
    title: "Tách ảnh thành lưới 3×3 & carousel Instagram tải về ZIP | Image Tools",
    description:
      "Cắt một bức ảnh lớn thành nhiều ô đều nhau để đăng lưới profile hoặc carousel Instagram và tải toàn bộ về trong một file ZIP.",
    category: "Tiện ích",
  },
  {
    path: "/collage",
    name: "Ghép nhiều ảnh theo lưới (Collage)",
    title: "Ghép nhiều ảnh thành 1 bức theo lưới online miễn phí | Image Tools",
    description:
      "Sắp xếp nhiều ảnh vào bố cục lưới tuỳ chỉnh khoảng cách, bo góc và màu nền ngay trên trình duyệt mà không cần cài phần mềm.",
    category: "Tiện ích",
  },
  {
    path: "/canvas",
    name: "Thêm nền & khung viền ảnh",
    title: "Thêm nền màu, lề, khung viền & bóng đổ cho ảnh online | Image Tools",
    description:
      "Đổi tỉ lệ khung 1:1, 4:5, 16:9, thêm nền màu, viền, bo góc và bóng đổ đẹp mắt cho ảnh sản phẩm hoặc bài đăng mạng xã hội.",
    category: "Tiện ích",
  },
  {
    path: "/utilities",
    name: "Bộ tiện ích ảnh trình duyệt",
    title: "Tiện ích ảnh online: PDF, OCR, ICO/BMP, tách lưới & ghép ảnh | Image Tools",
    description:
      "Tổng hợp 6 tiện ích ảnh chạy hoàn toàn trên trình duyệt: ghép ảnh PDF, trích chữ OCR tiếng Việt, tạo favicon ICO, tách lưới, ghép ảnh và tạo khung.",
    category: "Tiện ích",
  },
  {
    path: "/batch-recipe",
    name: "Batch Recipe — Xử lý ảnh hàng loạt",
    title: "Xử lý ảnh hàng loạt (Batch Recipe) & xuất file ZIP | Image Tools",
    description:
      "Tạo chuỗi thao tác tự động (resize, chỉnh màu, watermark, nén KB, xoá nền) để xử lý hàng loạt nhiều ảnh cùng lúc và tải về file ZIP.",
    category: "Tiện ích",
  },
];

export const ALIAS_REDIRECTS: Record<string, string> = {
  "/watermark": "/edit",
  "/watermark-logo": "/edit",
  "/compose": "/edit",
  "/rotate-image": "/edit",
  "/pipeline": "/id-photo",
  "/transform": "/resize-image",
  "/utilities": "/image-to-pdf",
};

const TOOL_BY_PATH = new Map<string, ToolSeoEntry>(
  TOOL_SEO_ENTRIES.map((entry) => [entry.path, entry]),
);

function buildHomeJsonLd(): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${SITE_ORIGIN}/#website`,
        url: `${SITE_ORIGIN}/`,
        name: SITE_NAME,
        inLanguage: "vi",
        description:
          "27 công cụ xử lý ảnh và studio thiết kế đa lớp miễn phí ngay trên trình duyệt, không cần đăng nhập.",
      },
      {
        "@type": "WebApplication",
        "@id": `${SITE_ORIGIN}/#app`,
        name: SITE_NAME,
        url: `${SITE_ORIGIN}/`,
        applicationCategory: "MultimediaApplication",
        applicationSubCategory: "Photo Editing & Graphic Design",
        operatingSystem: "Web Browser",
        browserRequirements: "Trình duyệt hiện đại hỗ trợ HTML5 Canvas và WebAssembly",
        inLanguage: "vi",
        isAccessibleForFree: true,
        image: OG_IMAGE_URL,
        description:
          "Bộ 27 công cụ xử lý & thiết kế ảnh miễn phí trên trình duyệt: nén ảnh theo KB, xoá nền AI, tăng độ nét AI, ảnh thẻ 3×4/4×6, ảnh sản phẩm TMĐT, OCR tiếng Việt, ghép ảnh PDF, chỉnh màu LUT, lớp layer & mẫu thiết kế đa trang.",
        offers: {
          "@type": "Offer",
          price: "0",
          priceCurrency: "VND",
        },
        featureList: [
          "Nén ảnh JPG, PNG, WebP, AVIF và nén chính xác theo dung lượng KB",
          "Xoá nền và thay nền ảnh bằng AI không watermark",
          "Tăng độ nét ảnh 2× và 4× bằng AI",
          "Tạo ảnh thẻ 3×4, 4×6, hộ chiếu kèm khổ in PDF 300 DPI",
          "Tạo ảnh sản phẩm nền trắng 1:1 chuẩn Shopee, Lazada, Tiki, TikTok Shop",
          "Studio chỉnh sửa đa lớp: Layer Mask, Curves, Levels, HSL, LUT .cube, Multi-page, Brand Kit, CSV Data Merge",
          "OCR tiếng Việt, ghép ảnh thành PDF, tạo Favicon ICO, tách lưới Instagram và xử lý hàng loạt Batch Recipe",
          "Ưu tiên xử lý 100% cục bộ trên trình duyệt để bảo vệ quyền riêng tư",
        ],
      },
      {
        "@type": "ItemList",
        "@id": `${SITE_ORIGIN}/#tools`,
        name: "Danh sách công cụ xử lý ảnh của Image Tools",
        numberOfItems: TOOL_SEO_ENTRIES.filter((tool) => tool.path !== "/utilities").length,
        itemListElement: TOOL_SEO_ENTRIES.filter((tool) => tool.path !== "/utilities").map(
          (tool, index) => ({
            "@type": "ListItem",
            position: index + 1,
            name: tool.name,
            url: `${SITE_ORIGIN}${tool.path}`,
          }),
        ),
      },
      {
        "@type": "FAQPage",
        "@id": `${SITE_ORIGIN}/#faq`,
        mainEntity: FAQ_ITEMS.map((item) => ({
          "@type": "Question",
          name: item.question,
          acceptedAnswer: {
            "@type": "Answer",
            text: item.answer,
          },
        })),
      },
    ],
  };
}

function buildToolJsonLd(tool: ToolSeoEntry): Record<string, unknown> {
  const url = `${SITE_ORIGIN}${tool.path}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "SoftwareApplication",
        name: `${tool.name} — ${SITE_NAME}`,
        url,
        applicationCategory: "MultimediaApplication",
        operatingSystem: "Web Browser",
        inLanguage: "vi",
        isAccessibleForFree: true,
        image: OG_IMAGE_URL,
        description: tool.description,
        offers: {
          "@type": "Offer",
          price: "0",
          priceCurrency: "VND",
        },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: SITE_NAME,
            item: `${SITE_ORIGIN}/`,
          },
          {
            "@type": "ListItem",
            position: 2,
            name: tool.name,
            item: url,
          },
        ],
      },
    ],
  };
}

function toolPageSeo(tool: ToolSeoEntry): PageSeo {
  return {
    path: tool.path,
    heading: tool.name,
    title: tool.title,
    description: tool.description,
    robots: DEFAULT_ROBOTS,
    canonical: `${SITE_ORIGIN}${tool.path}`,
    ogType: "website",
    jsonLd: buildToolJsonLd(tool),
  };
}

function buildStaticPageJsonLd(path: string, name: string, description: string): Record<string, unknown> {
  const url = `${SITE_ORIGIN}${path}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        name,
        url,
        description,
        inLanguage: "vi",
        isPartOf: { "@id": `${SITE_ORIGIN}/#website` },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: SITE_NAME,
            item: `${SITE_ORIGIN}/`,
          },
          {
            "@type": "ListItem",
            position: 2,
            name,
            item: url,
          },
        ],
      },
    ],
  };
}

export function normalizePathname(pathname: string): string {
  if (!pathname || pathname === "/index.html") return "/";
  if (pathname.length > 1 && pathname.endsWith("/")) return pathname.slice(0, -1);
  return pathname;
}

export function resolveSeo(rawPathname: string): PageSeo {
  const path = normalizePathname(rawPathname);

  if (path === "/") {
    return {
      path: "/",
      heading: "27 công cụ xử lý & thiết kế ảnh miễn phí trên trình duyệt",
      title: "Image Tools — 27 công cụ xử lý & thiết kế ảnh miễn phí trên trình duyệt",
      description:
        "27 công cụ xử lý ảnh miễn phí, không cần đăng nhập, không watermark: xoá nền AI, nén ảnh theo KB, ảnh thẻ 3×4, OCR tiếng Việt, ghép ảnh PDF, chỉnh màu LUT và thiết kế đa lớp ngay trên trình duyệt.",
      robots: DEFAULT_ROBOTS,
      canonical: `${SITE_ORIGIN}/`,
      ogType: "website",
      jsonLd: buildHomeJsonLd(),
    };
  }

  // /editor và /edit cùng mở studio Edit — gom canonical về /edit để tránh trùng nội dung.
  if (path === "/editor" || path === "/edit") {
    const editTool = TOOL_BY_PATH.get("/edit");
    if (editTool) return toolPageSeo(editTool);
  }

  // /utilities đang render cùng PdfPanel với /image-to-pdf — gom canonical.
  if (path === "/utilities") {
    const pdfTool = TOOL_BY_PATH.get("/image-to-pdf");
    if (pdfTool) return toolPageSeo(pdfTool);
  }

  if (path === "/privacy") {
    const desc =
      "Chính sách dữ liệu và quyền riêng tư của Image Tools: xử lý cục bộ trên trình duyệt là mặc định, ảnh gửi tới Cloudflare GPU tự động xoá sau 24 giờ, không tài khoản, không theo dõi.";
    return {
      path: "/privacy",
      heading: "Chính sách dữ liệu & quyền riêng tư",
      title: "Chính sách dữ liệu & quyền riêng tư | Image Tools",
      description: desc,
      robots: DEFAULT_ROBOTS,
      canonical: `${SITE_ORIGIN}/privacy`,
      ogType: "article",
      jsonLd: buildStaticPageJsonLd("/privacy", "Chính sách dữ liệu", desc),
    };
  }

  if (path === "/licenses") {
    const desc =
      "Danh sách thư viện, font chữ và mô hình AI mã nguồn mở được sử dụng trong Image Tools cùng thông tin giấy phép đầy đủ.";
    return {
      path: "/licenses",
      heading: "Giấy phép mã nguồn mở & bên thứ ba",
      title: "Giấy phép mã nguồn mở & bên thứ ba | Image Tools",
      description: desc,
      robots: DEFAULT_ROBOTS,
      canonical: `${SITE_ORIGIN}/licenses`,
      ogType: "article",
      jsonLd: buildStaticPageJsonLd("/licenses", "Giấy phép bên thứ ba", desc),
    };
  }

  if (path === "/history") {
    const desc =
      "Xem và tải lại các kết quả xử lý ảnh gần đây trên trình duyệt của bạn. Tệp trên máy chủ được giữ tối đa 24 giờ rồi tự xoá.";
    return {
      path: "/history",
      heading: "Lịch sử xử lý ảnh",
      title: "Lịch sử xử lý ảnh | Image Tools",
      description: desc,
      robots: NOINDEX_ROBOTS,
      canonical: `${SITE_ORIGIN}/history`,
      ogType: "website",
      jsonLd: buildStaticPageJsonLd("/history", "Lịch sử", desc),
    };
  }

  const tool = TOOL_BY_PATH.get(path);
  if (tool) {
    return toolPageSeo(tool);
  }

  return {
    path: "/",
    heading: "Image Tools",
    title: "Image Tools — 27 công cụ xử lý & thiết kế ảnh miễn phí trên trình duyệt",
    description:
      "27 công cụ xử lý ảnh và thiết kế đa lớp miễn phí ngay trên trình duyệt, không cần đăng nhập, không watermark.",
    robots: NOINDEX_ROBOTS,
    canonical: `${SITE_ORIGIN}/`,
    ogType: "website",
    jsonLd: buildHomeJsonLd(),
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Nội dung tĩnh trong HTML ban đầu (trước khi React mount) cho crawler & trình duyệt tắt JS. */
export function buildPrerenderHtml(seo: PageSeo): string {
  const groups = new Map<string, ToolSeoEntry[]>();
  for (const tool of TOOL_SEO_ENTRIES) {
    if (tool.path === "/utilities") continue;
    const list = groups.get(tool.category) ?? [];
    list.push(tool);
    groups.set(tool.category, list);
  }
  const nav = [...groups.entries()]
    .map(
      ([category, tools]) =>
        `<div><h2>${escapeHtml(category)}</h2><ul>${tools
          .map(
            (tool) =>
              `<li><a href="${tool.path}">${escapeHtml(tool.name)}</a></li>`,
          )
          .join("")}</ul></div>`,
    )
    .join("");
  return `<main id="seo-prerender" class="seo-prerender">
  <p class="seo-prerender-brand"><a href="/">Image Tools</a></p>
  <h1>${escapeHtml(seo.heading)}</h1>
  <p class="seo-prerender-desc">${escapeHtml(seo.description)}</p>
  <p class="seo-prerender-meta">Miễn phí · Không cần đăng nhập · Không watermark · Ưu tiên xử lý trực tiếp trên trình duyệt</p>
  <nav aria-label="Danh sách công cụ xử lý ảnh">${nav}</nav>
  <nav aria-label="Liên kết khác">
    <a href="/">Trang chủ</a> ·
    <a href="/edit">Chỉnh sửa &amp; thiết kế ảnh</a> ·
    <a href="/privacy">Chính sách dữ liệu</a> ·
    <a href="/licenses">Giấy phép</a>
  </nav>
</main>`;
}

export function buildSitemapXml(): string {
  const staticUrls: { path: string; priority: string; changefreq: string }[] = [
    { path: "/", priority: "1.0", changefreq: "weekly" },
    ...TOOL_SEO_ENTRIES.filter((tool) => tool.path !== "/utilities").map((tool) => ({
      path: tool.path,
      priority:
        tool.path === "/edit" ||
        tool.path === "/remove-background" ||
        tool.path === "/compress-image" ||
        tool.path === "/id-photo"
          ? "0.9"
          : "0.8",
      changefreq: "monthly",
    })),
    { path: "/privacy", priority: "0.4", changefreq: "yearly" },
    { path: "/licenses", priority: "0.3", changefreq: "yearly" },
  ];

  const items = staticUrls
    .map(
      (entry) =>
        `  <url>\n    <loc>${SITE_ORIGIN}${entry.path}</loc>\n    <lastmod>${SEO_LAST_MODIFIED}</lastmod>\n    <changefreq>${entry.changefreq}</changefreq>\n    <priority>${entry.priority}</priority>\n  </url>`,
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items}\n</urlset>\n`;
}

export function serializeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
