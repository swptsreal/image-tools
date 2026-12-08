export interface Env {
  DB: D1Database;
  BUCKET: R2Bucket;
  ASSETS: Fetcher;
  IMAGES?: ImagesLike;
  AI?: Ai;

  /** 0 = không giới hạn. Mặc định 20 lượt/ngày cho toàn server. */
  DAILY_LIMIT: string;
  /** Nếu đặt, header `x-bypass-key` khớp sẽ bỏ qua giới hạn (dùng khi test). */
  QUOTA_BYPASS_KEY?: string;

  FILE_TTL_HOURS: string;
  MAX_UPLOAD_MB: string;
  MAX_PIXELS: string;
  AVIF_MAX_DIM: string;

  /** Chỉ dùng khi phát triển local. */
  DEV_PASSTHROUGH?: string;
}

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
