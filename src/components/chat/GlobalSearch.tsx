"use client";

import { useEffect, useState } from "react";
import { Search, X } from "lucide-react";
import Modal from "@/components/ui/Modal";
import { searchAllMessages } from "@/lib/chatDelight";
import { openConversation } from "@/lib/data";
import { conversationTitle, useApp } from "@/store/app";
import { useChat } from "@/store/chat";
import { formatTime } from "@/lib/utils";
import type { Message } from "@/lib/types";

export default function GlobalSearch({ open, onClose }: { open: boolean; onClose: () => void }) {
  const profiles = useApp((s) => s.profiles);
  const chatList = useApp((s) => s.chatList);
  const channels = useApp((s) => s.channels);
  const app = useApp();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open) {
      setQ("");
      setHits([]);
      setBusy(false);
      setFailed(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open || q.trim().length < 2) {
      setHits([]);
      setBusy(false);
      setFailed(false);
      return;
    }
    let dead = false;
    const t = setTimeout(() => {
      setBusy(true);
      setFailed(false);
      void searchAllMessages(q.trim())
        .then((rows) => {
          if (!dead) setHits(rows);
        })
        .catch(() => {
          if (!dead) setFailed(true);
        })
        .finally(() => {
          if (!dead) setBusy(false);
        });
    }, 240);
    return () => {
      dead = true;
      clearTimeout(t);
    };
  }, [q, open]);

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
      <div className="max-h-[50dvh] min-h-40 space-y-1 overflow-y-auto">
        {q.trim().length === 0 && <p className="py-10 text-center text-sm text-sub">Type a word from any chat</p>}
        {busy && hits.length === 0 && <p className="py-10 text-center text-sm text-sub">Searching…</p>}
        {failed && <p className="py-10 text-center text-sm text-sub">Search is unavailable right now. Try again.</p>}
        {!busy && !failed && q.trim().length >= 2 && hits.length === 0 && <p className="py-10 text-center text-sm text-sub">No matches</p>}
        {hits.map((m) => (
          <button key={m.id} onClick={() => openHit(m)} className="flex w-full flex-col gap-0.5 rounded-xl px-3 py-2.5 text-left hover:bg-hover">
            <div className="flex items-center gap-2 text-xs text-sub">
              <span className="truncate font-semibold text-txt">{profiles[m.author_id]?.display_name ?? "Someone"}</span>
              <span className="truncate">{conversationTitle(app, m.conversation_id) || "Chat"}</span>
              <span className="ml-auto shrink-0">{formatTime(m.created_at)}</span>
            </div>
            <div className="line-clamp-2 text-sm">{m.content || m.attachment_name || "Attachment"}</div>
          </button>
        ))}
        {q.trim().length > 0 && q.trim().length < 2 && <p className="py-10 text-center text-xs text-sub">Type at least 2 characters</p>}
      </div>
    </Modal>
  );
}
