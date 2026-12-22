import { renderTeamPage, teamNotFound, type TeamPreviewPage } from "@/lib/teamPage";

export const dynamic = "force-dynamic";

async function fetchPreview(code: string): Promise<TeamPreviewPage | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  try {
    const r = await fetch(`${url.replace(/\/$/, "")}/rest/v1/rpc/team_preview_by_code`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: key,
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({ p_code: code }),
      cache: "no-store",
    });
    if (!r.ok) return null;
    const j = (await r.json()) as TeamPreviewPage | null;
    if (!j || !j.id || !j.name) return null;
    return j;
  } catch {
    return null;
  }
}

/** Public team invite landing + OG embed: /team/<4-digit-code> */
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code: raw } = await params;
  const code = decodeURIComponent(raw || "").trim().replace(/[^0-9]/g, "").slice(0, 4);
  const origin = new URL(req.url).origin;
  const headers = { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
  if (!/^\d{4}$/.test(code)) {
    return new Response(teamNotFound(origin, raw || ""), { status: 404, headers });
  }
  const preview = await fetchPreview(code);
  if (!preview) return new Response(teamNotFound(origin, code), { status: 404, headers });
  return new Response(renderTeamPage(preview, origin), { status: 200, headers });
}
