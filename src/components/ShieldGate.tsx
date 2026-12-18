"use client";

import { useCallback, useEffect, useState } from "react";
import { Shield } from "lucide-react";
import { useApp } from "@/store/app";
import { can, fetchShield, setShield, type SiteNotice } from "@/lib/privileges";
import { shieldIsOn } from "@/lib/trafficShield";
import { roleRank } from "@/lib/theme";

/**
 * When admins enable the traffic shield, members see this screen instead of the app.
 * That stops their calls, chat, and realtime. Staff keep working and can turn it off.
 */
export default function ShieldGate({ children }: { children: React.ReactNode }) {
  const role = useApp((s) => (s.userId ? s.profiles[s.userId]?.site_role : null));
  const staff = roleRank(role) >= 3;
  const [shield, setState] = useState<SiteNotice | null>(null);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(() => {
    void fetchShield().then((n) => {
      setState(n);
      setLoaded(true);
    });
  }, []);

  useEffect(() => {
    load();
    const on = () => load();
    window.addEventListener("nexus:shield", on);
    const t = setInterval(load, 20_000);
    return () => {
      window.removeEventListener("nexus:shield", on);
      clearInterval(t);
    };
  }, [load]);

  const active = shieldIsOn(!!shield?.active, shield?.expires_at);
  const until = shield?.expires_at ? new Date(shield.expires_at).toLocaleString() : null;
  if (!loaded) return <>{children}</>;
  if (!active || staff) {
    return (
      <>
        {active && staff && (
          <div className="flex shrink-0 items-center gap-2 border-b border-sky-400/30 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-100">
            <Shield className="size-3.5 shrink-0" />
            Protection mode is ON — members are paused and API traffic is refused
            {can.maintenance() && (
              <button
                type="button"
                className="ml-auto rounded-full bg-white/15 px-2.5 py-0.5 font-bold hover:bg-white/25"
                onClick={() => void setShield(false)}
              >
                Turn off
              </button>
            )}
          </div>
        )}
        {children}
      </>
    );
  }

  return (
    <div className="relative flex min-h-[100dvh] flex-col items-center justify-center overflow-hidden bg-[#041018] px-6 text-center text-white">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,rgba(56,189,248,.28),transparent_55%)]" />
      <div className="relative max-w-md">
        <div className="mx-auto mb-5 grid size-16 place-items-center rounded-3xl bg-sky-400/15 ring-1 ring-sky-300/30">
          <Shield className="size-8 text-sky-200" />
        </div>
        <p className="mb-2 text-[11px] font-black tracking-[0.18em] text-sky-300 uppercase">Protection mode</p>
        <h1 className="text-3xl font-black tracking-tight">Nexus is shielding traffic</h1>
        <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-white/70">
          {shield?.body?.trim() || "Heavy traffic is paused so the site can stay up. Try again shortly."}
        </p>
        {until && <p className="mt-3 text-sm text-sky-200">Protection lifts {until}.</p>}
        <p className="mt-6 text-[11px] font-semibold tracking-[0.14em] text-white/35 uppercase">Low usage · anti-flood</p>
      </div>
    </div>
  );
}
