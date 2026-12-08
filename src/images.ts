import type { Env } from "./types";
import { mimeOf } from "./format";
import { ToolError, type Spec } from "./tools";

export interface TransformOut {
  body: ArrayBuffer;
  contentType: string;
}

const IMAGE_OPTS = ["width", "height", "fit", "gravity", "zoom", "background", "segment"] as const;

function buildOptions(spec: Spec): Record<string, unknown> {
  const source = spec as unknown as Record<string, unknown>;
  const opts: Record<string, unknown> = {};
  for (const key of IMAGE_OPTS) {
    const value = source[key];
    if (value === undefined) continue;
    opts[key] = key === "segment" && value === true ? "foreground" : value;
  }
  if (!spec.keepMetadata) opts.metadata = "none";
  return opts;
}

/**
 * Chạy transform qua Cloudflare Images binding.
 * Nếu không có binding (local dev) → trả nguyên ảnh để UI vẫn phát triển được.
 */
export async function transformImage(
  env: Env,
  input: ArrayBuffer,
  spec: Spec,
  passthrough = false,
): Promise<TransformOut> {
  if (passthrough || !env.IMAGES) {
    return { body: input, contentType: mimeOf(spec.format) };
  }

  const opts = buildOptions(spec);

  try {
    const transformed = await env.IMAGES.input(input)
      .transform(opts)
      .output({ format: mimeOf(spec.format), quality: spec.quality });

    const res = transformed.response();
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new ToolError(
        "PROCESSING_FAILED",
        `Cloudflare Images trả về ${res.status}${detail ? `: ${detail.slice(0, 200)}` : ""}.`,
        502,
      );
    }

    return {
      body: await res.arrayBuffer(),
      contentType: res.headers.get("content-type") ?? mimeOf(spec.format),
    };
  } catch (err) {
    if (err instanceof ToolError) throw err;
    const message = err instanceof Error ? err.message : String(err);
    throw new ToolError("PROCESSING_FAILED", `Xử lý ảnh thất bại: ${message}`, 500);
  }
}
