import { uiPhrase } from "./core";

const CACHE = (c: string) => `nx.i18n.extra.v1.${c}`;

export function extraDict(code: string): Record<string, string> {
  if (typeof localStorage === "undefined" || !code || code === "en") return {};
  try {
    const raw = localStorage.getItem(CACHE(code));
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) if (typeof v === "string" && v && uiPhrase(k)) out[k] = v;
    return out;
  } catch {
    return {};
  }
}

export function saveExtra(code: string, dict: Record<string, string>) {
  try {
    const next = { ...extraDict(code), ...dict };
    localStorage.setItem(CACHE(code), JSON.stringify(next));
  } catch {
    /* storage full */
  }
}
