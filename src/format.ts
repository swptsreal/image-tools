export type ImageFormat =
  | "jpeg"
  | "png"
  | "webp"
  | "gif"
  | "avif"
  | "heic"
  | "bmp"
  | "ico"
  | "svg"
  | "unknown";

/** Định dạng Cloudflare Images có thể xuất ra. */
export const OUTPUT_FORMATS = ["jpeg", "png", "webp", "avif"] as const;
export type OutputFormat = (typeof OUTPUT_FORMATS)[number];

export function isOutputFormat(value: unknown): value is OutputFormat {
  return typeof value === "string" && (OUTPUT_FORMATS as readonly string[]).includes(value);
}

export function mimeOf(format: string): string {
  switch (format) {
    case "jpeg":
      return "image/jpeg";
    case "png":
      return "image/png";
    case "webp":
      return "image/webp";
    case "avif":
      return "image/avif";
    case "gif":
      return "image/gif";
    case "heic":
      return "image/heic";
    case "bmp":
      return "image/bmp";
    case "ico":
      return "image/x-icon";
    case "svg":
      return "image/svg+xml";
    default:
      return "application/octet-stream";
  }
}

function ascii(buf: Uint8Array, start: number, end: number): string {
  let out = "";
  for (let i = start; i < end && i < buf.length; i++) out += String.fromCharCode(buf[i]!);
  return out;
}

/** Nhận dạng định dạng thật từ magic bytes (không tin extension / Content-Type). */
export function detectFormat(buf: ArrayBuffer): ImageFormat {
  const b = new Uint8Array(buf);
  if (b.length < 12) return "unknown";

  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b[0] === 0x89 && ascii(b, 1, 4) === "PNG") return "png";
  if (ascii(b, 0, 3) === "GIF") return "gif";
  if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP") return "webp";
  if (b[0] === 0x42 && b[1] === 0x4d) return "bmp";
  if (b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0) return "ico";

  if (ascii(b, 4, 8) === "ftyp") {
    const brand = ascii(b, 8, 12);
    if (brand === "avif" || brand === "avis") return "avif";
    if (["heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1"].includes(brand)) {
      return "heic";
    }
  }

  const head = ascii(b, 0, Math.min(b.length, 256)).toLowerCase();
  if (head.includes("<svg")) return "svg";

  return "unknown";
}

/**
 * Đọc kích thước ảnh từ header (không decode toàn bộ).
 * Hỗ trợ PNG / GIF / BMP / JPEG / WebP. Trả null nếu không đọc được.
 */
export function readDimensions(
  buf: ArrayBuffer,
  format: ImageFormat,
): { width: number; height: number } | null {
  const b = new Uint8Array(buf);
  const view = new DataView(buf);

  try {
    if (format === "png" && b.length >= 24) {
      return { width: view.getUint32(16), height: view.getUint32(20) };
    }
    if (format === "gif" && b.length >= 10) {
      return { width: view.getUint16(6, true), height: view.getUint16(8, true) };
    }
    if (format === "bmp" && b.length >= 26) {
      return { width: view.getInt32(18, true), height: Math.abs(view.getInt32(22, true)) };
    }
    if (format === "jpeg") return readJpegSize(view, b.length);
    if (format === "webp") return readWebpSize(b, view);
  } catch {
    return null;
  }
  return null;
}

function readWebpSize(b: Uint8Array, view: DataView): { width: number; height: number } | null {
  if (b.length < 30) return null;
  const chunk = ascii(b, 12, 16);
  if (chunk === "VP8X" && b.length >= 30) {
    const width = 1 + (b[24]! | (b[25]! << 8) | (b[26]! << 16));
    const height = 1 + (b[27]! | (b[28]! << 8) | (b[29]! << 16));
    return { width, height };
  }
  if (chunk === "VP8 " && b.length >= 30) {
    const width = view.getUint16(26, true) & 0x3fff;
    const height = view.getUint16(28, true) & 0x3fff;
    return width > 0 && height > 0 ? { width, height } : null;
  }
  if (chunk === "VP8L" && b.length >= 25 && b[20] === 0x2f) {
    const bits = view.getUint32(21, true);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >>> 14) & 0x3fff) + 1;
    return { width, height };
  }
  return null;
}

function readJpegSize(view: DataView, len: number): { width: number; height: number } | null {
  let offset = 2;
  while (offset + 9 < len) {
    if (view.getUint8(offset) !== 0xff) return null;
    const marker = view.getUint8(offset + 1);
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    const size = view.getUint16(offset + 2);
    const isSof =
      marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSof) {
      return { width: view.getUint16(offset + 7), height: view.getUint16(offset + 5) };
    }
    if (size < 2) return null;
    offset += 2 + size;
  }
  return null;
}
