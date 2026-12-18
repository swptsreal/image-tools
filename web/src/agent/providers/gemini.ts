/** Gemini API trực tiếp: planner (function calling) + image edit (generateContent). */

import {
  AgentError,
  IMAGE_MODEL_FAST,
  IMAGE_MODEL_QUALITY,
  type AgentToolSpec,
  type GeminiConfig,
  type GeminiContent,
  type GeminiFunctionDeclaration,
  type GeminiResponse,
  type GeminiUsage,
  type ImageResult,
  type PlanResult,
  type ToolCall,
} from "../types";

const BASE = "https://generativelanguage.googleapis.com/v1beta";

function imageHint(status: number, body: string): AgentError {
  if (status === 429 && /limit:\s*0|free_tier/i.test(body)) {
    return new AgentError(
      "FREE_TIER_IMAGE",
      "Gemini báo hết quota free tier cho model ảnh (limit 0).",
      status,
      "Bật billing cho Google Cloud project của API key rồi thử lại. Free tier không có quyền tạo ảnh.",
    );
  }
  if (status === 401 || status === 403) {
    return new AgentError(
      "INVALID_KEY",
      "Gemini API key không hợp lệ hoặc chưa bật quyền.",
      status,
      "Kiểm tra key, bật Generative Language API và quyền model ảnh.",
    );
  }
  if (status === 429) {
    return new AgentError(
      "RATE_LIMIT",
      "Gemini đang giới hạn tần suất.",
      status,
      "Đợi một lát rồi thử lại.",
    );
  }
  if (status === 400) {
    return new AgentError("BAD_REQUEST", "Gemini từ chối request.", status, body.slice(0, 300));
  }
  if (status >= 500) {
    return new AgentError("UPSTREAM", "Gemini tạm thời lỗi.", status, "Thử lại sau.");
  }
  return new AgentError("GEMINI_ERROR", `Gemini lỗi HTTP ${status}.`, status, body.slice(0, 300));
}

async function request<T>(
  config: GeminiConfig,
  path: string,
  init: { method?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  if (!config.apiKey.trim()) throw new AgentError("NO_KEY", "Chưa có Gemini API key.");
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      method: init.method ?? (init.body ? "POST" : "GET"),
      headers: {
        "x-goog-api-key": config.apiKey,
        ...(init.body ? { "Content-Type": "application/json" } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: init.signal,
    });
  } catch (error) {
    if ((error as Error)?.name === "AbortError") throw error;
    throw new AgentError(
      "NETWORK",
      "Không kết nối được Gemini.",
      undefined,
      "Kiểm tra mạng hoặc thử lại. Nếu bị chặn CORS, dùng trình duyệt hiện đại.",
    );
  }

  const text = await response.text();
  if (!response.ok) {
    const error = imageHint(response.status, text);
    throw error;
  }
  try {
    return (text ? JSON.parse(text) : {}) as T;
  } catch {
    throw new AgentError("BAD_JSON", "Gemini trả dữ liệu không đọc được.");
  }
}

/* ------------------------------------------------------------- schemas */

function toGeminiSchema(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(toGeminiSchema);
  if (!value || typeof value !== "object") return value;
  const source = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(source)) {
    if (key === "additionalProperties") continue;
    if (key === "type" && typeof child === "string") out.type = child.toUpperCase();
    else if (key === "properties" && child && typeof child === "object") {
      const properties: Record<string, unknown> = {};
      for (const [prop, schema] of Object.entries(child as Record<string, unknown>)) {
        properties[prop] = toGeminiSchema(schema);
      }
      out.properties = properties;
    } else if (key === "items") out.items = toGeminiSchema(child);
    else out[key] = child;
  }
  return out;
}

function declarations(tools: AgentToolSpec[]): GeminiFunctionDeclaration[] {
  return tools.map((tool) => {
    const properties = tool.parameters.properties ?? {};
    const hasParams = Object.keys(properties).length > 0;
    return {
      name: tool.name,
      description: tool.description,
      ...(hasParams
        ? { parameters: toGeminiSchema(tool.parameters) as Record<string, unknown> }
        : {}),
    };
  });
}

/* -------------------------------------------------------------- planner */

export async function listModels(config: GeminiConfig, signal?: AbortSignal): Promise<string[]> {
  const data = await request<{ models?: { name?: string }[] }>(config, "/models", { signal });
  return (data.models ?? [])
    .map((model) => String(model.name ?? "").replace(/^models\//, ""))
    .filter(Boolean);
}

export async function plan(
  config: GeminiConfig,
  args: {
    system: string;
    contents: GeminiContent[];
    tools: AgentToolSpec[];
    signal: AbortSignal;
  },
): Promise<PlanResult> {
  const body = {
    systemInstruction: { parts: [{ text: args.system }] },
    contents: args.contents,
    tools: [{ functionDeclarations: declarations(args.tools) }],
    toolConfig: { functionCallingConfig: { mode: "AUTO" } },
    generationConfig: { temperature: 0.2, maxOutputTokens: 1200 },
  };
  const data = await request<GeminiResponse>(
    config,
    `/models/${encodeURIComponent(config.plannerModel)}:generateContent`,
    { body, signal: args.signal },
  );
  const candidate = data.candidates?.[0];
  const parts = candidate?.content?.parts ?? [];
  const text = parts
    .filter((part) => part.text && !part.thought)
    .map((part) => part.text ?? "")
    .join("\n")
    .trim();
  const calls: ToolCall[] = parts
    .filter((part) => part.functionCall?.name)
    .map((part) => ({
      name: String(part.functionCall?.name),
      args: (part.functionCall?.args ?? {}) as Record<string, unknown>,
    }));
  return {
    text,
    calls,
    content: candidate?.content,
    finishReason: candidate?.finishReason,
    blockReason: data.promptFeedback?.blockReason,
    usage: data.usageMetadata,
  };
}

/* ---------------------------------------------------------------- image */

export function chooseImageModel(config: GeminiConfig, prompt: string): string {
  if (config.quality === "fast") return IMAGE_MODEL_FAST;
  if (config.quality === "high") return IMAGE_MODEL_QUALITY;
  const textHeavy = /chữ|tiêu đề|logo|poster|banner|typography|font|text|slogan/i.test(prompt);
  return textHeavy ? IMAGE_MODEL_QUALITY : IMAGE_MODEL_FAST;
}

export function imageCost(model: string, size: string): string {
  if (model.includes("3.1")) {
    if (size === "4K") return "~$0.151";
    if (size === "2K") return "~$0.101";
    return "~$0.067";
  }
  return "~$0.039";
}

export async function generateImage(
  config: GeminiConfig,
  args: {
    prompt: string;
    imageDataUrl: string;
    /** Ảnh tham chiếu bổ sung (ví dụ mask highlight cho Generative Fill). */
    extraImages?: string[];
    model?: string;
    size?: string;
    signal: AbortSignal;
  },
): Promise<ImageResult> {
  const model = args.model ?? chooseImageModel(config, args.prompt);
  const size = model.includes("3.1") ? (args.size ?? config.imageSize) : "1K";
  const parseDataUrl = (url: string) => {
    const m = url.match(/^data:(image\/[^;]+);base64,(.+)$/);
    return m ? { inlineData: { mimeType: m[1]!, data: m[2]! } } : null;
  };
  const primary = parseDataUrl(args.imageDataUrl);
  if (!primary) throw new AgentError("BAD_IMAGE", "Ảnh đầu vào không hợp lệ.");
  const extraParts = (args.extraImages ?? [])
    .map(parseDataUrl)
    .filter((p): p is NonNullable<typeof p> => Boolean(p));
  const body: Record<string, unknown> = {
    contents: [
      {
        role: "user",
        parts: [primary, ...extraParts, { text: args.prompt }],
      },
    ],
    generationConfig: {
      responseModalities: ["TEXT", "IMAGE"],
      ...(model.includes("3.1")
        ? { imageConfig: { imageSize: size } }
        : {}),
    },
  };

  let data: GeminiResponse;
  try {
    data = await request<GeminiResponse>(
      config,
      `/models/${encodeURIComponent(model)}:generateContent`,
      { body, signal: args.signal },
    );
  } catch (error) {
    // 3.1 có thể chưa bật với key → thử 2.5 một lần.
    if (model !== IMAGE_MODEL_FAST && error instanceof AgentError && error.status === 400) {
      return generateImage(config, { ...args, model: IMAGE_MODEL_FAST, size: "1K" });
    }
    throw error;
  }

  const candidate = data.candidates?.[0];
  const parts = candidate?.content?.parts ?? [];
  const inline = parts.find((part) => part.inlineData?.data && part.inlineData.mimeType.startsWith("image/"))
    ?.inlineData;
  const text = parts
    .filter((part) => part.text)
    .map((part) => part.text ?? "")
    .join(" ")
    .trim();

  if (!inline?.data) {
    const reason = data.promptFeedback?.blockReason || candidate?.finishReason || "UNKNOWN";
    throw new AgentError(
      "NO_IMAGE",
      `Gemini không trả ảnh (${reason}).`,
      undefined,
      /SAFETY|RECITATION|BLOCK/i.test(reason)
        ? "Prompt/ảnh bị bộ lọc an toàn chặn. Hãy sửa prompt hoặc dùng ảnh khác."
        : "Thử lại hoặc đổi model ảnh.",
    );
  }

  return {
    dataUrl: `data:${inline.mimeType};base64,${inline.data}`,
    mimeType: inline.mimeType,
    text,
    model,
    size,
    usage: data.usageMetadata as GeminiUsage | undefined,
  };
}
