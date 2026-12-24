"use client";

/**
 * Thread panel (v1.70.0) — a reply thread over the existing reply_to_id
 * graph: the root message, every loaded/fetched reply, and a composer
 * that posts into the thread (reply_to_id = root). Replies are fetched
 * level by level from the messages table (bounded), merged with what the
 * chat store already has loaded.
 *
 * Rendered through a portal to <body>, like every other overlay in the
 * app: the panel is mounted from inside a message row, and .msg-row's
 * `content-visibility: auto` containment makes the row the containing
 * block (and clip box) for fixed-position descendants — inline, the
 * overlay anchored to the ~76px row instead of the viewport and the
 * chat bled through around it (founder screenshot, 2026-12-24).
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, MessagesSquare, Send, X } from "lucide-react";
import { toast } from "@/store/app";
import { useChat } from "@/store/chat";
import { supabase } from "@/lib/supabase";
import { sendMessage } from "@/lib/data";
import { threadMessages } from "@/lib/threads";
import type { Message } from "@/lib/types";
import Avatar from "@/components/ui/Avatar";
import NameTag from "@/components/ui/NameTag";
import { cn } from "@/lib/utils";

const MESSAGE_COLS = "id,conversation_id,author_id,content,reply_to_id,attachment_url,attachment_name,attachment_type,edited_at,deleted_at,created_at,effect";

async function fetchThread(conversationId: string, rootId: string): Promise<Message[]> {
  const found = new Map<string, Message>();
  let frontier = [rootId];
  for (let depth = 0; depth < 5 && frontier.length; depth++) {
    const { data, error } = await supabase
      .from("messages")
      .select(MESSAGE_COLS)
      .eq("conversation_id", conversationId)
      .in("reply_to_id", frontier)
      .order("created_at", { ascending: true })
      .limit(200);
    if (error || !data) break;
    const next: string[] = [];
    for (const r of data as Message[]) {
      if (!found.has(r.id)) {
        found.set(r.id, r);
        next.push(r.id);
      }
    }
    frontier = next;
  }
  return [...found.values()];
}

export default function ThreadPanel({ conversationId, rootId, onClose }: { conversationId: string; rootId: string; onClose: () => void }) {
  const storeMessages = useChat((s) => s.messages);
  const [fetched, setFetched] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    void fetchThread(conversationId, rootId).then((rows) => {
      if (alive) setFetched(rows);
    });
    return () => {
      alive = false;
    };
  }, [conversationId, rootId]);

  const thread = useMemo(() => {
    const merged = new Map<string, Message>();
    for (const m of storeMessages) if (m.conversation_id === conversationId) merged.set(m.id, m);
    for (const m of fetched) merged.set(m.id, m);
    return threadMessages([...merged.values()], rootId);
  }, [storeMessages, fetched, conversationId, rootId]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [thread.length]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  const root = thread[0];
  const replies = thread.slice(1);

  const send = async () => {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      if (root) useChat.setState({ replyTo: root });
      await sendMessage(conversationId, text);
      setDraft("");
    } catch {
      toast("Couldn't send the thread reply", "error");
    } finally {
      setSending(false);
    }
  };

  if (typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[90] flex bg-black/60 sm:items-center sm:justify-center sm:p-6" onClick={onClose}>
      <div className="flex h-full w-full flex-col overflow-hidden bg-menu shadow-2xl sm:h-auto sm:max-h-[86dvh] sm:max-w-lg sm:rounded-2xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal aria-label="Thread">
        <div className="flex items-center gap-2 border-b border-line px-4 pt-safe-3 pb-3">
          <button onClick={onClose} className="grid size-10 shrink-0 place-items-center rounded-full bg-white/10 transition active:scale-95" aria-label="Back to conversation">
            <ArrowLeft className="size-5" />
          </button>
          <MessagesSquare className="size-5 text-accent" />
          <div className="font-bold">Thread</div>
          <span className="text-xs text-sub">{replies.length} {replies.length === 1 ? "reply" : "replies"}</span>
          <button onClick={onClose} className="ml-auto grid size-10 shrink-0 place-items-center rounded-full bg-white/10 transition active:scale-95" aria-label="Close thread">
            <X className="size-5" />
          </button>
        </div>

        <div ref={scrollRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          {!root && <p className="py-6 text-center text-sm text-sub">This thread isn't loaded anymore.</p>}
          {thread.map((m, i) => (
            <div key={m.id} className={cn("flex gap-2.5", i === 0 && "rounded-xl bg-accent/10 p-2.5 ring-1 ring-accent/30")}>
              <Avatar userId={m.author_id} size={32} />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2">
                  <NameTag userId={m.author_id} />
                  <span className="text-[11px] text-sub">
                    {new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </span>
                  {i === 0 && <span className="rounded bg-accent/25 px-1 text-[9px] font-black text-accent">START</span>}
                </div>
                <div className="text-sm break-words whitespace-pre-wrap">
                  {m.deleted_at ? <span className="italic opacity-60">Message deleted</span> : m.content || (m.attachment_name ?? "Attachment")}
                </div>
              </div>
            </div>
          ))}
          {root && replies.length === 0 && <p className="text-center text-xs text-sub">No replies yet — start the thread below.</p>}
        </div>

        <div className="flex items-center gap-2 border-t border-line px-3 pt-3 pb-safe-3">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
            placeholder="Reply in thread…"
            className="min-w-0 flex-1 rounded-xl bg-black/25 px-3 py-2.5 text-sm outline-none placeholder:text-sub"
            aria-label="Reply in thread"
          />
          <button
            onClick={() => void send()}
            disabled={!draft.trim() || sending}
            className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-white transition active:scale-95 disabled:opacity-40"
            aria-label="Send thread reply"
          >
            <Send className="size-4" />
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
