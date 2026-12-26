import { create } from "zustand";
import { persist } from "zustand/middleware";
import { cleanVoiceLangPref, type VoiceLangPref } from "@/lib/voiceTyping";
import { cleanMyLangs } from "@/lib/speechLangs";

/** Startup page choices (1.93.0). "last" reopens the hub you left. */
export type StartupPagePref = "home" | "last" | "music" | "games";
export const STARTUP_PAGE_PREFS: { id: StartupPagePref; name: string }[] = [
  { id: "home", name: "Home" },
  { id: "last", name: "Last place" },
  { id: "music", name: "Music" },
  { id: "games", name: "Games" },
];

// Device-level user preferences (accessibility, chat behaviour, time format, sounds, advanced).

export type MessageSoundId =
  | "ping"
  | "pop"
  | "chime"
  | "crystal"
  | "soft"
  | "wood"
  | "glass"
  | "arcade"
  | "buzz"
  | "wave"
  | "knock"
  | "none";

export type Prefs = {
  // accessibility
  reduceMotion: boolean;
  highContrast: boolean;
  underlineLinks: boolean;
  saturation: number; // 40–100 %
  chatEffects: boolean; // fireworks / confetti etc.
  othersProfileFx: boolean; // animated effects on other people's profiles
  bigTargets: boolean;
  /** off, or a palette people with that kind of color vision can tell apart */
  colorBlind: "off" | "redgreen" | "blueyellow";
  /** keep a text line of what the game is doing */
  captions: boolean;
  /** Readable Font pack (v1.87.0): dyslexia-friendly font across the app */
  readableFont: "default" | "readable";
  /** Readable Font pack (v1.87.0): extra letter/word spacing */
  textSpacing: "normal" | "wide" | "wider";
  /** Avatar frame shape (v1.87.0): how your own avatar is masked */
  avatarShape: "circle" | "squircle" | "hexagon";
  /** reconnect live rooms and the site link after a drop, with a pause so a blip does not flood the server */
  autoReconnect: boolean;
  // chat
  enterToSend: boolean;
  /** Voice typing (1.92.0): show the dictation mic next to the voice-message mic in the composer. Default ON. */
  voiceTyping: boolean;
  /** Startup page (1.93.0): where Nexus opens on a fresh load */
  startupPage: StartupPagePref;
  /** Voice typing language: "auto" (chosen per chat, see chooseSpeechLang) or one dictation locale such as "hu-HU". No engine can detect the spoken language itself. */
  voiceLang: VoiceLangPref;
  /** Voice typing (1.100.0): the languages the listening panel switches between and Auto chooses from. Empty = worked out from the device. */
  voiceLangs: string[];
  /** Voice typing (1.100.0): saying "comma" or "new line" types the mark, and sentences start with a capital. Off by default. */
  voicePunctuation: boolean;
  /** Chat (1.101.0): show a Translate link under messages written in a language that is not one of yours. On by default; nothing is translated until it is tapped. */
  translateOffer: boolean;
  /** tighter gaps between chat messages */
  chatDensity: "cozy" | "compact";
  /** chat message text size */
  chatTextSize: "small" | "default" | "large";
  clock: "auto" | "12" | "24";
  /** include seconds on message and list times */
  showSeconds: boolean;
  dateFormat: "auto" | "dmy" | "mdy" | "ymd";
  jumboEmoji: boolean;
  spoilersAutoReveal: boolean;
  /** Lighting+: send photos, videos & voice in original quality (no compression) */
  hdUploads: boolean;
  /** Lighting+: voice messages without noise suppression / echo cancel, stereo 320 kbps — for singing & instruments */
  studioVoice: boolean;
  /** messages containing these words/phrases are collapsed for you (your own messages never are) */
  mutedWords: string[];
  /** collapse messages from people you blocked in servers & groups */
  hideBlocked: boolean;
  /** link preview cards under messages in DMs & groups */
  linkPreviews: boolean;
  /** ask before deleting a message */
  confirmDelete: boolean;
  /** user's order for the message long-press action menu (ids from src/lib/messageActions.ts); [] = default order */
  messageActionOrder: string[];
  /** ask before opening links to sites outside Nexus (tricky-looking links always ask) */
  askBeforeLinks: boolean;
  /** blur message previews, emails and phone numbers — for streaming / screen sharing */
  streamerMode: boolean;
  /** keep chat photos blurred until you tap them */
  sealPhotos: boolean;
  /** decline a direct call unless the caller is already a friend */
  friendsOnlyCalls: boolean;
  /** hide the Spotify line on your profile card */
  hideListening: boolean;
  /** ask before a chat file is saved to this device */
  confirmDownloads: boolean;
  /** vibration feedback on taps (phones) */
  haptics: boolean;
  // sounds
  uiSounds: boolean;
  uiVolume: number; // 0–1
  /** Welcome boss voice + welcome FX jingle volume, 0–1. Default 0.5 (half the old level). */
  welcomeVolume: number;
  ringtone: boolean;
  /** Soft click FX when tapping buttons / links */
  buttonFx: boolean;
  /** Discord-style welcome splash + chime on launch */
  welcomeSplash: boolean;
  /** Play a sound when a message arrives */
  messageSounds: boolean;
  /** Play a sound when you send a message */
  sendSounds: boolean;
  /**
   * Check audio and video attachments for copyrighted music (Shield + YouTube Content ID).
   * Off sends screenshots, screen recordings, and other attachments without that block.
   */
  contentId: boolean;
  /** Incoming message sound pack */
  messageSound: MessageSoundId;
  /** Per-conversation incoming sound overrides, keyed by conversation id */
  chatSounds: Record<string, MessageSoundId>;
  /** Per-conversation notification mode: all | mentions | muted (1.61.0) */
  chatNotifyModes: Record<string, "all" | "mentions" | "muted">;
  /** Outgoing send sound pack */
  sendSound: MessageSoundId;
  // advanced
  devMode: boolean;
};

export const PREF_DEFAULTS: Prefs = {
  reduceMotion: false,
  highContrast: false,
  underlineLinks: false,
  saturation: 100,
  chatEffects: true,
  othersProfileFx: true,
  bigTargets: false,
  colorBlind: "off",
  captions: false,
  readableFont: "default",
  textSpacing: "normal",
  avatarShape: "circle",
  autoReconnect: true,
  enterToSend: true,
  voiceTyping: true,
  voiceLang: "auto",
  voiceLangs: [],
  voicePunctuation: false,
  translateOffer: true,
  startupPage: "home",
  chatDensity: "cozy",
  chatTextSize: "default",
  clock: "auto",
  showSeconds: false,
  dateFormat: "auto",
  jumboEmoji: true,
  spoilersAutoReveal: false,
  hdUploads: true,
  studioVoice: false,
  mutedWords: [],
  hideBlocked: true,
  linkPreviews: true,
  confirmDelete: true,
  messageActionOrder: [],
  askBeforeLinks: false,
  streamerMode: false,
  sealPhotos: false,
  friendsOnlyCalls: false,
  hideListening: false,
  confirmDownloads: false,
  haptics: true,
  uiSounds: true,
  uiVolume: 1,
  welcomeVolume: 0.5,
  ringtone: true,
  buttonFx: true,
  welcomeSplash: false,
  messageSounds: true,
  sendSounds: true,
  messageSound: "ping",
  chatSounds: {},
  chatNotifyModes: {},
  sendSound: "pop",
  contentId: true,
  devMode: false,
};

export const usePrefs = create<Prefs>()(
  persist(() => ({ ...PREF_DEFAULTS }), {
    name: "nexus.prefs",
    version: 15,
    migrate: (persisted, from) => {
      const p = { ...PREF_DEFAULTS, ...((persisted as object) ?? {}) };
      // v5: welcome splash off by default (Settings → Appearance / Chat)
      if (from != null && from < 5) p.welcomeSplash = false;
      // v7: Content ID stays on for existing devices until they turn it off
      if (from != null && from < 7) p.contentId = true;
      // v8: welcome volume arrives at its 0.5 default for existing devices
      // (the spread above already supplies it when the key is absent)
      if (from != null && from < 8 && typeof (persisted as { welcomeVolume?: unknown })?.welcomeVolume !== "number") p.welcomeVolume = 0.5;
      // v9: per-chat notification sounds arrive as an empty map for existing devices
      if (from != null && from < 9 && (typeof p.chatSounds !== "object" || p.chatSounds === null || Array.isArray(p.chatSounds))) p.chatSounds = {};
      // v10: per-chat notification modes arrive as an empty map for existing devices
      if (from != null && from < 10 && (typeof p.chatNotifyModes !== "object" || p.chatNotifyModes === null || Array.isArray(p.chatNotifyModes))) p.chatNotifyModes = {};
      // v11: message action menu order arrives as an empty list (= default order) for existing devices
      if (from != null && from < 11 && !Array.isArray(p.messageActionOrder)) p.messageActionOrder = [];
      // v12: voice typing arrives ON by default (Martin's ask) with language on Auto, unless a device already chose
      if (from != null && from < 12) {
        if (typeof (persisted as { voiceTyping?: unknown })?.voiceTyping !== "boolean") p.voiceTyping = true;
        const vl = (persisted as { voiceLang?: unknown })?.voiceLang;
        if (vl !== "auto" && vl !== "en" && vl !== "hu") p.voiceLang = "auto";
      }
      // v13: startup page arrives on Home for existing devices unless already chosen
      if (from != null && from < 13) {
        const sp = (persisted as { startupPage?: unknown })?.startupPage;
        if (sp !== "home" && sp !== "last" && sp !== "music" && sp !== "games") p.startupPage = "home";
      }
      // v14: voice typing speaks 40 languages. The old "en" / "hu" choice becomes its locale, "my languages" starts empty (= from the device), spoken punctuation off.
      p.voiceLang = cleanVoiceLangPref((persisted as { voiceLang?: unknown })?.voiceLang);
      p.voiceLangs = cleanMyLangs((persisted as { voiceLangs?: unknown })?.voiceLangs);
      if (typeof (persisted as { voicePunctuation?: unknown })?.voicePunctuation !== "boolean") p.voicePunctuation = false;
      // v15: the Translate link under messages in another language arrives on.
      if (typeof (persisted as { translateOffer?: unknown })?.translateOffer !== "boolean") p.translateOffer = true;
      return p;
    },
  }),
);
export const setPref = <K extends keyof Prefs>(k: K, v: Prefs[K]) => usePrefs.setState({ [k]: v } as Partial<Prefs>);
export const prefs = () => usePrefs.getState();

/** Team colors that stay distinct for the selected color-vision mode. Null keeps the usual palette. */
export function teamColors(): { ally: string; enemy: string } | null {
  const mode = prefs().colorBlind;
  if (mode === "redgreen") return { ally: "#0072B2", enemy: "#E69F00" };
  if (mode === "blueyellow") return { ally: "#56B4E9", enemy: "#D55E00" };
  return null;
}

/** mirror accessibility prefs onto <html> so plain CSS can react */
function apply(p: Prefs) {
  if (typeof document === "undefined") return;
  const h = document.documentElement;
  h.classList.toggle("reduce-motion", p.reduceMotion);
  h.classList.toggle("hc", p.highContrast);
  h.classList.toggle("ul-links", p.underlineLinks);
  h.classList.toggle("big-targets", p.bigTargets);
  h.classList.toggle("captions", p.captions);
  h.classList.toggle("readable-font", p.readableFont === "readable");
  h.dataset.spacing = p.textSpacing === "normal" ? "" : p.textSpacing;
  h.classList.toggle("spacing-wide", p.textSpacing === "wide");
  h.classList.toggle("spacing-wider", p.textSpacing === "wider");
  h.dataset.cb = p.colorBlind === "off" ? "" : p.colorBlind;
  h.classList.toggle("cb-redgreen", p.colorBlind === "redgreen");
  h.classList.toggle("cb-blueyellow", p.colorBlind === "blueyellow");
  h.style.setProperty("--sat", String(p.saturation / 100));
  h.classList.toggle("desat", p.saturation < 100);
  h.classList.toggle("streamer", p.streamerMode);
  h.classList.toggle("chat-compact", p.chatDensity === "compact");
  h.dataset.chatText = p.chatTextSize === "default" ? "" : p.chatTextSize;
}
if (typeof window !== "undefined") {
  apply(usePrefs.getState());
  usePrefs.subscribe(apply);
}

/** time like 14:05 / 2:05 PM per the user's clock setting */
export function fmtClock(d: Date) {
  const c = prefs().clock;
  return d.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    ...(prefs().showSeconds ? { second: "2-digit" as const } : {}),
    ...(c === "auto" ? {} : { hour12: c === "12" }),
  });
}
export function fmtDateShort(d: Date) {
  const f = prefs().dateFormat;
  const dd = String(d.getDate()).padStart(2, "0"),
    mm = String(d.getMonth() + 1).padStart(2, "0"),
    yy = String(d.getFullYear()).slice(2);
  if (f === "dmy") return `${dd}/${mm}/${yy}`;
  if (f === "mdy") return `${mm}/${dd}/${yy}`;
  if (f === "ymd") return `${d.getFullYear()}-${mm}-${dd}`;
  return d.toLocaleDateString([], { day: "2-digit", month: "2-digit", year: "2-digit" });
}
