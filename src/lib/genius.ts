/**
 * Genius profile page (1.48.0) — pure logic: synced lyrics (LRC), lyric
 * animation styles, and the profile-extras payload.
 *
 * Storage: the whole payload rides the profile row's existing
 * `appearance` JSON under the reserved `genius` key (the same JSON
 * pattern as name_style / vavatar). Every appearance transform in the
 * codebase spreads unknown keys, so the payload survives theme sync in
 * both directions; `appearanceForServer` still applies. No migration, no
 * new column. The song audio itself is an uploaded file (public profile
 * media bucket, like banners/avatars) and only its URL lives here.
 */

export type LyricLine = {
  /** Start time in seconds; null = not synced yet (plain lyric line). */
  t: number | null;
  text: string;
};

export type GeniusStyleId = "luci4" | "neon" | "typewriter" | "vhs" | "minimal" | "christmas";

export type GeniusStyle = {
  id: GeniusStyleId;
  name: string;
  blurb: string;
  /** Class applied to the lyrics stage while this style is active. */
  stageClass: string;
  /** Class for the currently-sung line. */
  activeClass: string;
};

export const GENIUS_STYLES: GeniusStyle[] = [
  {
    id: "luci4",
    name: "Luci4",
    blurb: "Sigilkore dark: jagged gothic type, red-on-black glitch flicker, inverted flash on every line change.",
    stageClass: "genius-stage-luci4",
    activeClass: "genius-line-luci4",
  },
  {
    id: "neon",
    name: "Neon Karaoke",
    blurb: "Classic karaoke glow — the active line sweeps with a bright neon highlight.",
    stageClass: "genius-stage-neon",
    activeClass: "genius-line-neon",
  },
  {
    id: "typewriter",
    name: "Typewriter Terminal",
    blurb: "Mono green-on-black terminal; the active line types in character by character feel.",
    stageClass: "genius-stage-typewriter",
    activeClass: "genius-line-typewriter",
  },
  {
    id: "vhs",
    name: "VHS Wave",
    blurb: "Retro tape: chromatic edges, soft tracking wobble and a sunset gradient wash.",
    stageClass: "genius-stage-vhs",
    activeClass: "genius-line-vhs",
  },
  {
    id: "minimal",
    name: "Clean Minimal",
    blurb: "Just the words — a calm highlight, no effects. Also what reduced motion falls back to.",
    stageClass: "genius-stage-minimal",
    activeClass: "genius-line-minimal",
  },
  {
    id: "christmas",
    name: "Christmas Lights",
    blurb: "Festive bulbs: the active line glows warm and cycles holiday colours.",
    stageClass: "genius-stage-christmas",
    activeClass: "genius-line-christmas",
  },
];

export function geniusStyle(id: string | null | undefined): GeniusStyle {
  return GENIUS_STYLES.find((s) => s.id === id) ?? GENIUS_STYLES[4];
}

/** Genius page frame (border treatment around the whole Genius panel). */
export const GENIUS_FRAMES = [
  { id: "none", name: "No frame" },
  { id: "neon", name: "Neon edge" },
  { id: "gold", name: "Gold trim" },
  { id: "blood", name: "Blood drip" },
  { id: "ice", name: "Ice shards" },
  { id: "lights", name: "Christmas lights" },
] as const;
export type GeniusFrameId = (typeof GENIUS_FRAMES)[number]["id"];

export type AboutCard = { label: string; value: string };

export type GeniusPayload = {
  v: 1;
  /** Uploaded profile-song audio URL (https) or null. */
  songUrl: string | null;
  songTitle: string;
  songArtist: string;
  style: GeniusStyleId;
  frame: GeniusFrameId;
  lines: LyricLine[];
  /** Short line under the name (emoji + text), e.g. "🎧 mixing the next tape". */
  statusSong: string;
  /** Up to 3 badge ids pinned large on the profile. */
  featuredBadges: string[];
  /** Up to 3 label/value mini cards. */
  aboutCards: AboutCard[];
};

export const EMPTY_GENIUS: GeniusPayload = {
  v: 1,
  songUrl: null,
  songTitle: "",
  songArtist: "",
  style: "neon",
  frame: "none",
  lines: [],
  statusSong: "",
  featuredBadges: [],
  aboutCards: [],
};

export const GENIUS_LIMITS = {
  lines: 120,
  lineChars: 200,
  titleChars: 120,
  statusSongChars: 90,
  aboutCards: 3,
  aboutLabelChars: 24,
  aboutValueChars: 60,
  featuredBadges: 3,
  /** Serialized payload ceiling so the appearance JSON stays sane. */
  payloadChars: 30_000,
  /** Song upload ceiling (mp3/wav/m4a). */
  songBytes: 12 * 1024 * 1024,
};

export const GENIUS_SONG_EXTS = ["mp3", "wav", "m4a"] as const;

export function isGeniusSongFile(name: string, size: number): { ok: boolean; error?: string } {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (!(GENIUS_SONG_EXTS as readonly string[]).includes(ext)) {
    return { ok: false, error: "Use an .mp3, .wav or .m4a file for your profile song." };
  }
  if (size > GENIUS_LIMITS.songBytes) return { ok: false, error: "Profile songs can be up to 12 MB." };
  if (size <= 0) return { ok: false, error: "That file is empty." };
  return { ok: true };
}

/* ── LRC ────────────────────────────────────────────────────────────── */

const LRC_TAG = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

/** Parse LRC text (one or more [mm:ss.xx] tags per line) into lyric lines. Untagged lines keep t=null. */
export function parseLrc(text: string): LyricLine[] {
  const out: LyricLine[] = [];
  for (const raw of (text ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const tags = [...line.matchAll(LRC_TAG)];
    const lyric = line.replace(LRC_TAG, "").trim();
    if (!tags.length) {
      if (lyric) out.push({ t: null, text: lyric.slice(0, GENIUS_LIMITS.lineChars) });
      continue;
    }
    for (const m of tags) {
      const mins = Number(m[1]);
      const secs = Number(m[2]);
      const frac = m[3] ? Number(m[3].padEnd(3, "0")) / 1000 : 0;
      out.push({ t: Math.round((mins * 60 + secs + frac) * 100) / 100, text: lyric.slice(0, GENIUS_LIMITS.lineChars) });
    }
  }
  return sortLyricLines(out).slice(0, GENIUS_LIMITS.lines);
}

/** Format seconds as an LRC [mm:ss.xx] tag. */
export function formatLrcTime(t: number): string {
  const s = Math.max(0, t);
  const mm = Math.floor(s / 60);
  const ss = Math.floor(s % 60);
  const cs = Math.floor((s - Math.floor(s)) * 100);
  return `[${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}.${String(cs).padStart(2, "0")}]`;
}

/** Serialize lines back to LRC text (unsynced lines stay plain). */
export function toLrc(lines: LyricLine[]): string {
  return lines.map((l) => (l.t == null ? l.text : `${formatLrcTime(l.t)}${l.text}`)).join("\n");
}

/** Parse a hand-typed "mm:ss" (or "m:ss", "ss") editor value; null when invalid. */
export function parseManualTime(raw: string): number | null {
  const s = (raw ?? "").trim();
  if (!s) return null;
  const m = s.match(/^(?:(\d{1,3}):)?(\d{1,2})(?:[.:](\d{1,3}))?$/);
  if (!m) return null;
  const mins = m[1] ? Number(m[1]) : 0;
  const secs = Number(m[2]);
  if (secs > 59) return null;
  const frac = m[3] ? Number(m[3].padEnd(3, "0")) / 1000 : 0;
  return Math.round((mins * 60 + secs + frac) * 100) / 100;
}

/** Synced lines sorted by time; unsynced lines keep their place at the end. */
export function sortLyricLines(lines: LyricLine[]): LyricLine[] {
  const synced = lines.filter((l) => l.t != null).sort((a, b) => (a.t ?? 0) - (b.t ?? 0));
  const plain = lines.filter((l) => l.t == null);
  return [...synced, ...plain];
}

/**
 * Index of the line being sung at `timeSec`: the last synced line whose
 * start is <= the time. -1 before the first synced line / when none are synced.
 */
export function activeLineIndex(lines: LyricLine[], timeSec: number): number {
  let idx = -1;
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].t;
    if (t != null && t <= timeSec) idx = i;
    else if (t != null && t > timeSec) break;
  }
  return idx;
}

/** Stamp line `index` with the current playback time (tap-to-sync), keeping lines sorted. */
export function stampLine(lines: LyricLine[], index: number, timeSec: number): LyricLine[] {
  const next = lines.map((l, i) => (i === index ? { ...l, t: Math.max(0, Math.round(timeSec * 100) / 100) } : l));
  return sortLyricLines(next);
}

/** Split pasted plain lyrics into unsynced lines. */
export function plainLyricsToLines(text: string): LyricLine[] {
  return (text ?? "")
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, GENIUS_LIMITS.lines)
    .map((text) => ({ t: null, text: text.slice(0, GENIUS_LIMITS.lineChars) }));
}

/* ── payload sanitize / storage ─────────────────────────────────────── */

function cleanStr(v: unknown, max: number): string {
  return typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max) : "";
}

function cleanUrl(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (!s.startsWith("https://") || s.length > 1500) return null;
  return s;
}

/** Validate + clamp an untrusted payload (server row / import) into a safe GeniusPayload. */
export function sanitizeGenius(raw: unknown): GeniusPayload {
  if (!raw || typeof raw !== "object") return { ...EMPTY_GENIUS };
  const r = raw as Record<string, unknown>;
  const style = GENIUS_STYLES.some((s) => s.id === r.style) ? (r.style as GeniusStyleId) : "neon";
  const frame = GENIUS_FRAMES.some((f) => f.id === r.frame) ? (r.frame as GeniusFrameId) : "none";
  const rawLines = Array.isArray(r.lines) ? r.lines : [];
  const lines: LyricLine[] = [];
  for (const item of rawLines.slice(0, GENIUS_LIMITS.lines)) {
    if (!item || typeof item !== "object") continue;
    const l = item as Record<string, unknown>;
    const text = cleanStr(l.text, GENIUS_LIMITS.lineChars);
    if (!text) continue;
    const t = typeof l.t === "number" && Number.isFinite(l.t) && l.t >= 0 ? Math.round(l.t * 100) / 100 : null;
    lines.push({ t, text });
  }
  const rawCards = Array.isArray(r.aboutCards) ? r.aboutCards : [];
  const aboutCards: AboutCard[] = [];
  for (const item of rawCards) {
    if (aboutCards.length >= GENIUS_LIMITS.aboutCards) break;
    if (!item || typeof item !== "object") continue;
    const c = item as Record<string, unknown>;
    const label = cleanStr(c.label, GENIUS_LIMITS.aboutLabelChars);
    const value = cleanStr(c.value, GENIUS_LIMITS.aboutValueChars);
    if (label && value) aboutCards.push({ label, value });
  }
  const featuredBadges = (Array.isArray(r.featuredBadges) ? r.featuredBadges : [])
    .filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 80)
    .slice(0, GENIUS_LIMITS.featuredBadges);
  return {
    v: 1,
    songUrl: cleanUrl(r.songUrl),
    songTitle: cleanStr(r.songTitle, GENIUS_LIMITS.titleChars),
    songArtist: cleanStr(r.songArtist, GENIUS_LIMITS.titleChars),
    style,
    frame,
    lines: sortLyricLines(lines),
    statusSong: cleanStr(r.statusSong, GENIUS_LIMITS.statusSongChars),
    featuredBadges,
    aboutCards,
  };
}

/** Read the Genius payload out of a profile's appearance JSON (null-safe). */
export function geniusFromAppearance(appearance: Record<string, unknown> | null | undefined): GeniusPayload {
  if (!appearance || typeof appearance !== "object") return { ...EMPTY_GENIUS };
  return sanitizeGenius((appearance as Record<string, unknown>).genius);
}

/** True when the payload would overflow the appearance JSON budget. */
export function geniusPayloadTooBig(p: GeniusPayload): boolean {
  return JSON.stringify(p).length > GENIUS_LIMITS.payloadChars;
}

/** Does this profile have anything worth showing on a Genius page? */
export function hasGeniusContent(p: GeniusPayload): boolean {
  return !!(p.songUrl || p.lines.length || p.statusSong || p.aboutCards.length);
}

/* ── playback-driven animation ──────────────────────────────────────── */

/**
 * Effective lyric animation: reduced motion OR Data Saver collapses every
 * style to the static Minimal highlight (no pulses, no flicker).
 */
export function effectiveGeniusStyle(styleId: GeniusStyleId, opts: { reduceMotion?: boolean; dataSaver?: boolean }): GeniusStyle {
  if (opts.reduceMotion || opts.dataSaver) return geniusStyle("minimal");
  return geniusStyle(styleId);
}

/**
 * A 0..1 "energy" pulse for the stage meter: line changes spike it, then
 * it decays. With a live analyser level (0..1) the level wins; without one
 * (autoplay policies / no WebAudio) the timed pulse is the fallback.
 */
export function geniusPulse(opts: { sinceLineChangeMs: number; analyserLevel?: number | null }): number {
  if (typeof opts.analyserLevel === "number" && Number.isFinite(opts.analyserLevel)) {
    return Math.min(1, Math.max(0, opts.analyserLevel));
  }
  const d = Math.max(0, opts.sinceLineChangeMs);
  return Math.max(0, 1 - d / 900);
}
