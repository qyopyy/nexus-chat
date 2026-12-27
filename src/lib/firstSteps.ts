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
