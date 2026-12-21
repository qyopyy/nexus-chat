import { createClient } from "@supabase/supabase-js";
import { callShare, renderShare, type ShareInfo } from "@/lib/sharePage";
import { isShortCode } from "@/lib/shortLinks";

export const dynamic = "force-dynamic";

/**
 * Short links (nexusproject.cc/s/<code>) share this path with vault share
 * pages: codes are 5–10 chars, share tokens are hex and 16+ chars, so a
 * token is only treated as a short code when a short_links row matches.
 * Resolving goes through the resolve_short_link RPC, which counts the
 * click. Any failure (migration not applied yet, unknown code) falls
 * through to the share page exactly as before.
 */
async function resolveShortLink(token: string): Promise<string | null> {
  if (!isShortCode(token)) return null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "";
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
  if (!url || !key) return null;
  try {
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await db.rpc("resolve_short_link", { p_code: token });
    if (error || typeof data !== "string" || !data) return null;
    return data;
  } catch {
    return null;
  }
}

/** public vault share link: /s/<token> — or a Nexus short link: /s/<code> */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const target = await resolveShortLink(token);
  if (target) {
    return new Response(null, { status: 302, headers: { Location: target, "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
  }
  const info = (await callShare<ShareInfo>({ action: "info", token })) ?? { ok: false, reason: "missing" };
  return new Response(renderShare(token, info), { status: info.ok ? 200 : 404, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
}
