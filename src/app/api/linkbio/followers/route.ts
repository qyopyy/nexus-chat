import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/apiGuard";
import { linkSecurityHeaders } from "@/lib/linkProtect";
import { formatCount, publicHttpsHost, readCount, socialTargets, type SocialPlatform, type SocialTarget } from "@/lib/followerCounts";

export const dynamic = "force-dynamic";

type Row = { platform: SocialPlatform; label: string; handle: string; url: string; count: number | null; text: string | null };

const cache = new Map<string, { at: number; rows: Row[] }>();

/** Public follower counts for the social links on a Nexus Link page. */
export async function GET(req: NextRequest) {
  const limited = rateLimit(req, "linkbio-followers", 40, 60_000);
  if (limited) return new NextResponse(limited.body, { status: 429, headers: linkSecurityHeaders(limited.headers) });
  const u = req.nextUrl.searchParams.get("u")?.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 24);
  const headers = linkSecurityHeaders({ "Cache-Control": "no-store" });
  if (!u) return NextResponse.json({ rows: [] }, { status: 400, headers });
  const hit = cache.get(u);
  if (hit && Date.now() - hit.at < 60_000) return NextResponse.json({ rows: hit.rows }, { headers });
  try {
    const page = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/linkbio_public`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
        Authorization: `Bearer ${process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? ""}`,
      },
      body: JSON.stringify({ p_username: u }),
      cache: "no-store",
    });
    if (!page.ok) return NextResponse.json({ rows: [] }, { headers });
    const data = (await page.json()) as { locked?: boolean; suspended?: boolean; links?: { url?: string; type?: string }[] } | null;
    if (!data || data.locked || data.suspended) return NextResponse.json({ rows: [] }, { headers });
    const targets = socialTargets(data.links ?? []);
    const rows = await Promise.all(targets.map(async (target) => {
      const count = await pull(target).catch(() => null);
      return { platform: target.platform, label: target.label, handle: target.handle, url: target.url, count, text: count == null ? null : formatCount(count) };
    }));
    if (cache.size > 200) {
      const oldest = [...cache.entries()].sort((a, b) => a[1].at - b[1].at)[0];
      if (oldest) cache.delete(oldest[0]);
    }
    cache.set(u, { at: Date.now(), rows });
    return NextResponse.json({ rows }, { headers });
  } catch {
    return NextResponse.json({ rows: [] }, { headers });
  }
}

async function pull(target: SocialTarget): Promise<number | null> {
  const signal = AbortSignal.timeout(4500);
  const browser = { "User-Agent": "Mozilla/5.0", Accept: "text/html,application/json" };
  if (target.platform === "github") {
    const r = await fetch(`https://api.github.com/users/${encodeURIComponent(target.handle)}`, { signal, headers: { Accept: "application/vnd.github+json", "User-Agent": "NexusLink" } });
    return r.ok ? readCount("github", await r.text()) : null;
  }
  if (target.platform === "bluesky") {
    const r = await fetch(`https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=${encodeURIComponent(target.handle)}`, { signal, headers: { Accept: "application/json" } });
    return r.ok ? readCount("bluesky", await r.text()) : null;
  }
  if (target.platform === "mastodon") {
    const [user, host] = target.handle.split("@");
    if (!user || !host || !publicHttpsHost(host)) return null;
    const r = await fetch(`https://${host}/api/v1/accounts/lookup?acct=${encodeURIComponent(user)}`, { signal, headers: { Accept: "application/json" } });
    return r.ok ? readCount("mastodon", await r.text()) : null;
  }
  if (target.platform === "x") {
    const r = await fetch(`https://cdn.syndication.twimg.com/widgets/followbutton/info.json?screen_names=${encodeURIComponent(target.handle)}`, { signal, headers: { Accept: "application/json" } });
    return r.ok ? readCount("x", await r.text()) : null;
  }
  if (target.platform === "instagram") {
    const r = await fetch(`https://i.instagram.com/api/v1/users/web_profile_info/?username=${encodeURIComponent(target.handle)}`, {
      signal,
      headers: { ...browser, "x-ig-app-id": "936619743392459" },
    });
    return r.ok ? readCount("instagram", await r.text()) : null;
  }
  const r = await fetch(target.url, { signal, headers: browser, redirect: "follow" });
  if (!r.ok) return null;
  return readCount(target.platform, await r.text());
}
