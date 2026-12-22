import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/apiGuard";
import { cacheGet, cacheSet } from "@/lib/serverCache";
import { GITHUB_COMMITS_URL, UPDATES_CACHE_MS, UPDATES_CDN_FALLBACK, UPDATES_CDN_OK, fallbackFeed, shapeCommits, type UpdatesFeedBody } from "@/lib/updatesFeed";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Public Updates feed (1.49.0): the latest commits on the PUBLIC
 * qyopyy/nexus-chat repo, for the Updates tab. No token — the repo is
 * public. GitHub's unauthenticated budget is 60 req/h per IP, so responses
 * are cached 5 min in the shared server cache AND at the CDN edge
 * (s-maxage + stale-while-revalidate): real origin traffic is a handful of
 * calls per hour no matter how many people keep the tab open. On any
 * GitHub failure (offline, rate limit, bad payload) the route still
 * answers 200 with githubOk:false and an empty list — the tab then shows
 * the release timeline only. Nothing is ever fabricated.
 */

const CACHE = "updates";
const KEY = "commits";
const TIMEOUT_MS = 8000;

export async function GET(req: NextRequest) {
  const limited = rateLimit(req, "updates", 60, 60_000);
  if (limited) return limited;

  const hit = cacheGet<UpdatesFeedBody>(CACHE, KEY, UPDATES_CACHE_MS);
  if (hit) {
    return NextResponse.json(hit, { headers: { "Cache-Control": hit.githubOk ? UPDATES_CDN_OK : UPDATES_CDN_FALLBACK } });
  }

  let body: UpdatesFeedBody;
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(GITHUB_COMMITS_URL, {
        signal: ctl.signal,
        headers: { accept: "application/vnd.github+json", "user-agent": "nexus-chat-updates" },
      });
      if (!res.ok) throw new Error(`github ${res.status}`);
      const commits = shapeCommits(await res.json());
      body = { ok: true, githubOk: true, commits, at: Date.now() };
    } finally {
      clearTimeout(t);
    }
  } catch {
    body = fallbackFeed();
  }
  // Only successful feeds enter the 5-min server cache; a fallback body is
  // held just 60 s at the CDN edge so a recovered GitHub shows up quickly.
  if (body.githubOk) cacheSet(CACHE, KEY, body);
  return NextResponse.json(body, { headers: { "Cache-Control": body.githubOk ? UPDATES_CDN_OK : UPDATES_CDN_FALLBACK } });
}
