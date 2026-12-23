/**
 * Secret Santa Reveal Room (slate 2026-12-23) — create a group, draw a
 * derangement (nobody draws themselves) on-device, and give each person
 * a reveal code. The room stays locked until the chosen reveal moment.
 * HONEST SCOPE: names, assignments and codes live on THIS device only —
 * the codes are not accounts and there is no server sync; whoever holds
 * this device can see everything. The UI says so plainly.
 */

export type SantaGroup = {
  id: string;
  name: string;
  /** participant names */
  people: string[];
  /** assignments[giverIndex] = receiverIndex (a derangement) */
  assignments: number[];
  /** reveal code per participant index */
  codes: string[];
  /** epoch ms when the room unlocks */
  revealAt: number;
  createdAt: number;
};

let seq = 0;
export function santaId(): string {
  seq += 1;
  return `ss${Date.now().toString(36)}${seq.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
}

/**
 * Random derangement of 0..n-1 (no fixed points), via rejection-sampled
 * Fisher–Yates. Returns [] for n < 2 (a draw is impossible).
 */
export function derangement(n: number, rng: () => number = Math.random): number[] {
  if (n < 2) return [];
  for (let attempt = 0; attempt < 200; attempt++) {
    const a = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    if (a.every((v, i) => v !== i)) return a;
  }
  // Deterministic fallback: rotate by one (always a derangement for n ≥ 2).
  return Array.from({ length: n }, (_, i) => (i + 1) % n);
}

/** Short human-typeable reveal code, e.g. "SNTA-4F8K". */
export function makeRevealCode(rng: () => number = Math.random): string {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O/1/I/L confusion
  let body = "";
  for (let i = 0; i < 4; i++) body += alphabet[Math.floor(rng() * alphabet.length)];
  return `SNTA-${body}`;
}

export function createGroup(name: string, people: string[], revealAt: number): SantaGroup | null {
  const clean = people.map((p) => p.trim()).filter(Boolean);
  if (clean.length < 3) return null; // 2 people makes the draw trivial/spoilery
  const assignments = derangement(clean.length);
  if (assignments.length === 0) return null;
  const codes = clean.map(() => makeRevealCode());
  return { id: santaId(), name: name.trim() || "Secret Santa", people: clean, assignments, codes, revealAt, createdAt: Date.now() };
}

/** Normalise a typed code for comparison (case/space/dash tolerant). */
export function normalizeCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function codeMatches(expected: string, typed: string): boolean {
  return normalizeCode(expected) === normalizeCode(typed) && normalizeCode(typed).length > 0;
}

/** Index of the participant a code belongs to, or -1. */
export function indexForCode(group: SantaGroup, typed: string): number {
  return group.codes.findIndex((c) => codeMatches(c, typed));
}

export function isRevealed(group: SantaGroup, nowMs: number = Date.now()): boolean {
  return nowMs >= group.revealAt;
}

export type Countdown = { days: number; hours: number; minutes: number; seconds: number; passed: boolean };

export function countdownTo(targetMs: number, nowMs: number = Date.now()): Countdown {
  const diff = targetMs - nowMs;
  if (diff <= 0) return { days: 0, hours: 0, minutes: 0, seconds: 0, passed: true };
  const s = Math.floor(diff / 1000);
  return {
    days: Math.floor(s / 86400),
    hours: Math.floor((s % 86400) / 3600),
    minutes: Math.floor((s % 3600) / 60),
    seconds: s % 60,
    passed: false,
  };
}

export function validateGroupInput(name: string, people: string[]): string[] {
  void name;
  const issues: string[] = [];
  const clean = people.map((p) => p.trim()).filter(Boolean);
  if (clean.length < 3) issues.push("Add at least 3 people (with 2, the draw gives itself away)");
  const lower = clean.map((p) => p.toLowerCase());
  if (new Set(lower).size !== lower.length) issues.push("Names must be unique — add a surname initial for duplicates");
  return issues;
}

const KEY = "nexus.secretSanta.v1";

export function loadGroups(): SantaGroup[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as SantaGroup[];
    return Array.isArray(arr) ? arr.filter((g) => g && typeof g.id === "string" && Array.isArray(g.people) && Array.isArray(g.assignments)) : [];
  } catch {
    return [];
  }
}

export function saveGroups(groups: SantaGroup[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(groups.slice(0, 20)));
  } catch {
    /* storage full/blocked */
  }
}
