import { useCallback, useEffect, useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { api, type AppState } from "./api";
import { StateContext } from "./state";
import { FilesProvider } from "./files";
import { TOOLS } from "./tools";
import Layout from "./components/Layout";
import Home from "./pages/Home";
import ToolPage from "./pages/ToolPage";
import History from "./pages/History";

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
      <FilesProvider>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Home />} />
            {TOOLS.map((tool) => (
              <Route key={tool.id} path={tool.path} element={<ToolPage tool={tool} />} />
            ))}
            <Route path="/history" element={<History />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </FilesProvider>
    </StateContext.Provider>
  );
}
