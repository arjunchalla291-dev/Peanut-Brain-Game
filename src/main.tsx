import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import { isNative } from "./platform/native";

// Warm the bundled fonts so canvas text (score popups) uses them from frame one.
if (typeof document !== "undefined" && "fonts" in document) {
  void document.fonts.load('900 16px "Nunito"').catch(() => {});
  void document.fonts.load('400 16px "Bungee"').catch(() => {});
}

// Offline support for the installable web version. Skipped inside the native
// Android shell (assets are already local there).
if (
  import.meta.env.PROD &&
  !isNative &&
  typeof navigator !== "undefined" &&
  "serviceWorker" in navigator &&
  /^https?:$/.test(window.location.protocol)
) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(() => {
      /* not available on this host — the game still runs fine */
    });
  });
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
