/**
 * Sound update: Christmas sound on by default, a "welcome, boss" TTS
 * greeting with selectable voice types, UI sound packs for everywhere,
 * and profile-background (GIF / MP4 ≤ 15s) validation.
 *
 * Pure helpers only — playback lives in sounds.ts / welcomeVoice.ts,
 * persistence in the appearance store (server-synced via
 * profiles.appearance) with localStorage fallback.
 */

// ------------------------------------------------------------------ defaults

/**
 * Effective Christmas sound: ON by default for everyone who never
 * explicitly toggled it. An explicit Settings choice (true/false)
 * always wins. `choice === null/undefined` means "never chose".
 */
export function effectiveChristmasSound(choice: boolean | null | undefined): boolean {
  return choice !== false;
}

/** Effective welcome voice: ON by default, explicit off wins. */
export function effectiveWelcomeFx(choice: boolean | null | undefined): boolean {
  return choice !== false;
}

export function effectiveWelcomeVoice(choice: boolean | null | undefined): boolean {
  return choice !== false;
}

/** Welcome volume slider default: the boss greeting + jingle play at half volume. */
export const DEFAULT_WELCOME_VOLUME = 0.5;

function clamp01(v: number | null | undefined, fallback: number): number {
  return typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fallback;
}

/**
 * Final welcome gain: master sound volume × the welcome slider.
 * The slider defaults to 0.5, so a fresh install greets at half the
 * old level (previously the TTS floor forced at least 0.35 and the FX
 * played at full master volume). 0 on either side is silent.
 */
export function effectiveWelcomeVolume(uiVolume: number | null | undefined, welcomeVolume: number | null | undefined): number {
  return clamp01(uiVolume, 1) * clamp01(welcomeVolume, DEFAULT_WELCOME_VOLUME);
}

// ------------------------------------------------------------------ voices

export type VoiceTypeId = "female" | "male" | "deep" | "robot" | "chipmunk" | "narrator";

export type VoicePreset = {
  id: VoiceTypeId;
  name: string;
  hint: string;
  pitch: number; // speechSynthesis pitch 0..2
  rate: number; // speechSynthesis rate 0.1..10 (we stay near 1)
  /** lowercase substrings matched against voice names, best first */
  prefer: string[];
  /** substrings that disqualify a voice for this type */
  avoid: string[];
};

const FEMALE_HINTS = [
  "female", "zira", "samantha", "victoria", "karen", "moira", "fiona", "serena",
  "allison", "ava", "susan", "catherine", "joana", "luciana", "paulina",
  "google uk english female", "microsoft aria", "microsoft jenny", "microsoft michelle",
];
const MALE_HINTS = [
  "male", "david", "daniel", "alex", "fred", "thomas", "george", "arthur",
  "brian", "christopher", "eric", "guy", "ryan", "google uk english male",
  "microsoft christopher", "microsoft eric", "microsoft guy",
];

export const VOICE_TYPES: VoicePreset[] = [
  { id: "female", name: "Female", hint: "Default — warm female voice", pitch: 1.05, rate: 0.98, prefer: FEMALE_HINTS, avoid: MALE_HINTS },
  { id: "male", name: "Male", hint: "Classic male voice", pitch: 0.9, rate: 0.98, prefer: MALE_HINTS, avoid: FEMALE_HINTS },
  { id: "deep", name: "Deep boss", hint: "Low, slow, in charge", pitch: 0.45, rate: 0.86, prefer: MALE_HINTS, avoid: FEMALE_HINTS },
  { id: "robot", name: "Robot AI", hint: "Flat machine assistant", pitch: 0.7, rate: 0.92, prefer: ["zira", "microsoft", "google"], avoid: [] },
  { id: "chipmunk", name: "Chipmunk", hint: "High and playful", pitch: 1.9, rate: 1.12, prefer: FEMALE_HINTS, avoid: MALE_HINTS },
  { id: "narrator", name: "Narrator", hint: "Calm documentary read", pitch: 0.82, rate: 0.9, prefer: ["daniel", "george", "arthur", "serena", "google uk english"], avoid: [] },
];

export const DEFAULT_VOICE_TYPE: VoiceTypeId = "female";

export function voicePreset(id: string | null | undefined): VoicePreset {
  return VOICE_TYPES.find((v) => v.id === id) ?? VOICE_TYPES[0];
}

export type VoiceLike = { name: string; lang?: string; default?: boolean; localService?: boolean };

/**
 * Pick the best device voice for a preset. Devices expose wildly
 * different voice lists, so: prefer an English voice whose name matches
 * the preset hints, then any English voice that isn't disqualified,
 * then the device default, then the first voice. Pitch/rate from the
 * preset do the rest of the character work on every device.
 */
export function pickVoice<T extends VoiceLike>(voices: T[], typeId: string | null | undefined): T | null {
  if (!voices.length) return null;
  const preset = voicePreset(typeId);
  const lower = (v: T) => v.name.toLowerCase();
  const isEnglish = (v: T) => !v.lang || v.lang.toLowerCase().startsWith("en");
  const english = voices.filter(isEnglish);
  const pool = english.length ? english : voices;
  for (const hint of preset.prefer) {
    const hit = pool.find((v) => lower(v).includes(hint) && !preset.avoid.some((a) => a !== hint && lower(v).includes(a) && a.length > 4));
    if (hit) return hit;
  }
  const notAvoided = pool.find((v) => !preset.avoid.some((a) => a.length > 4 && lower(v).includes(a)));
  if (notAvoided) return notAvoided;
  return pool.find((v) => v.default) ?? pool[0];
}

// ------------------------------------------------------------------ greeting

export type GreetingStyle = "boss" | "classy" | "hype" | "christmas";

export const GREETING_STYLES: { id: GreetingStyle; name: string }[] = [
  { id: "boss", name: "Boss" },
  { id: "classy", name: "Classy" },
  { id: "hype", name: "Hype" },
  { id: "christmas", name: "Christmas 🎄" },
];

function cleanName(name: string | null | undefined): string {
  const n = (name ?? "").trim().replace(/\s+/g, " ");
  // Keep it speakable: first name-ish chunk, no emoji/symbols.
  const first = n.split(" ")[0]?.replace(/[^\p{L}\p{N}'-]/gu, "") ?? "";
  return first.slice(0, 24);
}

/** "Welcome back, boss" greeting, personalized when we know the name. */
export function bossGreeting(
  name: string | null | undefined,
  style: string | null | undefined = "boss",
  hour: number = new Date().getHours(),
): string {
  const who = cleanName(name);
  const boss = who ? `boss ${who}` : "boss";
  switch (style) {
    case "classy": {
      const part = hour < 5 ? "Good evening" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
      return who ? `${part}, ${who}. Welcome back to Nexus.` : `${part}. Welcome back to Nexus.`;
    }
    case "hype":
      return who ? `Yo ${who}! Welcome back, boss. Let's go!` : "Yo! Welcome back, boss. Let's go!";
    case "christmas":
      return who
        ? `Merry Christmas, boss ${who}. Welcome back to Nexus.`
        : "Merry Christmas, boss. Welcome back to Nexus.";
    default:
      return `Welcome back, ${boss}.`;
  }
}

// ------------------------------------------------------------------ sound packs

export type SoundPackId = "christmas" | "classic" | "scifi" | "soft" | "off";

export const SOUND_PACKS: { id: SoundPackId; name: string; hint: string }[] = [
  { id: "christmas", name: "Christmas 🎄", hint: "Sleigh bells & chimes everywhere" },
  { id: "classic", name: "Classic", hint: "Your existing message sounds" },
  { id: "scifi", name: "Sci-fi", hint: "Laser blips & sweeps" },
  { id: "soft", name: "Soft", hint: "Quiet wooden taps" },
  { id: "off", name: "Off", hint: "No UI sounds" },
];

/**
 * Effective pack: an explicit Settings choice wins; until then the
 * Christmas theme gets the Christmas pack, everything else Classic.
 */
export function resolveSoundPack(choice: string | null | undefined, theme: string | null | undefined): SoundPackId {
  if (choice && SOUND_PACKS.some((p) => p.id === choice)) return choice as SoundPackId;
  return theme === "christmas" ? "christmas" : "classic";
}

export type UiSoundEvent =
  | "click" | "send" | "recv" | "notify" | "success" | "error"
  | "toggleOn" | "toggleOff" | "open" | "close" | "win" | "lose";

export type UiNote = { f: number; at?: number; d?: number; type?: OscillatorType; vol?: number };

/** Synthesized recipes per pack/event (WebAudio, no audio files). */
export function uiSoundNotes(pack: SoundPackId, event: UiSoundEvent): UiNote[] {
  if (pack === "off") return [];
  const bell = (f: number, at = 0, d = 0.16, vol = 1): UiNote => ({ f, at, d, type: "triangle", vol });
  const sine = (f: number, at = 0, d = 0.12, vol = 1): UiNote => ({ f, at, d, type: "sine", vol });
  const square = (f: number, at = 0, d = 0.07, vol = 0.7): UiNote => ({ f, at, d, type: "square", vol });

  if (pack === "christmas") {
    switch (event) {
      case "click": return [bell(2093, 0, 0.07, 0.5), bell(2637, 0.02, 0.06, 0.35)];
      case "send": return [bell(1318.5, 0, 0.12), bell(1760, 0.06, 0.16, 0.8)];
      case "recv": return [bell(1568, 0, 0.12), bell(2093, 0.07, 0.2, 0.85), bell(2637, 0.14, 0.14, 0.5)];
      case "notify": return [bell(1046.5, 0, 0.18), bell(1318.5, 0.1, 0.18), bell(1568, 0.2, 0.26, 0.9)];
      case "success": return [bell(659.25, 0, 0.14), bell(830.61, 0.08, 0.14), bell(987.77, 0.16, 0.14), bell(1318.51, 0.24, 0.3)];
      case "error": return [sine(392, 0, 0.14, 0.8), sine(311.1, 0.1, 0.2, 0.8)];
      case "toggleOn": return [bell(1568, 0, 0.1), bell(2093, 0.05, 0.14, 0.8)];
      case "toggleOff": return [bell(2093, 0, 0.1, 0.8), bell(1568, 0.05, 0.14, 0.7)];
      case "open": return [bell(1174.7, 0, 0.12, 0.7), bell(1568, 0.06, 0.16, 0.7)];
      case "close": return [bell(1568, 0, 0.12, 0.7), bell(1174.7, 0.06, 0.16, 0.6)];
      case "win": return [659.25, 830.61, 987.77, 1318.51, 1567.98].map((f, i) => bell(f, i * 0.1, 0.3));
      case "lose": return [523.25, 466.16, 415.3, 349.23].map((f, i) => sine(f, i * 0.13, 0.24, 0.8));
    }
  }
  if (pack === "scifi") {
    switch (event) {
      case "click": return [square(1560, 0, 0.04, 0.4)];
      case "send": return [square(880, 0, 0.05), square(1760, 0.05, 0.07)];
      case "recv": return [square(1174.7, 0, 0.05), square(1568, 0.06, 0.09)];
      case "notify": return [square(1046.5, 0, 0.07), square(1568, 0.09, 0.07), square(2093, 0.18, 0.12)];
      case "success": return [523.25, 783.99, 1046.5].map((f, i) => square(f, i * 0.07, 0.1));
      case "error": return [square(220, 0, 0.12, 0.8), square(185, 0.1, 0.18, 0.8)];
      case "toggleOn": return [square(988, 0, 0.05), square(1480, 0.05, 0.08)];
      case "toggleOff": return [square(1480, 0, 0.05, 0.8), square(988, 0.05, 0.08, 0.8)];
      case "open": return [sine(440, 0, 0.1, 0.7), sine(880, 0.06, 0.14, 0.7)];
      case "close": return [sine(880, 0, 0.1, 0.7), sine(440, 0.06, 0.14, 0.6)];
      case "win": return [523.25, 659.25, 783.99, 1046.5, 1318.5].map((f, i) => square(f, i * 0.08, 0.14));
      case "lose": return [392, 349.23, 311.1, 261.63].map((f, i) => square(f, i * 0.12, 0.16, 0.7));
    }
  }
  if (pack === "soft") {
    switch (event) {
      case "click": return [sine(520, 0, 0.05, 0.45)];
      case "send": return [sine(440, 0, 0.08, 0.6), sine(587.33, 0.05, 0.1, 0.55)];
      case "recv": return [sine(587.33, 0, 0.08, 0.6), sine(739.99, 0.06, 0.12, 0.55)];
      case "notify": return [sine(523.25, 0, 0.14, 0.65), sine(659.25, 0.1, 0.18, 0.6)];
      case "success": return [523.25, 659.25, 783.99].map((f, i) => sine(f, i * 0.09, 0.2, 0.65));
      case "error": return [sine(330, 0, 0.14, 0.65), sine(262, 0.1, 0.2, 0.65)];
      case "toggleOn": return [sine(587.33, 0, 0.08, 0.6), sine(783.99, 0.05, 0.1, 0.55)];
      case "toggleOff": return [sine(783.99, 0, 0.08, 0.55), sine(587.33, 0.05, 0.1, 0.55)];
      case "open": return [sine(494, 0, 0.1, 0.55), sine(659.25, 0.06, 0.14, 0.5)];
      case "close": return [sine(659.25, 0, 0.1, 0.5), sine(494, 0.06, 0.14, 0.5)];
      case "win": return [523.25, 587.33, 659.25, 783.99].map((f, i) => sine(f, i * 0.1, 0.24, 0.65));
      case "lose": return [440, 392, 349.23].map((f, i) => sine(f, i * 0.13, 0.22, 0.6));
    }
  }
  // classic: generic recipes for the new events; send/recv/click keep
  // the user's existing per-event message-sound choices in sounds.ts.
  switch (event) {
    case "click": return [sine(880, 0, 0.05, 0.5)];
    case "send": return [sine(740, 0, 0.07, 0.7)];
    case "recv": return [sine(880, 0, 0.07, 0.7)];
    case "notify": return [sine(784, 0, 0.12), sine(1046.5, 0.09, 0.16, 0.9)];
    case "success": return [523.25, 659.25, 783.99].map((f, i) => sine(f, i * 0.08, 0.18, 0.8));
    case "error": return [sine(349.23, 0, 0.13, 0.8), sine(261.63, 0.1, 0.2, 0.8)];
    case "toggleOn": return [sine(659.25, 0, 0.08), sine(880, 0.05, 0.1, 0.85)];
    case "toggleOff": return [sine(880, 0, 0.08, 0.85), sine(659.25, 0.05, 0.1, 0.8)];
    case "open": return [sine(587.33, 0, 0.09, 0.7), sine(783.99, 0.06, 0.13, 0.7)];
    case "close": return [sine(783.99, 0, 0.09, 0.7), sine(587.33, 0.06, 0.13, 0.65)];
    case "win": return [523.25, 659.25, 783.99, 1046.5].map((f, i) => sine(f, i * 0.09, 0.24, 0.85));
    case "lose": return [440, 392, 329.63].map((f, i) => sine(f, i * 0.13, 0.22, 0.8));
  }
}

// ------------------------------------------------------------------ profile background

export const MAX_BG_VIDEO_SECONDS = 15;
export const MAX_BG_VIDEO_BYTES = 25 * 1024 * 1024;
export const MAX_BG_GIF_BYTES = 8 * 1024 * 1024;

export type ProfileBgKind = "video" | "gif" | "image" | "none";

/** What kind of media a saved profile-background URL is. */
export function profileBgKind(url: string | null | undefined): ProfileBgKind {
  if (!url) return "none";
  const clean = url.split(/[?#]/)[0].toLowerCase();
  if (/\.(mp4|webm|mov|m4v)$/.test(clean)) return "video";
  if (/\.gif$/.test(clean)) return "gif";
  return "image";
}

export type BgUploadPlan =
  | { ok: true; kind: "video" | "gif" | "image"; ext: string }
  | { ok: false; error: string };

/**
 * Validate a picked profile background. MP4/WebM/MOV video must be
 * ≤ 15 seconds (duration read from file metadata by the caller) and
 * ≤ 25 MB; GIF ≤ 8 MB (kept animated); still images follow the
 * existing shrink path.
 */
export function planProfileBackground(
  file: { type: string; size: number; name?: string },
  durationSeconds?: number | null,
): BgUploadPlan {
  const type = (file.type || "").toLowerCase();
  const name = (file.name || "").toLowerCase();
  if (file.size <= 0) return { ok: false, error: "That file is empty." };

  const isVideo = type.startsWith("video/") || /\.(mp4|webm|mov|m4v)$/.test(name);
  if (isVideo) {
    if (durationSeconds == null || !Number.isFinite(durationSeconds)) {
      return { ok: false, error: "Couldn't read that video's length. Try an MP4 up to 15 seconds." };
    }
    if (durationSeconds > MAX_BG_VIDEO_SECONDS + 0.05) {
      return {
        ok: false,
        error: `Profile background videos can be up to 15 seconds — that one is ${Math.ceil(durationSeconds)}s. Trim it and try again.`,
      };
    }
    if (file.size > MAX_BG_VIDEO_BYTES) return { ok: false, error: "Profile background videos can be up to 25 MB. Pick a smaller one." };
    const ext = type === "video/webm" || name.endsWith(".webm") ? "webm" : "mp4";
    return { ok: true, kind: "video", ext };
  }

  const isGif = type === "image/gif" || name.endsWith(".gif");
  if (isGif) {
    if (file.size > MAX_BG_GIF_BYTES) return { ok: false, error: "Animated GIF backgrounds can be up to 8 MB. Pick a smaller GIF." };
    return { ok: true, kind: "gif", ext: "gif" };
  }

  if (type && !type.startsWith("image/")) {
    return { ok: false, error: "Pick an image, a GIF, or an MP4 video up to 15 seconds." };
  }
  if (file.size > 40 * 1024 * 1024) return { ok: false, error: "That picture is over 40 MB. Pick a smaller one." };
  return { ok: true, kind: "image", ext: "jpg" };
}

/** Gradient presets for the profile background (Christmas first). */
export const PROFILE_BG_GRADIENTS: { name: string; value: string }[] = [
  { name: "Christmas 🎄", value: "linear-gradient(135deg,#14532d,#e63946 55%,#f4c542)" },
  { name: "Winter night", value: "linear-gradient(135deg,#0b1026,#14532d 55%,#7f1d1d)" },
  { name: "Candy cane", value: "repeating-linear-gradient(45deg,#e63946 0 18px,#fff8f0 18px 36px)" },
  { name: "Aurora", value: "linear-gradient(125deg,#0b1026,#0d9488,#7c3aed)" },
  { name: "Sunset", value: "linear-gradient(135deg,#eb459e,#ff8a5b)" },
  { name: "Ocean", value: "linear-gradient(135deg,#0f2027,#2c5364)" },
  { name: "Grape", value: "linear-gradient(135deg,#7f00ff,#e100ff)" },
  { name: "Gold", value: "linear-gradient(135deg,#f0b232,#ed4245)" },
  { name: "Mint", value: "linear-gradient(135deg,#11998e,#38ef7d)" },
];
