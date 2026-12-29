import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { I18nProvider } from "./i18n/I18nProvider";
import { reportError } from "./api";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");
// Nội dung SEO tĩnh do Worker chèn chỉ dùng trước khi app mount.
document.getElementById("seo-prerender")?.remove();

window.addEventListener("error", (event) => {
  reportError("window", event.error ?? event.message);
});
window.addEventListener("unhandledrejection", (event) => {
  reportError("promise", event.reason);
});

createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <I18nProvider>
        <App />
      </I18nProvider>
    </BrowserRouter>
  </StrictMode>,
);
