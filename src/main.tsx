import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./app";
import "../canble/vendor/fonts/fonts.css";
import "./styles.css";

const appElement = document.querySelector<HTMLElement>("#app");

if (appElement instanceof HTMLElement) {
  createRoot(appElement).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
} else {
  throw new Error("#app container is missing");
}
