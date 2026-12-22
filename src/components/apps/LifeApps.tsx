"use client";

import { useCallback, useEffect, useState } from "react";
import { BellRing, CheckCircle2, Circle, ListChecks, MoonStar, X } from "lucide-react";
import { toast, useApp } from "@/store/app";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import AppFrame from "./AppFrame";
import { box, btnGhost } from "./pro/kit";
import { refreshSnoozes, snoozeConversation } from "@/lib/chatReminders";
import { openConversation } from "@/lib/data";
import { onboardingProgress, onboardingSteps, type OnboardingFacts } from "@/lib/adminPower";

type P = { onBack: () => void; mobile?: boolean };

// ──────────────────────── snooze & reminders center ─────────────────────────

type SnoozeRow = { conversation_id: string; until: string };
type ReminderRow = { id: string; conversation_id: string; remind_at: string; note: string | null };

const SNOOZE_PRESETS = [
  { label: "1 hour", minutes: 60 },
  { label: "3 hours", minutes: 180 },
  { label: "Tomorrow morning", minutes: -1 },
  { label: "1 week", minutes: 10080 },
];

export function minutesUntilTomorrowMorning(from = new Date()): number {
  const t = new Date(from);
  t.setDate(t.getDate() + 1);
  t.setHours(9, 0, 0, 0);
  return Math.max(1, Math.round((t.getTime() - from.getTime()) / 60000));
}

export function RemindersApp({ onBack, mobile }: P) {
  const me = useApp((s) => s.userId);
  const chatList = useApp((s) => s.chatList);
  const profiles = useApp((s) => s.profiles);
  const [snoozes, setSnoozes] = useState<SnoozeRow[]>([]);
  const [reminders, setReminders] = useState<ReminderRow[]>([]);
  const [pick, setPick] = useState("");

  const load = useCallback(async () => {
    if (!me) return;
    const [s, r] = await Promise.all([
      supabase.from("conversation_snoozes").select("conversation_id, until").eq("user_id", me).gt("until", new Date().toISOString()).order("until"),
      supabase.from("message_reminders").select("id, conversation_id, remind_at, note").eq("user_id", me).is("fired_at", null).order("remind_at"),
    ]);
    setSnoozes((s.data ?? []) as SnoozeRow[]);
    setReminders((r.data ?? []) as ReminderRow[]);
  }, [me]);
  useEffect(() => { void load(); }, [load]);

  const convName = (id: string) => {
    const c = chatList.find((x) => x.id === id);
    if (!c) return "a chat";
    return c.kind === "dm" ? profiles[c.other_user_id ?? ""]?.display_name ?? "Direct message" : c.name ?? "Group";
  };
  const unsnooze = async (id: string) => {
    await snoozeConversation(id, 0).catch((e: Error) => toast(e.message, "error"));
    await refreshSnoozes().catch(() => undefined);
    void load();
  };
  const cancelReminder = async (id: string) => {
    const { error } = await supabase.from("message_reminders").delete().eq("id", id);
    if (error) toast(error.message, "error");
    void load();
  };
  const applySnooze = async (minutes: number) => {
    if (!pick) return;
    const mins = minutes === -1 ? minutesUntilTomorrowMorning() : minutes;
    await snoozeConversation(pick, mins).then(() => toast("Chat snoozed", "success")).catch((e: Error) => toast(e.message, "error"));
    void load();
  };

  return (
    <AppFrame title="Snooze & reminders" Icon={BellRing} mobile={mobile} onBack={onBack}>
      <div className={box}>
        <p className="flex items-center gap-2 text-sm font-bold"><MoonStar className="size-4" /> Snooze a chat</p>
        <p className="mt-1 text-xs text-sub">Snoozed chats stay quiet — no sounds, no counters — until the timer ends. You can also snooze from any chat's header menu.</p>
        <div className="mt-3 flex flex-col gap-2">
          <select value={pick} onChange={(e) => setPick(e.target.value)} className="w-full rounded-xl bg-black/25 px-3 py-2.5 text-base outline-none focus:ring-2 focus:ring-accent/60">
            <option value="">Pick a chat…</option>
            {chatList.slice(0, 60).map((c) => (
              <option key={c.id} value={c.id}>{convName(c.id)}</option>
            ))}
          </select>
          <div className="flex flex-wrap gap-2">
            {SNOOZE_PRESETS.map((p) => (
              <button key={p.label} disabled={!pick} onClick={() => void applySnooze(p.minutes)} className={cn(btnGhost, "disabled:opacity-40")}>{p.label}</button>
            ))}
          </div>
        </div>
      </div>
      <div className={box}>
        <p className="text-sm font-bold">Currently snoozed ({snoozes.length})</p>
        {snoozes.length === 0 && <p className="mt-1 text-sm text-sub">Nothing snoozed. Loud and proud.</p>}
        {snoozes.map((s) => (
          <div key={s.conversation_id} className="mt-2 flex items-center gap-2 text-sm">
            <button className="min-w-0 flex-1 truncate text-left font-semibold" onClick={() => void openConversation(s.conversation_id, null)}>{convName(s.conversation_id)}</button>
            <span className="text-xs text-sub">until {new Date(s.until).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
            <button onClick={() => void unsnooze(s.conversation_id)} className={btnGhost}><X className="size-4" /> Wake</button>
          </div>
        ))}
      </div>
      <div className={box}>
        <p className="text-sm font-bold">Message reminders ({reminders.length})</p>
        <p className="mt-1 text-xs text-sub">Set one from any message's ⋯ menu (“Remind me”). They fire as a toast + phone notice.</p>
        {reminders.length === 0 && <p className="mt-1 text-sm text-sub">No pending reminders.</p>}
        {reminders.map((r) => (
          <div key={r.id} className="mt-2 flex items-center gap-2 text-sm">
            <button className="min-w-0 flex-1 truncate text-left font-semibold" onClick={() => void openConversation(r.conversation_id, null)}>{r.note || "Reminder"} · {convName(r.conversation_id)}</button>
            <span className="text-xs text-sub">{new Date(r.remind_at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
            <button onClick={() => void cancelReminder(r.id)} className={btnGhost}><X className="size-4" /> Cancel</button>
          </div>
        ))}
      </div>
    </AppFrame>
  );
}

// ────────────────────────── onboarding checklist ────────────────────────────

export function OnboardingApp({ onBack, mobile }: P) {
  const me = useApp((s) => s.userId);
  const profile = useApp((s) => (s.userId ? s.profiles[s.userId] : undefined));
  const friendships = useApp((s) => s.friendships);
  const spaces = useApp((s) => s.spaces);
  const chatList = useApp((s) => s.chatList);
  const [extra, setExtra] = useState({ sentMessage: false, postedStory: false, playedGame: false });
  useEffect(() => {
    if (!me) return;
    void (async () => {
      const [m, st, g] = await Promise.all([
        supabase.from("messages").select("id", { count: "exact", head: true }).eq("author_id", me),
        supabase.from("nexus_statuses").select("id", { count: "exact", head: true }).eq("user_id", me),
        supabase.from("game_scores").select("id", { count: "exact", head: true }).eq("user_id", me),
      ]);
      setExtra({ sentMessage: (m.count ?? 0) > 0, postedStory: (st.count ?? 0) > 0, playedGame: (g.count ?? 0) > 0 });
    })();
  }, [me]);
  const facts: OnboardingFacts = {
    hasAvatar: Boolean(profile?.avatar_url),
    hasDisplayName: Boolean(profile?.display_name && profile.display_name !== profile?.username),
    friendCount: friendships.filter((f) => f.status === "accepted").length,
    sentMessage: extra.sentMessage || chatList.length > 0,
    joinedSpace: spaces.length > 0,
    postedStory: extra.postedStory,
    playedGame: extra.playedGame,
    notificationsOn: typeof Notification !== "undefined" && Notification.permission === "granted",
  };
  const steps = onboardingSteps(facts);
  const pct = onboardingProgress(steps);
  return (
    <AppFrame title="Getting started" Icon={ListChecks} mobile={mobile} onBack={onBack}>
      <div className={box}>
        <div className="flex items-center gap-3">
          <p className="text-2xl font-black">{pct}%</p>
          <div className="min-w-0 flex-1">
            <div className="h-2.5 overflow-hidden rounded-full bg-black/30"><div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} /></div>
            <p className="mt-1 text-xs text-sub">{pct === 100 ? "All set — you're a Nexus native now 🎉" : "Eight small steps to a fully set-up Nexus."}</p>
          </div>
        </div>
      </div>
      <div className={box}>
        {steps.map((s) => (
          <div key={s.id} className="flex items-center gap-3 border-b border-white/5 py-2.5 last:border-0">
            {s.done ? <CheckCircle2 className="size-5 shrink-0 text-emerald-400" /> : <Circle className="size-5 shrink-0 text-sub" />}
            <div className="min-w-0 flex-1">
              <p className={cn("text-sm font-semibold", s.done && "text-sub line-through")}>{s.label}</p>
              <p className="text-xs text-sub">{s.hint}</p>
            </div>
          </div>
        ))}
      </div>
    </AppFrame>
  );
}
