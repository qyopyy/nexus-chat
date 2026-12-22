"use client";

import { useEffect, useState } from "react";
import { AlertOctagon, AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { incidentVisible, loadIncident, type Incident } from "@/lib/incident";
import { cn } from "@/lib/utils";

const TONE_STYLE: Record<Incident["tone"], { cls: string; Icon: typeof Info }> = {
  info: { cls: "bg-[#1d2f52] text-sky-100", Icon: Info },
  warning: { cls: "bg-[#4a3205] text-amber-100", Icon: AlertTriangle },
  outage: { cls: "bg-[#4d0f16] text-rose-100", Icon: AlertOctagon },
  resolved: { cls: "bg-[#0d3a22] text-emerald-100", Icon: CheckCircle2 },
};

/**
 * Uptime incident banner (1.52.0) — shows the staff-set site_settings
 * incident line at the very top of the app for everyone. Polls every
 * 2 minutes; dismissal is per incident text, so a new incident reappears.
 */
export default function IncidentBanner() {
  const [incident, setIncident] = useState<Incident | null>(null);
  const [dismissed, setDismissed] = useState<string>("");

  useEffect(() => {
    let dead = false;
    const load = () => void loadIncident().then((i) => { if (!dead) setIncident(i); });
    load();
    const t = setInterval(load, 120_000);
    try {
      setDismissed(localStorage.getItem("nexus.incidentDismissed") ?? "");
    } catch { /* ignore */ }
    return () => {
      dead = true;
      clearInterval(t);
    };
  }, []);

  if (!incidentVisible(incident, Date.now()) || !incident) return null;
  if (dismissed === incident.text) return null;
  const { cls, Icon } = TONE_STYLE[incident.tone];
  return (
    <div className={cn("relative z-[95] flex items-center gap-2 px-3 py-1.5 text-[13px] font-semibold", cls)} role="status">
      <Icon className="size-4 shrink-0" />
      <span className="min-w-0 flex-1 truncate">{incident.text}</span>
      {incident.until && <span className="hidden shrink-0 text-xs opacity-75 sm:block">until {new Date(incident.until).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span>}
      <button
        aria-label="Dismiss"
        className="shrink-0 rounded-full p-1 hover:bg-white/15"
        onClick={() => {
          setDismissed(incident.text);
          try { localStorage.setItem("nexus.incidentDismissed", incident.text); } catch { /* ignore */ }
        }}
      >
        <X className="size-4" />
      </button>
    </div>
  );
}
