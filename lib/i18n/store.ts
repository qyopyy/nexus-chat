"use client";
// The chosen language, kept on this device. English and Hungarian ship with the app; any other language is translated by AI once,
// then remembered on the device (and cached by the server), so it works offline afterwards.
import { create } from "zustand";
import { BUILTIN, guessLang, isLang, langByCode } from "./langs";
import { cleanTranslation, compileMatchers, fill, translateText, type Dict, type Matcher } from "./core";
import { HU, EN_KEYS } from "./dict";

const LANG_KEY = "nx.lang";
const CACHE = (c: string) => `nx.i18n.v1.${c}`;
const ENID: Dict = Object.fromEntries(EN_KEYS.map((k) => [k, k]));

type State = {
  lang: string;
  dict: Dict;
  matchers: Matcher[];
  busy: boolean;
  error: string | null;
  init: () => void;
  setLang: (code: string) => Promise<void>;
};

function dictFor(code: string): Dict {
  if (code === "en") return {};
  if (code === "hu") return HU;
  try {
    const raw = localStorage.getItem(CACHE(code));
    if (raw) return cleanTranslation(ENID, JSON.parse(raw));
  } catch {
    /* cache unreadable: translate again */
  }
  return {};
}
const matchersFor = (d: Dict) => compileMatchers(Object.keys(d));
const HU_M = matchersFor(HU);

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
  init: () => {
    let code = "";
    try {
      code = localStorage.getItem(LANG_KEY) ?? "";
    } catch {
      /* private mode */
    }
    if (!isLang(code)) code = typeof navigator !== "undefined" && (navigator.languages ?? [navigator.language]).some((x) => /^hu/i.test(x)) ? "hu" : "en";
    const d = dictFor(code);
    set({ lang: code, dict: d, matchers: code === "hu" ? HU_M : matchersFor(d) });
    apply(code);
    // a language that was chosen earlier but whose translation never arrived: try again quietly
    if (!BUILTIN.includes(code) && !Object.keys(d).length) void get().setLang(code);
  },
  setLang: async (code) => {
    if (!isLang(code)) return;
    try {
      localStorage.setItem(LANG_KEY, code);
    } catch {
      /* private mode */
    }
    apply(code);
    if (BUILTIN.includes(code)) return set({ lang: code, dict: code === "hu" ? HU : {}, matchers: code === "hu" ? HU_M : [], busy: false, error: null });
    const cached = dictFor(code);
    if (Object.keys(cached).length) return set({ lang: code, dict: cached, matchers: matchersFor(cached), busy: false, error: null });
    set({ lang: code, dict: {}, matchers: [], busy: true, error: null });
    try {
      const r = await fetch(`/api/translate?lang=${encodeURIComponent(code)}`);
      const j = (await r.json()) as { dict?: unknown; error?: string };
      if (get().lang !== code) return; // they picked something else meanwhile
      if (!r.ok || !j.dict) return set({ busy: false, error: j.error ?? "Could not translate right now. Showing English." });
      const d = cleanTranslation(ENID, j.dict);
      if (Object.keys(d).length < EN_KEYS.length * 0.5) return set({ busy: false, error: "The translation came back incomplete. Showing English." });
      try {
        localStorage.setItem(CACHE(code), JSON.stringify(d));
      } catch {
        /* storage full: it will be fetched again next time */
      }
      set({ dict: d, matchers: matchersFor(d), busy: false, error: null });
    } catch {
      if (get().lang === code) set({ busy: false, error: "No connection. Showing English." });
    }
  },
}));

/** Hook: `const t = useT(); t("Feed")`, `t("Level {n}", { n: 3 })`. Unknown text stays English. */
export function useT() {
  const dict = useLang((s) => s.dict);
  return (key: string, vars?: Record<string, string | number>): string => {
    const v = dict[key];
    return fill(typeof v === "string" && v ? v : key, vars);
  };
}
/** Hook: translates a finished English message (from the pet engine) by template. */
export function useTr() {
  const dict = useLang((s) => s.dict);
  const matchers = useLang((s) => s.matchers);
  return (msg: string): string => translateText(msg, dict, matchers);
}
export { guessLang };
