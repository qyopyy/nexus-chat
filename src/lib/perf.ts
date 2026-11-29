/**
 * Performance mode. "auto" watches the device (memory, cores, data saver, and how smoothly the page actually draws)
 * and switches the heavy visuals off by itself; "lite" and "full" force it either way.
 * Pure helpers live here so they can be tested without a browser.
 */
export type PerfMode = "auto" | "lite" | "full";
export const PERF_KEY = "nx.perf";
export const PERF_AUTO_KEY = "nx.perf.auto";

export type DeviceHints = {
  memoryGb?: number;
  cores?: number;
  saveData?: boolean;
  reducedMotion?: boolean;
};

export function parseMode(v: unknown): PerfMode {
  return v === "lite" || v === "full" ? v : "auto";
}

/** true when the hardware alone says "go easy" (does not look at the frame rate) */
export function weakDevice(h: DeviceHints): boolean {
  if (h.saveData) return true;
  if (h.reducedMotion) return true;
  if (typeof h.memoryGb === "number" && h.memoryGb > 0 && h.memoryGb <= 4) return true;
  if (typeof h.cores === "number" && h.cores > 0 && h.cores <= 4) return true;
  return false;
}

/** average ms per frame from a list of frame timestamps (ms); ignores the first frames while the page is still starting */
export function avgFrameMs(stamps: number[], skip = 5): number {
  const s = stamps.slice(skip);
  if (s.length < 10) return 0;
  const gaps: number[] = [];
  for (let i = 1; i < s.length; i++) {
    const g = s[i] - s[i - 1];
    if (g > 0 && g < 500) gaps.push(g); // long gaps = tab was hidden, not slowness
  }
  if (gaps.length < 8) return 0;
  gaps.sort((a, b) => a - b);
  // trimmed mean: drop the best and worst tenth so one hiccup doesn't decide
  const cut = Math.floor(gaps.length / 10);
  const kept = gaps.slice(cut, gaps.length - cut);
  return kept.reduce((a, b) => a + b, 0) / kept.length;
}

/** under about 40 fps while idle-ish = the page is struggling on this device */
export function struggling(ms: number): boolean {
  return ms > 25;
}

/** final answer for the page */
export function resolveLite(mode: PerfMode, hints: DeviceHints, measuredLite: boolean): boolean {
  if (mode === "lite") return true;
  if (mode === "full") return false;
  return weakDevice(hints) || measuredLite;
}
