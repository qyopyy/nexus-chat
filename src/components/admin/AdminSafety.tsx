"use client";

import { useEffect, useState } from "react";
import { banUser, listUsers, unbanUser } from "@/lib/admin";
import type { AdminUserRow } from "@/lib/types";

function suspended(row: AdminUserRow) {
  if (!row.banned_until) return false;
  return row.banned_until === "infinity" || new Date(row.banned_until).getTime() > Date.now();
}

/** Staff tools that use the member list already available to moderators. */
export default function AdminSafety() {
  const [rows, setRows] = useState<AdminUserRow[]>([]);
  const [reason, setReason] = useState("Safety review");
  const [busy, setBusy] = useState<string | null>(null);

  const load = () => {
    void listUsers("").then(setRows);
  };
  useEffect(load, []);

  const act = async (id: string, run: () => Promise<unknown>) => {
    setBusy(id);
    try {
      await run();
      load();
    } finally {
      setBusy(null);
    }
  };

  const newest = [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 8);
  const held = rows.filter(suspended).slice(0, 12);

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-sm font-bold">Newest accounts</h3>
        <p className="mt-1 text-xs text-sub">The latest people returned by the member search. A timeout uses the reason below.</p>
        <label className="mt-2 block text-xs text-sub">
          Reason
          <input value={reason} onChange={(e) => setReason(e.target.value.slice(0, 180))} className="mt-1 w-full rounded-lg bg-side px-3 py-2 text-sm" />
        </label>
        <ul className="mt-3 space-y-2">
          {newest.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-side px-3 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate font-semibold">@{row.username}</span>
              <span className="text-xs text-sub">{new Date(row.created_at).toLocaleDateString()}</span>
              <button type="button" disabled={busy === row.id} onClick={() => void act(row.id, () => banUser(row.id, 60, reason))} className="rounded-full bg-white/10 px-2 py-1 text-xs font-bold">1 hour</button>
              <button type="button" disabled={busy === row.id} onClick={() => void act(row.id, () => banUser(row.id, 60 * 24, reason))} className="rounded-full bg-white/10 px-2 py-1 text-xs font-bold">1 day</button>
            </li>
          ))}
          {newest.length === 0 && <li className="text-sm text-sub">No accounts loaded.</li>}
        </ul>
      </div>
      <div>
        <h3 className="text-sm font-bold">Suspended</h3>
        <ul className="mt-3 space-y-2">
          {held.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-side px-3 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate font-semibold">@{row.username}</span>
              <span className="text-xs text-sub">{row.ban_reason || "No reason stored"}</span>
              <button type="button" disabled={busy === row.id} onClick={() => void act(row.id, () => unbanUser(row.id))} className="rounded-full bg-white px-2 py-1 text-xs font-bold text-black">Lift</button>
            </li>
          ))}
          {held.length === 0 && <li className="text-sm text-sub">Nobody in this list is suspended.</li>}
        </ul>
      </div>
    </div>
  );
}
