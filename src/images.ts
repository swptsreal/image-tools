import type { Env, ImagesLike } from "./types";
import { mimeOf } from "./format";
import { ToolError, type Spec } from "./tools";

export interface TransformOut {
  body: ArrayBuffer;
  contentType: string;
}

const IMAGE_OPTS = [
  "width",
  "height",
  "fit",
  "gravity",
  "zoom",
  "background",
  "segment",
  "rotate",
  "flip",
  "trim",
  "brightness",
  "contrast",
  "saturation",
  "gamma",
  "sharpen",
] as const;

function buildOptions(spec: Spec): Record<string, unknown> {
  const source = spec as unknown as Record<string, unknown>;
  const opts: Record<string, unknown> = {};

  for (const key of IMAGE_OPTS) {
    const value = source[key];
    if (value === undefined) continue;
    if (key === "segment" && value === true) {
      opts.segment = "foreground";
      continue;
    }
    if (key === "trim" && value === true) {
      opts.trim = "color";
      continue;
    }
    opts[key] = value;
  }

  if (!spec.keepMetadata) opts.metadata = "none";
  return opts;
}

function drawOptions(spec: Spec, images: ImagesLike): { overlay: unknown; options: Record<string, unknown> } | null {
  const text = spec.drawText;
  if (!text) return null;

  const handle = images.text(text.text, {
    color: text.color,
    size: text.size,
    ...(text.fontUrl ? { font: { url: text.fontUrl } } : {}),
  });

  if (text.position === "tile") {
    return { overlay: handle, options: { repeat: true, opacity: text.opacity } };
  }

  const offsets: Record<string, number> = {};
  if (text.position.startsWith("top")) offsets.top = text.padding;
  if (text.position.startsWith("bottom")) offsets.bottom = text.padding;
  if (text.position.endsWith("left")) offsets.left = text.padding;
  if (text.position.endsWith("right")) offsets.right = text.padding;

  return { overlay: handle, options: { ...offsets, opacity: text.opacity } };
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

  const images = env.IMAGES;
  const opts = buildOptions(spec);

  try {
    let chain = images.input(input).transform(opts);

    const draw = drawOptions(spec, images);
    if (draw) chain = chain.draw(draw.overlay, draw.options);

    const transformed = await chain.output({ format: mimeOf(spec.format), quality: spec.quality });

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
