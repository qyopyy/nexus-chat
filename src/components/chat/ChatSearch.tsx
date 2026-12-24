"use client";

import { useEffect, useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import Modal from "@/components/ui/Modal";
import { searchMessages } from "@/lib/chatDelight";
import { withDateToken } from "@/lib/nightly25Chat";
import { hasActiveFilters, messageMatchesFilters, parseSearchQuery } from "@/lib/searchFilters";
import { useApp } from "@/store/app";
import { useChat } from "@/store/chat";
import { formatTime } from "@/lib/utils";
import type { Message } from "@/lib/types";

export default function ChatSearch({
  conversationId,
  open,
  onClose,
}: {
  conversationId: string;
  open: boolean;
  onClose: () => void;
}) {
  const profiles = useApp((s) => s.profiles);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) {
      setQ("");
      setHits([]);
    }
  }, [open]);

  const parsed = useMemo(() => parseSearchQuery(q), [q]);
  const filtersOn = hasActiveFilters(parsed);
  const authorIdByUsername = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of Object.values(profiles)) map[p.username.toLowerCase()] = p.id;
    return map;
  }, [profiles]);

  useEffect(() => {
    if (!open || parsed.text.length < 2) {
      setHits([]);
      return;
    }
    let dead = false;
    const t = setTimeout(() => {
      setBusy(true);
      void searchMessages(conversationId, parsed.text).then((rows) => {
        if (!dead) {
          setHits(filtersOn ? rows.filter((m) => messageMatchesFilters(m, { ...parsed, text: "" }, authorIdByUsername)) : rows);
          setBusy(false);
        }
      });
    }, 220);
    return () => {
      dead = true;
      clearTimeout(t);
    };
  }, [q, conversationId, open, parsed, filtersOn, authorIdByUsername]);

  function removeToken(match: (token: string) => boolean) {
    setQ(q.split(/\s+/).filter((t) => t && !match(t)).join(" "));
  }

  return (
    <Modal open={open} onClose={onClose} title="Find in chat" subtitle="Search messages in this conversation" className="max-w-lg">
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-sub" />
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search messages…"
          className="w-full rounded-xl border border-line bg-rail py-2.5 pr-10 pl-9 text-sm outline-none focus:border-accent"
        />
        {q && (
          <button onClick={() => setQ("")} className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full p-1 text-sub hover:text-txt" aria-label="Clear">
            <X className="size-4" />
          </button>
        )}
      </div>
      {filtersOn && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          {parsed.from && (
            <button onClick={() => removeToken((t) => /^from:/i.test(t))} className="rounded-full bg-accent/20 px-3 py-1 text-xs font-semibold text-txt" title="Remove filter">
              from:@{parsed.from} ✕
            </button>
          )}
          {(parsed.has ?? []).map((h) => (
            <button key={h} onClick={() => removeToken((t) => t.toLowerCase() === `has:${h}`)} className="rounded-full bg-accent/20 px-3 py-1 text-xs font-semibold text-txt" title="Remove filter">
              has:{h} ✕
            </button>
          ))}
          {parsed.before && (
            <button onClick={() => removeToken((t) => /^before:/i.test(t))} className="rounded-full bg-accent/20 px-3 py-1 text-xs font-semibold text-txt" title="Remove filter">
              before:{parsed.before} ✕
            </button>
          )}
          {parsed.after && (
            <button onClick={() => removeToken((t) => /^after:/i.test(t))} className="rounded-full bg-accent/20 px-3 py-1 text-xs font-semibold text-txt" title="Remove filter">
              after:{parsed.after} ✕
            </button>
          )}
          {parsed.on && (
            <button onClick={() => removeToken((t) => /^on:/i.test(t))} className="rounded-full bg-accent/20 px-3 py-1 text-xs font-semibold text-txt" title="Remove filter">
              on:{parsed.on} ✕
            </button>
          )}
        </div>
      )}
      <div className="mb-3 flex flex-wrap items-end gap-2 px-1" aria-label="Date filters">
        <label className="flex flex-col gap-1 text-[11px] font-semibold text-sub">
          On a day
          <input type="date" value={parsed.on ?? ""} onChange={(e) => setQ(withDateToken(q, "on", e.target.value || null))} className="rounded-lg border border-line bg-rail px-2 py-1.5 text-xs text-txt" />
        </label>
        <label className="flex flex-col gap-1 text-[11px] font-semibold text-sub">
          From
          <input type="date" value={parsed.after ?? ""} onChange={(e) => setQ(withDateToken(q, "after", e.target.value || null))} className="rounded-lg border border-line bg-rail px-2 py-1.5 text-xs text-txt" />
        </label>
        <label className="flex flex-col gap-1 text-[11px] font-semibold text-sub">
          Before
          <input type="date" value={parsed.before ?? ""} onChange={(e) => setQ(withDateToken(q, "before", e.target.value || null))} className="rounded-lg border border-line bg-rail px-2 py-1.5 text-xs text-txt" />
        </label>
        <button onClick={() => setQ(withDateToken(withDateToken(withDateToken(q, "on", null), "after", null), "before", null))} className="rounded-full bg-white/5 px-3 py-1.5 text-xs font-semibold text-sub hover:text-txt">
          Any date
        </button>
      </div>
      <p className="mb-3 px-1 text-xs text-sub">Try from:@name has:image after:2026-01-01 — or pick a date above, on: is one exact day</p>
      <div className="max-h-[50dvh] space-y-1 overflow-y-auto">
        {busy && <p className="py-6 text-center text-sm text-sub">Searching…</p>}
        {!busy && parsed.text.length >= 2 && hits.length === 0 && <p className="py-6 text-center text-sm text-sub">No matches</p>}
        {!busy &&
          hits.map((m) => (
            <button
              key={m.id}
              onClick={() => {
                useChat.setState({ jumpTo: m.id });
                onClose();
              }}
              className="flex w-full flex-col gap-0.5 rounded-xl px-3 py-2.5 text-left hover:bg-hover"
            >
              <div className="flex items-center gap-2 text-xs text-sub">
                <span className="font-semibold text-txt">{profiles[m.author_id]?.display_name ?? "Someone"}</span>
                <span>{formatTime(m.created_at)}</span>
              </div>
              <div className="line-clamp-2 text-sm">{m.content || m.attachment_name || "Attachment"}</div>
            </button>
          ))}
        {q.trim().length > 0 && parsed.text.length < 2 && <p className="py-4 text-center text-xs text-sub">Type at least 2 characters of text — filters refine the results</p>}
      </div>
    </Modal>
  );
}
