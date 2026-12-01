export type HandsetPlatform = "ios" | "ipados" | "macos" | "android" | "web" | "desktop";

/** A phone, including the installed Nexus app when its web view hides "iPhone" from the user agent. */
export function looksLikePhone(ua: string, nativePlatform?: string | null) {
  if (/iPhone|iPad|Android|Mobile|NexusApp/i.test(ua)) return true;
  return nativePlatform === "ios" || nativePlatform === "android";
}

export function isPhoneDevice() {
  // Node has navigator and no window. /phone prerenders there, so window has to be checked first.
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string } }).Capacitor;
  const native = cap?.isNativePlatform?.() ? cap.getPlatform?.() ?? null : null;
  return looksLikePhone(navigator.userAgent, native);
}

export function detectPlatform(): HandsetPlatform {
  if (typeof window === "undefined" || typeof navigator === "undefined") return "web";
  const ua = navigator.userAgent;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string } }).Capacitor;
  if (/Electron|NexusDesktop/i.test(ua)) return "desktop";
  if (cap?.isNativePlatform?.() && cap.getPlatform?.() === "ios") return /iPad/i.test(ua) ? "ipados" : "ios";
  if (cap?.isNativePlatform?.() && cap.getPlatform?.() === "android") return "android";
  if (/iPad/i.test(ua)) return "ipados";
  if (/iPhone|iPod/i.test(ua)) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "web";
}
