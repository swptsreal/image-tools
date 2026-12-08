export interface Env {
  DB: D1Database;
  BUCKET: R2Bucket;
  ASSETS: Fetcher;
  IMAGES?: ImagesLike;
  AI?: Ai;
  ALLOWED_DOMAIN: string;
  ADMIN_EMAIL: string;
  FILE_TTL_HOURS: string;
  MAX_UPLOAD_MB: string;
  MAX_PIXELS: string;
  AVIF_MAX_DIM: string;
  QUOTA_ALT_TEXT_PER_DAY: string;
  CAPTION_MODEL: string;
  WATERMARK_MODE: string;
  TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  DEV_BYPASS_AUTH?: string;
  DEV_USER_EMAIL?: string;
  DEV_PASSTHROUGH?: string;
}

/**
 * Khai báo tối thiểu cho Images binding, để không phụ thuộc vào tên type
 * cụ thể trong @cloudflare/workers-types (có thể đổi giữa các phiên bản).
 * API thật: IMAGES.input(bytes).transform(opts).output({ format }).response()
 */
export interface ImageOutput {
  response(): Response;
}

export interface ImageTransform extends ImageOutput {
  transform(options: Record<string, unknown>): ImageTransform;
  output(options: { format: string; quality?: number }): ImageTransform | Promise<ImageTransform>;
}

export interface ImagesLike {
  input(image: ArrayBuffer | ReadableStream | ArrayBufferView): ImageTransform;
}

export interface AuthUser {
  email: string;
  isAdmin: boolean;
}
