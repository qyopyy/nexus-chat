"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useApp, toast } from "@/store/app";
import { supabase } from "@/lib/supabase";
import { deleteStatus, listStatuses, postPhotoStatus, postTextStatus, statusPhotoUrl, STATUS_DURATIONS, type NexusStatus } from "@/lib/nexusStatus";
import { listChatCloseFriends, setChatCloseFriend } from "@/lib/gramCircles";
import { dueScheduledStatuses, loadScheduledStatuses, saveScheduledStatuses, type ScheduledStatus } from "@/lib/megaChat";
import Avatar from "@/components/ui/Avatar";
import { useT } from "@/lib/i18n/store";

function StatusPhoto({ path }: { path: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let dead = false;
    void statusPhotoUrl(path).then((next) => {
      if (!dead) setUrl(next);
    });
    return () => {
      dead = true;
    };
  }, [path]);
  if (!url) return null;
  return <img src={url} alt="" className="mb-2 max-h-64 w-full rounded-xl object-cover" />;
}

export default function StatusTray() {
  const me = useApp((s) => s.userId);
  const t = useT();
  const profiles = useApp((s) => s.profiles);
  const spaces = useApp((s) => s.spaces);
  const [rows, setRows] = useState<NexusStatus[]>([]);
  const [open, setOpen] = useState(false);
  const [viewer, setViewer] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const [audience, setAudience] = useState("friends");
  const [durationHours, setDurationHours] = useState(24);
  const [closeList, setCloseList] = useState<string[]>([]);
  const [closeOpen, setCloseOpen] = useState(false);
  const friendships = useApp((s) => s.friendships);
  const [scheduled, setScheduled] = useState<ScheduledStatus[]>(() => loadScheduledStatuses());
  const [scheduleAt, setScheduleAt] = useState("");

  useEffect(() => {
    if (me) void listChatCloseFriends().then(setCloseList);
  }, [me]);

  const refresh = useCallback(async () => {
    setRows(await listStatuses());
  }, []);

  useEffect(() => {
    if (!me) return;
    void refresh();
    const channel = supabase
      .channel(`nexus-status:${me}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "nexus_statuses" }, () => void refresh())
      .subscribe();
    return () => void supabase.removeChannel(channel);
  }, [me, refresh]);

  // post any scheduled statuses that came due while this device was away
  useEffect(() => {
    if (!me) return;
    const { due, pending } = dueScheduledStatuses(loadScheduledStatuses(), Date.now());
    if (!due.length) return;
    saveScheduledStatuses(pending);
    setScheduled(pending);
    void (async () => {
      for (const s of due) {
        try {
          await postTextStatus(s.text, { kind: "friends" });
        } catch {
          /* a failed post is dropped; the tray refresh shows reality */
        }
      }
      void refresh();
    })();
  }, [me, refresh]);

  const people = useMemo(() => {
    const order: string[] = [];
    for (const row of rows) if (!order.includes(row.user_id)) order.push(row.user_id);
    if (me && !order.includes(me)) order.unshift(me);
    return order;
  }, [rows, me]);

  const viewing = rows.filter((row) => row.user_id === viewer);

  if (!me) return null;
  const name = (id: string) => (id === me ? "Your status" : profiles[id]?.display_name || "Status");

  return (
    <div className="border-b border-black/20 px-3 py-2">
      <div className="no-scrollbar flex gap-3 overflow-x-auto">
        <button type="button" onClick={() => setOpen(true)} className="flex w-14 shrink-0 flex-col items-center gap-1 text-[11px] text-sub">
          <span className="grid size-12 place-items-center rounded-full border border-dashed border-white/20 text-lg">+</span>
          {t("Status")}
        </button>
        {people.filter((id) => rows.some((row) => row.user_id === id)).map((id) => (
          <button key={id} type="button" onClick={() => setViewer(id)} className="flex w-14 shrink-0 flex-col items-center gap-1">
            <span className={`rounded-full p-[2px] ${rows.some((row) => row.user_id === id && row.audience === "close") ? "bg-gradient-to-br from-emerald-400 to-emerald-600" : "bg-gradient-to-br from-accent to-emerald-300"}`}>
              <span className="block rounded-full bg-side p-[2px]">
                <Avatar userId={id} size={40} plain />
              </span>
            </span>
            <span className="w-full truncate text-center text-[11px] text-sub">{id === me ? "You" : profiles[id]?.display_name || "…"}</span>
          </button>
        ))}
        <button type="button" onClick={() => setCloseOpen((v) => !v)} className="flex w-14 shrink-0 flex-col items-center gap-1 text-[11px] text-sub">
          <span className="grid size-12 place-items-center rounded-full border border-dashed border-emerald-400/50 text-base">💚</span>
          {t("Close list")}
        </button>
      </div>
      {open && (
        <form
          className="mt-2 space-y-2 rounded-2xl bg-side p-3"
          onSubmit={(event) => {
            event.preventDefault();
            const target = audience === "friends" ? { kind: "friends" as const } : audience === "close" ? { kind: "close" as const } : { kind: "space" as const, spaceId: audience };
            const file = (event.currentTarget.elements.namedItem("photo") as HTMLInputElement).files?.[0];
            const task = file ? postPhotoStatus(file, body, target, durationHours) : postTextStatus(body, target, durationHours);
            void task.then(() => {
              setBody("");
              setOpen(false);
              toast(`Status is up for ${STATUS_DURATIONS.find((d) => d.hours === durationHours)?.label ?? "24 hours"}`, "success");
              return refresh();
            }).catch((err: Error) => toast(err.message, "error"));
          }}
        >
          <p className="text-xs text-sub">Friends or one space can see this until it expires — you pick how long below.</p>
          <textarea value={body} onChange={(event) => setBody(event.target.value)} maxLength={280} placeholder="What's happening?" className="min-h-16 w-full rounded-xl bg-black/30 px-3 py-2 text-sm outline-none" />
          <input name="photo" type="file" accept="image/jpeg,image/png,image/webp" className="text-xs text-sub" />
          <select value={audience} onChange={(event) => setAudience(event.target.value)} className="w-full rounded-xl bg-black/30 px-2 py-1.5 text-sm">
            <option value="friends">Friends</option>
            <option value="close">💚 Close friends only</option>
            {spaces.map((space) => (
              <option key={space.id} value={space.id}>{space.name}</option>
            ))}
          </select>
          <select value={durationHours} onChange={(event) => setDurationHours(Number(event.target.value))} className="w-full rounded-xl bg-black/30 px-2 py-1.5 text-sm" aria-label="Status duration">
            {STATUS_DURATIONS.map((d) => (
              <option key={d.hours} value={d.hours}>Expires after {d.label}</option>
            ))}
          </select>
          <div className="flex gap-2">
            <button type="submit" className="rounded-full bg-accent px-3 py-1.5 text-xs font-bold text-white">Post</button>
            <button type="button" className="text-xs text-sub" onClick={() => setOpen(false)}>Close</button>
          </div>
          <div className="border-t border-white/10 pt-2">
            <p className="mb-1.5 text-[11px] font-semibold text-sub">⏰ Or schedule it — stored on this device, posted to Friends when the time comes and Nexus is open here.</p>
            <div className="flex flex-wrap items-center gap-2">
              <input type="datetime-local" value={scheduleAt} onChange={(event) => setScheduleAt(event.target.value)} className="rounded-xl bg-black/30 px-2 py-1.5 text-xs" />
              <button
                type="button"
                disabled={!body.trim() || !scheduleAt}
                onClick={() => {
                  const at = new Date(scheduleAt).getTime();
                  if (!Number.isFinite(at) || at <= Date.now()) return toast("Pick a time in the future", "error");
                  const next = [...scheduled, { id: `ss-${at}`, text: body.trim().slice(0, 280), at }];
                  saveScheduledStatuses(next);
                  setScheduled(next);
                  setBody("");
                  setScheduleAt("");
                  setOpen(false);
                  toast("Status scheduled on this device", "success");
                }}
                className="rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold disabled:opacity-40"
              >
                Schedule status
              </button>
            </div>
            {scheduled.length > 0 && (
              <div className="mt-2 space-y-1">
                {scheduled.map((s) => (
                  <div key={s.id} className="flex items-center gap-2 rounded-lg bg-black/20 px-2 py-1 text-xs">
                    <span className="text-sub">{new Date(s.at).toLocaleString()}</span>
                    <span className="min-w-0 flex-1 truncate">{s.text}</span>
                    <button
                      type="button"
                      className="text-dnd"
                      onClick={() => {
                        const next = scheduled.filter((x) => x.id !== s.id);
                        saveScheduledStatuses(next);
                        setScheduled(next);
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </form>
      )}
      {viewer && (
        <div className="mt-2 rounded-2xl bg-black/40 p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-sm font-semibold">{name(viewer)}</span>
            <button type="button" className="text-xs text-sub" onClick={() => setViewer(null)}>Close</button>
          </div>
          {viewing.length === 0 && <p className="text-sm text-sub">No status right now.</p>}
          {viewing.map((row) => (
            <article key={row.id} className="mb-2">
              {row.kind === "photo" && row.media_path && <StatusPhoto path={row.media_path} />}
              {row.body && <p className="text-sm">{row.body}</p>}
              <p className="mt-1 text-[11px] text-sub">
                {row.audience === "friends" ? "Friends" : row.audience === "close" ? "💚 Close friends" : spaces.find((space) => space.id === row.space_id)?.name || "A space"} · until {new Date(row.expires_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
              </p>
              {row.user_id === me ? (
                <button type="button" className="mt-1 text-xs text-dnd" onClick={() => void deleteStatus(row.id).then(refresh).catch((err: Error) => toast(err.message, "error"))}>Remove</button>
              ) : (
                <button type="button" className="mt-1 text-xs text-sub" onClick={() => void supabase.rpc("report_content", { p_kind: "status", p_target: row.id, p_reason: "other" }).then(({ error }) => toast(error ? error.message : "Reported", error ? "error" : "success"))}>Report</button>
              )}
            </article>
          ))}
        </div>
      )}
      {closeOpen && (
        <div className="mt-2 rounded-2xl bg-side p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-sm font-semibold">💚 Your close-friends list</span>
            <button type="button" className="text-xs text-sub" onClick={() => setCloseOpen(false)}>Close</button>
          </div>
          <p className="mb-2 text-xs text-sub">Only these friends see statuses you post to "Close friends". Nobody is told when the list changes.</p>
          {friendships.filter((f) => f.status === "accepted").length === 0 && <p className="text-sm text-sub">No friends yet — add friends first.</p>}
          {friendships.filter((f) => f.status === "accepted").map((f) => {
            const other = f.requester_id === me ? f.addressee_id : f.requester_id;
            const on = closeList.includes(other);
            return (
              <div key={f.id} className="flex items-center gap-2 py-1">
                <Avatar userId={other} size={28} plain />
                <span className="min-w-0 flex-1 truncate text-sm">{profiles[other]?.display_name || "Friend"}</span>
                <button
                  type="button"
                  className={`rounded-full px-3 py-1 text-xs font-bold ${on ? "bg-emerald-500 text-white" : "bg-black/30"}`}
                  onClick={() => void setChatCloseFriend(other, !on).then(() => setCloseList((l) => (on ? l.filter((x) => x !== other) : [...l, other]))).catch((err: Error) => toast(err.message, "error"))}
                >
                  {on ? "Close friend ✓" : "Add"}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
