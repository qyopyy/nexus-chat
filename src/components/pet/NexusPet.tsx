"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft } from "lucide-react";
import * as C from "@/lib/pet/petCore";
import { usePet } from "@/lib/pet/petStore";
import { askPermission, notifyMode } from "@/lib/pet/petNotify";
import { loadHome } from "@/lib/homePlace";
import { useT, useTr } from "@/lib/i18n/store";
import LanguagePicker from "@/components/LanguagePicker";
import { PetStage, PET_CSS } from "./PetStage";
import { PetScan } from "./PetScan";
import { PetGame } from "./PetGame";
import { PetAR } from "./PetAR";

type Tab = "home" | "quests" | "shop" | "more";
const NEEDS: { k: C.NeedKey; label: string; emoji: string; color: string }[] = [
  { k: "hunger", label: "Food", emoji: "🍖", color: "#fb923c" },
  { k: "happy", label: "Joy", emoji: "💗", color: "#f472b6" },
  { k: "energy", label: "Energy", emoji: "⚡", color: "#facc15" },
  { k: "clean", label: "Clean", emoji: "🫧", color: "#38bdf8" },
];

function Bar({ pct, color, warn = false }: { pct: number; color: string; warn?: boolean }) {
  return (
    <div className="h-2.5 overflow-hidden rounded-full bg-white/10">
      <div className="h-full rounded-full transition-all duration-700" style={{ width: `${Math.max(2, pct)}%`, background: warn && pct < 25 ? "#ef4444" : color }} />
    </div>
  );
}

export function inviteUrl(name: string, species: string, origin?: string): string {
  const o = origin ?? (typeof window !== "undefined" ? window.location.origin : "https://nexusproject.cc");
  return `${o}/pet?invite=${encodeURIComponent(C.cleanName(name))}&s=${species === "dog" ? "dog" : "cat"}`;
}

/** Nexus Pet. `initialPhoto` (from Nexus Snap) starts the scan straight away when there's no pet yet. */
export function NexusPet({ onBack, initialPhoto, invite, onOpenMap }: { onBack?: () => void; initialPhoto?: Blob | string | null; invite?: string | null; onOpenMap?: () => void }) {
  const { pet, loaded, now, toast, load, refresh } = usePet();
  const S = usePet();
  const t = useT();
  const tr = useTr();
  const [tab, setTab] = useState<Tab>("home");
  const [food, setFood] = useState(false);
  const [game, setGame] = useState(false);
  const [ar, setAr] = useState(false);
  const [bubble, setBubble] = useState(0);
  const [confirmRelease, setConfirmRelease] = useState(false);
  const [rename, setRename] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [mode, setMode] = useState<"native" | "page" | "none">("none");
  const [shown, setShown] = useState<typeof toast>(null);
  const [rescan, setRescan] = useState(false);
  const [offer, setOffer] = useState(true);

  useEffect(() => {
    load();
    setMode(notifyMode());
  }, [load]);
  useEffect(() => {
    const t = setInterval(refresh, 20_000);
    const v = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", v);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", v);
    };
  }, [refresh]);
  useEffect(() => {
    if (!toast) return;
    setShown(toast);
    const t = setTimeout(() => setShown((s) => (s?.id === toast.id ? null : s)), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const home = useMemo(() => (typeof window === "undefined" ? null : loadHome()), [tab, pet]);

  if (!loaded) return <div className="grid h-full place-items-center bg-[#0e1226] text-white/60">{t("Loading…")}</div>;
  if (!pet) return <PetScan initialPhoto={initialPhoto} invite={invite} onBack={onBack} onAdopt={(sp, name, look, avatar) => S.adopt(sp, name, look, avatar)} />;
  if (rescan) return <PetScan initialPhoto={initialPhoto} existing={{ name: pet.name, species: pet.species }} onBack={() => { setRescan(false); setOffer(false); }} onAdopt={(sp, name, look, avatar) => { S.relook(sp, name, look, avatar); setRescan(false); setOffer(false); }} />;

  const mood = C.moodOf(pet, now);
  const lv = C.levelInfo(pet.xp);
  const napping = C.isNapping(pet, now);
  const night = C.isNight(now);
  const quests = pet.quests.items;
  const ready = quests.filter((q) => q.progress >= q.goal && !q.claimed).length;
  const says = C.say(mood, bubble + Math.floor(now / 60_000));

  async function invitePeople() {
    const url = inviteUrl(pet!.name, pet!.species);
    const text = t("Meet {name}! I'm raising a {species} on Nexus Pet. Scan your own and let's compare 🐾", { name: pet!.name, species: t(pet!.species) });
    try {
      if (navigator.share) {
        await navigator.share({ title: "Nexus Pet", text, url });
        return;
      }
    } catch {
      return; // share sheet cancelled
    }
    try {
      await navigator.clipboard.writeText(`${text} ${url}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt(t("Copy this invite"), `${text} ${url}`);
    }
  }
  async function toggleReminders(on: boolean) {
    if (on && !(await askPermission())) {
      S.say({ state: pet!, ok: false, msg: "Notifications are blocked. Allow them in settings to get reminders." });
      return;
    }
    S.setRemind({ on });
  }
  const openMap = () => (onOpenMap ? onOpenMap() : (window.location.href = "/map"));

  return (
    <div className="nxp relative flex h-full min-h-0 flex-col bg-[#0e1226] text-white">
      <style>{PET_CSS}</style>
      {/* header */}
      <div className="flex items-center gap-2 px-3 pb-2 pt-[max(10px,env(safe-area-inset-top))]">
        {onBack && (
          <button onClick={onBack} className="grid size-9 place-items-center rounded-full bg-white/10 active:bg-white/20" aria-label={t("Back")}>
            <ChevronLeft className="size-5" />
          </button>
        )}
        <div className="min-w-0 flex-1">
          <div className="truncate text-base font-extrabold">{pet.name}</div>
          <div className="text-[11px] text-white/60">{tr(C.stageOf(lv.level))} {t(pet.species)} · {tr(C.ageText(pet, now))}</div>
        </div>
        {pet.streak.count > 0 && <div className="rounded-full bg-orange-500/20 px-2.5 py-1 text-xs font-bold text-orange-200">🔥 {pet.streak.count}</div>}
        <div className="rounded-full bg-yellow-400/20 px-2.5 py-1 text-xs font-bold text-yellow-200">🪙 {pet.coins}</div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pb-24">
        {tab === "home" && (
          <>
            {initialPhoto && offer && (
              <div className="mx-3 mb-2 flex items-center gap-2 rounded-2xl bg-violet-500/20 px-3 py-2 text-sm">
                <span className="flex-1">{t("📸 Update {name}'s look from your new photo?", { name: pet.name })}</span>
                <button onClick={() => setRescan(true)} className="rounded-full bg-violet-500 px-3 py-1 text-xs font-extrabold">{t("Scan")}</button>
                <button onClick={() => setOffer(false)} className="px-1 text-white/60" aria-label={t("Dismiss")}>✕</button>
              </div>
            )}
            {/* stage */}
            <div className="relative mx-3 overflow-hidden rounded-3xl" style={{ background: night ? "linear-gradient(180deg,#1e1b4b,#312e81 60%,#3b2f6b)" : "linear-gradient(180deg,#7dd3fc,#bae6fd 55%,#fde68a)" }}>
              <div className="absolute inset-x-0 bottom-0 h-16" style={{ background: night ? "#2a2552" : "#d9a066", opacity: 0.55 }} />
              <div className="absolute right-5 top-4 text-3xl">{night ? "🌙" : "☀️"}</div>
              <div className="relative mx-auto h-64 w-64 pt-4">
                <PetStage look={pet.look} mood={mood} accs={pet.worn} onPoke={() => (napping ? S.wake() : (S.petIt(), setBubble((b) => b + 1)))} />
              </div>
              <div className="relative mx-4 mb-3 rounded-2xl bg-black/40 px-3 py-2 text-center text-sm backdrop-blur">{napping ? t("Zzz… (tap to wake)") : tr(says)}</div>
            </div>
            {/* level */}
            <div className="mx-4 mt-3">
              <div className="mb-1 flex justify-between text-xs font-bold text-white/70">
                <span>{t("Level {n}", { n: lv.level })}</span>
                <span>{lv.level >= 99 ? t("MAX") : t("{a} / {b} XP", { a: lv.into, b: lv.need })}</span>
              </div>
              <Bar pct={lv.pct} color="#a78bfa" />
            </div>
            {/* needs */}
            <div className="mx-4 mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
              {NEEDS.map((n) => (
                <div key={n.k}>
                  <div className="mb-0.5 flex justify-between text-[11px] font-semibold text-white/70">
                    <span>{n.emoji} {t(n.label)}</span>
                    <span>{Math.round(pet.needs[n.k])}</span>
                  </div>
                  <Bar pct={pet.needs[n.k]} color={n.color} warn />
                </div>
              ))}
            </div>
            <div className="mx-4 mt-3 rounded-2xl bg-white/10 p-3">
              <div className="flex items-center justify-between text-xs font-bold text-white/70">
                <span>{t("Condition")}</span>
                <span>{C.wellbeing(pet.needs)} · {t("Trust {n}", { n: Math.round(pet.bond) })}</span>
              </div>
              <div className="mt-2"><Bar pct={C.wellbeing(pet.needs)} color="#34d399" /></div>
              <p className="mt-2 text-sm font-bold">{tr(C.carePlan(pet, now).title)}</p>
              <p className="text-xs text-white/60">{tr(C.carePlan(pet, now).detail)}</p>
            </div>
            {/* actions */}
            <div className="mx-4 mt-4 grid grid-cols-5 gap-2">
              {[
                { e: "🍖", l: t("Feed"), f: () => setFood((v) => !v) },
                { e: "🤚", l: t("Pet"), f: () => (napping ? S.wake() : S.petIt()) },
                { e: "🎾", l: t("Play"), f: () => (C.canPlay(pet, now) ? setGame(true) : S.say({ state: pet, ok: false, msg: napping ? `${pet.name} is napping.` : `${pet.name} is too tired to play.` })) },
                { e: "🛁", l: t("Bath"), f: () => S.wash() },
                { e: napping ? "☀️" : "😴", l: napping ? t("Wake") : t("Nap"), f: () => (napping ? S.wake() : S.nap()) },
              ].map((a) => (
                <button key={a.l} onClick={a.f} className="rounded-2xl bg-white/10 py-2.5 text-center active:scale-95 active:bg-white/20">
                  <div className="text-2xl">{a.e}</div>
                  <div className="text-[11px] font-bold">{a.l}</div>
                </button>
              ))}
            </div>
            {food && (
              <div className="mx-4 mt-2 grid grid-cols-3 gap-2 rounded-2xl bg-white/5 p-2">
                {C.FOODS.map((f) => (
                  <button key={f.id} onClick={() => { S.feed(f.id); setFood(false); }} className="rounded-xl bg-white/10 p-2 text-center active:bg-white/20">
                    <div className="text-2xl">{f.emoji}</div>
                    <div className="text-xs font-bold">{tr(f.label)}</div>
                    <div className="text-[10px] text-white/60">{f.cost ? `🪙 ${f.cost}` : t("free")}</div>
                  </button>
                ))}
              </div>
            )}
            <div className="mx-4 mt-3 grid grid-cols-2 gap-2">
              <button onClick={() => setAr(true)} className="rounded-2xl bg-gradient-to-r from-violet-500 to-fuchsia-500 py-3 text-sm font-extrabold active:scale-[.98]">{t("📷 See {name} in AR", { name: pet.name })}</button>
              <button onClick={invitePeople} className="rounded-2xl bg-white/10 py-3 text-sm font-extrabold active:bg-white/20">{copied ? t("Copied ✓") : t("💌 Invite a friend")}</button>
            </div>
          </>
        )}

        {tab === "quests" && (
          <div className="px-4 pt-1">
            <div className="mb-2 text-sm text-white/60">{t("New quests every day. Finish them for XP and coins.")}</div>
            <div className="space-y-2">
              {quests.map((q) => {
                const done = q.progress >= q.goal;
                return (
                  <div key={q.id} className="rounded-2xl bg-white/10 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm font-bold">{tr(C.QUEST_TEXT[q.kind](q.goal))}</div>
                      <div className="shrink-0 text-xs text-white/70">{q.xp} XP · 🪙 {q.coins}</div>
                    </div>
                    <div className="mt-2 flex items-center gap-3">
                      <div className="flex-1"><Bar pct={(q.progress / q.goal) * 100} color="#34d399" /></div>
                      <div className="text-xs font-bold text-white/70">{q.progress}/{q.goal}</div>
                      <button disabled={!done || q.claimed} onClick={() => S.claim(q.id)} className={`rounded-full px-3 py-1 text-xs font-extrabold ${q.claimed ? "bg-white/5 text-white/40" : done ? "bg-emerald-500 text-white" : "bg-white/10 text-white/40"}`}>
                        {q.claimed ? t("Claimed") : t("Claim")}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="mt-4 rounded-2xl bg-orange-500/10 p-3 text-sm text-orange-100">{pet.streak.count === 1 ? t("🔥 Streak: {n} day. Visit every day for a coin bonus each 7th day.", { n: 1 }) : t("🔥 Streak: {n} days. Visit every day for a coin bonus each 7th day.", { n: pet.streak.count })}</div>
          </div>
        )}

        {tab === "shop" && (
          <div className="px-4 pt-1">
            <div className="mb-2 text-sm text-white/60">{t("You have 🪙 {n}. Earn coins from quests, games and photos.", { n: pet.coins })}</div>
            <div className="grid grid-cols-2 gap-3">
              {C.GEAR.map((g) => {
                const own = pet.owned.includes(g.id);
                const worn = pet.worn.includes(g.id);
                return (
                  <div key={g.id} className="rounded-2xl bg-white/10 p-3 text-center">
                    <div className="mx-auto h-24 w-24">
                      <PetStage look={pet.look} mood="happy" accs={[g.id]} />
                    </div>
                    <div className="mt-1 text-sm font-bold">{g.emoji} {tr(g.label)}</div>
                    {own ? (
                      <button onClick={() => S.wear(g.id, !worn)} className={`mt-2 w-full rounded-full py-1.5 text-xs font-extrabold ${worn ? "bg-white/15" : "bg-emerald-500"}`}>{worn ? t("Take off") : t("Wear")}</button>
                    ) : (
                      <button onClick={() => S.buy(g.id)} disabled={pet.coins < g.cost} className={`mt-2 w-full rounded-full py-1.5 text-xs font-extrabold ${pet.coins >= g.cost ? "bg-yellow-400 text-black" : "bg-white/10 text-white/40"}`}>🪙 {g.cost}</button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === "more" && (
          <div className="space-y-4 px-4 pt-1">
            <section className="rounded-2xl bg-white/10 p-3">
              <h3 className="text-sm font-extrabold">{t("Training")}</h3>
              <p className="mt-1 text-xs text-white/60">{t("Tricks need trust. Each one can be practised up to five times.")}</p>
              <div className="mt-2 space-y-2">
                {C.TRICKS.map((trick) => {
                  const known = pet.tricks[trick.id] ?? 0;
                  const ready = pet.bond >= trick.bond && known < 5;
                  return (
                    <div key={trick.id} className="flex items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold">{tr(trick.label)} <span className="text-xs font-semibold text-white/50">{known}/5</span></div>
                        <div className="text-[11px] text-white/50">{ready ? t("Ready") : known >= 5 ? t("Mastered") : t("Needs trust {n}", { n: trick.bond })}</div>
                      </div>
                      <button disabled={!ready || napping} onClick={() => S.train(trick.id)} className="rounded-full bg-white/15 px-3 py-1.5 text-xs font-extrabold disabled:opacity-40">{t("Practise")}</button>
                    </div>
                  );
                })}
              </div>
            </section>
            <section>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-white/50">{t("Badges {a}/{b}", { a: pet.badges.length, b: C.BADGES.length })}</h3>
              <div className="grid grid-cols-4 gap-2">
                {C.BADGES.map((b) => {
                  const has = pet.badges.includes(b.id);
                  return (
                    <div key={b.id} title={tr(b.hint)} className={`rounded-xl p-2 text-center ${has ? "bg-white/15" : "bg-white/5 opacity-50"}`}>
                      <div className={`text-2xl ${has ? "" : "grayscale"}`}>{b.emoji}</div>
                      <div className="text-[10px] font-bold leading-tight">{tr(b.label)}</div>
                      {!has && <div className="mt-0.5 text-[9px] leading-tight text-white/50">{tr(b.hint)}</div>}
                    </div>
                  );
                })}
              </div>
            </section>
            <section className="rounded-2xl bg-white/10 p-3">
              <h3 className="text-sm font-extrabold">{t("🏠 {name} at home", { name: pet.name })}</h3>
              <p className="mt-1 text-xs text-white/60">{home ? t("Your house is set to \"{place}\". {name} waits there on Nexus Map.", { place: home.name, name: pet.name }) : t("Set your house on Nexus Map (search an address or tap on the map, then Set as my house) and your pet will sit at the door.")}</p>
              <button onClick={openMap} className="mt-2 rounded-full bg-white/15 px-4 py-1.5 text-xs font-extrabold">{home ? t("Open Nexus Map") : t("Set my house on the map")}</button>
            </section>
            <section className="rounded-2xl bg-white/10 p-3">
              <h3 className="text-sm font-extrabold">{t("🔔 Reminders")}</h3>
              <label className="mt-2 flex items-center justify-between text-sm">
                <span>{t("Remind me to feed and pet {name}", { name: pet.name })}</span>
                <input type="checkbox" className="size-5 accent-pink-500" checked={pet.remind.on} onChange={(e) => void toggleReminders(e.target.checked)} />
              </label>
              {pet.remind.on && (
                <div className="mt-2 space-y-2 text-sm">
                  <label className="flex items-center justify-between"><span>{t("Hunger")}</span><input type="checkbox" className="size-5 accent-pink-500" checked={pet.remind.feed} onChange={(e) => S.setRemind({ feed: e.target.checked })} /></label>
                  <label className="flex items-center justify-between"><span>{t("Miss you")}</span><input type="checkbox" className="size-5 accent-pink-500" checked={pet.remind.pet} onChange={(e) => S.setRemind({ pet: e.target.checked })} /></label>
                  <div className="flex items-center justify-between">
                    <span>{t("Quiet hours")}</span>
                    <span className="flex items-center gap-1">
                      <HourSelect v={pet.remind.quiet.from} onChange={(h) => S.setRemind({ quiet: { from: h, to: pet.remind.quiet.to } })} />
                      <span>{t("to")}</span>
                      <HourSelect v={pet.remind.quiet.to} onChange={(h) => S.setRemind({ quiet: { from: pet.remind.quiet.from, to: h } })} />
                    </span>
                  </div>
                </div>
              )}
              <p className="mt-2 text-[11px] text-white/50">{mode === "native" ? t("In the app, reminders are scheduled on your phone and arrive even when Nexus is closed.") : mode === "page" ? t("In a browser, reminders only appear while this page is open. The phone app delivers them when closed.") : t("Reminders aren't supported in this browser.")}</p>
            </section>
            <section className="rounded-2xl bg-white/10 p-3">
              <h3 className="text-sm font-extrabold">{t("💌 Invite friends")}</h3>
              <p className="mt-1 text-xs text-white/60">{t("Share a link so a friend can scan their own pet. Pets live on each person's device, so friends can't visit each other yet.")}</p>
              <button onClick={invitePeople} className="mt-2 rounded-full bg-pink-500 px-4 py-1.5 text-xs font-extrabold">{copied ? t("Copied ✓") : t("Invite a friend")}</button>
            </section>
            <section className="rounded-2xl bg-white/10 p-3">
              <h3 className="text-sm font-extrabold">{t("✏️ Profile")}</h3>
              {rename === null ? (
                <div className="mt-2 flex gap-2">
                  <button onClick={() => setRename(pet.name)} className="rounded-full bg-white/15 px-4 py-1.5 text-xs font-extrabold">{t("Rename {name}", { name: pet.name })}</button>
                  <button onClick={() => setConfirmRelease(true)} className="rounded-full bg-red-500/20 px-4 py-1.5 text-xs font-extrabold text-red-200">{t("Release pet…")}</button>
                </div>
              ) : (
                <div className="mt-2 flex gap-2">
                  <input value={rename} maxLength={16} onChange={(e) => setRename(e.target.value)} className="min-w-0 flex-1 rounded-xl bg-white/10 px-3 py-2 text-sm outline-none" />
                  <button onClick={() => { S.rename(rename); setRename(null); }} className="rounded-xl bg-emerald-500 px-4 text-sm font-extrabold">{t("Save")}</button>
                </div>
              )}
              {confirmRelease && (
                <div className="mt-3 rounded-xl bg-red-500/15 p-3 text-sm">
                  {t("This deletes {name}, their level and items from this device. It cannot be undone.", { name: pet.name })}
                  <div className="mt-2 flex gap-2">
                    <button onClick={() => setConfirmRelease(false)} className="rounded-full bg-white/15 px-4 py-1.5 text-xs font-extrabold">{t("Keep")}</button>
                    <button onClick={() => { S.release(); setConfirmRelease(false); }} className="rounded-full bg-red-500 px-4 py-1.5 text-xs font-extrabold">{t("Release")}</button>
                  </div>
                </div>
              )}
            </section>
            <section className="rounded-2xl bg-white/10 p-3">
              <LanguagePicker />
            </section>
          </div>
        )}
      </div>

      {/* tabs */}
      <div className="absolute inset-x-0 bottom-0 flex border-t border-white/10 bg-[#0e1226]/95 pb-[max(6px,env(safe-area-inset-bottom))] backdrop-blur">
        {([
          ["home", "🏡", t("Home")],
          ["quests", "📜", t("Quests")],
          ["shop", "🛍️", t("Shop")],
          ["more", "⚙️", t("More")],
        ] as [Tab, string, string][]).map(([id, e, l]) => (
          <button key={id} onClick={() => setTab(id)} className={`relative flex-1 py-2 text-center ${tab === id ? "text-white" : "text-white/50"}`}>
            <div className="text-xl">{e}</div>
            <div className="text-[10px] font-bold">{l}</div>
            {id === "quests" && ready > 0 && <span className="absolute right-[28%] top-1 grid size-4 place-items-center rounded-full bg-pink-500 text-[10px] font-extrabold">{ready}</span>}
          </button>
        ))}
      </div>

      {shown && (
        <div key={shown.id} className={`pointer-events-none absolute inset-x-4 top-16 z-10 mx-auto w-fit max-w-full rounded-full px-4 py-2 text-center text-sm font-bold shadow-xl ${shown.kind === "warn" ? "bg-red-500/90" : shown.kind === "level" ? "bg-violet-500/95" : shown.kind === "badge" ? "bg-yellow-400 text-black" : "bg-emerald-500/95"}`}>
          {tr(shown.text)}
        </div>
      )}
      {game && <PetGame look={pet.look} accs={pet.worn} name={pet.name} onDone={(s) => S.play(s)} onClose={() => setGame(false)} />}
      {ar && <PetAR look={pet.look} mood={mood} accs={pet.worn} name={pet.name} onPhoto={() => S.photo()} onPet={() => S.petIt()} onClose={() => setAr(false)} />}
    </div>
  );
}

function HourSelect({ v, onChange }: { v: number; onChange: (h: number) => void }) {
  return (
    <select value={v} onChange={(e) => onChange(Number(e.target.value))} className="rounded-lg bg-white/10 px-1.5 py-1 text-xs">
      {Array.from({ length: 24 }, (_, h) => (
        <option key={h} value={h} className="text-black">{String(h).padStart(2, "0")}:00</option>
      ))}
    </select>
  );
}
