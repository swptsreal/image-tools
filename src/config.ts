import type { Env } from "./types";

export function num(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export interface Cfg {
  adminEmails: string[];
  fileTtlHours: number;
  maxUploadMb: number;
  maxPixels: number;
  avifMaxDim: number;
  quotaAltTextPerDay: number;
  captionModel: string;
  watermarkMode: "server" | "client";
  devBypassAuth: boolean;
  devUserEmail: string;
  devPassthrough: boolean;
}

export function cfg(env: Env): Cfg {
  const admins = (env.ADMIN_EMAIL ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);

  return {
    adminEmails: admins,
    fileTtlHours: num(env.FILE_TTL_HOURS, 24),
    maxUploadMb: num(env.MAX_UPLOAD_MB, 25),
    maxPixels: num(env.MAX_PIXELS, 40_000_000),
    avifMaxDim: num(env.AVIF_MAX_DIM, 1200),
    quotaAltTextPerDay: num(env.QUOTA_ALT_TEXT_PER_DAY, 20),
    captionModel: env.CAPTION_MODEL ?? "@cf/unum/uform-gen2-qwen-500m",
    watermarkMode: env.WATERMARK_MODE === "client" ? "client" : "server",
    devBypassAuth: env.DEV_BYPASS_AUTH === "1",
    devUserEmail: (env.DEV_USER_EMAIL ?? "dev@local").toLowerCase(),
    devPassthrough: env.DEV_PASSTHROUGH === "1",
  };
}
