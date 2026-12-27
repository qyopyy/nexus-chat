"use client";

/**
 * Push permission primer (1.104.0). The system notification prompt
 * can only be asked once — fired cold, a denial is forever. So the
 * first ask is this sheet: what notifications are for, with the real
 * prompt behind its "Turn on" button (enablePush). Shown once per
 * device, a few seconds after sign-in, only while permission is
 * still "default". The small PushPrompt card remains the quiet
 * second chance afterwards. Decision logic: lib/pushPrimer.
 */

import { useEffect, useState } from "react";
import { BellRing, X } from "lucide-react";
import { enablePush, usePush } from "@/lib/push";
import { PUSH_PRIMER_KEY, parsePrimerSeen, primerRecord, shouldShowPushPrimer, type PrimerChoice } from "@/lib/pushPrimer";
import { useApp } from "@/store/app";

export default function PushPrimer() {
  const { state, busy } = usePush();
  const signedIn = useApp((s) => !!s.userId);
  const [seen, setSeen] = useState<boolean | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      setSeen(parsePrimerSeen(localStorage.getItem(PUSH_PRIMER_KEY)));
    } catch {
      setSeen(true); // storage unavailable: never nag
    }
    const t = setTimeout(() => setReady(true), 4000);
    return () => clearTimeout(t);
  }, []);

  if (seen === null || !ready) return null;
  const show = shouldShowPushPrimer({ permission: state, primerSeen: seen, signedIn, notificationsMuted: false });
  if (!show) return null;

  const record = (choice: PrimerChoice) => {
    try {
      localStorage.setItem(PUSH_PRIMER_KEY, primerRecord(choice));
    } catch {
      /* private mode */
    }
    setSeen(true);
  };

  return (
    <div className="fixed inset-0 z-[75] grid items-end justify-items-center bg-black/50 p-3 sm:items-center" role="dialog" aria-modal="true" aria-label="Turn on notifications?">
      <div className="w-full max-w-sm rounded-3xl bg-side p-5 shadow-2xl ring-1 ring-white/10">
        <div className="flex items-start gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-accent/20 text-accent">
            <BellRing className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-extrabold">Don’t miss a message</h2>
            <p className="mt-0.5 text-[13px] leading-relaxed text-sub">
              Nexus can ring you for new messages, mentions and calls — only while you’re away. No marketing, no noise: conversations you mute stay silent, and you can turn this off any time in Settings → Notifications.
            </p>
          </div>
          <button type="button" onClick={() => record("later")} className="rounded-full p-1 text-sub hover:bg-hover" aria-label="Not now">
            <X className="size-4" />
          </button>
        </div>
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              record("enabled");
              void enablePush();
            }}
            className="flex-1 rounded-full bg-accent py-2.5 text-sm font-bold text-white transition hover:brightness-110 disabled:opacity-60"
          >
            {busy ? "Turning on…" : "Turn on notifications"}
          </button>
          <button type="button" onClick={() => record("later")} className="rounded-full bg-white/[.06] px-4 py-2.5 text-sm font-bold ring-1 ring-white/10 transition hover:bg-white/[.1]">
            Not now
          </button>
        </div>
        <p className="mt-2.5 text-center text-[11px] text-sub">Your browser or phone will ask once — that prompt is the real switch.</p>
      </div>
    </div>
  );
}
