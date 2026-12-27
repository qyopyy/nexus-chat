"use client";

// Watch later + watch history, kept on this device.
import { withProgress, type Watched } from "./videoBrowse";

const LATER = "nexus:watchLater";
const HIST = "nexus:watchHistory";
const read = <T,>(k: string, d: T): T => {
  try {
    return JSON.parse(localStorage.getItem(k) ?? "null") ?? d;
  } catch {
    return d;
  }
};
const write = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* private mode */
  }
};

export const watchLater = () => read<string[]>(LATER, []);
export const isLater = (id: string) => watchLater().includes(id);
export function toggleLater(id: string) {
  const l = watchLater();
  const on = !l.includes(id);
  write(LATER, on ? [id, ...l].slice(0, 200) : l.filter((x) => x !== id));
  return on;
}

export const history = () => read<Watched[]>(HIST, []);
/** Note that a video was opened. How far the viewer had got in it before is kept, so that it can still be carried on with. */
export function addHistory(id: string, t = 0) {
  const old = history().find((h) => h.id === id);
  write(HIST, [{ id, at: Date.now(), t: t || old?.t || 0, ...(old?.d ? { d: old.d } : {}) }, ...history().filter((h) => h.id !== id)].slice(0, 200));
}
/** Remember how far into a video the viewer is (seconds in, of how many), so that the Videos tab can offer to carry on. */
export function saveProgress(id: string, t: number, d: number) {
  write(HIST, withProgress(history(), id, t, d, Date.now()));
}
export function clearHistory() {
  write(HIST, []);
}
