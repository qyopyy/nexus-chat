/** Pause background work while the tab is hidden, and share one in-flight request. */

export function tabHidden(doc: { visibilityState?: string; hidden?: boolean } | null | undefined = typeof document === "undefined" ? null : document) {
  if (!doc) return false;
  if (doc.visibilityState) return doc.visibilityState === "hidden";
  return !!doc.hidden;
}

/** Run `fn` on an interval, skip ticks while the tab is hidden, and catch up when it becomes visible. */
export function startVisibleInterval(fn: () => void, ms: number, opts?: { runImmediately?: boolean; hiddenMs?: number }) {
  if (typeof window === "undefined") return () => {};
  let stopped = false;
  const tick = () => {
    if (stopped) return;
    if (tabHidden()) return;
    fn();
  };
  if (opts?.runImmediately !== false) tick();
  const timer = window.setInterval(tick, ms);
  const onVis = () => {
    if (!tabHidden()) tick();
  };
  document.addEventListener("visibilitychange", onVis);
  return () => {
    stopped = true;
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", onVis);
  };
}

const inflight = new Map<string, Promise<unknown>>();

/** One shared promise per key so overlapping polls do not stampede the same endpoint. */
export function coalesce<T>(key: string, run: () => Promise<T>): Promise<T> {
  const hit = inflight.get(key) as Promise<T> | undefined;
  if (hit) return hit;
  const pending = run().finally(() => {
    if (inflight.get(key) === pending) inflight.delete(key);
  });
  inflight.set(key, pending);
  return pending;
}
