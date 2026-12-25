import "@fontsource-variable/mona-sans/wdth.css";
import "@fontsource/commit-mono/300.css";
import "./palettes.css";
import "./styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
