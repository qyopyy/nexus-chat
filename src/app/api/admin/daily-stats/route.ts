import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  budapestDayRange,
  budapestToday,
  checkStatsAuth,
  isValidStatsDate,
  shapeDailyStats,
  type TakedownRow,
} from "@/lib/dailyStats";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Protected daily aggregates for the 23:50 server report (HQ item 19).
 *
 *   GET /api/admin/daily-stats?date=YYYY-MM-DD
 *   Authorization: Bearer <NEXUS_STATS_TOKEN>
 *
 * `date` is a Europe/Budapest calendar day (default: today there).
 * Returns counts only — no message contents, emails or usernames.
 * Martin: set NEXUS_STATS_TOKEN in Vercel env (and SUPABASE_SERVICE_ROLE_KEY,
 * already used by other server routes); share the same token with Muse via
 * secure vault so the nightly report can call this. Without the token env
 * var the endpoint answers 503 and is never public.
 */
export async function GET(req: Request) {
  const auth = checkStatsAuth(req.headers.get("authorization"), process.env.NEXUS_STATS_TOKEN);
  if (!auth.ok) {
    return NextResponse.json(
      { error: auth.error },
      { status: auth.status, headers: { "Cache-Control": "no-store" } },
    );
  }

  const url = new URL(req.url);
  const dateParam = url.searchParams.get("date");
  const date = dateParam ?? budapestToday();
  if (!isValidStatsDate(date)) {
    return NextResponse.json(
      { error: "date must be YYYY-MM-DD" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!supabaseUrl || !serviceKey) {
    return NextResponse.json(
      { error: "stats database not configured" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  const db = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { startUtc: start, endUtc: end } = budapestDayRange(date);
  const notes: string[] = [];
  const AUTHOR_CAP = 50000;

  const [
    messagesCount,
    authors,
    signups,
    totalUsers,
    totalMessages,
    devices,
    takedownsCreated,
    takedownsUpdated,
  ] = await Promise.all([
    db.from("messages").select("id", { count: "exact", head: true })
      .gte("created_at", start).lt("created_at", end),
    db.from("messages").select("author_id")
      .gte("created_at", start).lt("created_at", end).limit(AUTHOR_CAP),
    db.from("profiles").select("id")
      .gte("created_at", start).lt("created_at", end).limit(AUTHOR_CAP),
    db.from("profiles").select("id", { count: "exact", head: true }),
    db.from("messages").select("id", { count: "exact", head: true }),
    db.from("nexus_handsets").select("user_id")
      .gte("last_seen", start).lt("last_seen", end).limit(AUTHOR_CAP),
    db.from("takedown_notices").select("id,status,created_at,updated_at")
      .gte("created_at", start).lt("created_at", end).limit(AUTHOR_CAP),
    db.from("takedown_notices").select("id,status,created_at,updated_at")
      .gte("updated_at", start).lt("updated_at", end).lt("created_at", start).limit(AUTHOR_CAP),
  ]);

  if (messagesCount.error || authors.error || signups.error) {
    return NextResponse.json(
      { error: "stats query failed" },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
  if ((authors.data?.length ?? 0) >= AUTHOR_CAP) {
    notes.push(`message author list capped at ${AUTHOR_CAP}; activeUsers may undercount`);
  }

  let deviceUserIds: string[] | null = null;
  if (devices.error) {
    notes.push("device activity unavailable (nexus_handsets query failed); activeUsers counts message authors + new signups only");
  } else {
    deviceUserIds = (devices.data ?? []).map((r) => r.user_id as string);
  }

  let takedownRows: TakedownRow[] | null = null;
  if (takedownsCreated.error || takedownsUpdated.error) {
    notes.push("takedown stats unavailable (takedown_notices query failed)");
  } else {
    takedownRows = [...(takedownsCreated.data ?? []), ...(takedownsUpdated.data ?? [])] as TakedownRow[];
  }

  const stats = shapeDailyStats({
    date,
    windowUtc: { start, end },
    messageAuthorIds: (authors.data ?? []).map((r) => r.author_id as string),
    deviceUserIds,
    newSignupIds: (signups.data ?? []).map((r) => r.id as string),
    messagesSent: messagesCount.count ?? 0,
    totalUsers: totalUsers.error ? null : totalUsers.count,
    totalMessages: totalMessages.error ? null : totalMessages.count,
    takedownRows,
    notes,
  });

  return NextResponse.json(stats, { headers: { "Cache-Control": "no-store" } });
}
