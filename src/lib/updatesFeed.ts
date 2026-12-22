// Updates tab feed (pure): shaping for the public GitHub commits feed that
// /api/updates serves and the Updates hub renders. The repo is public, so the
// feed needs no token; the route caches server-side (5 min) + at the CDN so
// the unauthenticated GitHub budget (60 req/h per IP) is never approached —
// in practice the origin sees a handful of calls per hour total.
//
// Shaping rules: a commit row shows the FIRST line of the message, the short
// (7-char) sha, the author (GitHub login when linked, else the git author
// name, else "Unknown"), the commit time and a link to the commit. Anything
// malformed is dropped, never guessed at. When GitHub is unreachable the
// route returns githubOk:false with an empty list and the hub falls back to
// the release timeline only — no invented commits, ever.

export type UpdateCommit = {
  sha: string;
  shortSha: string;
  /** first line of the commit message */
  title: string;
  author: string;
  /** ISO timestamp of the commit */
  at: string;
  url: string;
};

export const COMMITS_PER_FEED = 30;
export const UPDATES_CACHE_MS = 5 * 60_000;
/** CDN header for a healthy feed: 5 min fresh + 10 min stale-while-revalidate. */
export const UPDATES_CDN_OK = "public, s-maxage=300, stale-while-revalidate=600";
/** CDN header for the fallback body: retry soon so recovery is quick. */
export const UPDATES_CDN_FALLBACK = "public, s-maxage=60, stale-while-revalidate=120";

export const GITHUB_COMMITS_URL = "https://api.github.com/repos/qyopyy/nexus-chat/commits?per_page=30";

type RawCommit = {
  sha?: unknown;
  html_url?: unknown;
  commit?: { message?: unknown; author?: { name?: unknown; date?: unknown } | null } | null;
  author?: { login?: unknown } | null;
};

const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** Shape the GitHub commits API payload into feed rows. Non-arrays → []. */
export function shapeCommits(json: unknown): UpdateCommit[] {
  if (!Array.isArray(json)) return [];
  const out: UpdateCommit[] = [];
  for (const raw of json as RawCommit[]) {
    const sha = str(raw?.sha);
    const message = str(raw?.commit?.message);
    const at = str(raw?.commit?.author?.date);
    if (!sha || !message || !at || Number.isNaN(Date.parse(at))) continue;
    const title = message.split("\n")[0].trim();
    if (!title) continue;
    const login = str(raw?.author?.login);
    const name = str(raw?.commit?.author?.name);
    out.push({
      sha,
      shortSha: sha.slice(0, 7),
      title,
      author: login || name || "Unknown",
      at,
      url: str(raw?.html_url) || `https://github.com/qyopyy/nexus-chat/commit/${sha}`,
    });
    if (out.length >= COMMITS_PER_FEED) break;
  }
  return out;
}

export type UpdatesFeedBody = {
  ok: true;
  githubOk: boolean;
  commits: UpdateCommit[];
  /** epoch ms the body was produced (server time) */
  at: number;
};

/** The body the route serves when GitHub can't be reached: timeline only. */
export function fallbackFeed(now = Date.now()): UpdatesFeedBody {
  return { ok: true, githubOk: false, commits: [], at: now };
}

/** "just now" / "12 min ago" / "3 h ago" / "2 d ago" for an ISO timestamp. */
export function relTime(iso: string, now = Date.now()): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}
