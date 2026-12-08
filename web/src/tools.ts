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
    }
  | { kind: "toggle"; name: string; label: string; default: boolean; hint?: string };

export interface ToolDef {
  id: string;
  path: string;
  title: string;
  short: string;
  blurb: string;
  accept: string;
  controls: Control[];
  badge?: string;
  note?: string;
}

export const TOOLS: ToolDef[] = [
  {
    id: "compress",
    path: "/compress-image",
    title: "Nén ảnh",
    short: "Nén",
    blurb: "Giảm dung lượng, giữ độ nét. Chọn mức nén phù hợp với mục đích sử dụng.",
    accept: "image/*",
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
    id: "convert",
    path: "/convert-image",
    title: "Đổi định dạng",
    short: "Chuyển đổi",
    blurb: "Chuyển giữa JPG, PNG, WebP, AVIF. Ảnh HEIC từ iPhone được hỗ trợ.",
    accept: "image/*,.heic,.heif",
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
      { kind: "toggle", name: "keepExif", label: "Giữ metadata EXIF", default: false, hint: "Bao gồm cả vị trí GPS — chỉ bật khi thực sự cần." },
    ],
  },
  {
    id: "remove-bg",
    path: "/remove-background",
    title: "Xoá nền",
    short: "Xoá nền",
    blurb: "Tách chủ thể khỏi nền bằng AI. Xuất PNG trong suốt hoặc thay nền màu.",
    accept: "image/*",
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
    id: "resize",
    path: "/resize-image",
    title: "Thay đổi kích thước",
    short: "Resize",
    blurb: "Nhập chiều rộng hoặc chiều cao. Để trống một ô để giữ đúng tỷ lệ.",
    accept: "image/*",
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
        ],
      },
    ],
  },
  {
    id: "crop",
    path: "/crop-image",
    title: "Cắt ảnh",
    short: "Crop",
    blurb: "Cắt theo kích thước cố định, ưu tiên khuôn mặt hoặc trung tâm.",
    accept: "image/*",
    controls: [
      { kind: "number", name: "width", label: "Chiều rộng", min: 1, max: 12000, default: 1080, suffix: "px" },
      { kind: "number", name: "height", label: "Chiều cao", min: 1, max: 12000, default: 1080, suffix: "px" },
      {
        kind: "select",
        name: "gravity",
        label: "Căn theo",
        default: "auto",
        options: [
          { value: "auto", label: "Tự động (chủ thể)" },
          { value: "face", label: "Khuôn mặt" },
          { value: "center", label: "Trung tâm" },
          { value: "top", label: "Phía trên" },
          { value: "bottom", label: "Phía dưới" },
        ],
      },
      { kind: "range", name: "zoom", label: "Mức phóng", min: 10, max: 100, step: 5, default: 100, suffix: "%" },
    ],
    note: "Ảnh thẻ: dùng 354 × 472. Ảnh vuông mạng xã hội: 1080 × 1080.",
  },
];

export const PRESETS: { label: string; width: number; height: number }[] = [
  { label: "Ảnh thẻ 3×4", width: 354, height: 472 },
  { label: "Ảnh thẻ 4×6", width: 472, height: 709 },
  { label: "Instagram 1:1", width: 1080, height: 1080 },
  { label: "Instagram Story", width: 1080, height: 1920 },
  { label: "Facebook Post", width: 1200, height: 630 },
  { label: "YouTube Thumbnail", width: 1280, height: 720 },
];

export function toolByPath(path: string): ToolDef | undefined {
  return TOOLS.find((t) => t.path === path);
}

export function toolLabel(id: string): string {
  return TOOLS.find((t) => t.id === id)?.short ?? id;
}

export function defaultParams(tool: ToolDef): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const c of tool.controls) out[c.name] = c.default;
  return out;
}
