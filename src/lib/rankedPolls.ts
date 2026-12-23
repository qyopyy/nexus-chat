/**
 * Ranked-choice polls (slate 2026-12-23) — voters rank options in order;
 * the winner is decided by instant-runoff (IRV): the last-place option is
 * eliminated each round and its ballots transfer to each voter's next
 * remaining choice, until one option holds a majority of live ballots.
 * The panel shows every round so the result is auditable, not magic.
 *
 * Polls live on this device; sharing rides the same token convention as
 * creations/bots: a `[rpoll:<base64url>]` string anyone can paste into a
 * chat and import. Imports are re-sanitized from scratch, never trusted.
 */

export type RankedPoll = {
  id: string;
  question: string;
  options: { id: string; text: string }[];
  /** each ballot is option ids, most-preferred first */
  ballots: string[][];
  createdAt: number;
};

export type IrvRound = {
  round: number;
  /** first-choice votes per option id this round */
  counts: Record<string, number>;
  /** option eliminated at the end of this round, or null on the final round */
  eliminated: string | null;
  /** ballots with no remaining choices this round */
  exhausted: number;
  /** live (non-exhausted) ballots this round */
  active: number;
};

export type IrvResult = { winner: string | null; rounds: IrvRound[]; totalBallots: number };

const LS_KEY = "nexus.rankedPolls.v1";
const MAX_POLLS = 50;
const MAX_OPTIONS = 12;
const MAX_BALLOTS = 500;
const ENCODED_MAX = 6000;

export const RANKED_POLL_RE = /\[rpoll:([A-Za-z0-9_-]+)\]/;

export function pollId(): string {
  return `rp${Date.now().toString(36)}${Math.floor(Math.random() * 1e9).toString(36)}`;
}

export function optionId(): string {
  return `o${Math.floor(Math.random() * 1e9).toString(36)}${Date.now().toString(36)}`;
}

export function createPoll(question: string, optionTexts: string[], now = Date.now()): RankedPoll | null {
  const opts = optionTexts.map((t) => t.trim()).filter(Boolean).slice(0, MAX_OPTIONS);
  if (!question.trim() || opts.length < 2) return null;
  return {
    id: pollId(),
    question: question.trim().slice(0, 200),
    options: opts.map((text) => ({ id: optionId() + Math.floor(Math.random() * 1e6).toString(36), text: text.slice(0, 120) })),
    ballots: [],
    createdAt: now,
  };
}

/** Keep only known option ids, deduped, order preserved. */
export function sanitizeBallot(poll: RankedPoll, ballot: readonly string[]): string[] {
  const known = new Set(poll.options.map((o) => o.id));
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of ballot) {
    if (known.has(id) && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

export function addBallot(poll: RankedPoll, ballot: readonly string[]): RankedPoll {
  const clean = sanitizeBallot(poll, ballot);
  if (!clean.length) return poll;
  return { ...poll, ballots: [...poll.ballots, clean].slice(0, MAX_BALLOTS) };
}

/** Instant-runoff with a full round-by-round breakdown. */
export function runIrv(poll: RankedPoll): IrvResult {
  const ballots = poll.ballots.map((b) => sanitizeBallot(poll, b)).filter((b) => b.length > 0);
  const totalBallots = ballots.length;
  const remaining = new Set(poll.options.map((o) => o.id));
  const rounds: IrvRound[] = [];
  if (totalBallots === 0 || remaining.size === 0) return { winner: null, rounds, totalBallots };
  let winner: string | null = null;
  for (let round = 1; round <= poll.options.length; round++) {
    const counts: Record<string, number> = {};
    for (const id of remaining) counts[id] = 0;
    let exhausted = 0;
    for (const b of ballots) {
      const top = b.find((id) => remaining.has(id));
      if (top) counts[top] += 1;
      else exhausted += 1;
    }
    const active = totalBallots - exhausted;
    const leader = [...remaining].sort((a, b) => counts[b] - counts[a] || a.localeCompare(b))[0];
    if (active > 0 && counts[leader] > active / 2) {
      rounds.push({ round, counts, eliminated: null, exhausted, active });
      winner = leader;
      break;
    }
    if (remaining.size === 1) {
      rounds.push({ round, counts, eliminated: null, exhausted, active });
      winner = leader;
      break;
    }
    // Eliminate the lowest; ties broken by id for determinism.
    const loser = [...remaining].sort((a, b) => counts[a] - counts[b] || b.localeCompare(a))[0];
    rounds.push({ round, counts, eliminated: loser, exhausted, active });
    remaining.delete(loser);
  }
  return { winner, rounds, totalBallots };
}

/* ── sharing: [rpoll:<base64url>] — same envelope as creations/bots ── */

function toB64Url(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64Url(s: string): string | null {
  try {
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

export function encodePollToken(poll: RankedPoll): string | null {
  const payload = { q: poll.question, o: poll.options.map((o) => ({ i: o.id, t: o.text })), b: poll.ballots };
  const enc = toB64Url(JSON.stringify(payload));
  return enc && enc.length <= ENCODED_MAX ? `[rpoll:${enc}]` : null;
}

export function parsePollToken(content: string | null | undefined): string | null {
  if (!content) return null;
  const m = content.match(RANKED_POLL_RE);
  return m ? m[1] : null;
}

/** Decode + RE-SANITIZE an imported poll. Ballots are re-validated too. */
export function decodePollToken(encoded: string, now = Date.now()): RankedPoll | null {
  if (!encoded || encoded.length > ENCODED_MAX) return null;
  const json = fromB64Url(encoded);
  if (!json) return null;
  try {
    const raw = JSON.parse(json) as { q?: unknown; o?: unknown; b?: unknown };
    if (typeof raw.q !== "string" || !Array.isArray(raw.o)) return null;
    const options: RankedPoll["options"] = [];
    for (const o of raw.o as unknown[]) {
      if (!o || typeof o !== "object") continue;
      const r = o as Record<string, unknown>;
      if (typeof r.i === "string" && typeof r.t === "string" && r.t.trim()) options.push({ id: r.i.slice(0, 60), text: r.t.trim().slice(0, 120) });
    }
    if (options.length < 2) return null;
    const poll: RankedPoll = { id: pollId(), question: raw.q.trim().slice(0, 200), options: options.slice(0, MAX_OPTIONS), ballots: [], createdAt: now };
    if (Array.isArray(raw.b)) {
      for (const b of raw.b as unknown[]) {
        if (Array.isArray(b)) {
          const clean = sanitizeBallot(poll, b.filter((x): x is string => typeof x === "string"));
          if (clean.length) poll.ballots.push(clean);
        }
      }
      poll.ballots = poll.ballots.slice(0, MAX_BALLOTS);
    }
    return poll;
  } catch {
    return null;
  }
}

/* ── device-local storage ── */

function shapePoll(raw: unknown): RankedPoll | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || typeof r.question !== "string" || !Array.isArray(r.options)) return null;
  const options = (r.options as unknown[])
    .filter((o): o is { id: string; text: string } => !!o && typeof o === "object" && typeof (o as { id?: unknown }).id === "string" && typeof (o as { text?: unknown }).text === "string")
    .slice(0, MAX_OPTIONS);
  if (options.length < 2) return null;
  const poll: RankedPoll = {
    id: r.id,
    question: r.question.slice(0, 200),
    options,
    ballots: [],
    createdAt: typeof r.createdAt === "number" ? r.createdAt : Date.now(),
  };
  if (Array.isArray(r.ballots)) {
    for (const b of r.ballots as unknown[]) if (Array.isArray(b)) poll.ballots.push(sanitizeBallot(poll, b.filter((x): x is string => typeof x === "string")));
    poll.ballots = poll.ballots.filter((b) => b.length).slice(0, MAX_BALLOTS);
  }
  return poll;
}

export function loadPolls(): RankedPoll[] {
  try {
    const arr = JSON.parse(localStorage.getItem(LS_KEY) ?? "[]") as unknown[];
    return (Array.isArray(arr) ? arr : []).map(shapePoll).filter((p): p is RankedPoll => !!p).slice(0, MAX_POLLS);
  } catch {
    return [];
  }
}

export function savePolls(polls: RankedPoll[]): void {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(polls.slice(0, MAX_POLLS)));
  } catch {
    /* device storage unavailable */
  }
}
