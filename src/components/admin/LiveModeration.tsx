"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase, errorText } from "@/lib/supabase";
import { toast } from "@/store/app";
import { cn } from "@/lib/utils";
import { compactCount, liveLink } from "@/lib/liveCore";
import { chatToCsv, filterStreams } from "@/lib/liveExtras";

type Row = { id: string; title: string; status: string; host_id: string; host: string; started_at: string; ended_at: string | null; viewer_peak: number; likes: number; messages: number; chat_on: boolean };
type Msg = { id: number; author_id: string; author: string; body: string; created_at: string; deleted_at: string | null; banned: boolean };
type Ban = { user_id: string; username: string; reason: string | null; until: string | null; created_at: string };

const TIMEOUTS: { label: string; minutes: number | null }[] = [
  { label: "10 min", minutes: 10 },
  { label: "1 hour", minutes: 60 },
  { label: "1 day", minutes: 1440 },
  { label: "Ban", minutes: null },
];

/** Admin desk for Nexus Live: every stream, its chat, delete messages, mute or ban people everywhere. Refreshes by itself. */
export default function LiveModeration() {
  const [streams, setStreams] = useState<Row[]>([]);
  const [bans, setBans] = useState<Ban[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"all" | "live" | "ended">("all");
  const [paused, setPaused] = useState(false);

  const load = useCallback(async () => {
    const [s, b] = await Promise.all([supabase.rpc("admin_live_streams", { p_limit: 40 }), supabase.rpc("admin_live_bans")]);
    if (s.error) setErr(errorText(s.error));
    else {
      setErr(null);
      setStreams((s.data ?? []) as Row[]);
    }
    if (!b.error) setBans((b.data ?? []) as Ban[]);
  }, []);

  const loadChat = useCallback(async (id: string) => {
    const { data, error } = await supabase.rpc("admin_live_chat", { p_stream: id, p_limit: 150 });
    if (error) toast(errorText(error), "error");
    else setMsgs((data ?? []) as Msg[]);
  }, []);

  useEffect(() => {
    void load();
    if (paused) return;
    const t = setInterval(() => {
      if (document.hidden) return;
      void load();
      if (open) void loadChat(open);
    }, 5000);
    return () => clearInterval(t);
  }, [load, loadChat, open, paused]);

  const act = async (fn: string, args: Record<string, unknown>, done: string) => {
    const { error } = await supabase.rpc(fn, args);
    if (error) return toast(errorText(error), "error");
    toast(done, "success");
    void load();
    if (open) void loadChat(open);
  };

  const shown = filterStreams<Row>(streams, q, status);
  const liveNow = streams.filter((x) => x.status === "live").length;
  const copyLink = async (id: string) => {
    try {
      await navigator.clipboard.writeText(liveLink(window.location.origin, id));
      toast("Link copied", "success");
    } catch {
      toast("Couldn't copy", "error");
    }
  };
  const exportChat = (title: string) => {
    const blob = new Blob([chatToCsv(msgs)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `live-chat-${title.replace(/[^a-z0-9]+/gi, "-").slice(0, 40) || "stream"}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2 text-center">
        {[
          ["Live now", liveNow],
          ["Streams", streams.length],
          ["Banned", bans.length],
        ].map(([k, v]) => (
          <div key={k} className="rounded-2xl bg-chat p-3">
            <div className="text-xl font-bold text-txt tabular-nums">{v}</div>
            <div className="text-[11px] text-sub">{k}</div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search title or host" className="h-10 min-w-0 flex-1 rounded-full bg-chat px-4 text-sm text-txt outline-none" />
        {(["all", "live", "ended"] as const).map((k) => (
          <Chip key={k} label={k === "all" ? "All" : k === "live" ? "Live" : "Ended"} onClick={() => setStatus(k)} active={status === k} />
        ))}
        <Chip label={paused ? "Resume refresh" : "Pause refresh"} onClick={() => setPaused((v) => !v)} active={paused} />
      </div>
      {err && <p className="rounded-xl bg-red-500/15 p-3 text-sm text-red-300">{err}</p>}
      <section>
        <h3 className="mb-2 text-xs font-bold tracking-wide text-sub uppercase">Streams</h3>
        {streams.length === 0 && <p className="text-sm text-sub">No streams yet.</p>}
        {streams.length > 0 && shown.length === 0 && <p className="text-sm text-sub">Nothing matches.</p>}
        <ul className="space-y-2">
          {shown.map((s) => (
            <li key={s.id} className="rounded-2xl bg-chat">
              <button
                type="button"
                onClick={() => {
                  const next = open === s.id ? null : s.id;
                  setOpen(next);
                  setMsgs([]);
                  if (next) void loadChat(next);
                }}
                className="flex w-full items-center gap-3 p-3 text-left active:bg-white/5"
              >
                <span className={cn("shrink-0 rounded px-1.5 py-0.5 text-[10px] font-extrabold", s.status === "live" ? "bg-rose-600 text-white" : "bg-white/10 text-sub")}>{s.status === "live" ? "LIVE" : "ENDED"}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-txt">{s.title}</span>
                  <span className="block truncate text-xs text-sub">
                    {s.host} · peak {compactCount(s.viewer_peak)} · ♥ {compactCount(s.likes)} · {s.messages} msgs · {new Date(s.started_at).toLocaleString()}
                  </span>
                </span>
                <span className="text-sub">{open === s.id ? "▴" : "▾"}</span>
              </button>
              {open === s.id && (
                <div className="space-y-2 border-t border-white/5 p-3">
                  <div className="flex flex-wrap gap-2">
                    <a href={liveLink(typeof window !== "undefined" ? window.location.origin : undefined, s.id)} target="_blank" rel="noreferrer" className="min-h-9 rounded-full bg-white/10 px-3 py-2 text-xs font-semibold text-txt">
                      Open stream
                    </a>
                    <button type="button" onClick={() => void copyLink(s.id)} className="min-h-9 rounded-full bg-white/10 px-3 py-2 text-xs font-semibold text-txt">
                      Copy link
                    </button>
                    <button type="button" disabled={msgs.length === 0} onClick={() => exportChat(s.title)} className="min-h-9 rounded-full bg-white/10 px-3 py-2 text-xs font-semibold text-txt disabled:opacity-40">
                      Export chat (CSV)
                    </button>
                    <button type="button" onClick={() => void act("live_set_chat", { p_stream: s.id, p_on: !s.chat_on }, s.chat_on ? "Chat is off" : "Chat is on")} className="min-h-9 rounded-full bg-white/10 px-3 py-2 text-xs font-semibold text-txt">
                      {s.chat_on ? "Turn chat off" : "Turn chat on"}
                    </button>
                  </div>
                  {msgs.length === 0 && <p className="text-sm text-sub">No messages.</p>}
                  <ul className="max-h-[50dvh] space-y-1.5 overflow-y-auto overscroll-contain">
                    {msgs.map((m) => (
                      <li key={m.id} className="rounded-xl bg-side p-2.5">
                        <div className="text-sm text-txt">
                          <b>{m.author}</b> <span className="text-xs text-sub">{new Date(m.created_at).toLocaleTimeString()}</span>
                          {m.banned && <span className="ml-1.5 rounded bg-rose-600/30 px-1 text-[10px] font-bold text-rose-300">BANNED</span>}
                        </div>
                        <div className={cn("break-words text-sm", m.deleted_at ? "italic text-sub" : "text-txt")}>{m.body}</div>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {!m.deleted_at && <Chip label="Delete" onClick={() => void act("live_delete_msg", { p_id: m.id }, "Message removed")} />}
                          {TIMEOUTS.map((t) => (
                            <Chip key={t.label} label={t.minutes === null ? "Ban from Live" : `Mute ${t.label}`} danger={t.minutes === null} onClick={() => void act("admin_live_ban", { p_user: m.author_id, p_minutes: t.minutes, p_reason: "Admin" }, t.minutes === null ? "Banned from Live" : "Muted")} />
                          ))}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h3 className="mb-2 text-xs font-bold tracking-wide text-sub uppercase">Banned from Live chat ({bans.length})</h3>
        {bans.length === 0 && <p className="text-sm text-sub">Nobody is banned.</p>}
        <ul className="space-y-1.5">
          {bans.map((b) => (
            <li key={b.user_id} className="flex items-center gap-3 rounded-xl bg-chat p-2.5">
              <span className="min-w-0 flex-1 text-sm text-txt">
                @{b.username} <span className="text-xs text-sub">{b.until ? `until ${new Date(b.until).toLocaleString()}` : "permanent"}</span>
              </span>
              <Chip label="Unban" onClick={() => void act("admin_live_unban", { p_user: b.user_id }, "Unbanned")} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Chip({ label, onClick, danger, active }: { label: string; onClick: () => void; danger?: boolean; active?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={cn("min-h-9 rounded-full px-3 py-2 text-xs font-semibold active:scale-95", danger ? "bg-rose-600 text-white" : active ? "bg-white text-black" : "bg-white/10 text-txt")}>
      {label}
    </button>
  );
}
