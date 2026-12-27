import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { authenticatedRequest } from "@/lib/soundcloudServer";
import { roleRank } from "@/lib/theme";

/**
 * Nexus Health API (Admin Panel → Health).
 *
 *   GET /api/admin/health
 *
 * Staff session only (rank >= 2, same gate as the Admin Panel). Counts are
 * aggregated server-side with the service role and returned as numbers
 * only — no message contents, emails or usernames, and the daily-stats
 * bearer token is never involved or exposed. Online users come from the
 * user_presence heartbeat mirror (status not offline + heartbeat inside
 * the last 3 minutes; heartbeats run every 60s).
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store" };

export async function GET(req: Request) {
  const auth = await authenticatedRequest(req);
  if (!auth) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: noStore });
  const { data: me } = await auth.client.from("profiles").select("site_role").eq("id", auth.user.id).maybeSingle();
  if (roleRank(me?.site_role) < 2) {
    return NextResponse.json({ error: "Staff only." }, { status: 403, headers: noStore });
  }

  const started = Date.now();
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

  // Domain + DB liveness, same probe as /api/health.
  let db: "ok" | "skip" | "down" = "skip";
  let domainMs: number | null = null;
  if (supabaseUrl) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 2500);
      const probeStart = Date.now();
      const r = await fetch(`${supabaseUrl.replace(/\/$/, "")}/auth/v1/health`, {
        signal: ctrl.signal,
        headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "" },
      }).catch(() => null);
      clearTimeout(t);
      domainMs = Date.now() - probeStart;
      db = r && r.status < 500 ? "ok" : "down";
    } catch {
      db = "down";
    }
  }

  let counts: { totalUsers: number | null; totalMessages: number | null; messagesToday: number | null; onlineUsers: number | null; signupsToday: number | null } = {
    totalUsers: null,
    totalMessages: null,
    messagesToday: null,
    onlineUsers: null,
    signupsToday: null,
  };
  if (supabaseUrl && serviceKey) {
    const db2 = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const dayStart = new Date();
    dayStart.setHours(0, 0, 0, 0);
    const since = new Date(Date.now() - 3 * 60_000).toISOString();
    const [users, messages, msgToday, online, signups] = await Promise.all([
      db2.from("profiles").select("id", { count: "exact", head: true }),
      db2.from("messages").select("id", { count: "exact", head: true }),
      db2.from("messages").select("id", { count: "exact", head: true }).gte("created_at", dayStart.toISOString()),
      db2.from("user_presence").select("user_id", { count: "exact", head: true }).neq("status", "offline").gte("updated_at", since),
      db2.from("profiles").select("id", { count: "exact", head: true }).gte("created_at", dayStart.toISOString()),
    ]);
    counts = {
      totalUsers: users.count ?? null,
      totalMessages: messages.count ?? null,
      messagesToday: msgToday.count ?? null,
      onlineUsers: online.count ?? null,
      signupsToday: signups.count ?? null,
    };
  }

  // Upstream configuration presence (nightly 2026-12-28): booleans
  // only — which outside services this server is wired for. A key's
  // value is never read into the response; presence is all the Admin
  // health card and the founder launch checklist need.
  const upstreams = {
    anthropic: !!process.env.ANTHROPIC_API_KEY,
    giphy: !!process.env.GIPHY_API_KEY,
    cobalt: !!process.env.COBALT_API_URL,
    resend: !!process.env.RESEND_API_KEY,
    turnStatic: !!(process.env.NEXT_PUBLIC_TURN_URL && process.env.NEXT_PUBLIC_TURN_CREDENTIAL),
    turnSecret: !!process.env.TURN_SECRET,
  };

  return NextResponse.json(
    {
      ok: db !== "down",
      at: new Date().toISOString(),
      build: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || "dev",
      processUptimeSec: Math.round(process.uptime()),
      serverLatencyMs: Date.now() - started,
      db,
      dbLatencyMs: domainMs,
      upstreams,
      ...counts,
    },
    { headers: noStore },
  );
}
