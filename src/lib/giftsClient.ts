"use client";

// Client side of the Christmas gifts API — session-auth fetch with the
// on-device fallback from christmasGifts.ts until the migration lands.

import { supabase } from "./supabase";
import {
  giftForDay,
  loadLocalGifts,
  mergeGiftState,
  recordLocalClaim,
  saveLocalGifts,
  type GiftReward,
  type LocalGiftState,
} from "./christmasGifts";

async function authHeaders(): Promise<Record<string, string> | null> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : null;
}

export type GiftsLoad = { state: LocalGiftState; setupPending: boolean; signedIn: boolean };

export async function loadMyGifts(userId: string): Promise<GiftsLoad> {
  const local = loadLocalGifts(userId);
  const headers = await authHeaders();
  if (!headers) return { state: local, setupPending: false, signedIn: false };
  try {
    const res = await fetch("/api/gifts", { headers });
    if (res.status === 503) return { state: local, setupPending: true, signedIn: true };
    if (!res.ok) return { state: local, setupPending: false, signedIn: true };
    const j = (await res.json()) as {
      claims?: { day: number; premium_days: number; claimed_at: string }[];
      tokens?: { serial: string; rarity: LocalGiftState["tokens"][number]["rarity"]; emoji: string; name: string; source: "calendar" | "admin"; day: number | null; created_at: string }[];
    };
    const server: LocalGiftState = {
      claims: (j.claims ?? []).map((c) => ({ day: c.day, premiumDays: c.premium_days, claimedAt: c.claimed_at })),
      tokens: (j.tokens ?? []).map((t) => ({ serial: t.serial, rarity: t.rarity, emoji: t.emoji, name: t.name, source: t.source, day: t.day, createdAt: t.created_at })),
    };
    const merged = mergeGiftState(local, server);
    saveLocalGifts(userId, merged);
    return { state: merged, setupPending: false, signedIn: true };
  } catch {
    return { state: local, setupPending: false, signedIn: true };
  }
}

export type ClaimOutcome = { reward: GiftReward; serial: string; server: boolean; already: boolean };

/** Claim a door. Server first; on setup-pending, claim locally so the calendar still works. */
export async function claimGift(userId: string, day: number, current: LocalGiftState): Promise<ClaimOutcome> {
  const reward = giftForDay(day, userId);
  const headers = await authHeaders();
  if (headers) {
    try {
      const res = await fetch("/api/gifts", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ day }),
      });
      if (res.ok) {
        const j = (await res.json()) as { result?: { already?: boolean }; reward?: GiftReward & { serial: string } };
        const serial = j.reward?.serial ?? "";
        const next: LocalGiftState = {
          claims: current.claims.some((c) => c.day === day) ? current.claims : [...current.claims, { day, premiumDays: reward.premiumDays, claimedAt: new Date().toISOString() }],
          tokens: serial && !current.tokens.some((t) => t.serial === serial)
            ? [{ serial, rarity: reward.rarity, emoji: reward.emoji, name: reward.tokenName, source: "calendar" as const, day, createdAt: new Date().toISOString() }, ...current.tokens]
            : current.tokens,
        };
        saveLocalGifts(userId, next);
        return { reward, serial, server: true, already: !!j.result?.already };
      }
      if (res.status !== 503) throw new Error("claim failed");
    } catch {
      /* fall through to the local claim */
    }
  }
  const next = recordLocalClaim(current, reward, userId);
  saveLocalGifts(userId, next);
  const token = next.tokens[0];
  return { reward, serial: token?.serial ?? "", server: false, already: next === current };
}

export type AdminGiftOutcome = { serial: string; rarity: string; emoji: string; name: string; premiumDays: number };

export async function sendAdminGift(target: string, premiumDays: number, minRarity: string): Promise<AdminGiftOutcome> {
  const headers = await authHeaders();
  if (!headers) throw new Error("Sign in first.");
  const res = await fetch("/api/admin/gifts", {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ target, premiumDays, minRarity }),
  });
  const j = (await res.json().catch(() => null)) as { gift?: AdminGiftOutcome; error?: string } | null;
  if (!res.ok || !j?.gift) {
    throw new Error(j?.error === "setup-pending" ? "Gift tables aren't set up yet — apply the christmas_gifts migration first." : (j?.error ?? "Couldn't send that present."));
  }
  return j.gift;
}
