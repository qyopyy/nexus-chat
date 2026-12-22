/**
 * Creator Studio tools (1.52.0) — pure generators for the beat lease
 * contract, the release caption + hashtag pack and the fan-link builder.
 * Everything here is deterministic text/model building: no network, no
 * storage, so the apps stay thin and the output is unit-testable.
 */

// ───────────────────────────── beat lease contracts ─────────────────────────

export type LeaseTierId = "basic" | "premium" | "unlimited" | "exclusive";

export type LeaseTier = {
  id: LeaseTierId;
  name: string;
  tagline: string;
  streams: string;
  copies: string;
  radio: string;
  videos: string;
  liveShows: string;
  credit: string;
};

export const LEASE_TIERS: LeaseTier[] = [
  {
    id: "basic",
    name: "Basic Lease (MP3)",
    tagline: "Cheap starter lease — MP3 only, capped streams.",
    streams: "50,000",
    copies: "2,000",
    radio: "1 radio station",
    videos: "1 music video",
    liveShows: "Paid live shows up to $1,000 total profit",
    credit: "\"prod. by {producer}\" in the title and description",
  },
  {
    id: "premium",
    name: "Premium Lease (MP3 + WAV)",
    tagline: "MP3 + WAV, more streams and two videos.",
    streams: "250,000",
    copies: "10,000",
    radio: "2 radio stations",
    videos: "2 music videos",
    liveShows: "Paid live shows up to $5,000 total profit",
    credit: "\"prod. by {producer}\" in the title and description",
  },
  {
    id: "unlimited",
    name: "Unlimited Lease (MP3 + WAV + stems)",
    tagline: "Unlimited streams and copies, trackouts included.",
    streams: "Unlimited",
    copies: "Unlimited",
    radio: "Unlimited radio play",
    videos: "Unlimited music videos",
    liveShows: "Unlimited paid live shows",
    credit: "\"prod. by {producer}\" in the title and description",
  },
  {
    id: "exclusive",
    name: "Exclusive Rights",
    tagline: "The beat is yours alone — removed from sale after purchase.",
    streams: "Unlimited",
    copies: "Unlimited",
    radio: "Unlimited radio play",
    videos: "Unlimited music videos",
    liveShows: "Unlimited paid live shows",
    credit: "\"prod. by {producer}\" in the title and description",
  },
];

export type LeaseInput = {
  producer: string;
  artist: string;
  beatTitle: string;
  tier: LeaseTierId;
  price: string;
  currency: string;
  date: string; // yyyy-mm-dd or free text
  termYears: number;
  producerShare: number; // publishing %, 0-100
};

export function leaseTier(id: LeaseTierId): LeaseTier {
  return LEASE_TIERS.find((t) => t.id === id) ?? LEASE_TIERS[0];
}

const fill = (s: string, producer: string) => s.replaceAll("{producer}", producer || "the Producer");

/** Build the full plain-text lease agreement for the given deal. */
export function buildLeaseContract(input: LeaseInput): string {
  const tier = leaseTier(input.tier);
  const producer = input.producer.trim() || "Producer";
  const artist = input.artist.trim() || "Artist";
  const beat = input.beatTitle.trim() || "Untitled beat";
  const price = input.price.trim() || "0";
  const currency = (input.currency.trim() || "USD").toUpperCase().slice(0, 4);
  const share = Math.min(100, Math.max(0, Math.round(input.producerShare)));
  const artistShare = 100 - share;
  const term = Math.max(1, Math.round(input.termYears));
  const lines = [
    `BEAT ${tier.id === "exclusive" ? "EXCLUSIVE RIGHTS" : "LEASE"} AGREEMENT`,
    `Tier: ${tier.name}`,
    `Date: ${input.date}`,
    ``,
    `This agreement is between ${producer} ("Producer") and ${artist} ("Artist")`,
    `for the instrumental composition "${beat}" (the "Beat").`,
    ``,
    `1. PRICE & DELIVERY`,
    `The Artist pays ${currency} ${price} for this ${tier.name}. On payment the Producer`,
    `delivers the Beat files for this tier (MP3 for Basic; MP3 + WAV for Premium;`,
    `MP3 + WAV + stems/trackouts for Unlimited and Exclusive).`,
    ``,
    `2. WHAT THE ARTIST MAY DO`,
    `- Release ONE commercial recording using the Beat (the "Song").`,
    `- Audio streams: ${tier.streams}.`,
    `- Physical/digital copies sold: ${tier.copies}.`,
    `- Radio play: ${tier.radio}.`,
    `- Music videos: ${tier.videos}.`,
    `- Live shows: ${tier.liveShows}.`,
    ``,
    `3. CREDIT`,
    `Every release of the Song must credit ${fill(tier.credit, producer)}.`,
    ``,
    `4. OWNERSHIP & PUBLISHING`,
    tier.id === "exclusive"
      ? `On full payment the Producer transfers the exclusive rights in the Beat to the`
      : `The Producer keeps full ownership of the Beat and may keep leasing it to others.`,
    tier.id === "exclusive"
      ? `Artist. The Beat is removed from sale and no new leases are granted.`
      : `This lease is non-exclusive and non-transferable.`,
    `Publishing split for the Song: Producer ${share}% / Artist ${artistShare}%.`,
    `The Artist may not sell, give away or re-lease the Beat itself, and may not`,
    `register the Beat alone with a content-ID system.`,
    ``,
    `5. TERM`,
    `This agreement runs for ${term} year${term === 1 ? "" : "s"} from the date above. When a cap in`,
    `section 2 is reached, the Artist must buy a higher tier or remove the Song.`,
    ``,
    `6. SAMPLES`,
    `If the Beat contains third-party samples, clearing them is the Artist's`,
    `responsibility unless the Producer stated in writing that they are cleared.`,
    ``,
    `Signed:`,
    `Producer: ${producer}        Date: ____________`,
    `Artist:   ${artist}        Date: ____________`,
    ``,
    `Generated with Nexus Creator Studio. This is a plain-language template,`,
    `not legal advice — have a lawyer check it before big releases.`,
  ];
  return lines.join("\n");
}

// ───────────────────────── caption + hashtag pack ───────────────────────────

export type CaptionInput = {
  title: string;
  artist: string;
  genre: string;
  mood: string;
  platform: "instagram" | "tiktok" | "x" | "youtube";
  releaseDate: string; // free text, may be ""
  outNow: boolean;
};

const HOOKS_OUT = [
  "it's finally out. {title} — run it up 🚀",
  "OUT NOW. {title} by {artist}. link in bio, don't sleep.",
  "we made this one in the dark hours. {title} OUT NOW 🌙",
  "{title} is live everywhere. tell me your favourite bar 👇",
  "new heat just dropped: {title} 🔥 who's listening?",
];
const HOOKS_SOON = [
  "{title} drops {date}. who's ready? 👀",
  "something's coming {date}… {title} 🎧",
  "pre-save {title} — {date} we go live. {artist}",
  "countdown's on: {title} · {date} ⏳",
  "mark it: {date}. {title} by {artist}.",
];

function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/** Deterministically rotate an array by a seed so a track always gets the same pack. */
export function rotateBy<T>(items: T[], seed: number): T[] {
  if (items.length === 0) return items;
  const k = seed % items.length;
  return [...items.slice(k), ...items.slice(0, k)];
}

const GENRE_TAGS: Record<string, string[]> = {
  rap: ["#rap", "#hiphop", "#rapper", "#newmusic", "#undergroundrap"],
  phonk: ["#phonk", "#driftphonk", "#phonkmusic", "#phonkhouse", "#memphis"],
  techno: ["#techno", "#hardtechno", "#schranz", "#rave", "#technomusic"],
  trap: ["#trap", "#trapmusic", "#typebeat", "#producer", "#beats"],
  pop: ["#pop", "#popmusic", "#newmusic", "#singer", "#songwriter"],
  rock: ["#rock", "#guitar", "#band", "#livemusic", "#newmusic"],
  house: ["#house", "#housemusic", "#deephouse", "#dj", "#electronicmusic"],
  drill: ["#drill", "#ukdrill", "#drillmusic", "#newmusic", "#underground"],
};

const BASE_TAGS = ["#newmusic", "#musicproducer", "#independentartist", "#nowplaying", "#musicvideo", "#spotify", "#applemusic", "#soundcloud", "#fyp", "#explorepage"];

export function hashtagSet(genre: string, mood: string, size: "small" | "medium" | "large"): string[] {
  const g = GENRE_TAGS[genre.trim().toLowerCase()] ?? ["#music", "#newmusic", "#artist", "#song", "#studio"];
  const moodTag = mood.trim() ? [`#${mood.trim().toLowerCase().replace(/[^a-z0-9]+/g, "")}vibes`] : [];
  const all = [...new Set([...g, ...moodTag, ...BASE_TAGS])];
  const n = size === "small" ? 5 : size === "medium" ? 12 : 20;
  return all.slice(0, n);
}

export type CaptionPack = { captions: string[]; hashtags: string[]; full: string };

export function buildCaptionPack(input: CaptionInput): CaptionPack {
  const title = input.title.trim() || "Untitled";
  const artist = input.artist.trim() || "the artist";
  const date = input.releaseDate.trim() || "soon";
  const hooks = input.outNow ? HOOKS_OUT : HOOKS_SOON;
  const seed = hashSeed(`${title}|${artist}|${input.platform}`);
  const fillHook = (h: string) => h.replaceAll("{title}", title).replaceAll("{artist}", artist).replaceAll("{date}", date);
  const captions = rotateBy(hooks.map(fillHook), seed).slice(0, 3);
  if (input.platform === "x") {
    return { captions: captions.map((c) => c.slice(0, 240)), hashtags: hashtagSet(input.genre, input.mood, "small"), full: "" };
  }
  const hashtags = hashtagSet(input.genre, input.mood, input.platform === "tiktok" ? "medium" : "large");
  const full = `${captions[0]}\n\n${hashtags.join(" ")}`;
  return { captions, hashtags, full };
}

// ───────────────────────────── fan-link builder ─────────────────────────────

export type FanPlatform = "spotify" | "apple" | "youtube" | "soundcloud" | "bandcamp" | "tidal" | "deezer" | "amazon";

export const FAN_PLATFORMS: { id: FanPlatform; name: string; hostHint: string }[] = [
  { id: "spotify", name: "Spotify", hostHint: "open.spotify.com" },
  { id: "apple", name: "Apple Music", hostHint: "music.apple.com" },
  { id: "youtube", name: "YouTube", hostHint: "youtube.com / youtu.be" },
  { id: "soundcloud", name: "SoundCloud", hostHint: "soundcloud.com" },
  { id: "bandcamp", name: "Bandcamp", hostHint: "bandcamp.com" },
  { id: "tidal", name: "TIDAL", hostHint: "tidal.com" },
  { id: "deezer", name: "Deezer", hostHint: "deezer.com" },
  { id: "amazon", name: "Amazon Music", hostHint: "music.amazon.com" },
];

export function slugifyTitle(s: string): string {
  return s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "track";
}

/** Validate one fan link. Returns the cleaned URL or null. */
export function cleanFanUrl(platform: FanPlatform, raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  let u: URL;
  try {
    u = new URL(v.startsWith("http") ? v : `https://${v}`);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const host = u.hostname.replace(/^www\./, "");
  const ok: Record<FanPlatform, (h: string) => boolean> = {
    spotify: (h) => h === "open.spotify.com" || h === "spotify.link",
    apple: (h) => h === "music.apple.com",
    youtube: (h) => h === "youtube.com" || h === "m.youtube.com" || h === "youtu.be" || h === "music.youtube.com",
    soundcloud: (h) => h === "soundcloud.com" || h.endsWith(".soundcloud.com"),
    bandcamp: (h) => h === "bandcamp.com" || h.endsWith(".bandcamp.com"),
    tidal: (h) => h === "tidal.com" || h === "listen.tidal.com",
    deezer: (h) => h === "deezer.com" || h === "deezer.page.link",
    amazon: (h) => h.startsWith("music.amazon.") || h === "amazon.com" || h.endsWith(".amazon.com"),
  };
  return ok[platform](host) ? u.toString() : null;
}

export type FanLink = { platform: FanPlatform; url: string };

export function fanLinkShareText(title: string, artist: string, slug: string, links: FanLink[]): string {
  const head = `${title} — ${artist}`;
  const rows = links.map((l) => `${FAN_PLATFORMS.find((p) => p.id === l.platform)?.name ?? l.platform}: ${l.url}`);
  return [head, `Listen everywhere: nexusproject.cc/l/${slug}`, ...rows].join("\n");
}
