/** Live follower counts for a Nexus Link page. Parsers only; the route does the fetches. */

export type SocialPlatform = "instagram" | "tiktok" | "soundcloud" | "x" | "youtube" | "github" | "bluesky" | "mastodon";

export type SocialTarget = {
  platform: SocialPlatform;
  label: string;
  handle: string;
  url: string;
};

const LABELS: Record<SocialPlatform, string> = {
  instagram: "Instagram",
  tiktok: "TikTok",
  soundcloud: "SoundCloud",
  x: "X",
  youtube: "YouTube",
  github: "GitHub",
  bluesky: "Bluesky",
  mastodon: "Mastodon",
};

const SKIP = new Set(["p", "reel", "reels", "stories", "explore", "share", "intent", "i", "home", "search", "watch", "playlist", "channel", "sets", "tracks", "popular", "discover"]);

function cleanHandle(raw: string) {
  return raw.replace(/^@/, "").trim().slice(0, 80);
}

function hostOf(url: string) {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return { host: u.hostname.replace(/^www\./, "").toLowerCase(), parts: u.pathname.split("/").filter(Boolean) };
  } catch {
    return null;
  }
}

/** Public https hosts only. Blocks localhost and raw IPs so a bio link cannot point the server at itself. */
export function publicHttpsHost(host: string) {
  const h = host.toLowerCase();
  if (!h || h === "localhost" || h.endsWith(".local") || h.endsWith(".internal")) return false;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(":")) return false;
  return true;
}

export function socialTargets(links: { url?: string | null; type?: string | null }[]): SocialTarget[] {
  const out: SocialTarget[] = [];
  const seen = new Set<string>();
  for (const link of links) {
    const raw = (link.url || "").trim();
    const parsed = hostOf(raw);
    if (!parsed || !publicHttpsHost(parsed.host)) continue;
    const type = (link.type || "").toLowerCase();
    const target = classify(parsed.host, parsed.parts, type, raw);
    if (!target) continue;
    const key = `${target.platform}:${target.handle.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(target);
    if (out.length >= 8) break;
  }
  return out;
}

function classify(host: string, parts: string[], type: string, url: string): SocialTarget | null {
  const first = cleanHandle(parts[0] || "");
  const second = cleanHandle(parts[1] || "");
  if ((host === "instagram.com" || type === "instagram") && first && !SKIP.has(first.toLowerCase())) {
    return row("instagram", first, `https://instagram.com/${encodeURIComponent(first)}`);
  }
  if ((host === "tiktok.com" || type === "tiktok") && (parts[0] || "").startsWith("@")) {
    return row("tiktok", cleanHandle(parts[0]), `https://www.tiktok.com/@${encodeURIComponent(cleanHandle(parts[0]))}`);
  }
  if ((host === "soundcloud.com" || type === "soundcloud") && first && !SKIP.has(first.toLowerCase())) {
    return row("soundcloud", first, `https://soundcloud.com/${encodeURIComponent(first)}`);
  }
  if ((host === "x.com" || host === "twitter.com" || type === "x") && first && !SKIP.has(first.toLowerCase())) {
    return row("x", first, `https://x.com/${encodeURIComponent(first)}`);
  }
  if ((host === "github.com" || type === "github") && first && !SKIP.has(first.toLowerCase()) && !first.includes(".")) {
    return row("github", first, `https://github.com/${encodeURIComponent(first)}`);
  }
  if ((host === "bsky.app" || type === "bluesky") && parts[0] === "profile" && second) {
    return row("bluesky", second, `https://bsky.app/profile/${encodeURIComponent(second)}`);
  }
  if ((host === "youtube.com" || host === "m.youtube.com" || type === "youtube") && (parts[0] || "").startsWith("@")) {
    const handle = cleanHandle(parts[0]);
    return row("youtube", handle, `https://www.youtube.com/@${encodeURIComponent(handle)}`);
  }
  const mastodonHost = type === "mastodon" || host.includes("mastodon") || host === "mstdn.social" || host === "mas.to";
  if (mastodonHost && (parts[0] || "").startsWith("@")) {
    const handle = cleanHandle(parts[0]);
    return row("mastodon", `${handle}@${host}`, `https://${host}/@${encodeURIComponent(handle)}`);
  }
  return null;
}

function row(platform: SocialPlatform, handle: string, url: string): SocialTarget {
  return { platform, label: LABELS[platform], handle, url };
}

export function formatCount(n: number) {
  if (!Number.isFinite(n) || n < 0) return null;
  const v = Math.round(n);
  if (v < 10_000) return v.toLocaleString("en-US");
  if (v < 1_000_000) return `${trimNum(v / 1000)}K`;
  if (v < 1_000_000_000) return `${trimNum(v / 1_000_000)}M`;
  return `${trimNum(v / 1_000_000_000)}B`;
}

function trimNum(n: number) {
  return (Math.round(n * 10) / 10).toString().replace(/\.0$/, "");
}

export function parseCompactCount(text: string) {
  const m = text.replace(/,/g, "").match(/(\d+(?:\.\d+)?)\s*([KMB])?/i);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n)) return null;
  const unit = (m[2] || "").toUpperCase();
  const mul = unit === "K" ? 1_000 : unit === "M" ? 1_000_000 : unit === "B" ? 1_000_000_000 : 1;
  return Math.round(n * mul);
}

function num(value: unknown) {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

export function readCount(platform: SocialPlatform, body: string): number | null {
  const text = body.slice(0, 1_500_000);
  try {
    if (platform === "github") return num(JSON.parse(text).followers);
    if (platform === "bluesky") return num(JSON.parse(text).followersCount);
    if (platform === "mastodon") return num(JSON.parse(text).followers_count);
    if (platform === "x") {
      const data = JSON.parse(text);
      const row = Array.isArray(data) ? data[0] : data;
      return num(row?.followers_count ?? row?.followers);
    }
    if (platform === "instagram") {
      const data = JSON.parse(text);
      return num(data?.data?.user?.edge_followed_by?.count ?? data?.follower_count);
    }
  } catch {
    /* html below */
  }
  if (platform === "tiktok") {
    const m = text.match(/"followerCount"\s*:\s*(\d+)/);
    return m ? num(m[1]) : null;
  }
  if (platform === "soundcloud") {
    const m = text.match(/"followers_count"\s*:\s*(\d+)/);
    return m ? num(m[1]) : null;
  }
  if (platform === "youtube") {
    const m = text.match(/"subscriberCountText"\s*:\s*\{\s*"simpleText"\s*:\s*"([^"]+)"/) || text.match(/([\d.,]+\s*[KMB]?)\s+subscribers/i);
    return m ? parseCompactCount(m[1]) : null;
  }
  if (platform === "instagram") {
    const m = text.match(/"edge_followed_by"\s*:\s*\{\s*"count"\s*:\s*(\d+)/);
    return m ? num(m[1]) : null;
  }
  return null;
}
