let deferredInstallPrompt = null;
const listeners = new Set();

function isInstalled() {
  return window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;
}

function currentState() {
  if (isInstalled()) return "installed";
  if (deferredInstallPrompt) return "available";
  return /iPad|iPhone|iPod/.test(window.navigator.userAgent) ? "manual-ios" : "manual";
}

function notify() {
  const state = currentState();
  listeners.forEach((listener) => listener(state));
}

export function getPwaInstallState() {
  return typeof window === "undefined" ? "manual" : currentState();
}

export function subscribePwaInstall(listener) {
  listeners.add(listener);
  listener(currentState());
  return () => listeners.delete(listener);
}

export async function requestPwaInstall() {
  if (!deferredInstallPrompt) return { outcome: "manual", state: currentState() };
  deferredInstallPrompt.prompt();
  const choice = await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  notify();
  return choice;
}

export function registerPwa() {
  if (typeof window === "undefined") return;

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    notify();
  });

  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}), { once: true });
  }
}
