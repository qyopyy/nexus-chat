import { NextResponse } from "next/server";
import { randomInt } from "node:crypto";
import { rateLimit } from "@/lib/apiGuard";
import { authenticatedRequest } from "@/lib/soundcloudServer";
import { generateShortCode, isShortCode, isShortLinksSetupPending, validateShortUrl, type ShortLinkRow } from "@/lib/shortLinks";

/**
 * Link shortener API (Apps → Link shortener).
 *
 *   GET    /api/short-links          → my links (code, url, clicks)
 *   POST   /api/short-links { url }  → create nexusproject.cc/s/<code>
 *   DELETE /api/short-links?code=…   → delete one of my links
 *
 * Auth is the caller's Supabase session (Bearer), so RLS on public.short_links
 * scopes every row to its owner. Until the short_links migration is applied
 * the routes answer 503 { error: "setup-pending" } and the app keeps the
 * link in its on-device history instead of failing.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store" };

function setupPending() {
  return NextResponse.json({ error: "setup-pending" }, { status: 503, headers: noStore });
}

export async function GET(req: Request) {
  const auth = await authenticatedRequest(req);
  if (!auth) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: noStore });
  const { data, error } = await auth.client
    .from("short_links")
    .select("id, code, url, clicks, created_at")
    .eq("owner", auth.user.id)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) {
    if (isShortLinksSetupPending(error)) return setupPending();
    return NextResponse.json({ error: "Couldn't load your short links." }, { status: 500, headers: noStore });
  }
  return NextResponse.json({ links: (data ?? []) as ShortLinkRow[] }, { headers: noStore });
}

export async function POST(req: Request) {
  const limited = rateLimit(req, "short-links", 20, 10 * 60_000);
  if (limited) return limited;
  const auth = await authenticatedRequest(req);
  if (!auth) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: noStore });
  const body = (await req.json().catch(() => null)) as { url?: unknown } | null;
  const check = validateShortUrl(typeof body?.url === "string" ? body.url : "");
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400, headers: noStore });

  // A few tries against the unique-code constraint; collisions are ~impossible
  // at 56^7 but a retry is cheaper than an error the user has to act on.
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateShortCode(() => randomInt(0, 1_000_000) / 1_000_000);
    const { data, error } = await auth.client
      .from("short_links")
      .insert({ code, url: check.url, owner: auth.user.id })
      .select("id, code, url, clicks, created_at")
      .single();
    if (!error && data) return NextResponse.json({ link: data as ShortLinkRow }, { headers: noStore });
    if (error && isShortLinksSetupPending(error)) return setupPending();
    if (error && error.code !== "23505") {
      return NextResponse.json({ error: "Couldn't create that short link. Try again." }, { status: 500, headers: noStore });
    }
  }
  return NextResponse.json({ error: "Couldn't create that short link. Try again." }, { status: 500, headers: noStore });
}

export async function DELETE(req: Request) {
  const auth = await authenticatedRequest(req);
  if (!auth) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: noStore });
  const code = new URL(req.url).searchParams.get("code") ?? "";
  if (!isShortCode(code)) return NextResponse.json({ error: "That code isn't valid." }, { status: 400, headers: noStore });
  const { error } = await auth.client.from("short_links").delete().eq("code", code).eq("owner", auth.user.id);
  if (error) {
    if (isShortLinksSetupPending(error)) return setupPending();
    return NextResponse.json({ error: "Couldn't delete that link." }, { status: 500, headers: noStore });
  }
  return NextResponse.json({ ok: true }, { headers: noStore });
}
