import { useCallback, useEffect, useState } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { api, type AppState } from "./api";
import { StateContext } from "./state";
import { StatusProvider } from "./status-context";
import { FilesProvider } from "./files";
import { PreviewProvider } from "./preview-context";
import { ShortcutsProvider } from "./shortcuts-context";
import { ToolModeProvider } from "./tool-mode-context";
import { EditorProvider, useEditor } from "./editor-context";
import { AgentProvider } from "./agent/agent-context";
import { DEFAULT_TOOL_ID, TOOLS, toolByPath } from "./tools";
import Layout from "./components/Layout";
import Home from "./pages/Home";
import EditorPage from "./pages/EditorPage";
import History from "./pages/History";
import PrivacyPage from "./pages/PrivacyPage";
import LicensesPage from "./pages/LicensesPage";
import ClientPanel from "./panels/PanelSwitch";

/** Toàn bộ công cụ sống trong một editor duy nhất. */
function EditorRoute() {
  const { toolId } = useEditor();
  const tool = TOOLS.find((item) => item.id === toolId) ?? TOOLS.find((item) => item.id === DEFAULT_TOOL_ID) ?? TOOLS[0]!;

  if (tool.clientPage) return <ClientPanel id={tool.clientPage} />;
  return <EditorPage />;
}

/** Link cũ (/compress-image, /ocr…) → mở editor với đúng công cụ. */
function LegacyRoute() {
  const { openTool } = useEditor();
  const navigate = useNavigate();
  const location = useLocation();
  const tool = toolByPath(location.pathname);

  useEffect(() => {
    if (tool) openTool(tool.id);
    else navigate("/", { replace: true });
  }, [tool, openTool, navigate]);

  return <div className="empty">Đang mở editor…</div>;
}

export default function App() {
  const [state, setState] = useState<AppState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api
      .state()
      .then((next) => {
        setState(next);
        setError(null);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Không tải được cấu hình.");
      });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (error) {
    return (
      <div className="content" style={{ maxWidth: 560, margin: "60px auto" }}>
        <div className="card">
          <h1 style={{ fontSize: 19, marginBottom: 10 }}>Không kết nối được máy chủ</h1>
          <div className="notice error" style={{ marginTop: 8 }}>
            {error}
          </div>
          <button type="button" className="btn btn-primary" style={{ marginTop: 16 }} onClick={load}>
            Thử lại
          </button>
        </div>
      </div>
    );
  }

  if (!state) return <div className="empty">Đang tải…</div>;

  const applyUsage = (usage: AppState["usage"]) => {
    setState((prev) => (prev ? { ...prev, usage } : prev));
  };

  return (
    <StateContext.Provider value={{ state, refresh: load, applyUsage }}>
      <StatusProvider>
        <EditorProvider>
          <FilesProvider>
            <PreviewProvider>
              <ShortcutsProvider>
                <ToolModeProvider>
                  <AgentProvider>
                    <Routes>
                      <Route element={<Layout />}>
                        <Route index element={<Home />} />
                        <Route path="/editor" element={<EditorRoute />} />
                        <Route path="/history" element={<History />} />
                        <Route path="/privacy" element={<PrivacyPage />} />
                        <Route path="/licenses" element={<LicensesPage />} />
                        <Route path="*" element={<LegacyRoute />} />
                      </Route>
                    </Routes>
                  </AgentProvider>
                </ToolModeProvider>
              </ShortcutsProvider>
            </PreviewProvider>
          </FilesProvider>
        </EditorProvider>
      </StatusProvider>
    </StateContext.Provider>
  );
}
