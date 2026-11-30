// Thin bridge to the Capacitor runtime. Every call is a no-op on the plain web
// build, so the same bundle powers the website, the PWA and the Android app.
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";

export const isNative: boolean = Capacitor.isNativePlatform();
export const platform: string = Capacitor.getPlatform(); // "web" | "android" | "ios"

export interface NativeHandlers {
  onBack: () => void;
  onBackground: () => void;
}

/** Registers Android hardware-back and app-state listeners. Returns a cleanup fn. */
export function initNative(handlers: NativeHandlers): () => void {
  if (!isNative) return () => {};
  const handles: Array<{ remove: () => Promise<void> }> = [];
  let disposed = false;

  void App.addListener("backButton", () => handlers.onBack()).then((h) => {
    if (disposed) void h.remove();
    else handles.push(h);
  });
  void App.addListener("appStateChange", ({ isActive }) => {
    if (!isActive) handlers.onBackground();
  }).then((h) => {
    if (disposed) void h.remove();
    else handles.push(h);
  });

  return () => {
    disposed = true;
    for (const h of handles) void h.remove();
  };
}

export function exitApp() {
  if (!isNative) return;
  void App.exitApp();
}

/** Best-effort landscape lock for the installed PWA (native app locks via the manifest). */
export function tryLockLandscape() {
  if (isNative) return;
  try {
    const o = screen.orientation as ScreenOrientation & { lock?: (t: string) => Promise<void> };
    if (o && typeof o.lock === "function") o.lock("landscape").catch(() => {});
  } catch {
    /* unsupported */
  }
}
