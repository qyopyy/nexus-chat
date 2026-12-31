"use client";

import { useEffect, useState } from "react";
import { Ban } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { myBanAppeals, submitBanAppeal, type BanAppeal } from "@/lib/banAppeals";
import type { Profile } from "@/lib/types";

export default function BannedScreen({ profile }: { profile: Profile }) {
  const perma = profile.banned_until === "infinity";
  const until = perma ? null : new Date(profile.banned_until!);
  const [, tick] = useState(0);

  // Ban appeal (1.98.0): one open appeal at a time; staff review it in
  // Admin → Appeals. Submitting never lifts the ban by itself.
  const [appeals, setAppeals] = useState<BanAppeal[] | null>(null);
  const [appealText, setAppealText] = useState("");
  const [appealMsg, setAppealMsg] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  useEffect(() => {
    let live = true;
    void myBanAppeals().then((rows) => {
      if (live) setAppeals(rows);
    });
    return () => {
      live = false;
    };
  }, []);
  const openAppeal = appeals?.find((a) => a.status === "open");
  const sendAppeal = async () => {
    const text = appealText.trim();
    if (text.length < 10 || sending) return;
    setSending(true);
    const res = await submitBanAppeal(text);
    setSending(false);
    if (res.ok) {
      setAppealText("");
      setAppealMsg("Appeal sent — staff will review it. This doesn't lift the ban by itself.");
      setAppeals(await myBanAppeals());
    } else {
      setAppealMsg(res.error);
    }
  };

  useEffect(() => {
    if (perma) return;
    const t = setInterval(() => {
      tick((n) => n + 1);
      if (until && until.getTime() <= Date.now()) window.location.reload();
    }, 1000);
    return () => clearInterval(t);
  }, [perma, profile.banned_until]); // eslint-disable-line react-hooks/exhaustive-deps

  const left = until ? Math.max(0, until.getTime() - Date.now()) : 0;
  const mins = Math.floor(left / 60000);
  const secs = Math.floor((left % 60000) / 1000);

  return (
    <div className="auth-bg grid h-full place-items-center p-4">
      <div className="w-full max-w-md animate-pop rounded-3xl border border-white/10 bg-black/50 p-8 text-center backdrop-blur-xl">
        <div className="mx-auto mb-4 grid size-16 place-items-center rounded-2xl bg-dnd/20">
          <Ban className="size-8 text-dnd" />
        </div>
        <h1 className="text-2xl font-bold text-white">{perma ? "Your account is banned" : "You're timed out"}</h1>
        {profile.ban_reason && <p className="mt-2 text-white/70">Reason: {profile.ban_reason}</p>}
        {!perma && (
          <p className="mt-4 font-mono text-3xl text-white tabular-nums">
            {String(mins).padStart(2, "0")}:{String(secs).padStart(2, "0")}
          </p>
        )}
        <p className="mt-4 text-sm text-white/50">{perma ? "Think this is a mistake? File an appeal below — a staff member will read it." : "You'll be let back in automatically when the timer ends."}</p>
        {perma && (
          <div className="mt-5 text-left">
            {appeals === null ? (
              <p className="text-center text-sm text-white/40">Loading your appeals…</p>
            ) : openAppeal ? (
              <div className="rounded-xl bg-white/5 px-4 py-3">
                <p className="text-sm font-semibold text-white">Appeal #{openAppeal.id} — awaiting review</p>
                <p className="mt-1 line-clamp-3 text-sm text-white/60">“{openAppeal.reason}”</p>
                <p className="mt-1 text-xs text-white/40">Sent {new Date(openAppeal.created_at).toLocaleString()}</p>
              </div>
            ) : (
              <>
                {appeals.length > 0 && (
                  <p className="mb-2 text-xs text-white/40">
                    Previous appeal: {appeals[0]!.status}
                    {appeals[0]!.handled_at ? ` on ${new Date(appeals[0]!.handled_at!).toLocaleDateString()}` : ""}. You can file a new one.
                  </p>
                )}
                <textarea
                  value={appealText}
                  onChange={(e) => setAppealText(e.target.value.slice(0, 2000))}
                  rows={4}
                  placeholder="Explain what happened and why the ban should be lifted (at least 10 characters)…"
                  aria-label="Your appeal"
                  className="w-full rounded-xl bg-white/10 px-3 py-2.5 text-sm text-white outline-none placeholder:text-white/35 focus:ring-2 focus:ring-white/30"
                />
                <button
                  onClick={() => void sendAppeal()}
                  disabled={appealText.trim().length < 10 || sending}
                  className="mt-2 w-full rounded-xl bg-dnd px-5 py-2.5 text-sm font-bold text-white hover:bg-dnd/85 disabled:opacity-40"
                >
                  {sending ? "Sending…" : "Send appeal"}
                </button>
              </>
            )}
            {appealMsg && <p className="mt-2 text-center text-sm text-white/70">{appealMsg}</p>}
          </div>
        )}
        <button onClick={() => void supabase.auth.signOut({ scope: "local" })} className="mt-6 rounded-xl bg-white/10 px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/20">
          Log out
        </button>
      </div>
    </div>
  );
}
