import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { DEFAULT_TOOL_ID, TOOLS, isEditorPath, toolByPath } from "./tools";

const TOOL_KEY = "it_tool";

interface EditorContextValue {
  toolId: string;
  /** Đổi công cụ trong editor; giữ nguyên URL công cụ khi vào trực tiếp để hỗ trợ SEO. */
  openTool: (id: string) => void;
}

const Ctx = createContext<EditorContextValue | null>(null);

function initialTool(): string {
  if (typeof window !== "undefined") {
    const fromPath = toolByPath(window.location.pathname);
    if (fromPath) return fromPath.id;
  }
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

  // Đồng bộ công cụ khi điều hướng trực tiếp tới URL của từng công cụ (/remove-background, /id-photo…).
  useEffect(() => {
    const matched = toolByPath(location.pathname);
    if (matched) setToolId(matched.id);
  }, [location.pathname]);

  useEffect(() => {
    try {
      localStorage.setItem(TOOL_KEY, toolId);
    } catch {
      /* bỏ qua */
    }
  }, [toolId]);

  const openTool = useCallback(
    (id: string) => {
      const target = TOOLS.find((item) => item.id === id);
      setToolId(id);
      if (!isEditorPath(location.pathname)) {
        navigate(target?.path ?? "/editor");
        return;
      }
      // Nếu đang ở URL riêng của một tool (không phải /editor), cập nhật URL theo tool mới mà không tạo lịch sử thừa.
      if (location.pathname !== "/editor" && target && location.pathname !== target.path) {
        navigate(target.path, { replace: true });
      }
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
