import type { Env, ImagesLike } from "./types";
import { mimeOf } from "./format";
import { ToolError, type Spec } from "./tools";
import { translate, type Locale } from "../shared/i18n";

export interface TransformOut {
  body: ArrayBuffer;
  contentType: string;
  warning?: string;
}

function isAiUpscale(spec: Spec): boolean {
  return typeof spec.fit === "object" && spec.fit?.upscale === "generate";
}

function classifyTransformError(message: string, spec: Spec, locale: Locale): ToolError {
  if (message.includes("9529")) {
    return new ToolError(
      "SERVICE_BUSY",
      translate(locale, isAiUpscale(spec) ? "api.tools.upscale9529" : "api.tools.transform9529"),
      503,
    );
  }
  if (message.includes("9401")) {
    return new ToolError(
      "IMAGE_TOO_LARGE",
      isAiUpscale(spec)
        ? translate(locale, "api.tools.upscale9401")
        : translate(locale, "api.tools.transform9401", { message }),
      422,
    );
  }
  return new ToolError(
    "PROCESSING_FAILED",
    translate(locale, "api.tools.transformFailed", { message }),
    500,
  );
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
  locale: Locale = "en",
): Promise<TransformOut> {
  if (passthrough || !env.IMAGES) {
    return { body: input, contentType: mimeOf(spec.format) };
  }

  const images = env.IMAGES;

  const runOnce = async (activeSpec: Spec): Promise<TransformOut> => {
    const opts = buildOptions(activeSpec);
    let chain = images.input(input).transform(opts);

    const draw = drawOptions(activeSpec, images);
    if (draw) chain = chain.draw(draw.overlay, draw.options);

    const transformed = await chain.output({
      format: mimeOf(activeSpec.format),
      quality: activeSpec.quality,
    });

    const res = transformed.response();
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new ToolError(
        "PROCESSING_FAILED",
        translate(locale, "api.tools.imagesStatus", {
          status: res.status,
          detail: detail ? `: ${detail.slice(0, 200)}` : "",
        }),
        502,
      );
    }

    return {
      body: await res.arrayBuffer(),
      contentType: res.headers.get("content-type") ?? mimeOf(activeSpec.format),
    };
  };

  try {
    return await runOnce(spec);
  } catch (err) {
    if (err instanceof ToolError) throw err;
    const message = err instanceof Error ? err.message : String(err);

    // Nếu AI Upscale gặp 9529 (quá tải tạm thời), thử lại 1 lần sau 350ms.
    if (isAiUpscale(spec) && message.includes("9529")) {
      await new Promise((resolve) => setTimeout(resolve, 350));
      try {
        return await runOnce(spec);
      } catch (retryErr) {
        if (retryErr instanceof ToolError) throw retryErr;
        const retryMsg = retryErr instanceof Error ? retryErr.message : String(retryErr);
        throw classifyTransformError(retryMsg, spec, locale);
      }
    }

    throw classifyTransformError(message, spec, locale);
  }
}
