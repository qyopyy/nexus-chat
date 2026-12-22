/**
 * Community Creations (1.46.0) — users build their own little add-ons
 * from SAFE TEMPLATES ONLY: a custom theme, a sound pack (built-in tone
 * synth), a playable quiz mini-game, a poll pack, a sticker pack.
 *
 * There is deliberately no code/script field anywhere: every creation is
 * data shaped by `sanitizeCreationData`, and imports are re-sanitized on
 * decode — a shared creation can never smuggle markup or scripts.
 *
 * Rules: regular users may create at most 3 creations per day.
 * Founders and moderators (site rank ≥ 2 — moderator, admin, owner,
 * founder) are EXEMPT from the limit, and their creations carry an
 * "Official" badge. Storage is local-first (this device), sharing travels
 * as a `[creation:…]` message token / link other people can import.
 */

export type CreationKind = "theme" | "soundpack" | "quiz" | "pollpack" | "stickers";

export type ThemeData = { accent: string; bg: string; panel: string };
export type ToneSpec = { label: string; freq: number; wave: OscillatorType; ms: number };
export type SoundPackData = { tones: ToneSpec[] };
export type QuizQuestion = { q: string; options: string[]; answer: number };
export type QuizData = { questions: QuizQuestion[] };
export type PollPackData = { polls: { q: string; options: string[] }[] };
export type StickerData = { emojis: string[] };

export type CreationData = ThemeData | SoundPackData | QuizData | PollPackData | StickerData;

export type Creation = {
  id: string;
  kind: CreationKind;
  name: string;
  authorId: string;
  authorName: string;
  /** staff-made (rank ≥ 2 at creation time) — exempt-made, badged Official */
  official: boolean;
  createdAt: number;
  data: CreationData;
};

export const CREATION_KINDS: { id: CreationKind; label: string; emoji: string; blurb: string }[] = [
  { id: "theme", label: "Custom theme", emoji: "🎨", blurb: "Accent + background colours for your Nexus" },
  { id: "soundpack", label: "Sound pack", emoji: "🔔", blurb: "Little synth tones you can play and share" },
  { id: "quiz", label: "Quiz mini-game", emoji: "🧠", blurb: "Questions with one right answer — playable" },
  { id: "pollpack", label: "Poll pack", emoji: "📊", blurb: "Ready-made polls to drop into chats" },
  { id: "stickers", label: "Sticker pack", emoji: "✨", blurb: "An emoji set for the picker" },
];

export const DAILY_CREATION_LIMIT = 3;
/** Site rank at/above which users are exempt from creation limits (moderator+). */
export const CREATION_STAFF_RANK = 2;
export const CREATION_NAME_MAX = 60;
export const CREATION_ENCODED_MAX = 12_000;

export function isCreationStaff(rank: number | null | undefined): boolean {
  return (rank ?? 0) >= CREATION_STAFF_RANK;
}

export function creationsToday(creations: Creation[], now = Date.now()): number {
  const day = new Date(now).toDateString();
  return creations.filter((c) => new Date(c.createdAt).toDateString() === day).length;
}

/** Limit check — staff are exempt and always allowed. */
export function canCreateCreation(creations: Creation[], rank: number | null | undefined, now = Date.now()): { ok: boolean; used: number; limit: number | null } {
  const used = creationsToday(creations, now);
  if (isCreationStaff(rank)) return { ok: true, used, limit: null };
  return { ok: used < DAILY_CREATION_LIMIT, used, limit: DAILY_CREATION_LIMIT };
}

/* ── sanitizers ─────────────────────────────────────────────────────── */

export function cleanText(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  // strip control chars + angle brackets (no markup ever), collapse space
  return v.replace(/[<>\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
}

export function cleanColor(v: unknown, fallback = "#5865f2"): string {
  if (typeof v !== "string") return fallback;
  const s = v.trim().toLowerCase();
  return /^#[0-9a-f]{6}$/.test(s) ? s : fallback;
}

const WAVES: OscillatorType[] = ["sine", "square", "triangle", "sawtooth"];

function cleanOptions(v: unknown, maxOptions: number, maxLen: number): string[] {
  if (!Array.isArray(v)) return [];
  return v.map((o) => cleanText(o, maxLen)).filter(Boolean).slice(0, maxOptions);
}

export function sanitizeCreationData(kind: CreationKind, raw: unknown): CreationData | null {
  const d = (raw ?? {}) as Record<string, unknown>;
  switch (kind) {
    case "theme":
      return { accent: cleanColor(d.accent), bg: cleanColor(d.bg, "#11131a"), panel: cleanColor(d.panel, "#1e1f22") };
    case "soundpack": {
      const tones = (Array.isArray(d.tones) ? d.tones : [])
        .slice(0, 8)
        .map((t) => {
          const x = (t ?? {}) as Record<string, unknown>;
          const freq = Math.min(12_000, Math.max(30, Number(x.freq) || 440));
          const ms = Math.min(2_000, Math.max(50, Number(x.ms) || 300));
          const wave = WAVES.includes(x.wave as OscillatorType) ? (x.wave as OscillatorType) : "sine";
          return { label: cleanText(x.label, 24) || "Tone", freq, wave, ms };
        });
      return tones.length ? { tones } : null;
    }
    case "quiz": {
      const questions = (Array.isArray(d.questions) ? d.questions : [])
        .slice(0, 12)
        .map((t) => {
          const x = (t ?? {}) as Record<string, unknown>;
          const options = cleanOptions(x.options, 4, 60);
          const answer = Math.min(options.length - 1, Math.max(0, Math.floor(Number(x.answer) || 0)));
          return { q: cleanText(x.q, 140), options, answer };
        })
        .filter((q) => q.q && q.options.length >= 2);
      return questions.length ? { questions } : null;
    }
    case "pollpack": {
      const polls = (Array.isArray(d.polls) ? d.polls : [])
        .slice(0, 6)
        .map((t) => {
          const x = (t ?? {}) as Record<string, unknown>;
          return { q: cleanText(x.q, 140), options: cleanOptions(x.options, 6, 60) };
        })
        .filter((p) => p.q && p.options.length >= 2);
      return polls.length ? { polls } : null;
    }
    case "stickers": {
      const rawList = Array.isArray(d.emojis) ? d.emojis : [];
      const emojis = rawList
        .filter((e): e is string => typeof e === "string")
        .map((e) => e.replace(/[<>\s]/g, "").slice(0, 16))
        .filter(Boolean)
        .slice(0, 24);
      return emojis.length ? { emojis } : null;
    }
  }
}

export function makeCreation(input: { kind: CreationKind; name: string; authorId: string; authorName: string; rank: number | null | undefined; data: unknown; now?: number; id?: string }): Creation | null {
  const data = sanitizeCreationData(input.kind, input.data);
  if (!data) return null;
  const name = cleanText(input.name, CREATION_NAME_MAX);
  if (!name) return null;
  return {
    id: input.id ?? `cr-${Math.random().toString(36).slice(2, 10)}`,
    kind: input.kind,
    name,
    authorId: input.authorId,
    authorName: cleanText(input.authorName, 40) || "Someone",
    official: isCreationStaff(input.rank),
    createdAt: input.now ?? Date.now(),
    data,
  };
}

/* ── sharing: [creation:<base64url>] ────────────────────────────────── */

export const CREATION_RE = /\[creation:([A-Za-z0-9_-]+)\]/;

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

export function encodeCreation(c: Creation): string | null {
  const s = toB64Url(JSON.stringify(c));
  return s.length <= CREATION_ENCODED_MAX ? s : null;
}

export function creationMessageContent(c: Creation): string | null {
  const enc = encodeCreation(c);
  return enc ? `[creation:${enc}]` : null;
}

export function parseCreationToken(content: string | null | undefined): string | null {
  if (!content) return null;
  const m = content.match(CREATION_RE);
  return m ? m[1] : null;
}

/** Decode + RE-SANITIZE an imported creation. Never trusts the payload. */
export function decodeCreation(encoded: string): Creation | null {
  if (!encoded || encoded.length > CREATION_ENCODED_MAX) return null;
  const json = fromB64Url(encoded);
  if (!json) return null;
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
  const kind = raw.kind as CreationKind;
  if (!CREATION_KINDS.some((k) => k.id === kind)) return null;
  const data = sanitizeCreationData(kind, raw.data);
  if (!data) return null;
  const createdAt = Number(raw.createdAt);
  return {
    id: typeof raw.id === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(raw.id) ? raw.id : `cr-${Math.random().toString(36).slice(2, 10)}`,
    kind,
    name: cleanText(raw.name, CREATION_NAME_MAX) || "Untitled creation",
    authorId: typeof raw.authorId === "string" ? raw.authorId.slice(0, 64) : "",
    authorName: cleanText(raw.authorName, 40) || "Someone",
    official: raw.official === true,
    createdAt: Number.isFinite(createdAt) && createdAt > 0 ? createdAt : Date.now(),
    data,
  };
}

/** Score a finished quiz run. */
export function scoreQuiz(data: QuizData, answers: number[]): { correct: number; total: number } {
  let correct = 0;
  data.questions.forEach((q, i) => {
    if (answers[i] === q.answer) correct++;
  });
  return { correct, total: data.questions.length };
}

/* ── local storage ──────────────────────────────────────────────────── */

const STORE_KEY = "nexus.creations.mine";
const REPORT_KEY = "nexus.creations.reported";
const SUGGEST_KEY = "nexus.creations.suggestions";

export function loadCreations(): Creation[] {
  try {
    const arr = JSON.parse(localStorage.getItem(STORE_KEY) ?? "[]") as Creation[];
    if (!Array.isArray(arr)) return [];
    return arr
      .map((c) => {
        const enc = encodeCreation(c);
        return enc ? decodeCreation(enc) : null;
      })
      .filter((c): c is Creation => !!c);
  } catch {
    return [];
  }
}

export function saveCreations(list: Creation[]) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(list.slice(0, 200)));
  } catch {
    /* storage unavailable */
  }
}

export function loadReportedCreations(): string[] {
  try {
    const arr = JSON.parse(localStorage.getItem(REPORT_KEY) ?? "[]") as string[];
    return Array.isArray(arr) ? arr.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function reportCreation(id: string): string[] {
  const next = [...new Set([...loadReportedCreations(), id])];
  try {
    localStorage.setItem(REPORT_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}

export type UpdateSuggestion = { id: string; kind: "feature" | "bug"; title: string; body: string; at: number; sent: boolean };

export function loadSuggestions(): UpdateSuggestion[] {
  try {
    const arr = JSON.parse(localStorage.getItem(SUGGEST_KEY) ?? "[]") as UpdateSuggestion[];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function saveSuggestion(s: Omit<UpdateSuggestion, "id" | "at">): UpdateSuggestion {
  const full: UpdateSuggestion = { ...s, title: cleanText(s.title, 120), body: cleanText(s.body, 1000), id: `sg-${Math.random().toString(36).slice(2, 10)}`, at: Date.now() };
  try {
    localStorage.setItem(SUGGEST_KEY, JSON.stringify([full, ...loadSuggestions()].slice(0, 100)));
  } catch {
    /* ignore */
  }
  return full;
}

export function markSuggestionSent(id: string) {
  try {
    localStorage.setItem(SUGGEST_KEY, JSON.stringify(loadSuggestions().map((s) => (s.id === id ? { ...s, sent: true } : s))));
  } catch {
    /* ignore */
  }
}
