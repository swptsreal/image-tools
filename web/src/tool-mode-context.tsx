import { createContext, useCallback, useContext, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { wt } from "./i18n/locale";

export type ToolMode =
  | "select"
  | "brush"
  | "shape"
  | "eyedropper"
  | "pan"
  | "marquee"
  | "ellipse"
  | "lasso"
  | "wand";

interface ToolModeContextValue {
  mode: ToolMode;
  modeSeq: number;
  setMode: (mode: ToolMode) => void;
}

const Ctx = createContext<ToolModeContextValue | null>(null);

export function ToolModeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ToolMode>("select");
  const [modeSeq, setModeSeq] = useState(0);
  const setMode = useCallback((next: ToolMode) => {
    setModeState(next);
    setModeSeq((n) => n + 1);
  }, []);
  const value = useMemo(() => ({ mode, modeSeq, setMode }), [mode, modeSeq, setMode]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useToolMode(): ToolModeContextValue {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error(wt("builtin.context.toolModeProvider"));
  return ctx;
}
