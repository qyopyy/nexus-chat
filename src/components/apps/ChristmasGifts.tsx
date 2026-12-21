"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Gift, Lock, Sparkles } from "lucide-react";
import { useApp, toast } from "@/store/app";
import {
  ALL_GIFTS,
  RARITY_INFO,
  canClaimDay,
  doorState,
  seasonToday,
  type LocalGiftState,
} from "@/lib/christmasGifts";
import { claimGift, loadMyGifts } from "@/lib/giftsClient";
import { cn } from "@/lib/utils";
import AppFrame from "./AppFrame";

export default function ChristmasGifts({ onBack, mobile }: { onBack: () => void; mobile?: boolean }) {
  const userId = useApp((s) => s.userId);
  const [state, setState] = useState<LocalGiftState>({ claims: [], tokens: [] });
  const [setupPending, setSetupPending] = useState(false);
  const [busyDay, setBusyDay] = useState<number | null>(null);
  const [justClaimed, setJustClaimed] = useState<number | null>(null);
  const today = seasonToday();

  const refresh = useCallback(async () => {
    if (!userId) return;
    const loaded = await loadMyGifts(userId);
    setState(loaded.state);
    setSetupPending(loaded.setupPending);
  }, [userId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const claimedDays = useMemo(() => new Set(state.claims.map((c) => c.day)), [state.claims]);
  const premiumEarned = state.claims.reduce((a, c) => a + c.premiumDays, 0);

  async function claim(day: number) {
    if (!userId || busyDay !== null) return;
    setBusyDay(day);
    try {
      const outcome = await claimGift(userId, day, state);
      const fresh = await loadMyGifts(userId);
      setState(fresh.state);
      setJustClaimed(day);
      const r = outcome.reward;
      toast(
        r.premiumDays > 0
          ? `🎁 Day ${day}: ${r.premiumDays} day${r.premiumDays === 1 ? "" : "s"} of Premium + ${r.emoji} ${r.tokenName} (${RARITY_INFO[r.rarity].label})`
          : `🎁 Day ${day}: ${r.emoji} ${r.tokenName} (${RARITY_INFO[r.rarity].label}) — ${outcome.serial}`,
        "success",
      );
    } finally {
      setBusyDay(null);
    }
  }

  return (
    <AppFrame title="Christmas Gifts" Icon={Gift} iconClass="text-[#e63946]" mobile={mobile} onBack={onBack} wide>
      <div className="rounded-2xl border border-line/70 bg-gradient-to-br from-[#e63946]/15 via-side to-[#1db954]/10 p-4">
        <div className="text-lg font-black">🎄 Nexus Advent — a gift every day of December</div>
        <p className="mt-1 text-sm text-sub">
          Open one door a day (missed days stay open — no punishment). Gifts drop Premium days (up to a week on the big days) and a unique emoji token with its own rarity and serial ID.
          {premiumEarned > 0 && <> So far you&apos;ve earned <b className="text-txt">{premiumEarned} Premium day{premiumEarned === 1 ? "" : "s"}</b> and <b className="text-txt">{state.tokens.length} token{state.tokens.length === 1 ? "" : "s"}</b>.</>}
        </p>
        {today === 0 && <p className="mt-2 text-sm font-semibold text-accent">The calendar opens December 1 — doors unlock daily.</p>}
        {today > 31 && <p className="mt-2 text-sm font-semibold text-accent">The season is over — every unclaimed door stayed claimable until New Year&apos;s Eve. See you next December!</p>}
        {setupPending && <p className="mt-2 rounded-lg bg-[#faa61a]/15 px-3 py-2 text-xs font-semibold text-[#faa61a]">Server gifts are being set up — claims are saved on this device for now and sync once the gift tables land.</p>}
      </div>

      <div className="grid grid-cols-4 gap-2 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8">
        {ALL_GIFTS.map((g) => {
          const st = doorState(g.day, today, claimedDays);
          const claimable = canClaimDay(g.day, today, claimedDays);
          return (
            <button
              key={g.day}
              disabled={!claimable || busyDay !== null}
              onClick={() => void claim(g.day)}
              className={cn(
                "relative flex aspect-square flex-col items-center justify-center gap-0.5 rounded-2xl border p-1 text-center transition",
                st === "claimed" && "border-[#1db954]/50 bg-[#1db954]/10",
                st === "today" && "border-[#e63946] bg-[#e63946]/15 shadow-[0_0_18px_rgba(230,57,70,0.35)]",
                st === "missed" && "border-[#faa61a]/50 bg-[#faa61a]/10 hover:bg-[#faa61a]/20",
                st === "locked" && "border-line/50 bg-side opacity-60",
                st === "past" && "border-line/50 bg-side",
                justClaimed === g.day && "animate-pop",
              )}
            >
              <span className="text-[11px] font-bold text-sub">Dec {g.day}</span>
              {st === "claimed" ? (
                <>
                  <span className="text-xl leading-none">{g.emoji}</span>
                  <span className="flex items-center gap-0.5 text-[10px] font-bold text-[#1db954]"><Check className="size-3" /> Opened</span>
                </>
              ) : st === "locked" ? (
                <>
                  <Lock className="size-5 text-sub" />
                  <span className="text-[10px] text-sub">Locked</span>
                </>
              ) : (
                <>
                  <Gift className={cn("size-6", st === "today" ? "text-[#e63946]" : "text-[#faa61a]")} />
                  <span className="text-[10px] font-bold">{busyDay === g.day ? "Opening…" : st === "today" ? "Open today!" : "Catch up"}</span>
                  {g.premiumDays > 0 && <span className="text-[9px] font-semibold text-sub">+{g.premiumDays}d Premium</span>}
                </>
              )}
            </button>
          );
        })}
      </div>

      <section className="rounded-2xl border border-line/70 bg-side p-4">
        <h2 className="mb-3 flex items-center gap-2 font-bold"><Sparkles className="size-4 text-[#ff2bd6]" /> My token inventory</h2>
        {state.tokens.length === 0 ? (
          <p className="text-sm text-sub">No tokens yet — open today&apos;s door to mint your first one. Every token is one of a kind: rarity tier + unique serial ID.</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {state.tokens.map((t) => (
              <div key={t.serial} className="flex items-center gap-3 rounded-xl border border-line/60 bg-chat px-3 py-2.5">
                <span className="text-3xl leading-none">{t.emoji}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold">{t.name}</div>
                  <div className="text-xs text-sub">{t.source === "admin" ? "Admin present" : t.day ? `Advent day ${t.day}` : "Gift"} · {new Date(t.createdAt).toLocaleDateString()}</div>
                  <div className="font-mono text-[11px] text-sub">{t.serial}</div>
                </div>
                <span className="shrink-0 rounded-full px-2 py-1 text-[11px] font-black" style={{ background: `${RARITY_INFO[t.rarity].color}26`, color: RARITY_INFO[t.rarity].color }}>
                  {RARITY_INFO[t.rarity].sparkle} {RARITY_INFO[t.rarity].label}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </AppFrame>
  );
}
