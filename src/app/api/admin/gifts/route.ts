import { NextResponse } from "next/server";
import { rateLimit } from "@/lib/apiGuard";
import { authenticatedRequest } from "@/lib/soundcloudServer";
import { roleRank } from "@/lib/theme";
import { GIFT_PREMIUM_TIER, isGiftsSetupPending, makeSerial, rollAdminRarity, tokenFromPool, type GiftRarity } from "@/lib/christmasGifts";

/**
 * Admin presents (Admin Panel → Gift links tab → Christmas presents).
 *
 *   POST /api/admin/gifts { target, premiumDays, minRarity }
 *
 * Staff session only: the caller's profile must be rank >= 3 (admin /
 * owner / founder) — checked here against their profile and again inside
 * the admin_gift_present RPC (my_rank()), which also audit-logs the gift.
 * Admins gift UNLIMITED presents: no daily cap, by design. The only rate
 * limit is the generic anti-abuse one.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store" };
const RARITIES: GiftRarity[] = ["common", "rare", "epic", "legendary", "mythic"];

export async function POST(req: Request) {
  const limited = rateLimit(req, "admin-gifts", 120, 10 * 60_000);
  if (limited) return limited;
  const auth = await authenticatedRequest(req);
  if (!auth) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: noStore });

  const { data: me } = await auth.client.from("profiles").select("site_role").eq("id", auth.user.id).maybeSingle();
  if (roleRank(me?.site_role) < 3) {
    return NextResponse.json({ error: "Admins only." }, { status: 403, headers: noStore });
  }

  const body = (await req.json().catch(() => null)) as { target?: unknown; premiumDays?: unknown; minRarity?: unknown } | null;
  const target = typeof body?.target === "string" ? body.target : "";
  const premiumDays = typeof body?.premiumDays === "number" ? Math.min(365, Math.max(0, Math.floor(body.premiumDays))) : 0;
  const minRarity = RARITIES.includes(body?.minRarity as GiftRarity) ? (body!.minRarity as GiftRarity) : "rare";
  if (!target || target === auth.user.id) {
    return NextResponse.json({ error: "Pick someone else to gift." }, { status: 400, headers: noStore });
  }

  const rarity = rollAdminRarity(minRarity);
  const token = tokenFromPool(rarity);
  const serial = makeSerial(`${auth.user.id}:admin:${target}:${Date.now()}`);
  const { data, error } = await auth.client.rpc("admin_gift_present", {
    p_target: target,
    p_premium_days: premiumDays,
    p_tier: GIFT_PREMIUM_TIER,
    p_rarity: rarity,
    p_emoji: token.emoji,
    p_name: token.name,
    p_serial: serial,
  });
  if (error) {
    if (isGiftsSetupPending(error)) {
      return NextResponse.json({ error: "setup-pending" }, { status: 503, headers: noStore });
    }
    return NextResponse.json({ error: "Couldn't send that present." }, { status: 500, headers: noStore });
  }
  return NextResponse.json({ result: data, gift: { serial, rarity, emoji: token.emoji, name: token.name, premiumDays } }, { headers: noStore });
}
