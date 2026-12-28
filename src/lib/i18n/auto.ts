"use client";
// Interface lines that are not in the built-in dictionary are sent in small batches and remembered on this device.
import { uiPhrase } from "./core";
import { extraDict, saveExtra } from "./extraCache";
import { useLang } from "./store";
import { loadGuardState, noteTranslateFailure, noteTranslateSuccess, translateDown } from "../translateGuard";

const pending = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;

export function notePhrase(s: string) {
  const key = s.trim();
  const { lang, dict, downUntil } = useLang.getState();
  if (lang === "en" || !uiPhrase(key) || dict[key]) return;
  if (downUntil > Date.now()) return; // breaker open: don't even queue
  pending.add(key);
  if (timer) return;
  timer = setTimeout(() => void flush(), 600);
}

async function flush() {
  timer = null;
  const lang = useLang.getState().lang;
  if (lang === "en" || !pending.size) return;
  const texts = [...pending].slice(0, 30);
  for (const t of texts) pending.delete(t);
  const cached = extraDict(lang);
  const known: Record<string, string> = {};
  const missing: string[] = [];
  for (const t of texts) {
    if (cached[t]) known[t] = cached[t];
    else missing.push(t);
  }
  if (Object.keys(known).length) merge(lang, known);
  if (!missing.length) {
    if (pending.size) void flush();
    return;
  }
  // Failure guard (1.110.0): while the breaker is open, leave the
  // English text and stop re-asking — this flusher used to re-POST on
  // every render and turned one missing API key into a 503/429 storm.
  if (translateDown(loadGuardState())) return;
  try {
    const r = await fetch("/api/translate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ lang, texts: missing }),
    });
    const j = (await r.json().catch(() => ({}))) as { dict?: Record<string, string> };
    const dict = j.dict && typeof j.dict === "object" ? j.dict : {};
    if (!r.ok || !Object.keys(dict).length) {
      const g = noteTranslateFailure();
      useLang.setState({ downUntil: g.downUntil });
      return; // phrases stay English; the guard's cooldown paces any retry
    }
    noteTranslateSuccess();
    useLang.setState({ downUntil: 0 });
    saveExtra(lang, dict);
    merge(lang, dict);
  } catch {
    const g = noteTranslateFailure();
    useLang.setState({ downUntil: g.downUntil });
    return;
  }
  if (pending.size) timer = setTimeout(() => void flush(), 700);
}

function merge(lang: string, extra: Record<string, string>) {
  if (useLang.getState().lang !== lang) return;
  const dict = { ...useLang.getState().dict };
  let changed = false;
  for (const [k, v] of Object.entries(extra)) {
    if (typeof v === "string" && v && !dict[k]) {
      dict[k] = v;
      changed = true;
    }
  }
  if (changed) useLang.setState({ dict });
}
