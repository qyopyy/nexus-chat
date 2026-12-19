// Pure helpers for the Instant Spotify takedown box.
// No network and no secrets: the phone and the spotify edge function share this.

const ISRC = /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/;
const SPOTIFY_ID = /^[A-Za-z0-9]{22}$/;

export const SPOTIFY_PREMIUM_OWNER =
  "Spotify accepted the app keys, then refused this lookup. Development Mode requires an active Premium subscription on the Spotify account that owns the app. Saving a new client id or secret does not bypass that. Put Premium on that owner account (or use keys from an app whose owner already has Premium, or from an app Spotify has approved for extended quota), wait a few hours, then resolve the full open.spotify.com/track link again.";

const PREMIUM_OWNER = /active premium subscription required for the owner of the app/i;
const BRANCH_TAIL = /(?:^|[&?])~?channel=|_branch_match_id=|(?:^|[&?])feature=organic|(?:^|[&?])dlsi=/i;

export type TakedownTarget = { url: string } | { isrc: string } | { error: string };

export type ClassifiedSpotify =
  | { ok: true; kind: "track" | "album" | "artist"; id: string }
  | { ok: true; kind: "isrc"; isrc: string }
  | { ok: false; reason: "empty" | "fragment" | "short" | "invalid"; message: string };

function decodePaste(raw: string) {
  let text = raw.trim();
  for (let i = 0; i < 2; i++) {
    if (!/%[0-9A-Fa-f]{2}/.test(text)) break;
    try {
      const next = decodeURIComponent(text);
      if (next === text) break;
      text = next;
    } catch {
      break;
    }
  }
  return text;
}

/** Pull a catalog id out of a paste, including a URL-encoded canonical link buried in a Branch share. */
export function classifyTakedownQuery(raw: string): ClassifiedSpotify {
  const original = String(raw ?? "").trim();
  if (!original) return { ok: false, reason: "empty", message: "Paste a Spotify track link or ISRC" };
  const text = decodePaste(original);

  const uri = text.match(/spotify:(track|album|artist):([A-Za-z0-9]{22})\b/i);
  if (uri && SPOTIFY_ID.test(uri[2])) return { ok: true, kind: uri[1].toLowerCase() as "track" | "album" | "artist", id: uri[2] };

  const web = text.match(/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(track|album|artist)\/([A-Za-z0-9]{22})\b/i);
  if (web && SPOTIFY_ID.test(web[2])) return { ok: true, kind: web[1].toLowerCase() as "track" | "album" | "artist", id: web[2] };

  if (/spotify\.link|spotify\.app\.link|open\.spotify\.com\/link\//i.test(text)) {
    return { ok: false, reason: "short", message: "That is a Spotify short link. Open it, then paste the full address that starts with https://open.spotify.com/track/." };
  }
  if (BRANCH_TAIL.test(original) || BRANCH_TAIL.test(text)) {
    return {
      ok: false,
      reason: "fragment",
      message: "This is the tail of an Instagram share link, not a Spotify track. Paste the full link that starts with https://open.spotify.com/track/.",
    };
  }

  const isrc = original.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (ISRC.test(isrc)) return { ok: true, kind: "isrc", isrc };
  return { ok: false, reason: "invalid", message: "Paste a full open.spotify.com/track/… link or a 12-character ISRC. This text is neither." };
}

/** What takedown_lookup should send to Spotify. Artist profiles and share-link tails are refused before any API call. */
export function takedownTarget(raw: string): TakedownTarget {
  const parsed = classifyTakedownQuery(raw);
  if (!parsed.ok) return { error: parsed.message };
  if (parsed.kind === "artist") return { error: "Paste a Spotify track or album link, not an artist profile." };
  if (parsed.kind === "isrc") return { isrc: parsed.isrc };
  return { url: `https://open.spotify.com/${parsed.kind}/${parsed.id}` };
}

/** Rewrite Spotify's premium-owner 403. Returns null for any other failure so the caller keeps its own text. */
export function explainSpotifyFailure(status: number, body: string): string | null {
  const text = String(body ?? "").slice(0, 500);
  if ((status === 403 || status === 0) && PREMIUM_OWNER.test(text)) return SPOTIFY_PREMIUM_OWNER;
  if (/invalid_client/i.test(text)) {
    return "Spotify rejected the client id or secret. Re-save SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET as secrets on the Supabase spotify function, then try again.";
  }
  return null;
}

export function explainSpotifyMessage(message: string) {
  return explainSpotifyFailure(0, message) ?? message;
}

export type SpotifyAppPair = { id: string; secret: string; source: "takedown-env" | "takedown-vault" | "app" };

function completePair(id?: string | null, secret?: string | null) {
  const a = String(id ?? "").trim();
  const b = String(secret ?? "").trim();
  return a && b ? { id: a, secret: b } : null;
}

/** Takedown uses its own app when that pair is set, then the vault pair, then the general Spotify app. A half-filled pair is ignored. */
export function pickTakedownCredentials(
  env: { takedownId?: string | null; takedownSecret?: string | null; id?: string | null; secret?: string | null },
  vault: { id?: string | null; secret?: string | null } | null,
): SpotifyAppPair | null {
  const dedicated = completePair(env.takedownId, env.takedownSecret);
  if (dedicated) return { ...dedicated, source: "takedown-env" };
  const stored = completePair(vault?.id, vault?.secret);
  if (stored) return { ...stored, source: "takedown-vault" };
  const app = completePair(env.id, env.secret);
  if (app) return { ...app, source: "app" };
  return null;
}
