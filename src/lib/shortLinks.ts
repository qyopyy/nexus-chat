/**
 * Nexus Link shortener — pure helpers plus the on-device history.
 *
 * Short links look like nexusproject.cc/s/<code> and are served by the
 * existing /s/[token] route: short codes are 5–10 chars while vault share
 * tokens are hex and 16+ chars, so the two never collide. Server rows live
 * in public.short_links (see supabase/migrations/20261221234500_short_links.sql);
 * until that migration is applied, creations stay in the local history
 * below and the UI says setup is pending.
 */

/** Unambiguous base-56: no 0/O, 1/l/I — codes survive being read aloud. */
export const SHORT_CODE_ALPHABET = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const SHORT_CODE_LENGTH = 7;
export const SHORT_URL_MAX = 2048;

export function generateShortCode(rand: () => number = Math.random, length: number = SHORT_CODE_LENGTH): string {
  const n = Math.max(4, Math.min(12, Math.floor(length) || SHORT_CODE_LENGTH));
  let out = "";
  for (let i = 0; i < n; i++) {
    const r = rand();
    const idx = Math.floor((Number.isFinite(r) ? Math.min(Math.max(r, 0), 0.999999999) : 0) * SHORT_CODE_ALPHABET.length);
    out += SHORT_CODE_ALPHABET[idx];
  }
  return out;
}

export function isShortCode(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{5,10}$/.test(value);
}

export type ShortUrlCheck = { ok: true; url: string } | { ok: false; error: string };

/**
 * Validate a URL someone wants to shorten. Only http(s) can be shortened
 * (no javascript:/data:/file: open-redirect tricks), embedded credentials
 * are refused, and links that already point at a Nexus short link are
 * refused so redirects can never loop.
 */
export function validateShortUrl(raw: string): ShortUrlCheck {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return { ok: false, error: "Paste a link to shorten." };
  if (trimmed.length > SHORT_URL_MAX) return { ok: false, error: "That link is too long to shorten." };
  if (/\s/.test(trimmed)) return { ok: false, error: "That link contains spaces — copy the full address." };
  const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) ? trimmed : `https://${trimmed}`;
  let u: URL;
  try {
    u = new URL(withScheme);
  } catch {
    return { ok: false, error: "That doesn't look like a valid link." };
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    return { ok: false, error: "Only http:// and https:// links can be shortened." };
  }
  if (u.username || u.password) return { ok: false, error: "Remove the username/password from that link first." };
  if (!u.hostname || (!u.hostname.includes(".") && u.hostname !== "localhost")) {
    return { ok: false, error: "That link has no real host name." };
  }
  if (/(^|\.)nexusproject\.cc$/i.test(u.hostname) && /^\/s(\/|$)/.test(u.pathname)) {
    return { ok: false, error: "That's already a Nexus short link." };
  }
  return { ok: true, url: u.href };
}

export function shortLinkUrl(code: string, origin: string): string {
  return `${origin.replace(/\/+$/, "")}/s/${code}`;
}

/** True when a Supabase error means the short_links migration is not applied yet. */
export function isShortLinksSetupPending(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: string; message?: string };
  if (e.code === "42P01" || e.code === "PGRST205") return true;
  const msg = (e.message ?? "").toLowerCase();
  return msg.includes("short_links") && (msg.includes("does not exist") || msg.includes("schema cache") || msg.includes("not find") || msg.includes("setup-pending"));
}

export type ShortLinkRow = {
  id: string;
  code: string;
  url: string;
  clicks: number;
  created_at: string;
};

export type LocalShortLink = {
  code: string;
  url: string;
  clicks: number;
  createdAt: number;
  /** false while the server table is missing: kept on this device only */
  synced: boolean;
};

const LOCAL_KEY = "nexus.short-links.v1";
const LOCAL_CAP = 50;

export function loadLocalShortLinks(): LocalShortLink[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(LOCAL_KEY) || "[]") as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x): x is LocalShortLink => {
        if (!x || typeof x !== "object") return false;
        const o = x as Record<string, unknown>;
        return isShortCode(o.code) && typeof o.url === "string" && typeof o.createdAt === "number";
      })
      .map((x) => ({ code: x.code, url: x.url, clicks: Number.isFinite(x.clicks) ? x.clicks : 0, createdAt: x.createdAt, synced: x.synced === true }))
      .slice(0, LOCAL_CAP);
  } catch {
    return [];
  }
}

export function saveLocalShortLinks(list: LocalShortLink[]): void {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(list.slice(0, LOCAL_CAP)));
  } catch {
    /* private mode / quota: history is a convenience, never fatal */
  }
}

export function rememberShortLink(list: LocalShortLink[], entry: LocalShortLink): LocalShortLink[] {
  return [entry, ...list.filter((x) => x.code !== entry.code)].slice(0, LOCAL_CAP);
}

export function forgetShortLink(list: LocalShortLink[], code: string): LocalShortLink[] {
  return list.filter((x) => x.code !== code);
}

/** Server rows win (they carry live click counts); local-only rows stay visible below them. */
export function mergeShortLinks(local: LocalShortLink[], rows: ShortLinkRow[]): LocalShortLink[] {
  const fromServer: LocalShortLink[] = rows
    .filter((r) => isShortCode(r.code) && typeof r.url === "string")
    .map((r) => ({ code: r.code, url: r.url, clicks: r.clicks || 0, createdAt: Date.parse(r.created_at) || 0, synced: true }));
  const serverCodes = new Set(fromServer.map((x) => x.code));
  return [...fromServer, ...local.filter((x) => !serverCodes.has(x.code))].slice(0, LOCAL_CAP);
}
