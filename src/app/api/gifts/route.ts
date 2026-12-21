import { NextResponse } from "next/server";
import { rateLimit } from "@/lib/apiGuard";
import { authenticatedRequest } from "@/lib/soundcloudServer";
import { GIFT_PREMIUM_TIER, giftForDay, isGiftsSetupPending, makeSerial } from "@/lib/christmasGifts";

/**
 * Christmas gifts API (Apps → Christmas Gifts).
 *
 *   GET  /api/gifts            → my claims + token inventory
 *   POST /api/gifts { day }    → claim a December door (once per day, atomic
 *                                via the claim_daily_gift RPC; the reward is
 *                                the deterministic shared table, re-derived
 *                                here server-side from the caller's id)
 *
 * Auth is the caller's Supabase session (Bearer); RLS scopes reads to the
 * owner and the RPC enforces once-per-day. Until the christmas_gifts
 * migration is applied the routes answer 503 { error: "setup-pending" } and
 * the app keeps claims in on-device storage instead of failing.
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
  const [claims, tokens] = await Promise.all([
    auth.client.from("gift_claims").select("day, premium_days, claimed_at").eq("user_id", auth.user.id).order("day"),
    auth.client.from("gift_tokens").select("serial, rarity, emoji, name, source, day, created_at").eq("owner", auth.user.id).order("created_at", { ascending: false }).limit(200),
  ]);
  if (claims.error || tokens.error) {
    if (isGiftsSetupPending(claims.error ?? tokens.error)) return setupPending();
    return NextResponse.json({ error: "Couldn't load your gifts." }, { status: 500, headers: noStore });
  }
  return NextResponse.json({ claims: claims.data ?? [], tokens: tokens.data ?? [] }, { headers: noStore });
}

export async function POST(req: Request) {
  const limited = rateLimit(req, "gifts-claim", 40, 10 * 60_000);
  if (limited) return limited;
  const auth = await authenticatedRequest(req);
  if (!auth) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: noStore });
  const body = (await req.json().catch(() => null)) as { day?: unknown } | null;
  const day = typeof body?.day === "number" ? Math.floor(body.day) : NaN;
  if (!Number.isFinite(day) || day < 1 || day > 31) {
    return NextResponse.json({ error: "Bad gift day." }, { status: 400, headers: noStore });
  }
  // Re-derive the reward server-side from the shared deterministic table —
  // the client never gets to name its own premium days or rarity.
  const reward = giftForDay(day, auth.user.id);
  const serial = makeSerial(`${auth.user.id}:calendar:${day}:srv`);
  const { data, error } = await auth.client.rpc("claim_daily_gift", {
    p_day: day,
    p_premium_days: reward.premiumDays,
    p_tier: GIFT_PREMIUM_TIER,
    p_rarity: reward.rarity,
    p_emoji: reward.emoji,
    p_name: reward.tokenName,
    p_serial: serial,
  });
  if (error) {
    if (isGiftsSetupPending(error)) return setupPending();
    return NextResponse.json({ error: "Couldn't claim that gift." }, { status: 500, headers: noStore });
  }
  return NextResponse.json({ result: data, reward: { ...reward, serial } }, { headers: noStore });
}
