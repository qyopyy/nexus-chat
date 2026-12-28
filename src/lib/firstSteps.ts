/**
 * First Steps — the guided launch tour (nightly 2026-12-27).
 *
 * The v1.70 new-user checklist detects six real signals; the v1.98
 * profile checklist lives in Settings. First Steps turns the four
 * signals that matter in the first minutes into a guided tour on
 * Home: one current step, a progress ring, and a deep link per step.
 * Detection stays with onboardingChecklist — this module only shapes
 * the tour from those signals, so nothing here can fake progress.
 *
 * Pure module — no imports — unit-testable.
 */

export type FirstStepSignals = {
  hasAvatar: boolean;
  joinedServer: boolean;
  sentMessage: boolean;
  hasFriend: boolean;
};

export type FirstStep = {
  id: keyof FirstStepSignals;
  title: string;
  body: string;
  cta: string;
  /** AppShell hub to open for this step ("profile" opens own profile). */
  target: "profile" | "servers" | "chats" | "friends";
};

export const FIRST_STEPS: FirstStep[] = [
  { id: "hasAvatar", title: "Make it yours", body: "Add an avatar so people recognise you in chat.", cta: "Set avatar", target: "profile" },
  { id: "joinedServer", title: "Find your people", body: "Join a server — that's where the communities live.", cta: "Browse servers", target: "servers" },
  { id: "sentMessage", title: "Say hi", body: "Send your first message in any channel or DM.", cta: "Open chats", target: "chats" },
  { id: "hasFriend", title: "Add a friend", body: "Friends get their own list, streaks and quick calls.", cta: "Find friends", target: "friends" },
];

export type TourState = {
  done: number;
  total: number;
  /** 0..1 for the progress ring. */
  fraction: number;
  complete: boolean;
  /** The first unfinished step, or null when the tour is complete. */
  current: FirstStep | null;
  steps: { step: FirstStep; done: boolean }[];
};

export function tourState(signals: FirstStepSignals): TourState {
  const steps = FIRST_STEPS.map((step) => ({ step, done: !!signals[step.id] }));
  const done = steps.filter((s) => s.done).length;
  const total = steps.length;
  const current = steps.find((s) => !s.done)?.step ?? null;
  return { done, total, fraction: total === 0 ? 1 : done / total, complete: done === total, current, steps };
}

/** Ring geometry for the SVG progress ring (r=26, circumference units). */
export function ringDash(fraction: number, radius = 26): { circumference: number; offset: number } {
  const c = 2 * Math.PI * radius;
  const f = Math.min(1, Math.max(0, fraction));
  return { circumference: c, offset: c * (1 - f) };
}

/* ── Reviewer / demo-account tour (nightly 2026-12-28) ────────────────
 * The shared demo account (the one in the App Store review notes)
 * shouldn't get the new-user tour — it should get a guided path to
 * exactly what a reviewer needs to verify: chatting, reporting and
 * blocking (Guideline 1.2), and in-app account deletion (5.1.1(v)).
 * These steps can't be auto-detected from account signals (a reviewer
 * "trying report" leaves no profile trace), so progress is tracked by
 * visits on this device — honestly labelled as an exploration guide,
 * not an achievement checklist.
 */

export type DemoStep = {
  id: string;
  title: string;
  body: string;
  cta: string;
  target: FirstStep["target"] | "settings";
};

export const DEMO_STEPS: DemoStep[] = [
  { id: "chat", title: "Try a conversation", body: "Open any channel or DM and send a message — editing, replies, reactions and voice notes all work.", cta: "Open chats", target: "chats" },
  { id: "report", title: "Report & block", body: "Long-press any message → Report, and open any profile to Block. Reports go to a staff moderation queue (Guideline 1.2).", cta: "Try it in a chat", target: "chats" },
  { id: "call", title: "Make a voice call", body: "Voice and video calls run over WebRTC with screen share, voice effects and a low-bandwidth mode.", cta: "Open chats", target: "chats" },
  { id: "delete", title: "Account deletion", body: "Settings → My Account → Delete account permanently deletes an account and its data, in the app (Guideline 5.1.1(v)). Please don't complete it on this shared demo account.", cta: "View in Settings", target: "settings" },
];

export type DemoTourState = {
  done: number;
  total: number;
  fraction: number;
  complete: boolean;
  current: DemoStep | null;
  steps: { step: DemoStep; done: boolean }[];
};

/** Demo tour progress from the set of step ids visited on this device. */
export function demoTourState(visited: readonly string[] | null | undefined): DemoTourState {
  const seen = new Set(visited ?? []);
  const steps = DEMO_STEPS.map((step) => ({ step, done: seen.has(step.id) }));
  const done = steps.filter((s) => s.done).length;
  const total = steps.length;
  const current = steps.find((s) => !s.done)?.step ?? null;
  return { done, total, fraction: total === 0 ? 1 : done / total, complete: done === total, current, steps };
}

export const DEMO_TOUR_KEY = "nexus.demoTour.visited.v1";

export function parseVisited(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const ids = new Set(DEMO_STEPS.map((s) => s.id));
  return raw.filter((x): x is string => typeof x === "string" && ids.has(x));
}
