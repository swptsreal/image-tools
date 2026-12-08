import type { Env } from "./types";

export function num(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

export interface Cfg {
  dailyLimit: number;
  bypassKey: string;
  fileTtlHours: number;
  maxUploadMb: number;
  maxPixels: number;
  avifMaxDim: number;
  devPassthrough: boolean;
}

export function cfg(env: Env): Cfg {
  return {
    dailyLimit: num(env.DAILY_LIMIT, 20),
    bypassKey: (env.QUOTA_BYPASS_KEY ?? "").trim(),
    fileTtlHours: num(env.FILE_TTL_HOURS, 24),
    maxUploadMb: num(env.MAX_UPLOAD_MB, 25),
    maxPixels: num(env.MAX_PIXELS, 40_000_000),
    avifMaxDim: num(env.AVIF_MAX_DIM, 1200),
    devPassthrough: env.DEV_PASSTHROUGH === "1",
  };
}
