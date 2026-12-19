"use client";

import { useEffect, useState } from "react";
import { listDeveloperApplications, reviewDeveloper, type DeveloperApplication } from "@/lib/developer";
import { loadProfiles } from "@/lib/data";
import { useApp, toast } from "@/store/app";
import Avatar from "@/components/ui/Avatar";

/** Admins accept or deny developer applications. Accepted members can create bots. */
export default function DeveloperAppsPanel() {
  const profiles = useApp((s) => s.profiles);
  const [rows, setRows] = useState<DeveloperApplication[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState("");

  async function load() {
    try {
      const list = await listDeveloperApplications();
      setRows(list);
      setErr("");
      void loadProfiles(list.map((r) => r.user_id));
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't load applications");
      setRows([]);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function decide(userId: string, accept: boolean) {
    setBusy(userId);
    try {
      await reviewDeveloper(userId, accept);
      toast(accept ? "Developer accepted" : "Application denied", "success");
      await load();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't update that application", "error");
    }
    setBusy(null);
  }

  const pending = (rows ?? []).filter((r) => r.status === "pending");
  const rest = (rows ?? []).filter((r) => r.status !== "pending");

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-lg font-bold">Developer applications</h3>
        <p className="text-sm text-sub">Accept a member so they can turn on developer mode and create their own bots. Deny keeps bots closed for that account.</p>
      </div>
      {err && <p className="text-sm text-dnd">{err}</p>}
      {rows === null && <div className="h-24 animate-pulse rounded-xl bg-side" />}
      {rows && pending.length === 0 && <p className="text-sm text-sub">No one is waiting.</p>}
      {pending.map((r) => {
        const name = profiles[r.user_id]?.username || r.user_id.slice(0, 8);
        return (
          <div key={r.user_id} className="rounded-xl bg-side p-3">
            <div className="flex items-center gap-2">
              <Avatar userId={r.user_id} size={36} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">@{name}</div>
                <p className="text-sm text-sub">{r.note}</p>
              </div>
            </div>
            <div className="mt-2 flex gap-2">
              <button type="button" disabled={busy === r.user_id} className="rounded-full bg-ok px-3 py-1.5 text-sm font-bold text-white disabled:opacity-50" onClick={() => void decide(r.user_id, true)}>
                Accept
              </button>
              <button type="button" disabled={busy === r.user_id} className="rounded-full bg-hover px-3 py-1.5 text-sm font-semibold disabled:opacity-50" onClick={() => void decide(r.user_id, false)}>
                Deny
              </button>
            </div>
          </div>
        );
      })}
      {rest.length > 0 && (
        <div className="text-sm text-sub">
          {rest.slice(0, 12).map((r) => (
            <div key={r.user_id} className="flex justify-between gap-3 border-t border-line/60 py-2">
              <span className="truncate">@{profiles[r.user_id]?.username || r.user_id.slice(0, 8)}</span>
              <span>{r.status}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
