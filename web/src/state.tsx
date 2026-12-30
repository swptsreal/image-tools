import { createContext, useContext } from "react";
import type { AppState } from "./api";
import { wt } from "./i18n/locale";

export interface AppStateContext {
  state: AppState;
  refresh: () => void;
  applyUsage: (usage: AppState["usage"]) => void;
}

export const StateContext = createContext<AppStateContext | null>(null);

export function useAppState(): AppStateContext {
  const ctx = useContext(StateContext);
  if (!ctx) throw new Error(wt("builtin.context.stateContext"));
  return ctx;
}
