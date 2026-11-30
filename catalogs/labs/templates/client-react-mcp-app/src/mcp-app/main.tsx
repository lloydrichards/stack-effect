import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../index.css";
import { McpAppShell } from "./shell";

const rootElement = document.getElementById("root");

if (rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      <McpAppShell />
    </StrictMode>,
  );
}
