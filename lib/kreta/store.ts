"use client";
// Nexus KRÉTA on this device: the sign-in (kept here, never on Nexus servers), the last data, and the chosen look.
import { create } from "zustand";
import { codeFromPasted, loginUrl, makePkce, type KretaConfig } from "./auth";
import { demoData } from "./demo";
import { cleanTheme, DEFAULT_THEME_ID, THEMES, themeById, type KTheme } from "./themes";
import { EMPTY_DATA, type KretaData, type Lesson } from "./types";
import { addDays, weekStart } from "./week";

type Session = { access: string; refresh: string; expiresAt: number; institute: string; keep: boolean };
const SESSION_KEY = "nx.kreta.session";
const CACHE_KEY = "nx.kreta.cache";
const THEME_KEY = "nx.kreta.theme";
const CUSTOM_KEY = "nx.kreta.custom";
const VERIFIER_KEY = "nx.kreta.pkce";

const store = (keep: boolean) => (keep ? localStorage : sessionStorage);
function read<T>(key: string, keep?: boolean): T | null {
  try {
    const raw = (keep === undefined ? (localStorage.getItem(key) ?? sessionStorage.getItem(key)) : store(keep).getItem(key)) ?? null;
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function write(key: string, v: unknown, keep: boolean) {
  try {
    store(keep).setItem(key, JSON.stringify(v));
  } catch {
    /* storage full or blocked: the app still works for this visit */
  }
}
function wipe(...keys: string[]) {
  for (const k of keys)
    try {
      localStorage.removeItem(k);
      sessionStorage.removeItem(k);
    } catch {
      /* ignore */
    }
}

type Status = "idle" | "loading" | "ready" | "error";
type State = {
  ready: boolean;
  session: Session | null;
  demo: boolean;
  data: KretaData;
  status: Status;
  error: string | null;
  partial: string[];
  themeId: string;
  custom: KTheme | null;
  init: () => void;
  startLogin: () => Promise<string>;
  finishLogin: (pasted: string, keep: boolean) => Promise<boolean>;
  enterDemo: () => void;
  refresh: () => Promise<void>;
  loadWeek: (anyDayInWeek: string) => Promise<void>;
  signOut: () => void;
  setTheme: (id: string) => void;
  setCustom: (t: KTheme) => void;
};

async function post<T>(url: string, body: unknown): Promise<{ ok: boolean; status: number; json: T & { error?: string } }> {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = (await r.json().catch(() => ({}))) as T & { error?: string };
  return { ok: r.ok, status: r.status, json };
}

export const useKreta = create<State>((set, get) => {
  /** A token that is good for at least a minute, renewed with the refresh token when needed. */
  async function freshSession(force = false): Promise<Session | null> {
    const s = get().session;
    if (!s) return null;
    if (!force && s.expiresAt - Date.now() > 60_000) return s;
    if (!s.refresh) return null;
    const r = await post<{ tokens?: { access: string; refresh: string; expiresAt: number; institute: string } }>("/api/kreta/token", { refresh: s.refresh, institute: s.institute });
    if (!r.ok || !r.json.tokens) return null;
    const t = r.json.tokens;
    const next: Session = { access: t.access, refresh: t.refresh || s.refresh, expiresAt: t.expiresAt, institute: t.institute || s.institute, keep: s.keep };
    write(SESSION_KEY, next, s.keep);
    set({ session: next });
    return next;
  }
  async function call(extra: Record<string, unknown>): Promise<{ data?: KretaData & { partial?: string[] }; error?: string; expired?: boolean }> {
    let s = await freshSession();
    if (!s) return { error: "Your KRÉTA sign-in ran out. Sign in again.", expired: true };
    for (let attempt = 0; attempt < 2; attempt++) {
      const r = await post<{ data?: KretaData & { partial?: string[] } }>("/api/kreta/data", { token: s.access, institute: s.institute, ...extra });
      if (r.ok && r.json.data) return { data: r.json.data };
      if (r.status === 401 && attempt === 0) {
        const again = await freshSession(true);
        if (!again) return { error: "Your KRÉTA sign-in ran out. Sign in again.", expired: true };
        s = again;
        continue;
      }
      return { error: r.json.error ?? "Could not reach KRÉTA." };
    }
    return { error: "Could not reach KRÉTA." };
  }

  return {
    ready: false,
    session: null,
    demo: false,
    data: EMPTY_DATA,
    status: "idle",
    error: null,
    partial: [],
    themeId: DEFAULT_THEME_ID,
    custom: null,
    init: () => {
      if (get().ready) return;
      const themeId = (() => {
        try {
          return localStorage.getItem(THEME_KEY) || DEFAULT_THEME_ID;
        } catch {
          return DEFAULT_THEME_ID;
        }
      })();
      const customRaw = read<unknown>(CUSTOM_KEY, true);
      const custom = customRaw ? cleanTheme(customRaw) : null;
      const session = read<Session>(SESSION_KEY);
      const ok = !!session && typeof session.access === "string" && typeof session.institute === "string";
      const cached = ok ? read<KretaData>(CACHE_KEY, session!.keep) : null;
      set({
        ready: true,
        themeId: themeId === "custom" && !custom ? DEFAULT_THEME_ID : themeId,
        custom,
        session: ok ? session : null,
        data: cached && Array.isArray(cached.grades) ? { ...EMPTY_DATA, ...cached } : EMPTY_DATA,
        status: cached ? "ready" : "idle",
      });
      if (ok) void get().refresh();
    },
    startLogin: async () => {
      let cfg: KretaConfig | null = null;
      try {
        cfg = ((await (await fetch("/api/kreta/config")).json()) as { config?: KretaConfig }).config ?? null;
      } catch {
        cfg = null;
      }
      if (!cfg) throw new Error("Could not start the sign-in.");
      const { verifier, challenge } = await makePkce();
      try {
        sessionStorage.setItem(VERIFIER_KEY, verifier);
      } catch {
        throw new Error("This browser blocks storage, so the sign-in cannot continue.");
      }
      return loginUrl(cfg, challenge);
    },
    finishLogin: async (pasted, keep) => {
      const code = codeFromPasted(pasted);
      let verifier: string | null = null;
      try {
        verifier = sessionStorage.getItem(VERIFIER_KEY);
      } catch {
        verifier = null;
      }
      if (!code) return set({ error: "That does not look like the address KRÉTA sent you to. Copy the whole address from the address bar." }), false;
      if (!verifier) return set({ error: "Start the sign-in again with the button above, then paste the new address." }), false;
      set({ status: "loading", error: null });
      const r = await post<{ tokens?: { access: string; refresh: string; expiresAt: number; institute: string } }>("/api/kreta/token", { code, verifier });
      if (!r.ok || !r.json.tokens) return set({ status: "idle", error: r.json.error ?? "Sign-in failed." }), false;
      const t = r.json.tokens;
      const session: Session = { access: t.access, refresh: t.refresh, expiresAt: t.expiresAt, institute: t.institute, keep };
      wipe(SESSION_KEY, CACHE_KEY, VERIFIER_KEY);
      write(SESSION_KEY, session, keep);
      set({ session, demo: false, data: EMPTY_DATA, error: null });
      await get().refresh();
      return true;
    },
    enterDemo: () => set({ demo: true, session: null, data: demoData(new Date()), status: "ready", error: null, partial: [] }),
    refresh: async () => {
      if (get().demo) return set({ data: demoData(new Date()), status: "ready" });
      const s = get().session;
      if (!s) return;
      set({ status: "loading", error: null });
      const r = await call({});
      if (!r.data) {
        if (r.expired) get().signOut();
        return set({ status: get().data.at ? "ready" : "error", error: r.error ?? "Could not reach KRÉTA." });
      }
      const { partial, ...data } = r.data;
      // keep weeks the student already looked at
      const known = new Map<string, Lesson>(get().data.lessons.map((l) => [l.id, l]));
      for (const l of data.lessons) known.set(l.id, l);
      const merged: KretaData = { ...data, lessons: [...known.values()] };
      write(CACHE_KEY, merged, s.keep);
      set({ data: merged, status: "ready", partial: partial ?? [], error: null });
    },
    loadWeek: async (day) => {
      if (get().demo || !get().session) return;
      const from = weekStart(day);
      const r = await call({ from, to: addDays(from, 6), lessonsOnly: true });
      if (!r.data) return void set({ error: r.error ?? null });
      const known = new Map<string, Lesson>(get().data.lessons.map((l) => [l.id, l]));
      for (const l of r.data.lessons) known.set(l.id, l);
      set({ data: { ...get().data, lessons: [...known.values()] } });
    },
    signOut: () => {
      wipe(SESSION_KEY, CACHE_KEY, VERIFIER_KEY);
      set({ session: null, demo: false, data: EMPTY_DATA, status: "idle", partial: [] });
    },
    setTheme: (id) => {
      const ok = id === "custom" ? !!get().custom : THEMES.some((t) => t.id === id);
      const next = ok ? id : DEFAULT_THEME_ID;
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch {
        /* ignore */
      }
      set({ themeId: next });
    },
    setCustom: (t) => {
      const c = cleanTheme(t);
      write(CUSTOM_KEY, c, true);
      try {
        localStorage.setItem(THEME_KEY, "custom");
      } catch {
        /* ignore */
      }
      set({ custom: c, themeId: "custom" });
    },
  };
});

export const useTheme = (): KTheme => {
  const id = useKreta((s) => s.themeId);
  const custom = useKreta((s) => s.custom);
  return themeById(id, custom);
};
