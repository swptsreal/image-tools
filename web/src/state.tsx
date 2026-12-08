import { createContext, useContext } from "react";
import type { AppState } from "./api";

export interface AppStateContext {
  state: AppState;
  refresh: () => void;
  applyUsage: (usage: AppState["usage"]) => void;
}

export const StateContext = createContext<AppStateContext | null>(null);

export function useAppState(): AppStateContext {
  const ctx = useContext(StateContext);
  if (!ctx) throw new Error("StateContext chưa được cung cấp");
  return ctx;
}
