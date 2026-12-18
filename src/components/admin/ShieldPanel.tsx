"use client";

import { useEffect, useState } from "react";
import { Shield } from "lucide-react";
import { can, fetchShield, setShield, type SiteNotice } from "@/lib/privileges";
import { Toggle } from "@/components/modals/settingsUi";
import { cn } from "@/lib/utils";

/** Admin switch for the temporary traffic shield. */
export default function ShieldPanel({ variant = "admin" }: { variant?: "admin" | "staff" }) {
  const [shield, setState] = useState<SiteNotice | null>(null);
  const [busy, setBusy] = useState(false);
  const staffish = variant === "staff";

  useEffect(() => {
    void fetchShield().then(setState);
    const on = () => void fetchShield().then(setState);
    window.addEventListener("nexus:shield", on);
    return () => window.removeEventListener("nexus:shield", on);
  }, []);

  if (!can.maintenance()) return <p className="text-sm text-sub">Only admins can turn on protection mode.</p>;

  const on = !!shield?.active;

  async function toggle(next: boolean) {
    if (busy) return;
    setBusy(true);
    const ok = await setShield(next);
    if (ok) setState((n) => (n ? { ...n, active: next } : { id: "shield", body: "", active: next, author_id: null, updated_at: new Date().toISOString() }));
    setBusy(false);
  }

  return (
    <div className={cn("space-y-3 rounded-xl border p-4", on ? "border-sky-400/40 bg-sky-400/10" : staffish ? "border-white/10 bg-white/5" : "border-line bg-side/50")}>
      <div className="flex items-center gap-2 font-bold">
        <Shield className="size-5 shrink-0 text-sky-300" />
        Anti-flood / low usage shield
      </div>
      <p className={cn("text-sm", staffish ? "text-white/60" : "text-sub")}>
        Turn this on when the domain is being flooded. Members are paused, their calls and chat stop, and /api answers 503 until you turn it off. You can still use Nexus and disable it here. Vercel already filters network floods before they reach the app. This switch is the extra shield for the site itself.
      </p>
      <Toggle label={on ? "Protection mode is ON" : "Protection mode is OFF"} hint={on ? "Members see the shield. API traffic is refused." : "Off during normal traffic."} checked={on} onChange={(v) => void toggle(v)} />
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy || on} className="rounded-full bg-sky-500 px-4 py-2 text-sm font-bold text-black disabled:opacity-40" onClick={() => void toggle(true)}>
          Enable shield
        </button>
        <button type="button" disabled={busy || !on} className={cn("rounded-full px-4 py-2 text-sm font-semibold disabled:opacity-40", staffish ? "bg-white/10" : "bg-hover")} onClick={() => void toggle(false)}>
          Turn off
        </button>
      </div>
    </div>
  );
}
