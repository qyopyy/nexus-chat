/**
 * Tesla browser layout. The car has no app store, so Nexus runs in the built-in
 * Chromium browser (user agent contains "Tesla" or "QtCarBrowser").
 *
 * Resolution order:
 * 1. ?car=0 / off / false forces the normal layout (handy while testing).
 * 2. ?car=1 / on / true, or the /car bookmark, forces car layout.
 * 3. A saved preference of "on" or "off".
 * 4. Otherwise the Tesla user agent turns it on by itself.
 */

export const CAR_STORAGE_KEY = "nexus.carMode";
export const CAR_MODE_EVENT = "nexus-car-mode";
export const CAR_LOCATION_EVENT = "nexus-car-location";

export type CarPreference = "auto" | "on" | "off";
export type CarLocationKind = "missing" | "insecure" | "denied" | "timeout" | "unavailable";

export function isTeslaUserAgent(ua: string): boolean {
  return /Tesla|QtCarBrowser/i.test(ua || "");
}

/** null when the query does not mention car mode. */
export function carQueryOverride(search: string): "on" | "off" | null {
  const raw = search.startsWith("?") ? search.slice(1) : search;
  const value = new URLSearchParams(raw).get("car");
  if (value == null) return null;
  if (value === "0" || value === "off" || value === "false") return "off";
  if (value === "1" || value === "on" || value === "true" || value === "") return "on";
  return null;
}

export function isCarPath(pathname: string): boolean {
  return pathname === "/car" || pathname.startsWith("/car/");
}

export function readCarPreference(storage: { getItem(key: string): string | null } | null): CarPreference {
  try {
    const value = storage?.getItem(CAR_STORAGE_KEY);
    if (value === "on" || value === "off" || value === "auto") return value;
  } catch {
    /* private mode */
  }
  return "auto";
}

export function resolveCarMode(input: {
  ua: string;
  search: string;
  pathname: string;
  preference: CarPreference;
}): boolean {
  const query = carQueryOverride(input.search);
  if (query === "off") return false;
  if (query === "on" || isCarPath(input.pathname)) return true;
  if (input.preference === "on") return true;
  if (input.preference === "off") return false;
  return isTeslaUserAgent(input.ua);
}

export const CAR_SAFETY_NOTICE = "For passengers, or while parked.";

/** YouTube's redirect is allow-listed for theater fullscreen in the Tesla browser. */
export function teslaTheaterUrl(pageUrl: string): string {
  return `https://www.youtube.com/redirect?q=${encodeURIComponent(pageUrl)}`;
}

export function carLocationNotice(kind: CarLocationKind): string {
  switch (kind) {
    case "insecure":
      return "Location needs a secure connection. The map still works without your pin.";
    case "missing":
      return "This browser can't share location. The map still works — pan, zoom, and open saved places.";
    case "denied":
      return "Location is blocked. The map still works — allow it when parked, or keep going without your pin.";
    case "timeout":
      return "Location timed out. The map still works — try again when parked.";
    default:
      return "Couldn't read a location. The map still works without your pin.";
  }
}

export function carLocationKindFromMessage(message: string): CarLocationKind {
  if (/secure|https/i.test(message)) return "insecure";
  if (/isn.t available|not available|can.t share/i.test(message)) return "missing";
  if (/denied|permission|blocked/i.test(message)) return "denied";
  if (/timeout|timed out/i.test(message)) return "timeout";
  return "unavailable";
}

/**
 * Runs before first paint. Keep this in step with resolveCarMode —
 * carMode.test.mts checks both against the same cases.
 */
export const CAR_BOOT_SOURCE = `(function(){try{var ua=navigator.userAgent||"";var q=new URLSearchParams(location.search).get("car");var path=location.pathname||"";var pref=null;try{pref=localStorage.getItem(${JSON.stringify(CAR_STORAGE_KEY)});}catch(e){}var on=false;if(q==="0"||q==="off"||q==="false")on=false;else if(q==="1"||q==="on"||q==="true"||q===""||path==="/car"||path.indexOf("/car/")===0)on=true;else if(pref==="on")on=true;else if(pref==="off")on=false;else on=/Tesla|QtCarBrowser/i.test(ua);var root=document.documentElement;root.classList.toggle("car-mode",on);if(on)root.setAttribute("data-car","1");else root.removeAttribute("data-car");}catch(e){}})();`;
