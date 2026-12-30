import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { DEFAULT_TOOL_ID, TOOLS, isEditorPath, toolByPath } from "./tools";
import { localizePath, parseLocalePath } from "../../shared/i18n";
import { useI18n } from "./i18n/I18nProvider";
import { wt } from "./i18n/locale";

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
  const { locale } = useI18n();
  const localeRef = useRef(locale);
  localeRef.current = locale;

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
      const currentLocale = localeRef.current;
      setToolId(id);
      if (!isEditorPath(location.pathname)) {
        navigate(localizePath(target?.path ?? "/editor", currentLocale));
        return;
      }
      const info = parseLocalePath(location.pathname);
      // Nếu đang ở URL riêng của một tool (không phải /editor), cập nhật URL theo tool mới mà không tạo lịch sử thừa.
      if (info.basePath !== "/editor" && target && info.basePath !== target.path) {
        navigate(localizePath(target.path, currentLocale), { replace: true });
      }
    },
    [navigate, location.pathname],
  );

  const value = useMemo(() => ({ toolId, openTool }), [toolId, openTool]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useEditor(): EditorContextValue {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error(wt("builtin.context.editorProvider"));
  return ctx;
}
