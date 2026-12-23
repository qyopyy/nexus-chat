"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, MoonStar, Search, Users } from "lucide-react";
import Modal from "@/components/ui/Modal";
import Avatar from "@/components/ui/Avatar";
import { useApp, openProfileCard, toast } from "@/store/app";
import { useChat } from "@/store/chat";
import {
  diffCounts,
  diffLines,
  isQuietAt,
  jumpTargetForDate,
  loadEditHistory,
  loadQuietHours,
  memberIdsForConversation,
  messageDays,
  recordEditVersion,
  saveEditHistory,
  saveQuietHours,
  summariseReactions,
  type EditHistoryMap,
  type QuietHours,
} from "@/lib/megaChat";
import { cn } from "@/lib/utils";
import type { Reaction } from "@/lib/types";

/** Stable fallback for selectors — a fresh [] per call loops useSyncExternalStore (React #185). */
const NO_REACTIONS: Reaction[] = [];

/* ── edit history: tracker + viewer ────────────────────────────────── */

/** Watches the open conversation and remembers message versions this device sees. */
export function EditHistoryTracker() {
  const messages = useChat((s) => s.messages);
  const mapRef = useRef<EditHistoryMap | null>(null);
  useEffect(() => {
    if (!mapRef.current) mapRef.current = loadEditHistory();
    let next = mapRef.current;
    let changed = false;
    for (const m of messages) {
      if (m.deleted_at || m.pending) continue;
      const before = next;
      next = recordEditVersion(next, m.id, m.content, m.edited_at ? new Date(m.edited_at).getTime() : new Date(m.created_at).getTime());
      if (next !== before) changed = true;
    }
    if (changed) {
      mapRef.current = next;
      saveEditHistory(next);
    }
  }, [messages]);
  return null;
}

export function openEditHistory(messageId: string) {
  window.dispatchEvent(new CustomEvent("nexus:edit-history", { detail: messageId }));
}

export function openReactionsPanel(messageId: string) {
  window.dispatchEvent(new CustomEvent("nexus:reactions-panel", { detail: messageId }));
}

/** Hosts the edit-history and who-reacted modals; mount once inside a chat view. */
export function MegaChatHost() {
  const [editId, setEditId] = useState<string | null>(null);
  const [reactId, setReactId] = useState<string | null>(null);
  useEffect(() => {
    const onEdit = (e: Event) => setEditId((e as CustomEvent<string>).detail);
    const onReact = (e: Event) => setReactId((e as CustomEvent<string>).detail);
    window.addEventListener("nexus:edit-history", onEdit);
    window.addEventListener("nexus:reactions-panel", onReact);
    return () => {
      window.removeEventListener("nexus:edit-history", onEdit);
      window.removeEventListener("nexus:reactions-panel", onReact);
    };
  }, []);
  return (
    <>
      {editId && <EditHistoryModal messageId={editId} onClose={() => setEditId(null)} />}
      {reactId && <ReactionsModal messageId={reactId} onClose={() => setReactId(null)} />}
    </>
  );
}

function EditHistoryModal({ messageId, onClose }: { messageId: string; onClose: () => void }) {
  const versions = useMemo(() => loadEditHistory()[messageId] ?? [], [messageId]);
  const [a, setA] = useState(0);
  const [b, setB] = useState(Math.max(0, versions.length - 1));
  const diff = useMemo(() => {
    if (versions.length < 2) return null;
    return diffLines(versions[a]?.content ?? "", versions[b]?.content ?? "");
  }, [versions, a, b]);
  const counts = diff ? diffCounts(diff) : { added: 0, removed: 0 };
  return (
    <Modal open onClose={onClose} title="Edit history" subtitle="Versions this device has seen — Nexus keeps only the latest text on the server" className="max-w-lg">
      {versions.length === 0 && <p className="py-6 text-center text-sm text-sub">No versions recorded on this device yet. Edits made from now on will show up here.</p>}
      {versions.length > 0 && (
        <div className="space-y-3">
          <div className="max-h-56 space-y-2 overflow-y-auto">
            {[...versions].reverse().map((v, ri) => {
              const idx = versions.length - 1 - ri;
              return (
                <div key={idx} className="rounded-xl bg-side px-3 py-2">
                  <div className="text-[11px] font-semibold text-sub">
                    Version {idx + 1} · {new Date(v.at).toLocaleString()}
                  </div>
                  <div className="mt-0.5 text-sm whitespace-pre-wrap">{v.content || <span className="text-sub">(empty)</span>}</div>
                </div>
              );
            })}
          </div>
          {versions.length >= 2 && diff && (
            <div className="rounded-xl bg-side px-3 py-2">
              <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
                <span className="font-bold">Compare</span>
                <select value={a} onChange={(e) => setA(Number(e.target.value))} className="rounded-lg bg-rail px-2 py-1">
                  {versions.map((_, i) => (
                    <option key={i} value={i}>v{i + 1}</option>
                  ))}
                </select>
                <span>→</span>
                <select value={b} onChange={(e) => setB(Number(e.target.value))} className="rounded-lg bg-rail px-2 py-1">
                  {versions.map((_, i) => (
                    <option key={i} value={i}>v{i + 1}</option>
                  ))}
                </select>
                <span className="text-sub">+{counts.added} / −{counts.removed} lines</span>
              </div>
              <div className="max-h-48 overflow-y-auto font-mono text-xs whitespace-pre-wrap">
                {diff.map((l, i) => (
                  <div key={i} className={cn(l.type === "add" && "bg-ok/15 text-ok", l.type === "del" && "bg-dnd/15 text-dnd line-through")}>
                    {l.type === "add" ? "+ " : l.type === "del" ? "− " : "  "}
                    {l.text}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

function ReactionsModal({ messageId, onClose }: { messageId: string; onClose: () => void }) {
  const reactions = useChat((s) => s.reactions[messageId] ?? NO_REACTIONS);
  const profiles = useApp((s) => s.profiles);
  const summary = useMemo(() => summariseReactions(reactions), [reactions]);
  return (
    <Modal open onClose={onClose} title="Who reacted" subtitle={summary.length ? `${reactions.length} reactions` : undefined} className="max-w-md">
      {summary.length === 0 && <p className="py-6 text-center text-sm text-sub">No reactions on this message yet.</p>}
      <div className="max-h-[55dvh] space-y-3 overflow-y-auto">
        {summary.map((g) => (
          <div key={g.emoji}>
            <div className="mb-1 flex items-center gap-2 text-sm font-bold">
              <span className="text-lg">{g.emoji}</span> {g.count}
            </div>
            <div className="space-y-1">
              {g.userIds.map((id) => (
                <div key={id} className="flex items-center gap-2 rounded-lg bg-side px-2 py-1.5">
                  <Avatar userId={id} size={24} />
                  <span className="text-sm">{profiles[id]?.display_name ?? profiles[id]?.username ?? "Someone"}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}

/* ── jump to date ──────────────────────────────────────────────────── */

export function JumpToDateModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const messages = useChat((s) => s.messages);
  const days = useMemo(() => messageDays(messages), [messages]);
  const [day, setDay] = useState("");
  if (!open) return null;
  const jump = (d: string) => {
    const id = jumpTargetForDate(messages, d);
    if (id) {
      useChat.setState({ jumpTo: id });
      onClose();
    } else {
      toast("No loaded messages on that day — scroll up to load more first", "error");
    }
  };
  return (
    <Modal open onClose={onClose} title="Jump to date" subtitle="Jumps within the messages loaded so far" className="max-w-sm">
      <div className="flex items-center gap-2">
        <CalendarDays className="size-4 text-sub" />
        <input type="date" value={day} onChange={(e) => setDay(e.target.value)} className="min-w-0 flex-1 rounded-lg bg-side px-3 py-2 text-sm outline-none" />
        <button disabled={!day} onClick={() => jump(day)} className="rounded-full bg-accent px-4 py-2 text-sm font-bold text-white disabled:opacity-40">
          Jump
        </button>
      </div>
      {days.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {days.slice(0, 14).map((d) => (
            <button key={d} onClick={() => jump(d)} className="rounded-full bg-side px-2.5 py-1 text-xs font-semibold hover:bg-hover">
              {new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
            </button>
          ))}
        </div>
      )}
    </Modal>
  );
}

/* ── quiet hours (per-chat mute schedule, device-local) ────────────── */

const fmtMin = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const parseMin = (v: string) => {
  const [h, mm] = v.split(":").map(Number);
  return Number.isFinite(h) && Number.isFinite(mm) ? h * 60 + mm : 0;
};

export function QuietHoursModal({ conversationId, open, onClose }: { conversationId: string; open: boolean; onClose: () => void }) {
  const [q, setQ] = useState<QuietHours>(() => loadQuietHours(conversationId));
  useEffect(() => {
    if (open) setQ(loadQuietHours(conversationId));
  }, [open, conversationId]);
  if (!open) return null;
  const active = isQuietAt(q, new Date());
  return (
    <Modal open onClose={onClose} title="Quiet hours for this chat" subtitle="Saved on this device only" className="max-w-sm">
      <label className="flex items-center justify-between gap-3 rounded-xl bg-side px-3 py-2.5">
        <span className="flex items-center gap-2 text-sm font-semibold">
          <MoonStar className="size-4" /> Mute schedule
        </span>
        <input type="checkbox" checked={q.enabled} onChange={(e) => setQ({ ...q, enabled: e.target.checked })} className="size-4 accent-[var(--accent)]" />
      </label>
      <div className="mt-3 flex items-center gap-2 text-sm">
        <span className="text-sub">From</span>
        <input type="time" value={fmtMin(q.startMin)} onChange={(e) => setQ({ ...q, startMin: parseMin(e.target.value) })} className="rounded-lg bg-side px-2 py-1.5 outline-none" />
        <span className="text-sub">to</span>
        <input type="time" value={fmtMin(q.endMin)} onChange={(e) => setQ({ ...q, endMin: parseMin(e.target.value) })} className="rounded-lg bg-side px-2 py-1.5 outline-none" />
      </div>
      <p className="mt-2 text-xs text-sub">
        {q.enabled ? (active ? "Quiet hours are active right now for this chat." : "This chat is treated as muted inside the window — the header shows a 🌙 while it's on.") : "Turn it on to give this chat a nightly mute window."}
      </p>
      <button
        onClick={() => {
          saveQuietHours(conversationId, q);
          toast(q.enabled ? "Quiet hours saved on this device" : "Quiet hours off", "success");
          onClose();
        }}
        className="mt-4 w-full rounded-full bg-accent py-2 text-sm font-bold text-white"
      >
        Save
      </button>
    </Modal>
  );
}

/** Small 🌙 chip shown in the chat view while this chat's quiet hours are active. */
export function QuietHoursChip({ conversationId }: { conversationId: string }) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 60_000);
    return () => clearInterval(t);
  }, []);
  const q = loadQuietHours(conversationId);
  if (!isQuietAt(q, new Date())) return null;
  return (
    <div className="mx-auto mt-1 flex w-fit items-center gap-1.5 rounded-full bg-side px-3 py-1 text-[11px] font-semibold text-sub">
      <MoonStar className="size-3.5" /> Quiet hours on for this chat until {fmtMin(q.endMin)} (this device)
    </div>
  );
}

/* ── member search (group / server channel) ────────────────────────── */

export function MemberSearchModal({ conversationId, open, onClose }: { conversationId: string; open: boolean; onClose: () => void }) {
  const profiles = useApp((s) => s.profiles);
  const [query, setQuery] = useState("");
  // Stable slices + useMemo (1.64.0): the old selector fabricated a fresh
  // array on every snapshot read (`.map()` / `[...ids]`), which loops
  // useSyncExternalStore into React error #185 — see memberIdsForConversation.
  const channels = useApp((s) => s.channels);
  const spaceMembers = useApp((s) => s.spaceMembers);
  const chatList = useApp((s) => s.chatList);
  const reads = useChat((s) => s.reads);
  const memberIds = useMemo(
    () => memberIdsForConversation({ channels, spaceMembers, chatList }, conversationId, Object.keys(reads)),
    [channels, spaceMembers, chatList, reads, conversationId],
  );
  if (!open) return null;
  const needle = query.trim().toLowerCase();
  const visible = memberIds.filter((id) => {
    const p = profiles[id];
    return !needle || (p?.display_name ?? "").toLowerCase().includes(needle) || (p?.username ?? "").toLowerCase().includes(needle);
  });
  return (
    <Modal open onClose={onClose} title="Search members" subtitle={`${memberIds.length} people in this chat`} className="max-w-md">
      <div className="mb-2 flex items-center gap-2 rounded-lg bg-side px-3 py-2">
        <Search className="size-4 text-sub" />
        <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name or @username" className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
      </div>
      <div className="max-h-[50dvh] space-y-1 overflow-y-auto">
        {visible.length === 0 && (
          <p className="flex items-center justify-center gap-2 py-6 text-sm text-sub">
            <Users className="size-4" /> No members match.
          </p>
        )}
        {visible.map((id) => (
          <button
            key={id}
            onClick={(e) => {
              openProfileCard(id, e);
              onClose();
            }}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-hover"
          >
            <Avatar userId={id} size={32} />
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">{profiles[id]?.display_name ?? "Someone"}</span>
              {profiles[id]?.username && <span className="block truncate text-xs text-sub">@{profiles[id].username}</span>}
            </span>
          </button>
        ))}
      </div>
    </Modal>
  );
}
