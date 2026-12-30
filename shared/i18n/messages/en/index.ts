import { enCore } from "./core";
import { enEditor } from "./editor";
import { enPanels } from "./panels";
import { enCompose } from "./compose";
import { enBuiltin } from "./builtin";
import { enAgent } from "./agent";

export const en = {
  ...enCore,
  editor: enEditor,
  panels: enPanels,
  compose: enCompose,
  builtin: enBuiltin,
  agent: enAgent,
};
