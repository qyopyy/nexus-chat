"use client";

import { useEffect, useState } from "react";
import { ClipboardList, Download, Shield, Volume2 } from "lucide-react";
import { adminStats, auditLog } from "@/lib/admin";
import { downloadCsv } from "@/lib/adminTools";
import { TTS_PRESETS } from "@/lib/soundTts";
import type { AdminAction } from "@/lib/types";

export default function AdminDesk({ onOpen }: { onOpen: (tab: "members" | "reports" | "site" | "audit") => void }) {
  const [stats, setStats] = useState<Record<string, number> | null>(null);
  const [audit, setAudit] = useState<AdminAction[]>([]);

  useEffect(() => {
    void adminStats().then(setStats);
    void auditLog().then((rows) => setAudit(rows.slice(0, 8)));
  }, []);

  const cards: [string, string | number][] = [
    ["Members", stats?.users ?? "…"],
    ["Online now", stats?.online ?? stats?.active_1d ?? "…"],
    ["Open reports", stats?.open_reports ?? "…"],
    ["Banned", stats?.banned ?? "…"],
  ];

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-line bg-side p-4">
        <div className="mb-3 flex items-center gap-2">
          <Shield className="size-4 text-sub" />
          <h3 className="font-semibold">Desk snapshot</h3>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {cards.map(([label, value]) => (
            <div key={label} className="rounded-xl bg-rail px-3 py-3">
              <div className="text-[11px] font-semibold tracking-wide text-sub uppercase">{label}</div>
              <div className="mt-1 text-xl font-semibold tabular-nums">{value}</div>
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => onOpen("members")} className="rounded-lg bg-hover px-3 py-1.5 text-xs font-semibold">
            Members
          </button>
          <button type="button" onClick={() => onOpen("reports")} className="rounded-lg bg-hover px-3 py-1.5 text-xs font-semibold">
            Reports
          </button>
          <button type="button" onClick={() => onOpen("site")} className="rounded-lg bg-hover px-3 py-1.5 text-xs font-semibold">
            Site settings
          </button>
          <button type="button" onClick={() => onOpen("audit")} className="rounded-lg bg-hover px-3 py-1.5 text-xs font-semibold">
            Audit log
          </button>
          <button
            type="button"
            onClick={() =>
              downloadCsv(
                cards.map(([label, value]) => ({ metric: label, value: String(value) })),
                "nexus-admin-snapshot.csv",
              )
            }
            className="inline-flex items-center gap-1 rounded-lg bg-hover px-3 py-1.5 text-xs font-semibold"
          >
            <Download className="size-3.5" /> Export snapshot
          </button>
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-side p-4">
        <div className="mb-2 flex items-center gap-2">
          <Volume2 className="size-4 text-sub" />
          <h3 className="font-semibold">Sound pad</h3>
        </div>
        <p className="text-sm text-sub">Uploaded pads can keep their full length, up to 1 GB. Spoken lines use the listener’s device voice.</p>
        <p className="mt-2 text-sm">{TTS_PRESETS.length} spoken lines ship with the pad, plus a custom Speak field.</p>
      </section>

      <section className="rounded-2xl border border-line bg-side p-4">
        <div className="mb-2 flex items-center gap-2">
          <ClipboardList className="size-4 text-sub" />
          <h3 className="font-semibold">Latest audit</h3>
        </div>
        {audit.length === 0 ? (
          <p className="text-sm text-sub">No audit rows yet.</p>
        ) : (
          <ul className="space-y-1.5">
            {audit.map((row) => (
              <li key={row.id} className="flex items-center justify-between gap-3 rounded-lg bg-rail px-3 py-2 text-sm">
                <span className="truncate font-medium">{row.action}</span>
                <span className="shrink-0 text-xs text-sub">{new Date(row.created_at).toLocaleString()}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
