"use client";

import { useEffect, useState } from "react";
import { BellOff, Megaphone } from "lucide-react";
import { alertPrefsEvent, loadAlertPrefs, saveAlertPrefs, type WumpAlertPrefs } from "@/lib/wumpAlerts";
import { cn } from "@/lib/utils";

/** Turn off timed pings and promotional alerts. Saved on this phone immediately. */
export default function WumpAlertToggles({ compact = false }: { compact?: boolean }) {
  const [prefs, setPrefs] = useState<WumpAlertPrefs>(() => loadAlertPrefs());
  useEffect(() => {
    const sync = () => setPrefs(loadAlertPrefs());
    window.addEventListener(alertPrefsEvent(), sync);
    return () => window.removeEventListener(alertPrefsEvent(), sync);
  }, []);

  function set(patch: Partial<WumpAlertPrefs>) {
    const next = saveAlertPrefs({ ...prefs, ...patch });
    setPrefs(next);
    if (patch.promos != null) {
      void import("@/lib/music").then((m) => m.setAllReleaseAlerts(next.promos));
    }
    void import("@/lib/supabase").then(async ({ supabase }) => {
      const { data } = await supabase.auth.getUser();
      const id = data.user?.id;
      if (!id) return;
      await supabase.from("notification_prefs").upsert(
        { user_id: id, hourly_alerts: next.hourly, promos: next.promos },
        { onConflict: "user_id" },
      );
    });
  }

  return (
    <div className={cn("grid gap-2", compact ? "" : "mb-4")}>
      <Row
        icon={<BellOff className="size-4" />}
        label="Hour notifications"
        hint="Nearby pings and other timed alerts. Quiet hours still silence them while that window is on."
        on={prefs.hourly}
        onClick={() => set({ hourly: !prefs.hourly })}
      />
      <Row
        icon={<Megaphone className="size-4" />}
        label="Promotions"
        hint="Release and promo alerts. Off stays off on this phone."
        on={prefs.promos}
        onClick={() => set({ promos: !prefs.promos })}
      />
    </div>
  );
}

function Row({
  icon,
  label,
  hint,
  on,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  hint: string;
  on: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick} className="flex items-start gap-3 rounded-2xl bg-white/5 px-3 py-2.5 text-left">
      <span className="mt-0.5 text-[#7af6ff]">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold">{label}</span>
        <span className="block text-[11px] leading-relaxed text-white/55">{hint}</span>
      </span>
      <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold", on ? "bg-[#ff2bd6] text-white" : "bg-white/10 text-white/70")}>
        {on ? "On" : "Off"}
      </span>
    </button>
  );
}
