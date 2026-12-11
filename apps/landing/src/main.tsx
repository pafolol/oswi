import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// The browser looks for #fragment before React has rendered it: jump once the page exists.
if (location.hash) {
  requestAnimationFrame(() =>
    document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView(),
  );
}
