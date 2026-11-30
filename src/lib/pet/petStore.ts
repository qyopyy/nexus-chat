"use client";
// The pet lives on this device (localStorage). One pet per person for now.
import { create } from "zustand";
import { savePetBadge } from "@/lib/petBadge";
import * as C from "./petCore";
import type { AccId } from "./petArt";
import type { Species } from "./petLook";
import { schedule } from "./petNotify";
import { nextReminders } from "./petRemind";
import { useLang } from "@/lib/i18n/store";
import { translateText } from "@/lib/i18n/core";

const KEY = "nx.pet.v1";

type Toast = { id: number; text: string; kind: "ok" | "level" | "badge" | "warn" };
type Store = {
  pet: C.PetState | null;
  loaded: boolean;
  now: number;
  toast: Toast | null;
  load: () => void;
  adopt: (species: Species, name: string, look: unknown, photo: string | null) => void;
  rename: (name: string) => void;
  relook: (species: Species, name: string, look: unknown, photo: string | null) => void;
  say: (r: C.Result) => void;
  feed: (id: string) => void;
  petIt: () => void;
  play: (score: number) => void;
  wash: () => void;
  nap: () => void;
  wake: () => void;
  photo: () => void;
  buy: (id: AccId) => void;
  wear: (id: AccId, on: boolean) => void;
  claim: (id: string) => void;
  train: (id: string) => void;
  setRemind: (r: Partial<C.RemindPrefs>) => void;
  release: () => void;
  refresh: () => void;
};

let toastId = 1;
function persist(p: C.PetState | null) {
  try {
    if (p) localStorage.setItem(KEY, JSON.stringify(p));
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode: keeps working until the page closes */
  }
  if (p) {
    const l = C.levelInfo(p.xp).level;
    savePetBadge({ emoji: p.species === "cat" ? "🐱" : "🐶", name: p.name, level: l });
  } else savePetBadge(null);
  const L = useLang.getState();
  const tx = (m: string) => translateText(m, L.dict, L.matchers);
  void schedule((p ? nextReminders(p, Date.now()) : []).map((r) => ({ ...r, title: tx(r.title), body: tx(r.body) })));
}

export const usePet = create<Store>((set, get) => {
  /** Applies a finished action: badges, quest rollover, saving, a toast. */
  const apply = (r: C.Result) => {
    const now = Date.now();
    const aw = C.awardBadges(C.ensureQuests(r.state, now), now);
    persist(aw.state);
    let toast: Toast | null = null;
    if (r.ok && r.msg) toast = { id: toastId++, text: r.msg, kind: r.levelUp ? "level" : "ok" };
    else if (!r.ok && r.msg) toast = { id: toastId++, text: r.msg, kind: "warn" };
    if (aw.fresh.length) toast = { id: toastId++, text: `${aw.fresh[0].emoji} Badge: ${aw.fresh[0].label}`, kind: "badge" };
    set({ pet: aw.state, now, toast: toast ?? get().toast });
  };
  const run = (f: (p: C.PetState, now: number) => C.Result) => {
    const p = get().pet;
    if (!p) return;
    apply(f(p, Date.now()));
  };
  return {
    pet: null,
    loaded: false,
    now: Date.now(),
    toast: null,
    load: () => {
      let raw: unknown = null;
      try {
        raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
      } catch {
        /* ignore */
      }
      const now = Date.now();
      const p = C.cleanPet(raw, now);
      const t = p ? C.ensureQuests(C.tick(p, now), now) : null;
      if (t) persist(t);
      set({ pet: t, loaded: true, now });
    },
    refresh: () => {
      const p = get().pet;
      const now = Date.now();
      if (!p) return set({ now });
      const t = C.ensureQuests(C.tick(p, now), now);
      // wake up when the nap is over
      set({ pet: t, now });
      if (Math.floor(now / 60_000) % 5 === 0) persist(t);
    },
    adopt: (species, name, look, photo) => {
      const now = Date.now();
      const p = C.ensureQuests(C.newPet(species, name, look, photo, now), now);
      persist(p);
      set({ pet: p, now, toast: { id: toastId++, text: `Welcome home, ${p.name}!`, kind: "level" } });
    },
    relook: (species, name, look, photo) => {
      const p = get().pet;
      if (!p) return;
      const f = C.newPet(species, name, look, photo, Date.now()); // validated look/photo/name
      const n = { ...p, species: f.species, name: f.name, look: f.look, photo: f.photo ?? p.photo };
      persist(n);
      set({ pet: n, toast: { id: toastId++, text: `${n.name} has a new look!`, kind: "ok" } });
    },
    rename: (name) => {
      const p = get().pet;
      if (!p) return;
      const n = { ...p, name: C.cleanName(name, p.species) };
      persist(n);
      set({ pet: n });
    },
    say: (r) => apply(r),
    feed: (id) => run((p, n) => C.feed(p, id, n)),
    petIt: () => run((p, n) => C.petIt(p, n)),
    play: (score) => run((p, n) => C.play(p, score, n)),
    wash: () => run((p, n) => C.wash(p, n)),
    train: (id) => run((p, n) => C.train(p, id, n)),
    nap: () => run((p, n) => C.nap(p, n)),
    wake: () => {
      const p = get().pet;
      if (!p) return;
      const n = C.wake(p, Date.now());
      persist(n);
      set({ pet: n, now: Date.now() });
    },
    photo: () => run((p, n) => C.arPhoto(p, n)),
    buy: (id) => run((p) => C.buy(C.tick(p, Date.now()), id)),
    wear: (id, on) => {
      const p = get().pet;
      if (!p) return;
      const n = C.wear(p, id, on);
      persist(n);
      set({ pet: n });
    },
    claim: (id) => run((p) => C.claim(p, id)),
    setRemind: (r) => {
      const p = get().pet;
      if (!p) return;
      const n = { ...p, remind: { ...p.remind, ...r, quiet: { ...p.remind.quiet, ...(r.quiet ?? {}) } } };
      persist(n);
      set({ pet: n });
    },
    release: () => {
      persist(null);
      set({ pet: null, toast: null });
    },
  };
});
