"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight } from "lucide-react";
import { prefs, usePrefs } from "@/lib/prefs";
import { sfx } from "@/lib/sounds";
import { isNexusDesktop, triggerDiscordoEgg } from "@/lib/desktop";
import { cn } from "@/lib/utils";
import { NexusCredit } from "@/components/ui/NexusCredit";
import { createOnceGuard } from "@/lib/profileClean";

// Once per page load only: AppShell mounts this in several branches
// (studio/mobile/desktop), so remounts/navigation must not replay it.
// A manual refresh is a new page load and may show it once again.
const welcomeGuard = createOnceGuard();

/**
 * How long the splash holds before it fades out on its own (1.76.0):
 * a full 3 s on screen — fade-in (.35 s) + hold + fade-out (.28 s) —
 * instead of flashing past. Continue / Enter / Escape still skip it.
 */
export const WELCOME_HOLD_MS = 3000;

type Props = {
  /** Display name under the greeting */
  name?: string | null;
  /** Force show (tests); default once per page load when pref on */
  force?: boolean;
};

/**
 * Launch screen shown once per page load (refresh may show it once again). Type `discordo` on desktop shells for the easter egg.
 */
export default function WelcomeSplash({ name, force }: Props) {
  const enabled = usePrefs((s) => s.welcomeSplash !== false);
  const [show, setShow] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [egg, setEgg] = useState(false);
  const typed = useRef("");
  const closed = useRef(false);

  useEffect(() => {
    if (!enabled && !force) return;
    // Claim before showing/playing so concurrent mounts dedupe.
    if (!force && !welcomeGuard.claim()) return;
    setShow(true);
    const t = window.setTimeout(() => {
      if (prefs().welcomeSplash !== false) sfx.welcome();
    }, 180);
    return () => clearTimeout(t);
  }, [enabled, force]);

  // Auto-dismiss after the hold so the splash lingers ~3 s, then fades.
  useEffect(() => {
    if (!show) return;
    const t = window.setTimeout(() => dismiss(), WELCOME_HOLD_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show]);

  useEffect(() => {
    if (!show) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === "Enter") {
        dismiss();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const ch = e.key.length === 1 ? e.key.toLowerCase() : "";
      if (!ch) return;
      typed.current = (typed.current + ch).slice(-16);
      if (typed.current.includes("discordo")) {
        typed.current = "";
        if (!egg) {
          setEgg(true);
          sfx.discordo();
          if (isNexusDesktop()) triggerDiscordoEgg();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [show, egg]);

  function dismiss() {
    if (closed.current) return;
    closed.current = true;
    setLeaving(true);
    window.setTimeout(() => setShow(false), 280);
  }

  if (!show || typeof document === "undefined") return null;

  const title = egg ? "Discordo" : "Nexus";
  const line = egg ? "Desktop easter egg" : name ? `Welcome back, ${name}` : "Welcome back";

  return createPortal(
    <div
      role="dialog"
      aria-label={line}
      aria-modal
      className={cn(
        "fixed inset-0 z-[200] flex flex-col items-center justify-center bg-[#07090e] px-6",
        leaving ? "animate-[welcomeOut_.28s_ease-in_forwards]" : "animate-[welcomeIn_.35s_ease-out]",
      )}
    >
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(56,132,196,0.16),transparent_52%)]" />
      <div className="relative flex w-full max-w-md flex-col items-center">
        <div className="grid size-16 place-items-center rounded-2xl border border-white/10 bg-white/5 text-2xl font-semibold text-white">
          {egg ? "D" : "N"}
        </div>
        <div className="mt-6 text-center">
          <div className="text-xs font-semibold tracking-[0.22em] text-white/40 uppercase">{title}</div>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white">{line}</h1>
          <p className="mt-2 text-sm leading-relaxed text-white/55">
            {egg ? "The window title flips on the desktop app." : "Your messages, calls, and files are ready."}
          </p>
        </div>
        <button
          type="button"
          onClick={dismiss}
          className="mt-8 inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-[#07090e]"
        >
          Continue
          <ArrowRight className="size-4" />
        </button>
        <NexusCredit className="pointer-events-auto mt-8 text-[12px] text-white/40" support />
      </div>
    </div>,
    document.body,
  );
}
