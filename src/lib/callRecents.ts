// A short call history kept on this device. No imports, so it is easy to test.

export type Recent = { id: string; kind: "nexus" | "pstn"; who: string; name: string; at: number; dir: "out" | "in"; video?: boolean };
const KEY = "nx.call.recents";

export function pushRecentCall(list: Recent[], r: Omit<Recent, "id">, max = 60): Recent[] {
  return [{ ...r, id: `${r.at}:${r.who}` }, ...list].slice(0, max);
}
export function loadRecents(): Recent[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    if (!Array.isArray(v)) return [];
    return v.filter((x): x is Recent => !!x && typeof x.who === "string" && typeof x.at === "number" && (x.kind === "nexus" || x.kind === "pstn")).slice(0, 60);
  } catch {
    return [];
  }
}
export function logRecent(r: Omit<Recent, "id">): Recent[] {
  const next = pushRecentCall(loadRecents(), r);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode */
  }
  return next;
}
export function clearRecents() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

