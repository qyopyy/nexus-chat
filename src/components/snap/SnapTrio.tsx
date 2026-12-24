"use client";

// Nexus Snap Trio UI (1.84.0): the Snap Lab panel body (hands-free capture,
// level guide, custom timer), the daily challenge card, the streak-freeze
// card, quick-reply chips for Snap messages, and the profile block (Snap
// Wrapped + best friends + per-friend streaks). Midnight Snap styling.
import { useEffect, useState } from "react";
import { Check, Flame, Hand, Ruler, Snowflake, Sparkles, Timer } from "lucide-react";
import { toast, useApp } from "@/store/app";
import { dayKey } from "@/lib/snapSocial";
import { listVault } from "@/lib/protect";
import { SNAP_FOLDER } from "@/lib/snap";
import { spendStreakFreeze, syncStreakFreezes, useLiveStreak, useSocial } from "@/lib/snapSocialNet";
import {
  challengeForDay,
  challengeStreak,
  friendStreakLive,
  loadChallengeLog,
  loadFriendStreaks,
  loadQuickReplies,
  loadSendCounts,
  rankFriends,
  saveChallengeLog,
  snapWrapped,
  type SnapTrioPrefs,
} from "@/lib/snapTrio";

const h3 = "text-[11px] font-bold uppercase tracking-widest text-white/45";

/** Daily challenge (item 13): one prompt a day, a streak for finishing them. */
export function DailyChallengeCard() {
  const today = dayKey();
  const ch = challengeForDay(today);
  const [log, setLog] = useState(() => loadChallengeLog());
  const done = !!log[today];
  const streak = challengeStreak(log, today);
  return (
    <section className="space-y-2" aria-label="Daily challenge">
      <h3 className={h3}>Today&apos;s challenge</h3>
      <div className="rounded-2xl bg-white/5 p-3">
        <p className="flex items-start gap-2 text-sm">
          <Sparkles className="mt-0.5 size-4 shrink-0 text-amber-300" />
          <span>{ch.prompt}</span>
        </p>
        <div className="mt-2.5 flex items-center justify-between gap-2">
          <span className="text-xs text-white/55">{streak > 0 ? `🔥 ${streak}-day challenge streak` : "Finish it to start a challenge streak"}</span>
          <button
            type="button"
            onClick={() => { const next = { ...log, [today]: !done }; saveChallengeLog(next); setLog(next); if (!done) toast("Challenge done — nice one 📸", "success"); }}
            aria-pressed={done}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold ${done ? "bg-emerald-400 text-black" : "bg-white text-black"}`}
          >
            <Check className="size-3.5" /> {done ? "Done" : "I did it"}
          </button>
        </div>
      </div>
    </section>
  );
}

/** Streak freeze (item 12): balance + spend, wired to the real streak store. */
export function FreezeCard() {
  const live = useLiveStreak();
  const [fz, setFz] = useState(() => syncStreakFreezes());
  useEffect(() => { setFz(syncStreakFreezes()); }, [live.count]);
  const canUse = fz.freezes > 0 && live.atRisk;
  return (
    <section className="space-y-2" aria-label="Streak freezes">
      <h3 className={h3}>Streak freezes</h3>
      <div className="flex items-center gap-3 rounded-2xl bg-white/5 p-3">
        <Snowflake className="size-6 shrink-0 text-sky-300" />
        <div className="min-w-0 flex-1">
          <b className="block text-sm">{fz.freezes} freeze{fz.freezes === 1 ? "" : "s"} banked</b>
          <span className="block text-xs text-white/55">Earn one at every 7-day best streak (max 2). A freeze bridges exactly one missed day.</span>
        </div>
        <button
          type="button"
          disabled={!canUse}
          onClick={() => { if (spendStreakFreeze()) { setFz(syncStreakFreezes()); toast("Freeze spent — your streak is safe ❄️", "success"); } else toast("A freeze only works the day after a missed day.", "error"); }}
          className="shrink-0 rounded-full bg-sky-400 px-3.5 py-1.5 text-xs font-bold text-black disabled:opacity-40"
        >
          Use freeze
        </button>
      </div>
      {live.atRisk && fz.freezes === 0 && <p className="px-1 text-xs text-amber-300">Your streak is at risk today and you have no freezes — snap something!</p>}
    </section>
  );
}

/** Snap Lab body (items 10, 11, 19 + challenge): rendered inside the camera's PanelBox. */
export function SnapLabBody({ prefs, onPrefs }: { prefs: SnapTrioPrefs; onPrefs: (p: SnapTrioPrefs) => void }) {
  const Row = ({ icon, label, hint, on, onClick, aria }: { icon: React.ReactNode; label: string; hint: string; on: boolean; onClick: () => void; aria: string }) => (
    <div className="flex items-center gap-3 rounded-2xl bg-white/5 p-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-white/10">{icon}</span>
      <div className="min-w-0 flex-1">
        <b className="block text-sm">{label}</b>
        <span className="block text-xs text-white/55">{hint}</span>
      </div>
      <button type="button" role="switch" aria-checked={on} aria-label={aria} onClick={onClick} className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? "bg-emerald-400" : "bg-white/20"}`}>
        <span className={`absolute top-0.5 size-6 rounded-full bg-white transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
      </button>
    </div>
  );
  return (
    <div className="space-y-4">
      <Row icon={<Hand className="size-4" />} label="Hands-free video" hint="In photo mode, tap the shutter to start a video — tap again to stop. No holding, no mode switch." on={prefs.handsFree} onClick={() => onPrefs({ ...prefs, handsFree: !prefs.handsFree })} aria="Hands-free video" />
      <Row icon={<Ruler className="size-4" />} label="Level guide" hint="A horizon line over the preview, green when you're level. Uses motion sensors where the device offers them." on={prefs.level} onClick={() => onPrefs({ ...prefs, level: !prefs.level })} aria="Level guide" />
      <div className="rounded-2xl bg-white/5 p-3">
        <b className="flex items-center gap-2 text-sm"><Timer className="size-4" /> Custom timer</b>
        <span className="mt-0.5 block text-xs text-white/55">Overrides the standard self-timer while set (0 = use the standard timer).</span>
        <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Custom timer seconds">
          {[0, 3, 5, 10, 15, 30, 60].map((s) => (
            <button key={s} type="button" onClick={() => onPrefs({ ...prefs, timerSec: s })} aria-pressed={prefs.timerSec === s} className={`rounded-full px-3 py-1.5 text-xs font-bold ${prefs.timerSec === s ? "bg-white text-black" : "bg-white/10 text-white"}`}>
              {s === 0 ? "Off" : `${s}s`}
            </button>
          ))}
        </div>
      </div>
      <DailyChallengeCard />
      <FreezeCard />
      <p className="text-xs text-white/40">New in the Lab: six Midnight looks and two pixel effects in Effects, and the Nexus sticker pack. Hands-free, the level and the timer live on this device.</p>
    </div>
  );
}

/** Quick replies (item 15): one-tap inserts above the Snap message box. */
export function QuickReplyChips({ onPick }: { onPick: (text: string) => void }) {
  const [replies] = useState(() => loadQuickReplies());
  if (!replies.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5" aria-label="Quick replies">
      {replies.map((r) => (
        <button key={r} type="button" onClick={() => onPick(r)} className="rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold hover:bg-white/20">
          {r}
        </button>
      ))}
    </div>
  );
}

/** Profile block (items 14, 16, 20): Snap Wrapped, best friends, friend streaks. */
export function SnapTrioProfile() {
  const profiles = useApp((s) => s.profiles);
  const social = useSocial();
  const [files, setFiles] = useState<{ id: string; name: string; bytes: number; mime?: string | null; created_at: string }[] | null>(null);
  const [friends] = useState(() => loadFriendStreaks());
  const [sends] = useState(() => loadSendCounts());
  useEffect(() => {
    let live = true;
    void listVault().then((rows) => live && setFiles(rows.filter((f) => f.folder === SNAP_FOLDER).map((f) => ({ id: f.id, name: f.name, bytes: f.bytes, mime: f.mime, created_at: f.created_at })))).catch(() => live && setFiles([]));
    return () => { live = false; };
  }, []);
  const wrapped = files ? snapWrapped(files) : null;
  const best = rankFriends(sends, 5);
  const streakRows = Object.keys(friends)
    .map((id) => ({ id, live: friendStreakLive(friends, id) }))
    .filter((r) => r.live.count > 0)
    .sort((a, b) => b.live.count - a.live.count)
    .slice(0, 5);
  return (
    <>
      <section className="space-y-2" aria-label="Snap Wrapped">
        <h3 className={h3}>Snap Wrapped</h3>
        <div className="rounded-2xl bg-gradient-to-br from-violet-600/40 via-fuchsia-600/25 to-sky-600/30 p-3.5">
          {wrapped === null ? (
            <p className="text-sm text-white/60">Counting your Snaps…</p>
          ) : wrapped.total === 0 ? (
            <p className="text-sm text-white/70">No Snaps in Memories yet — your Wrapped stats will build up here as you shoot.</p>
          ) : (
            <div className="grid grid-cols-3 gap-2 text-center">
              <span><b className="block text-xl">{wrapped.total}</b><span className="text-[11px] text-white/60">Snaps kept</span></span>
              <span><b className="block text-xl">{wrapped.photos} / {wrapped.videos}</b><span className="text-[11px] text-white/60">photos / videos</span></span>
              <span><b className="block text-xl">{wrapped.thisYear}</b><span className="text-[11px] text-white/60">this year</span></span>
              <span className="col-span-3 text-xs text-white/70">
                Busiest month: <b className="text-white">{wrapped.busiestMonth ?? "—"}</b> · favourite day: <b className="text-white">{wrapped.busiestWeekday ?? "—"}</b> · best streak: <b className="text-white">{social.streak.best} days</b>
              </span>
            </div>
          )}
        </div>
      </section>
      {(best.length > 0 || streakRows.length > 0) && (
        <section className="space-y-2" aria-label="Best friends and streaks">
          <h3 className={h3}>Best friends</h3>
          <div className="space-y-1 rounded-2xl bg-white/5 p-2">
            {best.map((b) => {
              const p = profiles[b.userId];
              const st = friendStreakLive(friends, b.userId);
              return (
                <div key={b.userId} className="flex items-center gap-2 rounded-xl px-2 py-1.5">
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">{p?.display_name || (p ? `@${p.username}` : "A friend")}</span>
                  {st.count > 0 && <span className="flex items-center gap-0.5 text-xs font-bold text-orange-300"><Flame className="size-3.5" /> {st.count}</span>}
                  <span className="text-xs text-white/50">{b.sends} sent</span>
                </div>
              );
            })}
            {streakRows.filter((r) => !best.some((b) => b.userId === r.id)).map((r) => {
              const p = profiles[r.id];
              return (
                <div key={r.id} className="flex items-center gap-2 rounded-xl px-2 py-1.5">
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">{p?.display_name || (p ? `@${p.username}` : "A friend")}</span>
                  <span className="flex items-center gap-0.5 text-xs font-bold text-orange-300"><Flame className="size-3.5" /> {r.live.count}</span>
                </div>
              );
            })}
            <p className="px-2 pt-1 pb-1.5 text-[11px] text-white/40">Counts live on this device, from Snaps you send with the camera&apos;s Send-to.</p>
          </div>
        </section>
      )}
    </>
  );
}
