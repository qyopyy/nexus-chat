"use client";

import { useEffect, useState } from "react";
import { Gift, Search, Send } from "lucide-react";
import { toast } from "@/store/app";
import { listUsers } from "@/lib/admin";
import { RARITY_INFO, RARITY_ORDER, type GiftRarity } from "@/lib/christmasGifts";
import { sendAdminGift } from "@/lib/giftsClient";
import type { AdminUserRow } from "@/lib/types";
import Avatar from "@/components/ui/Avatar";
import NameTag from "@/components/ui/NameTag";

/**
 * Christmas presents — admins (rank ≥ 3) gift a user Premium days and/or a
 * unique rarity token. UNLIMITED: no daily cap, by design. Every present is
 * audit-logged server-side by the admin_gift_present RPC.
 */
export default function AdminPresents() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<AdminUserRow[]>([]);
  const [target, setTarget] = useState<AdminUserRow | null>(null);
  const [days, setDays] = useState(7);
  const [minRarity, setMinRarity] = useState<GiftRarity>("epic");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string[]>([]);

  useEffect(() => {
    if (query.trim().length < 2) {
      setResults([]);
      return;
    }
    const t = setTimeout(() => void listUsers(query.trim()).then((rows) => setResults(rows.slice(0, 8))), 250);
    return () => clearTimeout(t);
  }, [query]);

  async function send() {
    if (!target || busy) return;
    setBusy(true);
    try {
      const gift = await sendAdminGift(target.id, days, minRarity);
      const line = `${gift.emoji} ${gift.name} (${RARITY_INFO[gift.rarity as GiftRarity]?.label ?? gift.rarity}) ${gift.serial}${gift.premiumDays > 0 ? ` + ${gift.premiumDays}d Premium` : ""} → @${target.username}`;
      setSent((s) => [line, ...s]);
      toast(`🎁 Present sent to @${target.username}`, "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't send that present.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4 border-t border-line pt-5">
      <div className="flex items-start gap-3">
        <div className="grid size-10 place-items-center rounded-xl bg-[#e63946]/15">
          <Gift className="size-5 text-[#e63946]" />
        </div>
        <div>
          <h3 className="font-bold">Christmas presents 🎄</h3>
          <p className="text-sm text-sub">Admins only — gift Premium days and a unique rarity token to any user. Unlimited presents, no daily cap. Every gift lands in their token inventory and is written to the audit log.</p>
        </div>
      </div>

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-sub" />
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setTarget(null);
          }}
          placeholder="Search a user to gift…"
          className="w-full rounded-xl border border-line bg-chat py-2.5 pr-3 pl-9 text-sm outline-none placeholder:text-sub focus:border-accent"
        />
        {results.length > 0 && !target && (
          <div className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-xl border border-line bg-menu shadow-2xl">
            {results.map((u) => (
              <button key={u.id} onClick={() => setTarget(u)} className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-hover">
                <Avatar userId={u.id} size={28} plain />
                <span className="min-w-0 flex-1 truncate"><NameTag userId={u.id} /></span>
                <span className="text-xs text-sub">@{u.username}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {target && (
        <div className="flex max-w-md items-center gap-2.5 rounded-xl border border-line bg-chat px-3 py-2.5">
          <Avatar userId={target.id} size={32} plain />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-bold"><NameTag userId={target.id} /></div>
            <div className="text-xs text-sub">@{target.username} — receives the present in their gift inventory</div>
          </div>
          <button onClick={() => setTarget(null)} className="text-xs font-semibold text-sub hover:text-txt">Change</button>
        </div>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs font-semibold text-sub">
          Premium days
          <input type="number" min={0} max={365} value={days} onChange={(e) => setDays(Math.min(365, Math.max(0, Number(e.target.value) || 0)))} className="mt-1 block w-28 rounded-xl border border-line bg-chat px-3 py-2 text-sm text-txt outline-none focus:border-accent" />
        </label>
        <label className="text-xs font-semibold text-sub">
          Token rarity (at least)
          <select value={minRarity} onChange={(e) => setMinRarity(e.target.value as GiftRarity)} className="mt-1 block w-40 rounded-xl border border-line bg-chat px-3 py-2 text-sm text-txt outline-none focus:border-accent">
            {RARITY_ORDER.map((r) => (
              <option key={r} value={r}>{RARITY_INFO[r].sparkle} {RARITY_INFO[r].label}</option>
            ))}
          </select>
        </label>
        <button onClick={() => void send()} disabled={!target || busy} className="flex items-center gap-2 rounded-xl bg-[#e63946] px-4 py-2 text-sm font-bold text-white disabled:opacity-40">
          <Send className="size-4" /> {busy ? "Sending…" : "Send present"}
        </button>
      </div>

      {sent.length > 0 && (
        <ul className="max-w-xl space-y-1 text-sm">
          {sent.map((line, i) => (
            <li key={i} className="rounded-lg bg-[#1db954]/10 px-3 py-1.5 font-medium text-[#1db954]">🎁 {line}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
