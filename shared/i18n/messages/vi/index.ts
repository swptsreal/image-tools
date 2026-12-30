import type { en } from "../en/index";
import { viCore } from "./core";
import { viEditor } from "./editor";
import { viPanels } from "./panels";
import { viCompose } from "./compose";
import { viBuiltin } from "./builtin";
import { viAgent } from "./agent";

export const vi = {
  ...viCore,
  editor: viEditor,
  panels: viPanels,
  compose: viCompose,
  builtin: viBuiltin,
  agent: viAgent,
} satisfies typeof en;
