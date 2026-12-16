import { createContext, useContext, useMemo, useState } from "react";
import type { ReactNode } from "react";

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
  setMode: (mode: ToolMode) => void;
}

const Ctx = createContext<ToolModeContextValue | null>(null);

export function ToolModeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<ToolMode>("select");
  const value = useMemo(() => ({ mode, setMode }), [mode]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useToolMode(): ToolModeContextValue {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("ToolModeProvider chưa được bọc ngoài ứng dụng");
  return ctx;
}
