import { useCallback, useEffect, useState } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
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
import { localizePath, parseLocalePath } from "../../shared/i18n";
import Layout from "./components/Layout";
import Home from "./pages/Home";
import EditorPage from "./pages/EditorPage";
import History from "./pages/History";
import PrivacyPage from "./pages/PrivacyPage";
import LicensesPage from "./pages/LicensesPage";
import ClientPanel from "./panels/PanelSwitch";

const INITIAL_APP_STATE: AppState = {
  public: true,
  config: {
    fileTtlHours: 24,
    maxUploadMb: 25,
    avifMaxDim: 1200,
    dailyLimit: 100,
  },
  usage: {
    used: 0,
    limit: 100,
    remaining: null,
    resetAt: 0,
  },
};

/** Toàn bộ công cụ sống trong một editor duy nhất. */
function EditorRoute() {
  const { toolId } = useEditor();
  const tool = TOOLS.find((item) => item.id === toolId) ?? TOOLS.find((item) => item.id === DEFAULT_TOOL_ID) ?? TOOLS[0]!;

  if (tool.clientPage) return <ClientPanel id={tool.clientPage} />;
  return <EditorPage />;
}

/** URL từng công cụ (/compress-image, /vi/remove-background…) mở thẳng trong editor. */
function ToolRoute() {
  const location = useLocation();
  const info = parseLocalePath(location.pathname);
  if (info.isLegacyEnglish) {
    return <Navigate to={`${localizePath(info.basePath, "en")}${location.search}${location.hash}`} replace />;
  }
  const tool = toolByPath(info.basePath);

  if (!tool) return <Navigate to={localizePath("/", info.locale)} replace />;
  const canonicalPath = localizePath(tool.path, info.locale);
  if (info.basePath !== tool.path) {
    return <Navigate to={`${canonicalPath}${location.search}${location.hash}`} replace />;
  }

  return <EditorRoute />;
}

export default function App() {
  const [state, setState] = useState<AppState>(INITIAL_APP_STATE);

  const load = useCallback(() => {
    api
      .state()
      .then((next) => {
        setState(next);
      })
      .catch(() => {
        /* Giữ cấu hình mặc định để công cụ chạy trình duyệt và nội dung SEO vẫn hiển thị bình thường. */
      });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const applyUsage = (usage: AppState["usage"]) => {
    setState((prev) => ({ ...prev, usage }));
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
                        <Route path="/vi" element={<Home />} />
                        <Route path="/editor" element={<EditorRoute />} />
                        <Route path="/vi/editor" element={<EditorRoute />} />
                        <Route path="/history" element={<History />} />
                        <Route path="/vi/history" element={<History />} />
                        <Route path="/privacy" element={<PrivacyPage />} />
                        <Route path="/vi/privacy" element={<PrivacyPage />} />
                        <Route path="/licenses" element={<LicensesPage />} />
                        <Route path="/vi/licenses" element={<LicensesPage />} />
                        <Route path="*" element={<ToolRoute />} />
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
