"use client";

import { useEffect, useState } from "react";
import { Search, X } from "lucide-react";
import Modal from "@/components/ui/Modal";
import { searchAllMessages, type GlobalSearchKind } from "@/lib/chatDelight";
import { openConversation } from "@/lib/data";
import { useApp } from "@/store/app";
import { useChat } from "@/store/chat";
import { formatTime } from "@/lib/utils";
import type { Message } from "@/lib/types";

export default function GlobalSearch({ open, onClose, initialQuery }: { open: boolean; onClose: () => void; initialQuery?: string }) {
  const profiles = useApp((s) => s.profiles);
  const chatList = useApp((s) => s.chatList);
  const channels = useApp((s) => s.channels);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<GlobalSearchKind>("all");
  const [authorId, setAuthorId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setQ("");
      setHits([]);
      setKind("all");
      setAuthorId(null);
    } else if (initialQuery) {
      setQ(initialQuery);
    }
  }, [open, initialQuery]);

  useEffect(() => {
    if (!open || q.trim().length < 2) {
      setHits([]);
      return;
    }
    let dead = false;
    const t = setTimeout(() => {
      setBusy(true);
      void searchAllMessages(q.trim(), { kind, authorId: authorId ?? undefined }).then((rows) => {
        if (!dead) {
          setHits(rows);
          setBusy(false);
        }
      });
    }, 240);
    return () => {
      dead = true;
      clearTimeout(t);
    };
  }, [q, open, kind, authorId]);

  const needle = q.trim().toLowerCase();
  const people =
    needle.length >= 2
      ? Object.values(profiles)
          .filter((p) => p.username.toLowerCase().includes(needle) || p.display_name.toLowerCase().includes(needle))
          .slice(0, 5)
      : [];

  function openPerson(userId: string) {
    const dm = chatList.find((c) => c.kind === "dm" && c.other_user_id === userId);
    if (dm) {
      onClose();
      useApp.setState({ hub: null, mobileTab: "chats" });
      openConversation(dm.id, null);
    } else {
      setAuthorId(userId);
    }
  }

  function openHit(m: Message) {
    onClose();
    const inChats = chatList.some((c) => c.id === m.conversation_id);
    let spaceId: string | null = null;
    if (!inChats) {
      for (const [sid, list] of Object.entries(channels)) {
        if (list.some((c) => c.id === m.conversation_id)) spaceId = sid;
      }
    }
    useApp.setState({ hub: null, mobileTab: spaceId ? "spaces" : "chats" });
    openConversation(m.conversation_id, spaceId);
    window.setTimeout(() => useChat.setState({ jumpTo: m.id }), 350);
  }

  return (
    <Modal open={open} onClose={onClose} title="Search messages" subtitle="Across your chats and channels" className="max-w-lg">
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-sub" />
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search all messages…"
          className="w-full rounded-xl border border-line bg-rail py-2.5 pr-10 pl-9 text-sm outline-none focus:border-accent"
        />
        {q && (
          <button onClick={() => setQ("")} className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full p-1 text-sub hover:text-txt" aria-label="Clear">
            <X className="size-4" />
          </button>
        )}
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        {(
          [
            ["all", "All"],
            ["links", "Links"],
            ["files", "Files"],
          ] as [GlobalSearchKind, string][]
        ).map(([k, label]) => (
          <button
            key={k}
            onClick={() => setKind(k)}
            className={`rounded-full px-3 py-1 text-xs font-semibold ${kind === k ? "bg-accent text-white" : "bg-hover text-sub hover:text-txt"}`}
          >
            {label}
          </button>
        ))}
        {authorId && (
          <button onClick={() => setAuthorId(null)} className="rounded-full bg-hover px-3 py-1 text-xs font-semibold text-txt" title="Clear person filter">
            From: {profiles[authorId]?.display_name ?? "someone"} ✕
          </button>
        )}
      </div>
      {people.length > 0 && (
        <div className="mb-3 space-y-1">
          <p className="px-1 text-[11px] font-bold tracking-wide text-sub uppercase">People</p>
          {people.map((p) => (
            <button key={p.id} onClick={() => openPerson(p.id)} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left hover:bg-hover">
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{p.display_name}</span>
              <span className="shrink-0 text-xs text-sub">@{p.username}</span>
            </button>
          ))}
        </div>
      )}
      <div className="max-h-[50dvh] space-y-1 overflow-y-auto">
        {busy && <p className="py-6 text-center text-sm text-sub">Searching…</p>}
        {!busy && q.trim().length >= 2 && hits.length === 0 && <p className="py-6 text-center text-sm text-sub">No matches</p>}
        {!busy &&
          hits.map((m) => (
            <button key={m.id} onClick={() => openHit(m)} className="flex w-full flex-col gap-0.5 rounded-xl px-3 py-2.5 text-left hover:bg-hover">
              <div className="flex items-center gap-2 text-xs text-sub">
                <span className="font-semibold text-txt">{profiles[m.author_id]?.display_name ?? "Someone"}</span>
                <span>{formatTime(m.created_at)}</span>
              </div>
              <div className="line-clamp-2 text-sm">{m.content || m.attachment_name || "Attachment"}</div>
            </button>
          ))}
        {q.trim().length > 0 && q.trim().length < 2 && <p className="py-4 text-center text-xs text-sub">Type at least 2 characters</p>}
      </div>
    </Modal>
  );
}
