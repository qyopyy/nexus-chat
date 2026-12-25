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

export type LyricWord = {
  /** Start time in seconds; null = not word-synced yet. */
  t: number | null;
  w: string;
};

export type LyricLine = {
  /** Start time in seconds; null = not synced yet (plain lyric line). */
  t: number | null;
  text: string;
  /** Word-by-word karaoke timings (enhanced LRC), when word-synced. */
  words?: LyricWord[];
  /** Translation / alternate line shown under the lyric. */
  alt?: string;
};

export type GeniusStyleId = "luci4" | "neon" | "typewriter" | "vhs" | "minimal" | "christmas" | "sigilx" | "angel" | "rage" | "spin" | "wave" | "flicker" | "pop" | "gradient";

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
  {
    id: "sigilx",
    name: "Sigil Glitch X",
    blurb: "Luci4 turned up: harder glitch tears, deeper red, jagged inverted flashes.",
    stageClass: "genius-stage-sigilx",
    activeClass: "genius-line-sigilx",
  },
  {
    id: "angel",
    name: "Angel / Aetherial",
    blurb: "Soft white glow on a pale stage; the active line floats gently upward.",
    stageClass: "genius-stage-angel",
    activeClass: "genius-line-angel",
  },
  {
    id: "rage",
    name: "Rage / Distorted",
    blurb: "Heavy distorted weight that swells with the energy of the track.",
    stageClass: "genius-stage-rage",
    activeClass: "genius-line-rage",
  },
  {
    id: "spin",
    name: "Spin",
    blurb: "Each line spins in as it lands, a slow halo ring turns behind the active line, and the rest of the block sways gently. Reduced motion turns it into a plain fade.",
    stageClass: "genius-stage-spin",
    activeClass: "genius-line-spin",
  },
  {
    id: "wave",
    name: "Wave",
    blurb: "The line being sung rides a gentle wave — its words crest and settle one after another while it plays. Reduced motion calms it to a still highlight.",
    stageClass: "genius-stage-wave",
    activeClass: "genius-line-wave",
  },
  {
    id: "flicker",
    name: "Neon Flicker",
    blurb: "A buzzing neon sign: the active line flickers alive, steadies into a hot pink-and-cyan glow, and hums. Reduced motion keeps the glow, drops the flicker.",
    stageClass: "genius-stage-flicker",
    activeClass: "genius-line-flicker",
  },
  {
    id: "pop",
    name: "Pop",
    blurb: "Big and bouncy: each word of the line being sung pops in with a spring as the karaoke sweep reaches it. Reduced motion fades the words in instead.",
    stageClass: "genius-stage-pop",
    activeClass: "genius-line-pop",
  },
  {
    id: "gradient",
    name: "Gradient Flow",
    blurb: "The active line wears a slow-flowing sunset gradient that keeps moving while the line plays. Reduced motion freezes the gradient mid-flow.",
    stageClass: "genius-stage-gradient",
    activeClass: "genius-line-gradient",
  },
];

export function geniusStyle(id: string | null | undefined): GeniusStyle {
  return GENIUS_STYLES.find((s) => s.id === id) ?? GENIUS_STYLES.find((s) => s.id === "minimal") ?? GENIUS_STYLES[0];
}

/* ── Song VFX (1.90.0; dark/occult scenes 1.91.0; flashing scenes 1.96.0) ── */

/**
 * Audio-reactive VFX scenes for the Genius player. The effects are drawn
 * live on a canvas under the lyrics and are driven by real analysis of
 * the playing song (frequency-band energy + beat detection — see
 * geniusVfx.ts); "auto" lets that analysis direct the show, rotating
 * scenes with the song's sections. No pre-rendered animation and no
 * machine-learning model is involved — the UI says "reacts to your
 * song's beat & energy", never "AI".
 */
export type GeniusVfxSceneId =
  | "inferno"
  | "pentagram"
  | "hellgate"
  | "bloodmoon"
  | "ritual"
  | "ghost"
  | "apparition"
  | "poltergeist"
  | "jacklantern"
  | "ember"
  | "neon"
  | "aurora"
  | "starfall"
  | "glitch"
  | "neonrain"
  | "glyphrain"
  | "fireflies"
  | "lightning"
  | "ocean"
  | "petals";

/** What the owner picks: a fixed scene, "auto" (analysis directs), or "off". */
export type GeniusVfxId = "off" | "auto" | GeniusVfxSceneId;

export type GeniusVfxScene = { id: GeniusVfxSceneId; name: string; blurb: string };

export const GENIUS_VFX_SCENES: GeniusVfxScene[] = [
  { id: "inferno", name: "Inferno", blurb: "Molten wisps, lava waves and rising embers in red and orange — glitch bursts land on the heavy beats." },
  { id: "pentagram", name: "Pentagram", blurb: "A great red pentagram turning slowly inside a double rune ring, swelling on every beat while embers drift up around it — and on the heavy hits it FLASHES white-hot. It turns faster as the song heats up." },
  { id: "hellgate", name: "Hellgate", blurb: "A spiral of fire winding into a burning portal — concentric fire rings and sparks pulled into the centre, flaring on the hits." },
  { id: "bloodmoon", name: "Blood Moon", blurb: "A huge red moon pulsing over a dark horizon, its corona swelling on the beats; embers drift and shadow-bats cross on the heavy hits." },
  { id: "ritual", name: "Ritual Circle", blurb: "Two rune rings — outer violet, inner gold — turning against each other around a soft sigil glow. The calm dark one; it pulses on the beats." },
  { id: "ghost", name: "Flashing Ghost", blurb: "A ghost that isn't there — until a beat lands and it FLASHES into view, glowing, then melts away again. Little wisps flicker in and out on the high hits." },
  { id: "apparition", name: "Apparition", blurb: "Pale faces hang in the dark, barely there. The stronger the hit, the more of them flash into view before dissolving back into the black." },
  { id: "poltergeist", name: "Poltergeist", blurb: "A dark room where nothing sits still: books, frames, plates and a candle jerk, hover and flash on every beat — and fly on the drops." },
  { id: "jacklantern", name: "Jack-o'-Lantern", blurb: "A carved pumpkin grinning in the dark, its face guttering like a candle with the music — and blazing alight on the heavy beats." },
  { id: "ember", name: "Ember Drift", blurb: "The calm fire: slow sparks and warm bokeh drifting up, swelling gently with the song." },
  { id: "neon", name: "Neon Pulse", blurb: "Shockwave rings fire on every beat over a violet-and-cyan EQ halo." },
  { id: "aurora", name: "Aurora", blurb: "Flowing northern-light ribbons that breathe with the mids and highs." },
  { id: "starfall", name: "Starfall", blurb: "A deep-blue starfield; shooting stars streak on the hits." },
  { id: "glitch", name: "Glitch Storm", blurb: "RGB-split slices, static and scanlines driven by the treble and the drops." },
  { id: "neonrain", name: "Neon Rain", blurb: "Streaks of violet and cyan rain fall through the dark, splashing brighter on the beats and slanting with the energy." },
  { id: "glyphrain", name: "Glyph Rain", blurb: "Columns of original falling glyphs — drawn for Nexus, no borrowed alphabet — brightening as the treble climbs and surging on the drops." },
  { id: "fireflies", name: "Fireflies", blurb: "Slow green-gold fireflies wander and blink over a deep night green. The calmest scene; beats make them glow a little bolder." },
  { id: "lightning", name: "Lightning Storm", blurb: "A storm sky over a black horizon: clouds breathe with the bass and forked lightning cracks on the heavy hits." },
  { id: "ocean", name: "Ocean", blurb: "Layered deep-blue waves rolling under the lyrics, swelling with the bass; foam sparkles brighten on the beats." },
  { id: "petals", name: "Petal Drift", blurb: "Soft pink petals turning and drifting down through a dark plum dusk. The gentle one — the fall quickens a touch as the energy rises." },
];

/** The full picker list for the editor: Off, Auto, then the scenes. */
export const GENIUS_VFX_OPTIONS: { id: GeniusVfxId; name: string; blurb: string }[] = [
  { id: "off", name: "Off", blurb: "No effects — just the lyric style." },
  { id: "auto", name: "Auto", blurb: "Suggested: the song directs the show — calm scenes in quiet parts, heavy scenes when the energy peaks." },
  ...GENIUS_VFX_SCENES,
];

export function isGeniusVfxId(v: unknown): v is GeniusVfxId {
  return v === "off" || v === "auto" || GENIUS_VFX_SCENES.some((s) => s.id === v);
}

export function geniusVfxScene(id: string | null | undefined): GeniusVfxScene | null {
  return GENIUS_VFX_SCENES.find((s) => s.id === id) ?? null;
}

/** Display name for a VFX choice ("Off" / "Auto" / the scene's name). */
export function geniusVfxName(id: GeniusVfxId): string {
  if (id === "off") return "Off";
  if (id === "auto") return "Auto";
  return geniusVfxScene(id)?.name ?? "Off";
}

/* ── Highlight bar (1.92.0) ─────────────────────────────────────────── */

/**
 * The custom highlight bar the active lyric line sits on in the
 * Musixmatch-style showcase: a rounded bar behind the line being sung.
 * `color: "match"` follows the page's Genius frame accent; any other
 * value is one of the GENIUS_BAR_COLORS palette ids. This is ONE new
 * optional payload field — pages saved before 1.92.0 sanitize to the
 * default (pill, match frame) and immediately get the new look.
 */
export type GeniusBarStyleId = "pill" | "bar" | "glow" | "none";

export type GeniusHighlightBar = {
  style: GeniusBarStyleId;
  /** "match" (follow the frame accent) or a GENIUS_BAR_COLORS id. */
  color: string;
};

export const GENIUS_BAR_STYLES: { id: GeniusBarStyleId; name: string; blurb: string }[] = [
  { id: "pill", name: "Pill", blurb: "A soft rounded pill hugs the line being sung." },
  { id: "bar", name: "Bar", blurb: "A full-width bar with a bright leading edge spans the stage." },
  { id: "glow", name: "Glow", blurb: "No solid bar — the line floats in a coloured glow." },
  { id: "none", name: "None", blurb: "No bar; the lyric style's own highlight is all you get." },
];

export const GENIUS_BAR_COLORS: { id: string; name: string; css: string }[] = [
  { id: "violet", name: "Violet", css: "#8b5cf6" },
  { id: "cyan", name: "Cyan", css: "#22d3ee" },
  { id: "pink", name: "Pink", css: "#f472b6" },
  { id: "red", name: "Red", css: "#ef4444" },
  { id: "gold", name: "Gold", css: "#f4c542" },
  { id: "green", name: "Green", css: "#22c55e" },
  { id: "white", name: "White", css: "#f8fafc" },
];

/** The colour id that means "follow the Genius frame accent". */
export const GENIUS_BAR_MATCH = "match";

export const DEFAULT_GENIUS_BAR: GeniusHighlightBar = { style: "pill", color: GENIUS_BAR_MATCH };

/** Accent colour each Genius frame lends to a "match frame" highlight bar. */
export const GENIUS_FRAME_ACCENTS: Record<GeniusFrameId, string> = {
  none: "#8b5cf6",
  neon: "#00e5ff",
  gold: "#f4c542",
  blood: "#dc2626",
  ice: "#67e8f9",
  lights: "#f4c542",
  genius: "#ffff64",
};

export function isGeniusBarStyleId(v: unknown): v is GeniusBarStyleId {
  return GENIUS_BAR_STYLES.some((s) => s.id === v);
}

export function isGeniusBarColorId(v: unknown): boolean {
  return v === GENIUS_BAR_MATCH || GENIUS_BAR_COLORS.some((c) => c.id === v);
}

/** Validate an untrusted highlight-bar value; anything junk gets the default. */
export function sanitizeGeniusBar(raw: unknown): GeniusHighlightBar {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_GENIUS_BAR };
  const r = raw as Record<string, unknown>;
  return {
    style: isGeniusBarStyleId(r.style) ? r.style : DEFAULT_GENIUS_BAR.style,
    color: isGeniusBarColorId(r.color) ? (r.color as string) : DEFAULT_GENIUS_BAR.color,
  };
}

/** The concrete CSS colour a highlight bar renders in, for a given frame. */
export function geniusBarColorCss(bar: GeniusHighlightBar, frame: GeniusFrameId): string {
  if (bar.color === GENIUS_BAR_MATCH) return GENIUS_FRAME_ACCENTS[frame] ?? GENIUS_FRAME_ACCENTS.none;
  return GENIUS_BAR_COLORS.find((c) => c.id === bar.color)?.css ?? GENIUS_FRAME_ACCENTS.none;
}

/** Genius page frame (border treatment around the whole Genius panel). */
export const GENIUS_FRAMES = [
  { id: "none", name: "No frame" },
  { id: "neon", name: "Neon edge" },
  { id: "gold", name: "Gold trim" },
  { id: "blood", name: "Blood drip" },
  { id: "ice", name: "Ice shards" },
  { id: "lights", name: "Christmas lights" },
  { id: "genius", name: "Genius yellow" },
] as const;
export type GeniusFrameId = (typeof GENIUS_FRAMES)[number]["id"];

export type AboutCard = { label: string; value: string };

/** One song in the profile showcase (1.76.0): cover + title + artist, playable when an audio URL is attached. */
export type ShowcaseSong = {
  id: string;
  title: string;
  artist: string;
  coverUrl: string | null;
  audioUrl: string | null;
  /** dist release this entry was picked from, when it was. */
  releaseId: string | null;
  /** A store link of the linked release (Spotify etc.), when known. */
  storeUrl: string | null;
};

/** One credit line on the Genius song page (writer / producer / feature…). */
export type GeniusCredit = { name: string; role: string };

/**
 * A snapshot of one of the owner's own Studio releases, saved onto the
 * Genius page at claim/refresh time (1.76.0). Releases themselves are
 * owner-scoped in the database, so visitors can only ever see this
 * snapshot — it is exactly what the owner chose to publish, refreshed
 * whenever they re-save from the editor.
 */
export type GeniusReleaseSnap = {
  id: string;
  title: string;
  artist: string;
  type: string;
  date: string;
  status: string;
  artworkUrl: string | null;
  storeLinks: Record<string, string>;
};

/**
 * The Genius artist claim (1.76.0). Set only from the editor, and only
 * against a release the claiming account itself owns: the editor checks
 * the release's artist name against the claimed name before stamping.
 * It attests "this Nexus account holds a release under this artist name"
 * — nothing more; it is not a platform verification.
 */
export type GeniusClaim = {
  artistName: string;
  releaseId: string;
  /** ISO date the claim was stamped. */
  claimedAt: string;
};

export type GeniusPayload = {
  v: 1;
  /** Uploaded profile-song audio URL (https) or null. */
  songUrl: string | null;
  songTitle: string;
  songArtist: string;
  style: GeniusStyleId;
  frame: GeniusFrameId;
  /** Audio-reactive VFX scene for the player (1.90.0); absent on older pages = "off". */
  vfx: GeniusVfxId;
  /** Highlight bar behind the active lyric line (1.92.0); absent on older pages = the default pill. */
  highlightBar: GeniusHighlightBar;
  lines: LyricLine[];
  /** Short line under the name (emoji + text), e.g. "🎧 mixing the next tape". */
  statusSong: string;
  /** Up to 3 badge ids pinned large on the profile. */
  featuredBadges: string[];
  /** Up to 3 label/value mini cards. */
  aboutCards: AboutCard[];
  /** Songs showcased on the profile (1.76.0), in the owner's order. */
  showcase: ShowcaseSong[];
  /** "About this song" free text on the Genius page (1.76.0). */
  aboutSong: string;
  /** Song credits shown on the Genius page (1.76.0). */
  credits: GeniusCredit[];
  /** Artist claim backed by an owned release, or null (1.76.0). */
  claim: GeniusClaim | null;
  /** Snapshots of the claimed artist's own releases (1.76.0). */
  releases: GeniusReleaseSnap[];
  /** Next-release countdown shown on the profile (1.98.0); null = hidden. */
  releaseCountdown: GeniusReleaseCountdown | null;
};

export type GeniusReleaseCountdown = {
  /** Release title, e.g. "Midnight Tape". */
  title: string;
  /** Release date as an ISO date/datetime string. */
  date: string;
};

/** Sanitize a stored release countdown: a short title + a parseable ISO date, else null. */
export function sanitizeReleaseCountdown(raw: unknown): GeniusReleaseCountdown | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const title = typeof r.title === "string" ? r.title.trim().slice(0, 80) : "";
  const date = typeof r.date === "string" ? r.date.trim().slice(0, 40) : "";
  if (!title || !date || !/^\d{4}-\d{2}-\d{2}/.test(date) || Number.isNaN(Date.parse(date))) return null;
  return { title, date };
}

export type ReleaseCountdownState =
  | { kind: "upcoming"; days: number; hours: number; minutes: number; label: string }
  | { kind: "outnow"; label: string }
  | null;

/**
 * Where a release countdown stands at `now`: upcoming with a
 * "12d 04h" style label, "Out now" for the first 24h after the date,
 * and null once it's old news (the card hides itself).
 */
export function releaseCountdownState(rc: GeniusReleaseCountdown | null, now: number = Date.now()): ReleaseCountdownState {
  if (!rc) return null;
  const at = Date.parse(rc.date);
  if (Number.isNaN(at)) return null;
  const diff = at - now;
  if (diff > 0) {
    const days = Math.floor(diff / 86_400_000);
    const hours = Math.floor((diff % 86_400_000) / 3_600_000);
    const minutes = Math.floor((diff % 3_600_000) / 60_000);
    const label = days > 0 ? `${days}d ${String(hours).padStart(2, "0")}h` : hours > 0 ? `${hours}h ${String(minutes).padStart(2, "0")}m` : `${minutes}m`;
    return { kind: "upcoming", days, hours, minutes, label };
  }
  if (now - at < 86_400_000) return { kind: "outnow", label: "Out now" };
  return null;
}

export const EMPTY_GENIUS: GeniusPayload = {
  v: 1,
  songUrl: null,
  songTitle: "",
  songArtist: "",
  style: "neon",
  frame: "none",
  vfx: "off",
  highlightBar: { ...DEFAULT_GENIUS_BAR },
  lines: [],
  statusSong: "",
  featuredBadges: [],
  aboutCards: [],
  showcase: [],
  aboutSong: "",
  credits: [],
  claim: null,
  releases: [],
  releaseCountdown: null,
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
  wordsPerLine: 40,
  wordChars: 40,
  altChars: 200,
  showcase: 6,
  showcaseTitleChars: 120,
  aboutSongChars: 600,
  credits: 8,
  creditNameChars: 80,
  creditRoleChars: 60,
  releases: 12,
  releaseTitleChars: 160,
  storeLinks: 8,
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
const LRC_WORD_TAG = /<(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?>/g;

function tagSeconds(m: RegExpMatchArray): number {
  const mins = Number(m[1]);
  const secs = Number(m[2]);
  const frac = m[3] ? Number(m[3].padEnd(3, "0")) / 1000 : 0;
  return Math.round((mins * 60 + secs + frac) * 100) / 100;
}

/** Split a line's text into untimed word chips (for word-sync mode). */
export function splitLineWords(text: string): LyricWord[] {
  return (text ?? "")
    .split(/\s+/)
    .map((w) => w.trim())
    .filter(Boolean)
    .slice(0, GENIUS_LIMITS.wordsPerLine)
    .map((w) => ({ t: null, w: w.slice(0, GENIUS_LIMITS.wordChars) }));
}

/** Parse the <mm:ss.xx> word tags of one enhanced-LRC line body. */
function parseLineWords(body: string): { text: string; words?: LyricWord[] } {
  const tags = [...body.matchAll(LRC_WORD_TAG)];
  if (!tags.length) return { text: body.trim() };
  const words: LyricWord[] = [];
  const prefix = body.slice(0, tags[0].index).trim();
  if (prefix) words.push(...splitLineWords(prefix));
  tags.forEach((m, i) => {
    const start = (m.index ?? 0) + m[0].length;
    const end = i + 1 < tags.length ? tags[i + 1].index : body.length;
    const seg = body.slice(start, end).trim();
    if (seg) words.push({ t: tagSeconds(m), w: seg.slice(0, GENIUS_LIMITS.wordChars) });
  });
  const clamped = words.slice(0, GENIUS_LIMITS.wordsPerLine);
  return { text: clamped.map((w) => w.w).join(" "), words: clamped.length ? clamped : undefined };
}

/** Header metadata carried by an LRC file ([ti:], [ar:], [al:], [length:]). */
export type LrcMeta = {
  title?: string;
  artist?: string;
  album?: string;
  /** Song length in seconds, from the [length:mm:ss] tag. */
  lengthSec?: number;
};

export type LrcDocument = {
  meta: LrcMeta;
  lines: LyricLine[];
};

/**
 * A whole-line LRC metadata tag: `[key:value]` where the key starts with a
 * letter (ti, ar, al, by, length, offset, …). Timestamp tags start with a
 * digit, so the two never collide. A bracketed word WITHOUT a colon (e.g.
 * "[Chorus]") is not metadata and stays a lyric line.
 */
const LRC_META_LINE = /^\[([A-Za-z][A-Za-z0-9_-]*):([^\]]*)\]$/;

function cleanMetaValue(v: string): string {
  return v.replace(/[\[\]\r\n]+/g, " ").trim().slice(0, GENIUS_LIMITS.titleChars);
}

/**
 * Parse LRC text into metadata + lyric lines. Header tags ([ti:], [ar:],
 * [al:], [length:] and any other `[key:value]` line) are metadata — they
 * are NEVER returned as lyric lines. Timestamped lines keep their times
 * (pre-synced); untagged lines keep t=null.
 */
export function parseLrcDocument(text: string): LrcDocument {
  const meta: LrcMeta = {};
  const out: LyricLine[] = [];
  for (const raw of (text ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const tags = [...line.matchAll(LRC_TAG)];
    if (!tags.length) {
      const mm = line.match(LRC_META_LINE);
      if (mm) {
        const key = mm[1].toLowerCase();
        const value = cleanMetaValue(mm[2]);
        if (key === "ti" && value) meta.title = value;
        else if (key === "ar" && value) meta.artist = value;
        else if (key === "al" && value) meta.album = value;
        else if (key === "length") {
          const secs = parseManualTime(mm[2].trim());
          if (secs != null) meta.lengthSec = secs;
        }
        continue; // every other [key:value] tag (by:, offset:, re:, …) is metadata too
      }
    }
    const body = line.replace(LRC_TAG, "");
    const { text: lyric, words } = parseLineWords(body);
    if (!tags.length) {
      if (lyric) out.push({ t: null, text: lyric.slice(0, GENIUS_LIMITS.lineChars), ...(words ? { words } : {}) });
      continue;
    }
    for (const m of tags) {
      out.push({
        t: tagSeconds(m),
        text: lyric.slice(0, GENIUS_LIMITS.lineChars),
        ...(words ? { words: words.map((w) => ({ ...w })) } : {}),
      });
    }
  }
  return { meta, lines: sortLyricLines(out).slice(0, GENIUS_LIMITS.lines) };
}

/** Parse LRC text (one or more [mm:ss.xx] tags per line, optional <mm:ss.xx> word tags) into lyric lines. Untagged lines keep t=null. Header tags are skipped, never returned as lines. */
export function parseLrc(text: string): LyricLine[] {
  return parseLrcDocument(text).lines;
}

/** Format seconds as an LRC [mm:ss.xx] tag. Rounds to centiseconds (0.68 * 100 is 67.99… in floats, so flooring lost a centisecond and broke LRC round-trips). */
export function formatLrcTime(t: number): string {
  const totalCs = Math.round(Math.max(0, t) * 100);
  const mm = Math.floor(totalCs / 6000);
  const ss = Math.floor((totalCs % 6000) / 100);
  const cs = totalCs % 100;
  return `[${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}.${String(cs).padStart(2, "0")}]`;
}

/** Format seconds as an enhanced-LRC <mm:ss.xx> word tag. */
export function formatWordTime(t: number): string {
  return `<${formatLrcTime(t).slice(1, -1)}>`;
}

/**
 * Serialize lines back to LRC text (unsynced lines stay plain; word timings
 * emit <…> tags when present). When `meta` carries a title/artist/length,
 * the matching [ti:]/[ar:]/[length:] headers are emitted first, so the
 * export re-imports through parseLrcDocument identically (headers + lines).
 */
export function toLrc(lines: LyricLine[], meta?: LrcMeta): string {
  const head: string[] = [];
  if (meta?.title) head.push(`[ti:${cleanMetaValue(meta.title)}]`);
  if (meta?.artist) head.push(`[ar:${cleanMetaValue(meta.artist)}]`);
  if (meta?.album) head.push(`[al:${cleanMetaValue(meta.album)}]`);
  if (meta?.lengthSec != null && Number.isFinite(meta.lengthSec)) head.push(`[length:${formatLrcTime(meta.lengthSec).slice(1, -1)}]`);
  const body = lines.map((l) => {
    const tag = l.t == null ? "" : formatLrcTime(l.t);
    if (l.words && l.words.length) {
      const words = l.words.map((w) => (w.t == null ? `${w.w} ` : `${formatWordTime(w.t)}${w.w} `)).join("").trimEnd();
      return `${tag}${words}`;
    }
    return `${tag}${l.text}`;
  });
  return [...head, ...body].join("\n");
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

/**
 * Musixmatch-style depth fade (1.92.0): opacity for a lyric line `distance`
 * lines away from the active one. The active line is full strength; the
 * neighbours fall off quickly so the eye locks onto what's being sung.
 * A null distance (nothing active — unsynced lyrics, or before the first
 * synced line) keeps every line at a calm reading opacity.
 */
export function geniusLineOpacity(distance: number | null): number {
  if (distance == null || !Number.isFinite(distance)) return 0.85;
  const d = Math.abs(Math.floor(distance));
  if (d === 0) return 1;
  if (d === 1) return 0.6;
  if (d === 2) return 0.42;
  if (d === 3) return 0.3;
  return 0.24;
}

/** Stamp line `index` with the current playback time (tap-to-sync), keeping lines sorted. */
export function stampLine(lines: LyricLine[], index: number, timeSec: number): LyricLine[] {
  const next = lines.map((l, i) => (i === index ? { ...l, t: Math.max(0, Math.round(timeSec * 100) / 100) } : l));
  return sortLyricLines(next);
}

/**
 * Set (or, with null, CLEAR) line `index`'s time from the editor's time
 * field, keeping the list sorted the way playback expects. Clearing is a
 * first-class operation — a mistyped stamp must be removable.
 */
export function setLineTime(lines: LyricLine[], index: number, t: number | null): LyricLine[] {
  const next = lines.map((l, i) => (i === index ? { ...l, t: t == null ? null : Math.max(0, Math.round(t * 100) / 100) } : l));
  return sortLyricLines(next);
}

/** How many lines carry a sync time — the "M synced" half of the counter. */
export function countSyncedLines(lines: LyricLine[]): number {
  return lines.reduce((n, l) => (l.t != null ? n + 1 : n), 0);
}

/**
 * Insert a fresh, unsynced line directly below line `index` (1.93.0).
 * The new line starts empty so the editor can focus it; it carries no
 * time, so playback order (the sorted-by-time invariant) is untouched
 * until the line is stamped, at which point stampLine re-sorts.
 * An out-of-range index appends at the end.
 */
export function insertLineAfter(lines: LyricLine[], index: number): LyricLine[] {
  const at = Math.max(0, Math.min(lines.length - 1, Math.floor(index)));
  const next = lines.map((l) => ({ ...l }));
  if (!next.length) return [{ t: null, text: "" }];
  next.splice(at + 1, 0, { t: null, text: "" });
  return next;
}

/** Split a line's text into display words for the Wave / Pop styles. */
export function splitDisplayWords(text: string): string[] {
  return (text ?? "").split(/\s+/).filter(Boolean);
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const clampTime = (n: number) => Math.max(0, round2(n));

function shiftOneLine(l: LyricLine, delta: number): LyricLine {
  return {
    ...l,
    t: l.t == null ? null : clampTime(l.t + delta),
    ...(l.words
      ? { words: l.words.map((w) => ({ ...w, t: w.t == null ? null : clampTime(w.t + delta) })) }
      : {}),
  };
}

/** Shift every synced line (and its word timings) by `delta` seconds, clamped at 0. */
export function shiftLyrics(lines: LyricLine[], delta: number): LyricLine[] {
  if (!Number.isFinite(delta) || delta === 0) return lines.map((l) => ({ ...l }));
  return lines.map((l) => shiftOneLine(l, delta));
}

/** Nudge a single line (and its words) by `delta` seconds, clamped at 0. */
export function nudgeLine(lines: LyricLine[], index: number, delta: number): LyricLine[] {
  return lines.map((l, i) => (i === index ? shiftOneLine(l, delta) : l));
}

/**
 * "Resync from here": set line `index` to `timeSec` and shift every
 * FOLLOWING synced line (and its words) by the same delta, so the rest of
 * the song keeps its relative spacing. An unsynced line just gets stamped.
 */
export function resyncFrom(lines: LyricLine[], index: number, timeSec: number): LyricLine[] {
  const target = lines[index];
  if (!target) return lines.map((l) => ({ ...l }));
  const t = clampTime(timeSec);
  const delta = target.t == null ? 0 : round2(t - target.t);
  return lines.map((l, i) => {
    if (i === index)
      return {
        ...l,
        t,
        ...(l.words && delta !== 0
          ? { words: l.words.map((w) => ({ ...w, t: w.t == null ? null : clampTime(w.t + delta) })) }
          : {}),
      };
    if (i > index && delta !== 0) return shiftOneLine(l, delta);
    return l;
  });
}

/**
 * Stamp word `wordIdx` of line `lineIdx` at `timeSec`. The time is clamped
 * between the neighbouring stamped words so word timings stay sorted and
 * the lyric order is never scrambled. Splits the line into words first
 * when it has none yet.
 */
export function stampWord(lines: LyricLine[], lineIdx: number, wordIdx: number, timeSec: number): LyricLine[] {
  return lines.map((l, i) => {
    if (i !== lineIdx) return l;
    const words = (l.words && l.words.length ? l.words : splitLineWords(l.text)).map((w) => ({ ...w }));
    if (wordIdx < 0 || wordIdx >= words.length) return l;
    let t = clampTime(timeSec);
    for (let j = wordIdx - 1; j >= 0; j--) if (words[j].t != null) { t = Math.max(t, words[j].t as number); break; }
    for (let j = wordIdx + 1; j < words.length; j++) if (words[j].t != null) { t = Math.min(t, words[j].t as number); break; }
    words[wordIdx] = { ...words[wordIdx], t };
    return { ...l, words };
  });
}

/** Index of the word being sung in `line` at `timeSec` (last stamped word whose start is <= time); -1 when none. */
export function activeWordIndex(line: LyricLine, timeSec: number): number {
  if (!line.words) return -1;
  let idx = -1;
  for (let i = 0; i < line.words.length; i++) {
    const t = line.words[i].t;
    if (t != null && t <= timeSec) idx = i;
  }
  return idx;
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
  const vfx = isGeniusVfxId(r.vfx) ? r.vfx : "off";
  const rawLines = Array.isArray(r.lines) ? r.lines : [];
  const lines: LyricLine[] = [];
  for (const item of rawLines.slice(0, GENIUS_LIMITS.lines)) {
    if (!item || typeof item !== "object") continue;
    const l = item as Record<string, unknown>;
    const text = cleanStr(l.text, GENIUS_LIMITS.lineChars);
    if (!text) continue;
    const t = typeof l.t === "number" && Number.isFinite(l.t) && l.t >= 0 ? Math.round(l.t * 100) / 100 : null;
    const line: LyricLine = { t, text };
    if (Array.isArray(l.words)) {
      const words: LyricWord[] = [];
      let lastT = 0;
      for (const item of l.words.slice(0, GENIUS_LIMITS.wordsPerLine)) {
        if (!item || typeof item !== "object") continue;
        const wi = item as Record<string, unknown>;
        const w = cleanStr(wi.w, GENIUS_LIMITS.wordChars);
        if (!w) continue;
        let wt = typeof wi.t === "number" && Number.isFinite(wi.t) && wi.t >= 0 ? Math.round(wi.t * 100) / 100 : null;
        if (wt != null) {
          wt = Math.max(wt, lastT); // keep word timings sorted without reordering the lyric
          lastT = wt;
        }
        words.push({ t: wt, w });
      }
      if (words.length) line.words = words;
    }
    const alt = cleanStr(l.alt, GENIUS_LIMITS.altChars);
    if (alt) line.alt = alt;
    lines.push(line);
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
  const showcase: ShowcaseSong[] = [];
  for (const item of Array.isArray(r.showcase) ? r.showcase : []) {
    if (showcase.length >= GENIUS_LIMITS.showcase) break;
    if (!item || typeof item !== "object") continue;
    const s = item as Record<string, unknown>;
    const title = cleanStr(s.title, GENIUS_LIMITS.showcaseTitleChars);
    if (!title) continue;
    showcase.push({
      id: cleanStr(s.id, 80) || `show-${showcase.length}`,
      title,
      artist: cleanStr(s.artist, GENIUS_LIMITS.showcaseTitleChars),
      coverUrl: cleanUrl(s.coverUrl),
      audioUrl: cleanUrl(s.audioUrl),
      releaseId: cleanStr(s.releaseId, 80) || null,
      storeUrl: cleanUrl(s.storeUrl),
    });
  }
  const credits: GeniusCredit[] = [];
  for (const item of Array.isArray(r.credits) ? r.credits : []) {
    if (credits.length >= GENIUS_LIMITS.credits) break;
    if (!item || typeof item !== "object") continue;
    const c = item as Record<string, unknown>;
    const name = cleanStr(c.name, GENIUS_LIMITS.creditNameChars);
    const role = cleanStr(c.role, GENIUS_LIMITS.creditRoleChars);
    if (name && role) credits.push({ name, role });
  }
  const releases: GeniusReleaseSnap[] = [];
  for (const item of Array.isArray(r.releases) ? r.releases : []) {
    if (releases.length >= GENIUS_LIMITS.releases) break;
    if (!item || typeof item !== "object") continue;
    const s = item as Record<string, unknown>;
    const title = cleanStr(s.title, GENIUS_LIMITS.releaseTitleChars);
    if (!title) continue;
    const storeLinks: Record<string, string> = {};
    if (s.storeLinks && typeof s.storeLinks === "object") {
      for (const [k, v] of Object.entries(s.storeLinks as Record<string, unknown>)) {
        if (Object.keys(storeLinks).length >= GENIUS_LIMITS.storeLinks) break;
        const url = cleanUrl(v);
        if (url) storeLinks[cleanStr(k, 40)] = url;
      }
    }
    releases.push({
      id: cleanStr(s.id, 80),
      title,
      artist: cleanStr(s.artist, GENIUS_LIMITS.releaseTitleChars),
      type: cleanStr(s.type, 24),
      date: cleanStr(s.date, 24),
      status: cleanStr(s.status, 24),
      artworkUrl: cleanUrl(s.artworkUrl),
      storeLinks,
    });
  }
  let claim: GeniusClaim | null = null;
  if (r.claim && typeof r.claim === "object") {
    const c = r.claim as Record<string, unknown>;
    const artistName = cleanStr(c.artistName, GENIUS_LIMITS.titleChars);
    const releaseId = cleanStr(c.releaseId, 80);
    const claimedAt = cleanStr(c.claimedAt, 40);
    if (artistName && releaseId) claim = { artistName, releaseId, claimedAt };
  }
  return {
    v: 1,
    songUrl: cleanUrl(r.songUrl),
    songTitle: cleanStr(r.songTitle, GENIUS_LIMITS.titleChars),
    songArtist: cleanStr(r.songArtist, GENIUS_LIMITS.titleChars),
    style,
    frame,
    vfx,
    highlightBar: sanitizeGeniusBar(r.highlightBar),
    lines: sortLyricLines(lines),
    statusSong: cleanStr(r.statusSong, GENIUS_LIMITS.statusSongChars),
    featuredBadges,
    aboutCards,
    showcase,
    aboutSong: cleanStr(r.aboutSong, GENIUS_LIMITS.aboutSongChars),
    credits,
    claim,
    releases,
    releaseCountdown: sanitizeReleaseCountdown(r.releaseCountdown),
  };
}

/* ── single-line share tokens ───────────────────────────────────────── */

export type GeniusLineShare = {
  text: string;
  alt?: string;
  songTitle: string;
  songArtist: string;
  style: GeniusStyleId;
};

/** Matches a `[[genius:<base64url>]]` share token inside message text. */
export const GENIUS_TOKEN_RE = /\[\[genius:([A-Za-z0-9_-]+)\]\]/;

function b64urlEncode(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlDecode(s: string): string | null {
  try {
    const b64 = s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=");
    const bin = atob(b64);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

function sanitizeLineShare(raw: unknown): GeniusLineShare | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const text = cleanStr(r.text, GENIUS_LIMITS.lineChars);
  if (!text) return null;
  const style = GENIUS_STYLES.some((s) => s.id === r.style) ? (r.style as GeniusStyleId) : "neon";
  const alt = cleanStr(r.alt, GENIUS_LIMITS.altChars);
  return {
    text,
    ...(alt ? { alt } : {}),
    songTitle: cleanStr(r.songTitle, GENIUS_LIMITS.titleChars),
    songArtist: cleanStr(r.songArtist, GENIUS_LIMITS.titleChars),
    style,
  };
}

/** Build a `[[genius:…]]` share token for one lyric line (sanitized). */
export function buildGeniusLineToken(share: GeniusLineShare): string {
  const clean = sanitizeLineShare(share) ?? { text: "", songTitle: "", songArtist: "", style: "neon" as GeniusStyleId };
  return `[[genius:${b64urlEncode(JSON.stringify(clean))}]]`;
}

/** Parse a share token (or any text containing one) back into a sanitized share; null when invalid. */
export function parseGeniusLineToken(input: string): GeniusLineShare | null {
  if (typeof input !== "string") return null;
  const m = input.match(GENIUS_TOKEN_RE);
  const raw = m ? m[1] : input.trim();
  const json = b64urlDecode(raw);
  if (!json) return null;
  try {
    return sanitizeLineShare(JSON.parse(json));
  } catch {
    return null;
  }
}

/** Read the Genius payload out of a profile's appearance JSON (null-safe). */
export function geniusFromAppearance(appearance: Record<string, unknown> | null | undefined): GeniusPayload {
  if (!appearance || typeof appearance !== "object") return { ...EMPTY_GENIUS };
  return sanitizeGenius((appearance as Record<string, unknown>).genius);
}

/**
 * Assemble the ONE payload the Genius tab's Save persists — everything on
 * the tab in a single object: attached song, title, artist, style, frame,
 * showcase/credits/claim AND the lyrics, including lyrics the user typed
 * into the lyrics box but never pushed through "Load into sync list".
 *
 * The box is the source of truth only when its text differs from the
 * serialization of the current sync list: then it is parsed as a document
 * (LRC headers prefill an EMPTY title/artist; timestamped lines arrive
 * pre-synced) and replaces the list. An emptied box is NOT a delete —
 * clearing lyrics is done line-by-line in the sync list — so a stray
 * select-all in the box can never wipe a synced page on Save.
 */
export function buildGeniusSavePayload(draft: GeniusPayload, lyricsText: string): GeniusPayload {
  const base = sanitizeGenius(draft);
  const text = (lyricsText ?? "").trim();
  if (!text) return base;
  const current = toLrc(base.lines, { title: base.songTitle, artist: base.songArtist }).trim();
  if (text === current) return base;
  const doc = parseLrcDocument(text);
  return sanitizeGenius({
    ...base,
    songTitle: base.songTitle || doc.meta.title || "",
    songArtist: base.songArtist || doc.meta.artist || "",
    lines: doc.lines,
  });
}

/** True when the payload would overflow the appearance JSON budget. */
export function geniusPayloadTooBig(p: GeniusPayload): boolean {
  return JSON.stringify(p).length > GENIUS_LIMITS.payloadChars;
}

/** Does this profile have anything worth showing on a Genius page? */
export function hasGeniusContent(p: GeniusPayload): boolean {
  return !!(p.songUrl || p.lines.length || p.statusSong || p.aboutCards.length || p.showcase.length || p.releases.length || p.claim);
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
