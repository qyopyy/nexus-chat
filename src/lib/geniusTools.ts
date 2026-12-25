/**
 * Genius tools (1.76.0) — pure logic for the writer's pad (syllables +
 * rhyme scheme), the lyrics share card, Genius search over loaded
 * profiles, and the artist-claim / releases snapshot helpers.
 *
 * Everything here works on data Nexus already holds: the Genius payload
 * on profiles and the signed-in user's own Studio releases. There is no
 * external Genius API in this app and none is faked here.
 *
 * The syllable counter and rhyme keys are HEURISTICS for English
 * songwriting drafts — good enough to spot a lopsided line or a rhyme
 * scheme, not a phonetic dictionary. The UI labels them as estimates.
 */

import {
  geniusFromAppearance,
  type GeniusPayload,
  type GeniusReleaseSnap,
  type GeniusStyleId,
} from "./genius.ts";

/* ── writer's pad: syllables + rhyme ────────────────────────────────── */

const VOWELS = "aeiouy";

function lettersOnly(word: string): string {
  return (word ?? "").toLowerCase().replace(/[^a-z]/g, "");
}

/**
 * Estimate the syllables in one English word: count vowel groups, drop a
 * silent trailing "e" (but keep "-le" after a consonant, e.g. "table"),
 * and never go below 1 for a word with letters.
 */
export function countSyllables(word: string): number {
  const w = lettersOnly(word);
  if (!w) return 0;
  if (w.length <= 3) return 1;
  let groups = 0;
  let prevVowel = false;
  for (const ch of w) {
    const isVowel = VOWELS.includes(ch);
    if (isVowel && !prevVowel) groups++;
    prevVowel = isVowel;
  }
  if (w.endsWith("e") && !w.endsWith("le") && groups > 1) groups--; // silent e: "fire"→1… (heuristic)
  if (w.endsWith("es") && groups > 1 && !/(s|z|x|ch|sh)es$/.test(w)) groups--;
  return Math.max(1, groups);
}

/** Estimated syllables in a whole lyric line. */
export function lineSyllables(text: string): number {
  return (text ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .reduce((sum, w) => sum + countSyllables(w), 0);
}

/**
 * A rough rhyme key for a word: the sound from its last vowel group to
 * the end of the word, normalised ("night"/"light" → "ight",
 * "day"/"way" → "ay", "love"/"above" → "ov"). Words that share a key
 * are treated as rhyming. Heuristic — slant rhymes will slip through or
 * be missed, which the UI says out loud.
 */
export function rhymeKey(word: string): string {
  let w = lettersOnly(word);
  if (!w) return "";
  // Drop a silent trailing "e" when the word has another vowel, so the key
  // is built from the last sounded vowel group: "gone" → "on",
  // "love"/"above" → "ov", "make" → "ak" (≠ "back" → "ack").
  if (w.length > 2 && w.endsWith("e") && !VOWELS.includes(w[w.length - 2]) && /[aeiouy]/.test(w.slice(0, -1))) {
    w = w.slice(0, -1);
  }
  let lastVowelStart = -1;
  for (let i = w.length - 1; i >= 0; i--) {
    if (VOWELS.includes(w[i])) {
      lastVowelStart = i;
      // walk back to the start of this vowel group
      while (lastVowelStart > 0 && VOWELS.includes(w[lastVowelStart - 1])) lastVowelStart--;
      break;
    }
  }
  if (lastVowelStart < 0) return w;
  return w.slice(lastVowelStart);
}

export type DraftLineAnalysis = {
  text: string;
  syllables: number;
  endWord: string;
  rhyme: string;
  /** Rhyme-scheme letter (A, B, C…) or "" for a line with no end word. */
  scheme: string;
};

const SCHEME_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** Analyse a pasted draft: per-line syllable estimates + the rhyme scheme. */
export function analyzeDraft(text: string): DraftLineAnalysis[] {
  const lines = (text ?? "")
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 120);
  const schemeByKey = new Map<string, string>();
  return lines.map((line) => {
    const words = line.split(/\s+/).filter(Boolean);
    const endWord = words.length ? lettersOnly(words[words.length - 1]) : "";
    const rhyme = endWord ? rhymeKey(endWord) : "";
    let scheme = "";
    if (rhyme) {
      const existing = schemeByKey.get(rhyme);
      if (existing) scheme = existing;
      else {
        scheme = SCHEME_LETTERS[schemeByKey.size % SCHEME_LETTERS.length];
        schemeByKey.set(rhyme, scheme);
      }
    }
    return { text: line, syllables: lineSyllables(line), endWord, rhyme, scheme };
  });
}

/* ── lyrics share card ──────────────────────────────────────────────── */

export type GeniusCardTheme = { bg: string; fg: string; accent: string; sub: string };

/** Card colours per lyric style — the PNG card echoes the on-screen stage. */
export const GENIUS_CARD_THEMES: Record<GeniusStyleId, GeniusCardTheme> = {
  luci4: { bg: "#0a0a0c", fg: "#f5f0f0", accent: "#e0232e", sub: "#9a8f8f" },
  neon: { bg: "#101018", fg: "#ffffff", accent: "#37e08b", sub: "#a7a7c9" },
  typewriter: { bg: "#031007", fg: "#7dff9a", accent: "#7dff9a", sub: "#3f7d52" },
  vhs: { bg: "#1b1035", fg: "#ffe9f6", accent: "#ff7ad9", sub: "#b9a7e0" },
  minimal: { bg: "#111111", fg: "#f2f2f2", accent: "#ffffff", sub: "#9a9a9a" },
  christmas: { bg: "#0d2013", fg: "#fff7e6", accent: "#ffb340", sub: "#a8c9ae" },
  sigilx: { bg: "#0c0507", fg: "#ffe9ec", accent: "#ff2040", sub: "#a98a90" },
  angel: { bg: "#f4f1ea", fg: "#26221c", accent: "#b98a1c", sub: "#7a7264" },
  rage: { bg: "#140b06", fg: "#fff1e6", accent: "#ff6a00", sub: "#b09a88" },
  spin: { bg: "#0a0618", fg: "#ede9fe", accent: "#a78bfa", sub: "#8b7fb8" },
  wave: { bg: "#06202b", fg: "#e0f7ff", accent: "#22d3ee", sub: "#7fb3c8" },
  flicker: { bg: "#12060f", fg: "#ffe4f6", accent: "#ff4fc3", sub: "#b07fa5" },
  pop: { bg: "#191024", fg: "#ffffff", accent: "#ffb340", sub: "#b3a1d6" },
  gradient: { bg: "#1c0f14", fg: "#fff4e0", accent: "#ff8a5c", sub: "#c09a8a" },
};

export type LyricsCardModel = {
  title: string;
  artist: string;
  lines: string[];
  theme: GeniusCardTheme;
  credit: string;
};

/**
 * Build the share-card content: the chosen lyric lines (or the first
 * four), the song credit and the style's colours. The component draws
 * this onto a canvas and downloads the PNG.
 */
export function lyricsCardModel(payload: GeniusPayload, lineIndexes?: number[]): LyricsCardModel {
  const picked =
    lineIndexes && lineIndexes.length
      ? lineIndexes.filter((i) => i >= 0 && i < payload.lines.length).slice(0, 6).map((i) => payload.lines[i].text)
      : payload.lines.slice(0, 4).map((l) => l.text);
  return {
    title: payload.songTitle || "Untitled",
    artist: payload.songArtist || "",
    lines: picked.length ? picked : ["…"],
    theme: GENIUS_CARD_THEMES[payload.style] ?? GENIUS_CARD_THEMES.minimal,
    credit: "Nexus Genius",
  };
}

/* ── Genius search over loaded profiles ─────────────────────────────── */

export type GeniusSearchHit = {
  userId: string;
  kind: "song" | "lyric" | "showcase";
  title: string;
  artist: string;
  /** The matching lyric line, for kind "lyric". */
  line?: string;
};

type ProfileLike = {
  id: string;
  appearance?: Record<string, unknown> | null;
};

/**
 * Search the Genius pages of the profiles the app has already loaded
 * (the same corpus the People search uses — it cannot see profiles that
 * were never loaded, and the UI says so). Matches song title/artist,
 * showcase entries and individual lyric lines.
 */
export function searchGeniusProfiles(profiles: ProfileLike[], query: string, limit = 12): GeniusSearchHit[] {
  const q = (query ?? "").trim().toLowerCase();
  if (q.length < 2) return [];
  const hits: GeniusSearchHit[] = [];
  for (const p of profiles) {
    if (hits.length >= limit) break;
    const g = geniusFromAppearance(p.appearance);
    const titleHit = g.songTitle.toLowerCase().includes(q) || g.songArtist.toLowerCase().includes(q);
    if (titleHit && (g.songTitle || g.songArtist)) {
      hits.push({ userId: p.id, kind: "song", title: g.songTitle || "Profile song", artist: g.songArtist });
      continue;
    }
    const show = g.showcase.find((s) => s.title.toLowerCase().includes(q) || s.artist.toLowerCase().includes(q));
    if (show) {
      hits.push({ userId: p.id, kind: "showcase", title: show.title, artist: show.artist });
      continue;
    }
    const line = g.lines.find((l) => l.text.toLowerCase().includes(q));
    if (line) hits.push({ userId: p.id, kind: "lyric", title: g.songTitle || "Lyrics", artist: g.songArtist, line: line.text });
  }
  return hits;
}

/* ── artist claim + releases snapshot ───────────────────────────────── */

/** The minimal release shape the claim/snapshot helpers need (DistRelease satisfies it). */
export type ClaimReleaseLike = {
  id: string;
  title: string;
  primary_artist_name: string;
  release_type: string;
  release_date: string;
  status: string;
  store_links?: Record<string, string> | null;
};

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Can this account claim `artistName`? Yes when one of ITS OWN releases
 * carries that exact primary artist name. `releases` must be the
 * account's own list (listReleases() already scopes to the owner).
 * Returns the backing release, or null.
 */
export function claimBackingRelease<T extends ClaimReleaseLike>(releases: T[], artistName: string): T | null {
  const want = (artistName ?? "").trim();
  if (!want) return null;
  return releases.find((r) => sameName(r.primary_artist_name, want)) ?? null;
}

/** Distinct artist names across the account's own releases (for the claim picker). */
export function claimableArtistNames(releases: ClaimReleaseLike[]): string[] {
  const seen = new Map<string, string>();
  for (const r of releases) {
    const name = (r.primary_artist_name ?? "").trim();
    if (name && !seen.has(name.toLowerCase())) seen.set(name.toLowerCase(), name);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

/**
 * Snapshot the claimed artist's releases for the public Genius page,
 * newest first. Artwork URLs are resolved by the caller (they need the
 * storage signer) and passed in by release id.
 */
export function snapshotReleases(
  releases: ClaimReleaseLike[],
  artistName: string,
  artworkByReleaseId: Record<string, string | null> = {},
): GeniusReleaseSnap[] {
  return releases
    .filter((r) => sameName(r.primary_artist_name, artistName))
    .slice()
    .sort((a, b) => String(b.release_date).localeCompare(String(a.release_date)))
    .slice(0, 12)
    .map((r) => ({
      id: r.id,
      title: r.title,
      artist: r.primary_artist_name,
      type: r.release_type,
      date: r.release_date,
      status: r.status,
      artworkUrl: artworkByReleaseId[r.id] ?? null,
      storeLinks: { ...(r.store_links ?? {}) },
    }));
}
