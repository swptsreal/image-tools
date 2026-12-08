import { useEffect, useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { api, type Me } from "./api";
import { TOOLS } from "./tools";
import Layout from "./components/Layout";
import Home from "./pages/Home";
import ToolPage from "./pages/ToolPage";
import History from "./pages/History";

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; me: Me };

export default function App() {
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    let alive = true;
    api
      .me()
      .then((me) => {
        if (alive) setState({ kind: "ready", me });
      })
      .catch((err: unknown) => {
        if (!alive) return;
        const message = err instanceof Error ? err.message : "Không xác định";
        setState({ kind: "error", message });
      });
    return () => {
      alive = false;
    };
  }, []);

  if (state.kind === "loading") {
    return <div className="empty">Đang kiểm tra phiên đăng nhập…</div>;
  }

  if (state.kind === "error") {
    return (
      <div className="content" style={{ maxWidth: 620, margin: "60px auto" }}>
        <div className="card">
          <h1 style={{ fontSize: 19, marginBottom: 10 }}>Chưa đăng nhập</h1>
          <p className="muted" style={{ marginTop: 0 }}>
            Trang này được bảo vệ bởi Cloudflare Access. Hãy mở lại đường dẫn gốc để đăng nhập
            bằng email được cấp quyền.
          </p>
          <div className="notice error" style={{ marginTop: 14 }}>
            {state.message}
          </div>
          <a className="btn btn-primary" href="/" style={{ marginTop: 16 }}>
            Thử lại
          </a>
        </div>
      </div>
    );
  }

  return (
    <Routes>
      <Route element={<Layout me={state.me} />}>
        <Route index element={<Home />} />
        {TOOLS.map((tool) => (
          <Route key={tool.id} path={tool.path} element={<ToolPage tool={tool} />} />
        ))}
        <Route path="/history" element={<History isAdmin={state.me.isAdmin} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
