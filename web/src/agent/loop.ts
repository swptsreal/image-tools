/** Vòng lặp agent: Gemini planner → tool executor → functionResponse. */

import type { FilesContextValue, PendingFile } from "../files";
import type { Usage } from "../api";
import { wt } from "../i18n/locale";
import { summarizeDoc } from "./context";
import { plan } from "./providers/gemini";
import { AGENT_TOOLS, executeTool, type ToolContext } from "./tools";
import {
  AGENT_MAX_IMAGES,
  AGENT_MAX_SERVER_TOOLS,
  AGENT_MAX_STEPS,
  AgentError,
  type AgentEvent,
  type GeminiConfig,
  type GeminiContent,
  type GeminiPart,
  type ToolOutcome,
} from "./types";

type FilesApi = Pick<
  FilesContextValue,
  | "setLayers"
  | "setGroups"
  | "setActiveLayerId"
  | "replacePending"
  | "replaceLayer"
  | "setMask"
  | "beginBatch"
  | "endBatch"
  | "addDesignDocument"
  | "addPage"
  | "deletePage"
  | "setActivePage"
  | "renamePage"
  | "reorderPage"
  | "replacePages"
>;

export interface RunAgentArgs {
  config: GeminiConfig;
  goal: string;
  getDoc: () => PendingFile | null;
  film: PendingFile[];
  files: FilesApi;
  applyUsage: (usage: Usage) => void;
  signal: AbortSignal;
  refresh: () => Promise<void>;
  onEvent: (event: AgentEvent) => void;
}

const STEP_LABEL_TOOLS = new Set([
  "get_document_state",
  "select_layer",
  "add_text_layer",
  "add_shape_layer",
  "add_sticker_layer",
  "add_image_from_filmstrip",
  "add_qr_layer",
  "extract_palette",
  "straighten",
  "perspective",
  "update_layer",
  "select_region",
  "fill_selection",
  "delete_selection",
  "create_layer_mask",
  "toggle_clip",
  "add_adjustment_layer",
  "set_text_style",
  "set_layer_style",
  "merge_down",
  "add_guide",
  "clear_guides",
  "delete_layers",
  "duplicate_layers",
  "reorder_layer",
  "group_layers",
  "rotate_document",
  "crop",
  "pad",
  "adjust",
  "target_kb",
  "run_tool",
  "generate_edit",
  "list_templates",
  "create_from_template",
  "create_blank_design",
  "add_page",
  "delete_page",
  "set_active_page",
  "update_page",
  "magic_resize",
  "apply_brand",
  "set_text_path",
  "import_svg",
  "merge_csv",
  "generative_fill",
  "replace_background",
  "spot_heal",
  "retouch_portrait",
  "list_recipes",
  "run_recipe",
]);

function labelFor(name: string): string {
  return STEP_LABEL_TOOLS.has(name) ? wt(`agent.stepLabels.${name}`) : name;
}

function summarizeOutcome(outcome: ToolOutcome): string {
  if (!outcome.ok) return outcome.error ?? wt("agent.errors.generic");
  if (outcome.image) return `${outcome.image.model} · ${outcome.image.size}`;
  try {
    return JSON.stringify(outcome.data ?? {}).slice(0, 300);
  } catch {
    return wt("agent.loop.doneShort");
  }
}

export async function runAgent(args: RunAgentArgs): Promise<void> {
  let doc = args.getDoc();
  if (!doc) throw new AgentError("NO_DOC", wt("agent.panel.openImageFirst"));

  args.files.beginBatch(doc.key, `AI: ${args.goal.slice(0, 50)}`);
  const imageCount = { value: 0 };
  const serverCount = { value: 0 };
  const toolCtx: ToolContext = {
    config: args.config,
    getDoc: args.getDoc,
    film: args.film,
    files: args.files,
    applyUsage: args.applyUsage,
    signal: args.signal,
    refresh: args.refresh,
    imageCount,
    serverCount,
    onInfo: (text) => args.onEvent({ type: "info", text }),
  };

  try {
    let summaryText = "";
    let thumbnail = "";
    try {
      const built = await summarizeDoc(doc);
      summaryText = JSON.stringify(built.summary);
      thumbnail = built.thumbnail;
    } catch {
      summaryText = JSON.stringify({ note: wt("agent.prompt.thumbnailFallback") });
    }

    const system = wt("agent.prompt.system", {
      maxSteps: AGENT_MAX_STEPS,
      maxServerTools: AGENT_MAX_SERVER_TOOLS,
      maxImages: AGENT_MAX_IMAGES,
    });

    const userParts: GeminiPart[] = [
      {
        text: wt("agent.prompt.userRequest", {
          goal: args.goal,
          summary: summaryText,
        }),
      },
    ];
    if (thumbnail) {
      const comma = thumbnail.indexOf(",");
      if (comma > 0) {
        userParts.push({
          inlineData: { mimeType: "image/jpeg", data: thumbnail.slice(comma + 1) },
        });
      }
    }

    const contents: GeminiContent[] = [{ role: "user", parts: userParts }];
    let executed = 0;
    let didTools = false;
    let allowDocSwitch = false;

    while (executed < AGENT_MAX_STEPS) {
      if (args.signal.aborted) {
        args.onEvent({ type: "info", text: wt("agent.loop.stopped") });
        return;
      }
      const currentDoc = args.getDoc();
      if (currentDoc?.key !== doc.key) {
        if (allowDocSwitch && currentDoc) {
          doc = currentDoc;
          allowDocSwitch = false;
        } else {
          throw new AgentError("DOC_CHANGED", wt("agent.errors.docChanged"));
        }
      }

      const result = await plan(args.config, {
        system,
        contents,
        tools: AGENT_TOOLS,
        signal: args.signal,
      });

      if (result.blockReason) {
        throw new AgentError(
          "BLOCKED",
          wt("agent.errors.blocked", { reason: result.blockReason }),
          undefined,
          wt("agent.errors.blockedHint"),
        );
      }
      if (result.text) args.onEvent({ type: "assistant", text: result.text });
      if (result.calls.length === 0) break;

      const modelContent: GeminiContent =
        result.content?.parts?.length
          ? { role: "model", parts: result.content.parts }
          : {
              role: "model",
              parts: result.calls.map((call) => ({
                functionCall: { name: call.name, args: call.args },
              })),
            };
      contents.push(modelContent);

      const responses: GeminiPart[] = [];
      for (const call of result.calls) {
        if (executed >= AGENT_MAX_STEPS) {
          args.onEvent({
            type: "info",
            text: wt("agent.loop.maxStepsReached", { maxSteps: AGENT_MAX_STEPS }),
          });
          break;
        }
        executed += 1;
        didTools = true;
        const id = crypto.randomUUID();
        args.onEvent({
          type: "step",
          step: {
            id,
            name: call.name,
            label: labelFor(call.name),
            status: "running",
            args: call.args,
          },
        });
        let outcome: ToolOutcome;
        try {
          outcome = await executeTool(call.name, call.args, toolCtx);
        } catch (error) {
          outcome = {
            ok: false,
            error: error instanceof Error ? error.message : wt("agent.errors.toolFailed"),
          };
        }
        args.onEvent({
          type: "step",
          step: {
            id,
            name: call.name,
            label: labelFor(call.name),
            status: outcome.ok ? "done" : "error",
            args: call.args,
            result: summarizeOutcome(outcome),
          },
        });
        if (
          call.name === "create_blank_design" ||
          call.name === "create_from_template" ||
          call.name === "merge_csv"
        ) {
          allowDocSwitch = true;
        }
        responses.push({
          functionResponse: {
            name: call.name,
            response: outcome.ok
              ? { ok: true, ...(outcome.data ?? {}) }
              : { ok: false, error: outcome.error ?? wt("agent.errors.generic") },
          },
        });
      }
      contents.push({ role: "user", parts: responses });
      if (executed >= AGENT_MAX_STEPS) {
        args.onEvent({
          type: "info",
          text: wt("agent.loop.maxStepsReached", { maxSteps: AGENT_MAX_STEPS }),
        });
        break;
      }
    }

    if (!didTools && executed === 0) {
      args.onEvent({ type: "info", text: wt("agent.loop.noActions") });
    }
    args.onEvent({ type: "done" });
  } catch (error) {
    if ((error as Error)?.name === "AbortError") {
      args.onEvent({ type: "info", text: wt("agent.loop.stopped") });
      return;
    }
    const message =
      error instanceof AgentError
        ? `${error.message}${error.hint ? ` ${error.hint}` : ""}`
        : error instanceof Error
          ? error.message
          : wt("agent.errors.agentFailed");
    args.onEvent({ type: "error", text: message });
    throw error;
  } finally {
    args.files.endBatch(doc.key, `AI: ${args.goal.slice(0, 50)}`);
  }
}
