// Pure translation helpers (no React, no storage) so they are easy to test and to use on the server too.
export type Dict = Record<string, string>;

/** "Hello {name}" + {name:"Ana"} → "Hello Ana". Unknown placeholders stay as written. */
export function fill(s: string, vars?: Record<string, string | number>): string {
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}
export function lookup(key: string, ...dicts: (Dict | undefined)[]): string {
  for (const d of dicts) if (d && typeof d[key] === "string" && d[key]) return d[key];
  return key;
}
const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(",");

/** Keeps only translated strings that are plausible: same keys, same {placeholders}, sane length. Everything else falls back to English. */
export function cleanTranslation(en: Dict, raw: unknown): Dict {
  const out: Dict = {};
  if (!raw || typeof raw !== "object") return out;
  const r = raw as Record<string, unknown>;
  for (const k of Object.keys(en)) {
    const v = r[k];
    if (typeof v !== "string") continue;
    const t = v.trim();
    if (!t || t.length > en[k].length * 4 + 40) continue;
    if (placeholders(t) !== placeholders(en[k])) continue;
    out[k] = t.replace(/[\u0000-\u001f]/g, " ");
  }
  return out;
}
/** Pulls the JSON object out of a model reply (it may arrive in a code fence). */
export function parseJsonObject(text: string): unknown {
  const a = text.indexOf("{");
  const b = text.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try {
    return JSON.parse(text.slice(a, b + 1));
  } catch {
    return null;
  }
}

// ---- translating text that is built in English elsewhere ("Mochi is napping.") by matching it against templates.
export type Matcher = { re: RegExp; names: string[]; key: string };
export function compileMatchers(keys: string[]): Matcher[] {
  const out: Matcher[] = [];
  for (const key of keys) {
    if (!/\{\w+\}/.test(key)) continue;
    const names: string[] = [];
    const src = key
      .split(/(\{\w+\})/)
      .map((part) => {
        const m = /^\{(\w+)\}$/.exec(part);
        if (m) {
          names.push(m[1]);
          return "(.+?)";
        }
        return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      })
      .join("");
    out.push({ re: new RegExp(`^${src}$`, "s"), names, key });
  }
  // longest literal text first, so "{n} days old" wins over a looser pattern
  return out.sort((a, b) => b.key.replace(/\{\w+\}/g, "").length - a.key.replace(/\{\w+\}/g, "").length);
}
/** Translates `msg` using exact entries first, then templates. Captured parts are translated too (a food name, a nested sentence). */
export function translateText(msg: string, dict: Dict, matchers: Matcher[], depth = 0): string {
  if (!msg) return msg;
  const exact = dict[msg];
  if (typeof exact === "string" && exact) return exact;
  if (depth > 2) return msg;
  // "… Level 3!" is appended to any message when the pet levels up; handle it first so the message part is matched on its own
  const lv = /^(.+[.!?…)]) Level (\d+)!$/s.exec(msg);
  if (lv && dict["{msg} Level {lv}!"]) return fill(dict["{msg} Level {lv}!"], { msg: translateText(lv[1], dict, matchers, depth + 1), lv: lv[2] });
  for (const m of matchers) {
    const r = m.re.exec(msg);
    const tpl = dict[m.key];
    if (!r || !tpl) continue;
    const vars: Record<string, string> = {};
    m.names.forEach((n, i) => (vars[n] = translateText(r[i + 1], dict, matchers, depth + 1)));
    return fill(tpl, vars);
  }
  return msg;
}

/** A short piece of interface copy. Names, links, and message bodies are not phrases. */
export function uiPhrase(s: string): boolean {
  const t = s.trim();
  if (t.length < 2 || t.length > 180) return false;
  if (/https?:|www\.|@\w/.test(t)) return false;
  if (!/[A-Za-zÀ-ÿĀ-žА-я\u0590-\u08FF\u3040-\u30ff\u4e00-\u9fff]/.test(t)) return false;
  return true;
}
