import { stripLocalePrefix } from "../../shared/i18n/config";

export type Control =
  | {
      kind: "select";
      name: string;
      label: string;
      options: { value: string; label: string }[];
      default: string;
      hint?: string;
    }
  | {
      kind: "number";
      name: string;
      label: string;
      min?: number;
      max?: number;
      step?: number;
      default: number;
      suffix?: string;
      placeholder?: string;
    }
  | {
      kind: "range";
      name: string;
      label: string;
      min: number;
      max: number;
      step: number;
      default: number;
      suffix?: string;
      decimals?: number;
    }
  | {
      kind: "text";
      name: string;
      label: string;
      default: string;
      placeholder?: string;
      maxLength?: number;
      hint?: string;
    }
  | { kind: "color"; name: string; label: string; default: string }
  | { kind: "toggle"; name: string; label: string; default: boolean; hint?: string };

export type ToolGroup = "basic" | "ai" | "special" | "docs" | "utils";

export type ClientPageId =
  | "pdf"
  | "icon"
  | "grid"
  | "collage"
  | "ocr"
  | "face-blur"
  | "inpaint"
  | "target-kb"
  | "adjust"
  | "redact"
  | "canvas"
  | "canvas-size"
  | "crop"
  | "compose"
  | "clone"
  | "retouch"
  | "portrait"
  | "batch";

export interface ToolDef {
  id: string;
  path: string;
  title: string;
  short: string;
  blurb: string;
  accept: string;
  group: ToolGroup;
  /** Ẩn khỏi rail/home; vẫn dùng được qua route hoặc tab nội bộ. */
  hidden?: boolean;
  controls: Control[];
  badge?: string;
  note?: string;
  /** Tool chạy hoàn toàn ở trình duyệt, không gọi API. */
  clientPage?: ClientPageId;
}

export const GROUP_LABELS: Record<ToolGroup, string> = {
  basic: "Xử lý ảnh",
  ai: "AI",
  special: "Chuyên dụng",
  docs: "Tài liệu",
  utils: "Tiện ích",
};

export const GROUP_ORDER: ToolGroup[] = ["basic", "ai", "special", "docs", "utils"];

/** 4 tool nhanh nằm ở toolbar ngang, không lặp lại ở rail dọc. */
export const QUICK_TOOL_IDS = [
  "compress",
  "resize",
  "crop",
  "adjust",
];

/** Công cụ mở mặc định khi chưa có lựa chọn trước đó. */
export const DEFAULT_TOOL_ID = "edit";

export const TOOLS: ToolDef[] = [
  {
    id: "compress",
    path: "/compress-image",
    title: "Nén ảnh",
    short: "Nén",
    blurb: "Giảm dung lượng, giữ độ nét. Chọn mức nén phù hợp với mục đích sử dụng.",
    accept: "image/*",
    group: "basic",
    controls: [
      {
        kind: "select",
        name: "quality",
        label: "Mức nén",
        default: "balanced",
        options: [
          { value: "high", label: "Nhẹ — chất lượng cao" },
          { value: "balanced", label: "Cân bằng — khuyên dùng" },
          { value: "max", label: "Tối đa — dung lượng nhỏ nhất" },
        ],
      },
      {
        kind: "select",
        name: "format",
        label: "Định dạng xuất",
        default: "auto",
        options: [
          { value: "auto", label: "Giữ nguyên" },
          { value: "jpeg", label: "JPEG" },
          { value: "webp", label: "WebP" },
          { value: "avif", label: "AVIF (≤ 1200px)" },
        ],
      },
    ],
    note: "Metadata (EXIF/GPS) luôn bị loại bỏ khi nén lại.",
  },
  {
    id: "target-kb",
    path: "/compress-to-size",
    title: "Nén theo KB",
    short: "Nén KB",
    blurb: "Đặt dung lượng mục tiêu (ví dụ 200 KB) và nén ngay trên trình duyệt.",
    accept: "image/*",
    group: "basic",
    hidden: true,
    clientPage: "target-kb",
    controls: [],
    note: "Chạy hoàn toàn trong trình duyệt — không gửi ảnh, không tốn lượt.",
  },
  {
    id: "convert",
    path: "/convert-image",
    title: "Đổi định dạng",
    short: "Chuyển đổi",
    blurb: "Chuyển giữa JPG, PNG, WebP, AVIF. Ảnh HEIC từ iPhone được hỗ trợ.",
    accept: "image/*,.heic,.heif",
    group: "basic",
    hidden: true,
    controls: [
      {
        kind: "select",
        name: "format",
        label: "Định dạng đích",
        default: "jpeg",
        options: [
          { value: "jpeg", label: "JPEG" },
          { value: "png", label: "PNG" },
          { value: "webp", label: "WebP" },
          { value: "avif", label: "AVIF (≤ 1200px)" },
        ],
      },
      {
        kind: "toggle",
        name: "keepExif",
        label: "Giữ metadata EXIF",
        default: false,
        hint: "Bao gồm cả vị trí GPS — chỉ bật khi thực sự cần.",
      },
    ],
  },
  {
    id: "resize",
    path: "/resize-image",
    title: "Transform",
    short: "Transform",
    blurb: "Đổi kích thước ảnh, chỉnh kích thước canvas, cắt viền trắng, tạo ảnh thẻ 3×4/4×6 và ảnh sản phẩm.",
    accept: "image/*",
    group: "basic",
    controls: [
      { kind: "number", name: "width", label: "Chiều rộng", min: 1, max: 12000, default: 0, suffix: "px", placeholder: "Tự động" },
      { kind: "number", name: "height", label: "Chiều cao", min: 1, max: 12000, default: 0, suffix: "px", placeholder: "Tự động" },
      {
        kind: "select",
        name: "fit",
        label: "Cách xử lý",
        default: "scale-down",
        options: [
          { value: "scale-down", label: "Thu nhỏ, giữ tỷ lệ" },
          { value: "contain", label: "Vừa khung, giữ tỷ lệ" },
          { value: "cover", label: "Lấp đầy khung (cắt bớt)" },
          { value: "pad", label: "Vừa khung, thêm nền" },
        ],
      },
    ],
  },
  {
    id: "canvas-size",
    path: "/canvas-size",
    title: "Kích thước canvas",
    short: "Canvas",
    blurb: "Mở rộng hoặc thu hẹp khung canvas theo pixel mà không kéo giãn ảnh gốc — giữ nguyên mọi layer.",
    accept: "image/*",
    group: "basic",
    hidden: true,
    clientPage: "canvas-size",
    controls: [],
    note: "Chạy trên trình duyệt — 0 lượt, tự dịch chuyển mọi layer theo điểm neo.",
  },
  {
    id: "crop",
    path: "/crop-image",
    title: "Cắt ảnh",
    short: "Crop",
    blurb: "Kéo khung crop tự do, chọn tỉ lệ, xem kích thước thật ngay trên ảnh.",
    accept: "image/*",
    group: "basic",
    clientPage: "crop",
    controls: [],
    note: "Crop chạy hoàn toàn trên trình duyệt — 0 lượt, giữ đúng vùng đã kéo.",
  },
  {
    id: "trim",
    path: "/trim-image",
    title: "Cắt viền trắng",
    short: "Cắt viền",
    blurb: "Tự động bỏ viền trắng/đồng màu quanh ảnh — hợp ảnh scan, ảnh sản phẩm.",
    accept: "image/*",
    group: "basic",
    hidden: true,
    controls: [
      { kind: "range", name: "tolerance", label: "Độ nhạy màu viền", min: 0, max: 60, step: 1, default: 12 },
      { kind: "range", name: "keep", label: "Giữ lại viền", min: 0, max: 20, step: 1, default: 0, suffix: "px" },
    ],
    note: "Độ nhạy cao hơn sẽ cắt mạnh hơn, nhưng có thể ăn vào vùng gần giống màu viền.",
  },
  {
    id: "adjust",
    path: "/adjust-image",
    title: "Chỉnh màu & filter",
    short: "Chỉnh màu",
    blurb: "Kéo slider sáng, tương phản, bão hoà, nhiệt độ và filter — xem ngay trên ảnh.",
    accept: "image/*",
    group: "basic",
    clientPage: "adjust",
    controls: [],
    note: "Chạy trên trình duyệt, 0 lượt. Preview giảm còn 1400px, bản áp dụng giữ full độ phân giải.",
  },
  {
    id: "remove-bg",
    path: "/remove-background",
    title: "Xoá nền",
    short: "Xoá nền",
    blurb: "Tách chủ thể khỏi nền bằng AI. Xuất PNG trong suốt hoặc thay nền màu.",
    accept: "image/*",
    group: "ai",
    badge: "AI",
    controls: [
      {
        kind: "select",
        name: "background",
        label: "Nền",
        default: "transparent",
        options: [
          { value: "transparent", label: "Trong suốt (PNG)" },
          { value: "white", label: "Trắng" },
          { value: "blue", label: "Xanh dương" },
          { value: "lightblue", label: "Xanh nhạt" },
          { value: "red", label: "Đỏ" },
        ],
      },
    ],
    note: "Kết quả tốt nhất với ảnh có chủ thể rõ ràng, tương phản với nền.",
  },
  {
    id: "upscale",
    path: "/upscale",
    title: "Tăng độ nét (AI)",
    short: "Upscale",
    blurb: "Phóng to 2× hoặc 4× bằng AI, khôi phục chi tiết cho ảnh nhỏ hoặc bị mờ.",
    accept: "image/*",
    group: "ai",
    badge: "AI",
    controls: [
      {
        kind: "select",
        name: "factor",
        label: "Mức phóng",
        default: "2",
        options: [
          { value: "2", label: "2×" },
          { value: "4", label: "4×" },
        ],
      },
    ],
    note: "Hỗ trợ ảnh JPG, PNG, WebP, tối đa 2000x2000 sau khi phóng.",
  },
  {
    id: "id-photo",
    path: "/id-photo",
    title: "Ảnh thẻ",
    short: "Ảnh thẻ",
    blurb: "Tách nền, thay nền màu và cắt đúng khổ ảnh thẻ, kèm khổ in 10×15 cm.",
    accept: "image/*",
    group: "special",
    hidden: true,
    badge: "AI",
    controls: [
      {
        kind: "select",
        name: "size",
        label: "Khổ ảnh",
        default: "3x4",
        options: [
          { value: "3x4", label: "3×4 cm (354×472 px)" },
          { value: "4x6", label: "4×6 cm (472×709 px)" },
          { value: "2x3", label: "2×3 cm (236×354 px)" },
          { value: "passport", label: "Hộ chiếu (413×531 px)" },
        ],
      },
      {
        kind: "select",
        name: "background",
        label: "Nền",
        default: "white",
        options: [
          { value: "white", label: "Trắng" },
          { value: "blue", label: "Xanh dương" },
          { value: "lightblue", label: "Xanh nhạt" },
          { value: "red", label: "Đỏ" },
          { value: "transparent", label: "Trong suốt (PNG)" },
        ],
      },
      { kind: "range", name: "zoom", label: "Căn khuôn mặt", min: 0, max: 100, step: 5, default: 40, suffix: "%" },
    ],
    note: "Kết quả đúng kích thước pixel. Bấm «Khổ in PDF» để in 10×15 cm đúng 300 DPI.",
  },
  {
    id: "product-photo",
    path: "/product-photo",
    title: "Ảnh sản phẩm",
    short: "Ảnh sản phẩm",
    blurb: "Tách nền, đưa về nền trắng và vuông 1:1 theo chuẩn sàn thương mại điện tử.",
    accept: "image/*",
    group: "special",
    hidden: true,
    badge: "AI",
    controls: [
      {
        kind: "select",
        name: "platform",
        label: "Chuẩn sàn",
        default: "shopee",
        options: [
          { value: "shopee", label: "Shopee — 1000×1000" },
          { value: "lazada", label: "Lazada — 1000×1000" },
          { value: "tiki", label: "Tiki — 1000×1000" },
          { value: "tiktok", label: "TikTok Shop — 1080×1080" },
        ],
      },
    ],
    note: "Ảnh được pad nền trắng, không kéo giãn sản phẩm.",
  },
  {
    id: "edit",
    path: "/edit",
    title: "Edit",
    short: "Edit",
    blurb: "Chỉnh ảnh trực tiếp: chữ, logo, hình, sticker, 4 loại bút, tẩy, template.",
    accept: "image/*",
    group: "basic",
    clientPage: "compose",
    controls: [],
    note: "Chạy trên trình duyệt, 0 lượt. Lớp được làm phẳng khi bấm Lưu; Undo để quay lại.",
  },
  {
    id: "image-to-pdf",
    path: "/image-to-pdf",
    title: "Ghép ảnh thành PDF",
    short: "Ảnh → PDF",
    blurb: "Ghép nhiều ảnh thành một file PDF A4, mỗi ảnh một trang.",
    accept: "image/*",
    group: "utils",
    hidden: true,
    clientPage: "pdf",
    controls: [],
    note: "Chạy hoàn toàn trong trình duyệt — không dùng lượt xử lý nào.",
  },
  {
    id: "face-blur",
    path: "/face-blur",
    title: "Làm mờ khuôn mặt",
    short: "Mờ khuôn mặt",
    blurb: "Tự phát hiện và làm mờ khuôn mặt trước khi chia sẻ ảnh. Chạy trên máy bạn.",
    accept: "image/*",
    group: "ai",
    hidden: true,
    clientPage: "face-blur",
    controls: [],
    note: "Dùng MediaPipe chạy trong trình duyệt — ảnh không rời máy, không tốn lượt.",
  },
  {
    id: "redact",
    path: "/redact",
    title: "Che thông tin",
    short: "Che thông tin",
    blurb: "Che mặt, biển số, số điện thoại bằng hộp đen, mosaic hoặc làm mờ.",
    accept: "image/*",
    group: "special",
    clientPage: "redact",
    controls: [],
    note: "Kéo trực tiếp trên ảnh. Chạy trên máy — không gửi ảnh, không tốn lượt.",
  },
  {
    id: "canvas",
    path: "/canvas",
    title: "Nền & khung",
    short: "Nền",
    blurb: "Thêm nền, lề, đổi tỉ lệ khung cho ảnh sản phẩm hoặc ảnh social.",
    accept: "image/*",
    group: "utils",
    hidden: true,
    clientPage: "canvas",
    controls: [],
    note: "Chạy trên máy — 0 lượt, ảnh không rời trình duyệt.",
  },
  {
    id: "ocr",
    path: "/ocr",
    title: "Trích chữ (OCR)",
    short: "Trích chữ",
    blurb: "Đọc chữ trong ảnh chụp hoá đơn, giấy tờ, ảnh màn hình. Hỗ trợ tiếng Việt.",
    accept: "image/*",
    group: "utils",
    hidden: true,
    clientPage: "ocr",
    controls: [],
    note: "Tesseract.js chạy trong trình duyệt — lần đầu tải ~10MB dữ liệu ngôn ngữ.",
  },
  {
    id: "icon-export",
    path: "/icon-export",
    title: "Xuất ICO / BMP",
    short: "ICO / BMP",
    blurb: "Tạo favicon .ico nhiều kích thước hoặc ảnh .bmp từ ảnh bất kỳ.",
    accept: "image/*",
    group: "utils",
    hidden: true,
    clientPage: "icon",
    controls: [],
    note: "Cloudflare Images không xuất được ICO/BMP nên phần này làm ở trình duyệt.",
  },
  {
    id: "grid-split",
    path: "/grid-split",
    title: "Tách lưới",
    short: "Tách lưới",
    blurb: "Cắt ảnh thành lưới ô đều nhau để đăng carousel Instagram.",
    accept: "image/*",
    group: "utils",
    hidden: true,
    clientPage: "grid",
    controls: [],
    note: "Tải về file ZIP gồm các ô đã cắt.",
  },
  {
    id: "collage",
    path: "/collage",
    title: "Ghép ảnh",
    short: "Ghép ảnh",
    blurb: "Xếp nhiều ảnh thành một bức theo lưới, có khoảng cách và nền tuỳ chọn.",
    accept: "image/*",
    group: "utils",
    hidden: true,
    clientPage: "collage",
    controls: [],
    note: "Chạy ở trình duyệt — không tốn lượt.",
  },
  {
    id: "utilities",
    path: "/utilities",
    title: "Tiện ích",
    short: "Tiện ích",
    blurb: "Ghép ảnh thành PDF, trích chữ OCR, xuất ICO/BMP, tách lưới, ghép ảnh và nền & khung.",
    accept: "image/*",
    group: "utils",
    clientPage: "pdf",
    controls: [],
    note: "Chạy hoàn toàn trong trình duyệt — 0 lượt xử lý.",
  },
  {
    id: "inpaint",
    path: "/inpaint",
    title: "Xoá vật thể",
    short: "Xoá vật thể",
    blurb: "Tô vùng cần xoá, AI lấp đầy bằng nội dung xung quanh.",
    accept: "image/*",
    group: "ai",
    badge: "Thử nghiệm",
    clientPage: "inpaint",
    controls: [],
    note: "Thử nghiệm: model MI-GAN chạy trong trình duyệt, cần tải ~27MB lần đầu.",
  },
  {
    id: "clone",
    path: "/clone",
    title: "Clone Stamp",
    short: "Clone",
    blurb: "Nhân bản vùng ảnh bằng Alt + Click lấy mẫu — lưu vào layer Retouch riêng, không phá ảnh gốc.",
    accept: "image/*",
    group: "basic",
    clientPage: "clone",
    controls: [],
    note: "Mọi nét vẽ lưu vào layer Retouch riêng.",
  },
  {
    id: "retouch",
    path: "/retouch",
    title: "Vá mụn (Spot Healing)",
    short: "Vá mụn",
    blurb: "Spot Healing chấm/kéo xoá mụn, vết bẩn, dây điện — tự hoà màu biên, không phá ảnh gốc.",
    accept: "image/*",
    group: "ai",
    hidden: true,
    clientPage: "retouch",
    controls: [],
    note: "Mọi nét vẽ lưu vào layer Retouch riêng.",
  },
  {
    id: "portrait",
    path: "/portrait-retouch",
    title: "Chân dung",
    short: "Chân dung",
    blurb: "Retouch chân dung, Vá mụn (Spot Healing) và làm mờ khuôn mặt.",
    accept: "image/*",
    group: "ai",
    clientPage: "portrait",
    controls: [],
    note: "Sử dụng MediaPipe Face Landmarker + fallback BlazeFace.",
  },
  {
    id: "batch",
    path: "/batch-recipe",
    title: "Batch Recipe",
    short: "Hàng loạt",
    blurb: "Chạy chuỗi thao tác hàng loạt (resize, chỉnh màu, watermark, nén KB, xoá nền) và tải ZIP.",
    accept: "image/*",
    group: "utils",
    clientPage: "batch",
    controls: [],
    note: "Các bước client miễn phí 0đ; bước AI Cloudflare sẽ báo rõ số lượt trước khi chạy.",
  },
];

export const PRESETS: { id: string; label: string; width: number; height: number }[] = [
  { id: "id3x4", label: "Ảnh thẻ 3×4", width: 354, height: 472 },
  { id: "id4x6", label: "Ảnh thẻ 4×6", width: 472, height: 709 },
  { id: "igSquare", label: "Instagram 1:1", width: 1080, height: 1080 },
  { id: "igStory", label: "Instagram Story", width: 1080, height: 1920 },
  { id: "fbPost", label: "Facebook Post", width: 1200, height: 630 },
  { id: "ytThumb", label: "YouTube Thumbnail", width: 1280, height: 720 },
];

export interface ToolTabGroup {
  /** ID công cụ đại diện trên rail / quick toolbar. */
  hubId: string;
  ariaLabel: string;
  tabs: { id: string; label: string }[];
  grid?: boolean;
}

export const TOOL_TAB_GROUPS: ToolTabGroup[] = [
  {
    hubId: "compress",
    ariaLabel: "Cách nén ảnh",
    tabs: [
      { id: "compress", label: "Nén ảnh" },
      { id: "target-kb", label: "Nén theo KB" },
    ],
  },
  {
    hubId: "resize",
    ariaLabel: "Công cụ Transform",
    tabs: [
      { id: "resize", label: "Resize" },
      { id: "canvas-size", label: "Canvas" },
      { id: "trim", label: "Cắt viền" },
      { id: "id-photo", label: "Ảnh thẻ" },
      { id: "product-photo", label: "Ảnh sản phẩm" },
    ],
  },
  {
    hubId: "portrait",
    ariaLabel: "Công cụ Chân dung",
    tabs: [
      { id: "portrait", label: "Retouch" },
      { id: "retouch", label: "Vá mụn" },
      { id: "face-blur", label: "Mờ mặt" },
    ],
  },
  {
    hubId: "utilities",
    ariaLabel: "Công cụ Tiện ích",
    grid: true,
    tabs: [
      { id: "image-to-pdf", label: "Ảnh → PDF" },
      { id: "ocr", label: "Trích chữ" },
      { id: "icon-export", label: "ICO / BMP" },
      { id: "grid-split", label: "Tách lưới" },
      { id: "collage", label: "Ghép ảnh" },
      { id: "canvas", label: "Nền & khung" },
    ],
  },
];

export function toolTabGroupOf(toolId: string): ToolTabGroup | null {
  return (
    TOOL_TAB_GROUPS.find(
      (g) => g.hubId === toolId || g.tabs.some((t) => t.id === toolId),
    ) ?? null
  );
}

export function hubToolIdOf(toolId: string): string {
  return toolTabGroupOf(toolId)?.hubId ?? toolId;
}

export function toolByPath(path: string): ToolDef | undefined {
  const raw = stripLocalePrefix(path);
  const normalized = raw.length > 1 && raw.endsWith("/") ? raw.slice(0, -1) : raw;
  const alias: Record<string, string> = {
    "/watermark": "edit",
    "/watermark-logo": "edit",
    "/compose": "edit",
    "/rotate-image": "edit",
    "/pipeline": "id-photo",
    "/transform": "resize",
  };
  const id = alias[normalized] ?? normalized;
  return TOOLS.find((t) => t.id === id || t.path === normalized);
}

export function isEditorPath(pathname: string): boolean {
  const raw = stripLocalePrefix(pathname);
  const normalized = raw.length > 1 && raw.endsWith("/") ? raw.slice(0, -1) : raw;
  return normalized === "/editor" || Boolean(toolByPath(normalized));
}

export function hiddenToolsByGroup(group: ToolGroup): ToolDef[] {
  return TOOLS.filter((tool) => tool.group === group && Boolean(tool.hidden));
}

export function toolLabel(id: string): string {
  return TOOLS.find((t) => t.id === id)?.short ?? id;
}

export function toolsByGroup(group: ToolGroup): ToolDef[] {
  return TOOLS.filter((tool) => tool.group === group && !tool.hidden);
}

export function defaultParams(tool: ToolDef): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const control of tool.controls) out[control.name] = control.default;
  return out;
}
