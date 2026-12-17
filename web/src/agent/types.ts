/** Kiểu dữ liệu dùng chung cho AI agent (Gemini direct). */

export type AgentQuality = "fast" | "balanced" | "high";
export type GeminiImageSize = "1K" | "2K" | "4K";

export interface GeminiConfig {
  apiKey: string;
  plannerModel: string;
  quality: AgentQuality;
  imageSize: GeminiImageSize;
}

export const DEFAULT_GEMINI_CONFIG: GeminiConfig = {
  apiKey: "",
  plannerModel: "gemini-3.5-flash-lite",
  quality: "balanced",
  imageSize: "1K",
};

export const PLANNER_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash",
  "gemini-3.1-flash",
  "gemini-3-pro",
] as const;

export const IMAGE_MODEL_FAST = "gemini-2.5-flash-image";
export const IMAGE_MODEL_QUALITY = "gemini-3.1-flash-image";

export class AgentError extends Error {
  constructor(
    public code: string,
    message: string,
    public status?: number,
    public hint?: string,
  ) {
    super(message);
    this.name = "AgentError";
  }
}

/* ------------------------------------------------------------- document */

export interface LayerSummary {
  id: string;
  type: string;
  name: string;
  hidden: boolean;
  locked: boolean;
  groupId: string | null;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  rotation?: number;
  opacity?: number;
  text?: string;
  shape?: string;
}

export interface GroupSummary {
  id: string;
  name: string;
  hidden: boolean;
  locked: boolean;
}

export interface DocSummary {
  width: number;
  height: number;
  activeLayerId: string | null;
  layers: LayerSummary[];
  groups: GroupSummary[];
  title?: string;
  activePageId?: string;
  pages?: { id: string; name: string; width: number; height: number; active: boolean }[];
  placeholders?: string[];
}

/* ---------------------------------------------------------------- tools */

export interface ToolParameter {
  type: string;
  description?: string;
  properties?: Record<string, ToolParameter>;
  items?: ToolParameter;
  required?: string[];
  enum?: string[];
}

export interface AgentToolSpec {
  name: string;
  description: string;
  parameters: ToolParameter;
}

export interface ToolCall {
  name: string;
  args: Record<string, unknown>;
}

export interface ToolOutcome {
  ok: boolean;
  data?: Record<string, unknown>;
  error?: string;
  image?: { model: string; size: string };
}

/* --------------------------------------------------------------- events */

export type AgentStepStatus = "running" | "done" | "error";

export interface AgentStep {
  id: string;
  name: string;
  label: string;
  status: AgentStepStatus;
  args?: Record<string, unknown>;
  result?: string;
}

export type AgentEvent =
  | { type: "assistant"; text: string }
  | { type: "step"; step: AgentStep }
  | { type: "info"; text: string }
  | { type: "error"; text: string }
  | { type: "done"; text?: string };

/* --------------------------------------------------------------- gemini */

export interface GeminiInlineData {
  mimeType: string;
  data: string;
}

export interface GeminiFunctionCall {
  name: string;
  args?: Record<string, unknown>;
}

export interface GeminiFunctionResponse {
  name: string;
  response: Record<string, unknown>;
}

export interface GeminiPart {
  text?: string;
  thought?: boolean;
  /** Chữ ký thinking của Gemini 3; phải gửi lại nguyên vẹn cùng functionCall. */
  thoughtSignature?: string;
  inlineData?: GeminiInlineData;
  functionCall?: GeminiFunctionCall;
  functionResponse?: GeminiFunctionResponse;
}

export interface GeminiContent {
  role: "user" | "model";
  parts: GeminiPart[];
}

export interface GeminiUsage {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  totalTokenCount?: number;
  thoughtsTokenCount?: number;
}

export interface GeminiResponse {
  candidates?: {
    content?: GeminiContent;
    finishReason?: string;
  }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: GeminiUsage;
}

export interface GeminiFunctionDeclaration {
  name: string;
  description?: string;
  parameters?: Record<string, unknown>;
}

export interface PlanResult {
  text: string;
  calls: ToolCall[];
  /** Content gốc của model — giữ nguyên thoughtSignature để gửi lại. */
  content?: GeminiContent;
  finishReason?: string;
  blockReason?: string;
  usage?: GeminiUsage;
}

export interface ImageResult {
  dataUrl: string;
  mimeType: string;
  text: string;
  model: string;
  size: string;
  usage?: GeminiUsage;
}

export const AGENT_TEXT_LIMIT = 2000;
export const AGENT_MAX_STEPS = 8;
export const AGENT_MAX_SERVER_TOOLS = 3;
export const AGENT_MAX_IMAGES = 1;
