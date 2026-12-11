import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { reportError } from "./api";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");

window.addEventListener("error", (event) => {
  reportError("window", event.error ?? event.message);
});
window.addEventListener("unhandledrejection", (event) => {
  reportError("promise", event.reason);
});

createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
