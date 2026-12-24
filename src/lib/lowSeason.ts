/**
 * Low Season — an original episodic narrative adventure (Episode 1: "First Frost").
 *
 * Pure story-engine logic: no React, no storage, no network. The component
 * (components/games/lowseason) renders this state machine; the Nexus Party
 * co-play mode drives the same machine on the host and mirrors it to guests.
 *
 * Signature mechanic — SECOND THOUGHT: at marked "hinge" choices, once the
 * choice lands the player sees a brief flash of a possible consequence and
 * may undo that one choice. One Second Thought per episode playthrough.
 */

export type FlagValue = boolean | number | string;

export type Effect = {
  /** relationship ("bond") delta with Cass */
  bond?: number;
  set?: Record<string, FlagValue>;
  /** journal entry ids unlocked by this beat */
  journal?: string[];
  /** snapshot (collectible photo) ids unlocked by this beat */
  snapshot?: string;
  /** a line for the "choices that mattered" recap */
  remember?: string;
};

export type StoryOption = {
  text: string;
  /** short consequence flavour shown under the option in party votes */
  hint?: string;
  effects?: Effect;
  /** response lines played right after choosing, before continuing */
  lines?: StoryLine[];
  /** jump to this scene after the option's lines (default: continue) */
  goto?: string;
  /** Second Thought flash text for hinge options */
  flash?: string;
};

export type StoryLine = { who?: string; text: string };

export type StoryStep =
  | { kind: "line"; who?: string; text: string; effects?: Effect }
  | { kind: "choice"; id: string; prompt?: string; hinge?: boolean; options: StoryOption[] }
  | { kind: "snapshot"; id: string; label: string; caption: string }
  | { kind: "branch"; flag?: string; eq?: FlagValue; bondAtLeast?: number; to: string; elseTo: string };

export type StoryScene = {
  id: string;
  title?: string;
  art: string;
  steps: StoryStep[];
  /** scene to enter when the steps run out (absent = the story ends here) */
  next?: string;
  ending?: "dawn" | "tide";
};

export type JournalEntry = { id: string; title: string; body: string };

export type StoryState = {
  sceneId: string;
  step: number;
  /** transient response lines being played after a choice (not persisted in `step`) */
  pending: StoryLine[];
  flags: Record<string, FlagValue>;
  bond: number;
  journal: string[];
  snapshots: string[];
  remembered: string[];
  secondThoughtUsed: boolean;
  /** snapshot of the state taken just before the last hinge choice (for Second Thought) */
  hingeBackup: StoryState | null;
  /** the flash text belonging to the hinge choice just made, if any */
  lastFlash: string | null;
  ending: "dawn" | "tide" | null;
  finished: boolean;
};

export const EPISODE_ID = "lowseason-ep1";
export const SAVE_KEY = "nexus:lowseason:save:v1";
export const BEST_KEY_SNAPSHOTS = "lowseason";

export function initialState(startScene: string): StoryState {
  return {
    sceneId: startScene,
    step: 0,
    pending: [],
    flags: {},
    bond: 0,
    journal: [],
    snapshots: [],
    remembered: [],
    secondThoughtUsed: false,
    hingeBackup: null,
    lastFlash: null,
    ending: null,
    finished: false,
  };
}

function applyEffects(state: StoryState, fx?: Effect): StoryState {
  if (!fx) return state;
  const next: StoryState = { ...state };
  if (typeof fx.bond === "number") next.bond = state.bond + fx.bond;
  if (fx.set) next.flags = { ...state.flags, ...fx.set };
  if (fx.journal?.length) next.journal = [...new Set([...state.journal, ...fx.journal])];
  if (fx.snapshot) next.snapshots = state.snapshots.includes(fx.snapshot) ? state.snapshots : [...state.snapshots, fx.snapshot];
  if (fx.remember && !state.remembered.includes(fx.remember)) next.remembered = [...state.remembered, fx.remember];
  return next;
}

/** The step the player is currently looking at (null = scene exhausted). */
export function currentStep(scenes: Record<string, StoryScene>, s: StoryState): StoryStep | null {
  const scene = scenes[s.sceneId];
  if (!scene) return null;
  if (s.pending.length) return null; // response lines play first
  return scene.steps[s.step] ?? null;
}

/** Advance past a line beat (or finish the pending response lines). */
export function advance(scenes: Record<string, StoryScene>, s: StoryState): StoryState {
  if (s.finished) return s;
  if (s.pending.length) {
    const [, ...rest] = s.pending;
    const drained: StoryState = { ...s, pending: rest };
    return rest.length ? drained : drainGoto(scenes, drained);
  }
  const scene = scenes[s.sceneId];
  if (!scene) return { ...s, finished: true };
  const step = scene.steps[s.step];
  let next: StoryState = { ...s, step: s.step + 1 };
  if (step?.kind === "line") next = applyEffects(next, step.effects);
  return settle(scenes, next);
}

/** Resolve automatic steps (branch / scene transitions / endings). */
export function settle(scenes: Record<string, StoryScene>, s: StoryState): StoryState {
  let cur = s;
  for (let guard = 0; guard < 64; guard++) {
    if (cur.finished || cur.pending.length) return cur;
    const scene = scenes[cur.sceneId];
    if (!scene) return { ...cur, finished: true };
    const step = scene.steps[cur.step];
    if (!step) {
      if (scene.ending) return { ...cur, ending: scene.ending, finished: true };
      if (scene.next) {
        cur = { ...cur, sceneId: scene.next, step: 0 };
        continue;
      }
      return { ...cur, finished: true };
    }
    if (step.kind === "branch") {
      let pass = true;
      if (step.flag !== undefined) pass = cur.flags[step.flag] === step.eq;
      if (step.bondAtLeast !== undefined) pass = cur.bond >= step.bondAtLeast;
      cur = { ...cur, sceneId: pass ? step.to : step.elseTo, step: 0 };
      continue;
    }
    return cur;
  }
  return cur;
}

/** Choose an option at the current choice step. */
export function choose(scenes: Record<string, StoryScene>, s: StoryState, optionIndex: number): StoryState {
  if (s.finished || s.pending.length) return s;
  const step = currentStep(scenes, s);
  if (!step || step.kind !== "choice") return s;
  const opt = step.options[optionIndex];
  if (!opt) return s;
  let next: StoryState = { ...s };
  if (step.hinge && !s.secondThoughtUsed) {
    // Back up the exact pre-choice state so Second Thought can restore it.
    next = { ...next, hingeBackup: snapshotForBackup(s), lastFlash: opt.flash ?? null };
  } else if (step.hinge) {
    next = { ...next, lastFlash: null, hingeBackup: null };
  }
  next = applyEffects(next, opt.effects);
  next = { ...next, pending: opt.lines ?? [], step: s.step + 1 };
  if (opt.goto) {
    // goto applies after the response lines have played; park it as a flag the
    // component resolves via `takeGoto` once pending drains. Simpler: store on state.
    next = { ...next, flags: { ...next.flags, __goto: opt.goto } };
  }
  return next;
}

/** After pending response lines drain, honour a parked `__goto`. */
export function drainGoto(scenes: Record<string, StoryScene>, s: StoryState): StoryState {
  if (s.pending.length) return s;
  const to = s.flags.__goto;
  if (typeof to !== "string") return settle(scenes, s);
  const flags = { ...s.flags };
  delete flags.__goto;
  return settle(scenes, { ...s, flags, sceneId: to, step: 0 });
}

/** Collect the optional snapshot at the current snapshot step (or skip it). */
export function takeSnapshot(scenes: Record<string, StoryScene>, s: StoryState, collect: boolean): StoryState {
  const step = currentStep(scenes, s);
  if (!step || step.kind !== "snapshot") return s;
  let next: StoryState = { ...s, step: s.step + 1 };
  if (collect) next = applyEffects(next, { snapshot: step.id, journal: [`snap-${step.id}`] });
  return settle(scenes, next);
}

/** Spend the episode's one Second Thought: restore the pre-hinge state. */
export function useSecondThought(s: StoryState): StoryState {
  if (s.secondThoughtUsed || !s.hingeBackup) return s;
  return { ...s.hingeBackup, secondThoughtUsed: true, hingeBackup: null, lastFlash: null };
}

export function canSecondThought(s: StoryState): boolean {
  return !s.secondThoughtUsed && !!s.hingeBackup && !!s.lastFlash;
}

function snapshotForBackup(s: StoryState): StoryState {
  return { ...s, hingeBackup: null, lastFlash: null, pending: [] };
}

// ───────────────────────────── party voting ────────────────────────────────

export const VOTE_SECONDS = 20;
export const REWIND_VOTE_SECONDS = 10;

/**
 * Tally a party vote. Majority wins; on a tie the host's own vote decides
 * when the host voted for one of the tied options, otherwise the earliest
 * option (lowest index) among the tied wins — deterministic on every client.
 * Returns -1 when nobody voted.
 */
export function tallyVotes(votes: Record<string, number>, optionCount: number, hostId: string): number {
  const counts = new Array<number>(optionCount).fill(0);
  let total = 0;
  for (const idx of Object.values(votes)) {
    if (Number.isInteger(idx) && idx >= 0 && idx < optionCount) {
      counts[idx]++;
      total++;
    }
  }
  if (!total) return -1;
  const max = Math.max(...counts);
  const tied = counts.map((c, i) => (c === max ? i : -1)).filter((i) => i >= 0);
  if (tied.length === 1) return tied[0];
  const hostVote = votes[hostId];
  if (hostVote !== undefined && tied.includes(hostVote)) return hostVote;
  return tied[0];
}

/** Yes/no rewind vote (Second Thought in party mode): strict majority of votes cast. */
export function tallyRewind(votes: Record<string, boolean>): boolean {
  let yes = 0;
  let no = 0;
  for (const v of Object.values(votes)) v ? yes++ : no++;
  return yes > no;
}

// ─────────────────────────────── save / load ───────────────────────────────

export type SavedGame = { v: 1; at: number; state: StoryState };

export function serializeSave(s: StoryState): string {
  const saved: SavedGame = { v: 1, at: Date.now(), state: { ...s, pending: [], hingeBackup: null, lastFlash: null } };
  return JSON.stringify(saved);
}

export function parseSave(raw: string | null, scenes: Record<string, StoryScene>): StoryState | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as SavedGame;
    if (!v || v.v !== 1 || !v.state || typeof v.state.sceneId !== "string") return null;
    if (!scenes[v.state.sceneId]) return null;
    const st = v.state;
    return {
      sceneId: st.sceneId,
      step: typeof st.step === "number" ? st.step : 0,
      pending: [],
      flags: st.flags && typeof st.flags === "object" ? st.flags : {},
      bond: typeof st.bond === "number" ? st.bond : 0,
      journal: Array.isArray(st.journal) ? st.journal.filter((x) => typeof x === "string") : [],
      snapshots: Array.isArray(st.snapshots) ? st.snapshots.filter((x) => typeof x === "string") : [],
      remembered: Array.isArray(st.remembered) ? st.remembered.filter((x) => typeof x === "string") : [],
      secondThoughtUsed: !!st.secondThoughtUsed,
      hingeBackup: null,
      lastFlash: null,
      ending: st.ending === "dawn" || st.ending === "tide" ? st.ending : null,
      finished: !!st.finished,
    };
  } catch {
    return null;
  }
}

/** A "score" for the shared games plumbing: snapshots found + ending bonus. */
export function storyScore(s: StoryState): number {
  return s.snapshots.length * 100 + (s.finished && s.ending ? 250 : 0);
}
