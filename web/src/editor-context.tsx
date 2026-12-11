import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { DEFAULT_TOOL_ID, TOOLS } from "./tools";

const TOOL_KEY = "it_tool";

interface EditorContextValue {
  toolId: string;
  /** Đổi công cụ trong editor; chỉ điều hướng nếu đang ở trang khác. */
  openTool: (id: string) => void;
}

const Ctx = createContext<EditorContextValue | null>(null);

function initialTool(): string {
  try {
    const saved = localStorage.getItem(TOOL_KEY);
    if (saved && TOOLS.some((tool) => tool.id === saved)) return saved;
  } catch {
    /* bỏ qua */
  }
  return DEFAULT_TOOL_ID;
}

export function EditorProvider({ children }: { children: ReactNode }) {
  const [toolId, setToolId] = useState(initialTool);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    try {
      localStorage.setItem(TOOL_KEY, toolId);
    } catch {
      /* bỏ qua */
    }
  }, [toolId]);

  const openTool = useCallback(
    (id: string) => {
      setToolId(id);
      // Đang trong editor thì đổi tại chỗ, không đổi URL.
      if (location.pathname !== "/editor") navigate("/editor");
    },
    [navigate, location.pathname],
  );

  const value = useMemo(() => ({ toolId, openTool }), [toolId, openTool]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useEditor(): EditorContextValue {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("EditorProvider chưa được bọc ngoài ứng dụng");
  return ctx;
}
