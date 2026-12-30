import { createContext, useCallback, useContext, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { wt } from "../i18n/locale";

interface AgentContextValue {
  open: boolean;
  setOpen: (value: boolean) => void;
  toggle: () => void;
}

const Ctx = createContext<AgentContextValue | null>(null);

export function AgentProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const toggle = useCallback(() => setOpen((value) => !value), []);
  const value = useMemo(() => ({ open, setOpen, toggle }), [open, toggle]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAgent(): AgentContextValue {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error(wt("agent.errors.missingProvider"));
  return ctx;
}
