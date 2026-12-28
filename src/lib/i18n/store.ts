"use client";
// The chosen language, kept on this device. English and Hungarian ship with the app; any other language is translated by AI once,
// then remembered on the device (and cached by the server), so it works offline afterwards.
import { create } from "zustand";
import { BUILTIN, guessLang, isLang, langByCode } from "./langs";
import { cleanTranslation, compileMatchers, fill, translateText, type Dict, type Matcher } from "./core";
import { HU, EN_KEYS } from "./dict";
import { chromeDict } from "./chrome";
import { extraDict } from "./extraCache";
import { guardRetry, loadGuardState, noteTranslateFailure, noteTranslateSuccess, saveGuardState, translateDown, translateDownMessage } from "../translateGuard";

const LANG_KEY = "nx.lang";
const CACHE = (c: string) => `nx.i18n.v1.${c}`;
const ENID: Dict = Object.fromEntries(EN_KEYS.map((k) => [k, k]));

type State = {
  lang: string;
  dict: Dict;
  matchers: Matcher[];
  busy: boolean;
  error: string | null;
  /** Epoch ms until which translate fetches are paused by the failure guard (0 = not paused). */
  downUntil: number;
  init: () => void;
  setLang: (code: string) => Promise<void>;
  /** Manual retry from the language picker: clears the guard and fetches again now. */
  retryTranslate: () => Promise<void>;
};

function dictFor(code: string): Dict {
  const chrome = chromeDict(code);
  if (code === "en") return {};
  if (code === "hu") return { ...chrome, ...HU, ...extraDict(code) };
  try {
    const raw = localStorage.getItem(CACHE(code));
    if (raw) return { ...chrome, ...cleanTranslation(ENID, JSON.parse(raw)), ...extraDict(code) };
  } catch {
    /* cache unreadable: translate again */
  }
  return chrome;
}
const matchersFor = (d: Dict) => compileMatchers(Object.keys(d));

function apply(code: string) {
  const l = langByCode(code);
  if (typeof document !== "undefined" && l) {
    document.documentElement.lang = code;
    document.documentElement.dir = l.rtl ? "rtl" : "ltr";
  }
}

export const useLang = create<State>((set, get) => ({
  lang: "en",
  dict: {},
  matchers: [],
  busy: false,
  error: null,
  downUntil: 0,
  init: () => {
    let code = "";
    try {
      code = localStorage.getItem(LANG_KEY) ?? "";
    } catch {
      /* private mode */
    }
    if (!isLang(code)) code = typeof navigator !== "undefined" && (navigator.languages ?? [navigator.language]).some((x) => /^hu/i.test(x)) ? "hu" : "en";
    const d = dictFor(code);
    set({ lang: code, dict: d, matchers: matchersFor(d) });
    apply(code);
    // Fill the rest of the dictionary in the background. The chrome strings are already showing.
    if (!BUILTIN.includes(code)) void get().setLang(code);
  },
  setLang: async (code) => {
    if (!isLang(code)) return;
    try {
      localStorage.setItem(LANG_KEY, code);
    } catch {
      /* private mode */
    }
    apply(code);
    if (BUILTIN.includes(code)) {
      const built = dictFor(code);
      return set({ lang: code, dict: built, matchers: code === "hu" ? matchersFor(built) : [], busy: false, error: null });
    }
    const cached = dictFor(code);
    const chromeOnly = Object.keys(cached).length > 0 && Object.keys(cached).length <= Object.keys(chromeDict(code)).length + 2;
    if (Object.keys(cached).length && !chromeOnly) return set({ lang: code, dict: cached, matchers: matchersFor(cached), busy: false, error: null, downUntil: 0 });
    // Failure guard (1.110.0): while the breaker is open, don't spend
    // another request on an upstream that keeps answering 503 — say so
    // plainly and let the Retry button (or the cooldown) reopen it.
    const guard = loadGuardState();
    if (translateDown(guard)) {
      return set({ lang: code, dict: cached, matchers: matchersFor(cached), busy: false, error: translateDownMessage(guard), downUntil: guard.downUntil });
    }
    set({ lang: code, dict: cached, matchers: matchersFor(cached), busy: true, error: null });
    try {
      const r = await fetch(`/api/translate?lang=${encodeURIComponent(code)}`);
      const j = (await r.json()) as { dict?: unknown; error?: string };
      if (get().lang !== code) return; // they picked something else meanwhile
      const ai = cleanTranslation(ENID, j.dict);
      const merged = { ...chromeDict(code), ...ai };
      if (!r.ok || Object.keys(ai).length < 8) {
        const g = noteTranslateFailure();
        const downMsg = translateDownMessage(g);
        return set({ dict: Object.keys(merged).length ? merged : {}, matchers: matchersFor(merged), busy: false, downUntil: g.downUntil, error: downMsg ?? (Object.keys(merged).length ? null : (j.error ?? "Could not translate right now. Showing English.")) });
      }
      noteTranslateSuccess();
      try {
        localStorage.setItem(CACHE(code), JSON.stringify(merged));
      } catch {
        /* storage full: it will be fetched again next time */
      }
      set({ dict: merged, matchers: matchersFor(merged), busy: false, error: null, downUntil: 0 });
    } catch {
      if (get().lang === code) {
        const g = noteTranslateFailure();
        const keep = dictFor(code);
        set({ dict: keep, matchers: matchersFor(keep), busy: false, downUntil: g.downUntil, error: translateDownMessage(g) ?? (Object.keys(keep).length ? null : "No connection. Showing English.") });
      }
    }
  },
  retryTranslate: async () => {
    saveGuardState(guardRetry(loadGuardState()));
    set({ downUntil: 0, error: null });
    const code = get().lang;
    if (!BUILTIN.includes(code)) await get().setLang(code);
  },
}));

/** Hook: `const t = useT(); t("Feed")`, `t("Level {n}", { n: 3 })`. Unknown text stays English. */
export function useT() {
  const dict = useLang((s) => s.dict);
  return (key: string, vars?: Record<string, string | number>): string => {
    const v = dict[key];
    if (typeof v === "string" && v) return fill(v, vars);
    if (typeof window !== "undefined") void import("./auto").then((m) => m.notePhrase(key));
    return fill(key, vars);
  };
}
/** Hook: translates a finished English message (from the pet engine) by template. */
export function useTr() {
  const dict = useLang((s) => s.dict);
  const matchers = useLang((s) => s.matchers);
  return (msg: string): string => translateText(msg, dict, matchers);
}
export { guessLang };
