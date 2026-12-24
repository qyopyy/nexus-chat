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

function ThreadMessageRow({ message, isRoot = false }: { message: Message; isRoot?: boolean }) {
  return (
    <div className={cn("flex gap-2.5", isRoot && "p-2.5")}>
      <Avatar userId={message.author_id} size={32} />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <NameTag userId={message.author_id} />
          <span className="shrink-0 text-[11px] text-sub">
            {new Date(message.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          </span>
          {isRoot && <span className="shrink-0 rounded bg-accent/25 px-1 text-[9px] font-black text-accent">START</span>}
        </div>
        <div className="text-sm break-words whitespace-pre-wrap">
          {message.deleted_at ? <span className="italic opacity-60">Message deleted</span> : message.content || (message.attachment_name ?? "Attachment")}
        </div>
      </div>
    </div>
  );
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
    <div className="fixed inset-x-0 top-0 z-[90] flex h-dvh max-h-dvh bg-black/60 sm:items-center sm:justify-center sm:p-6" onClick={onClose}>
      <div className="flex h-full max-h-dvh w-full min-w-0 flex-col overflow-hidden bg-menu shadow-2xl sm:h-auto sm:max-h-[min(86dvh,calc(100dvh-3rem))] sm:max-w-lg sm:rounded-2xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal aria-label="Thread">
        <header data-thread-panel-header className="flex shrink-0 items-center gap-1.5 border-b border-line px-3 pt-[max(3.5rem,env(safe-area-inset-top,0px))] pb-3 min-[400px]:gap-2 min-[400px]:px-4 sm:pt-3">
          <button type="button" onClick={onClose} className="grid size-10 shrink-0 place-items-center rounded-full bg-white/10 transition active:scale-95" aria-label="Back to conversation">
            <ArrowLeft className="size-5" />
          </button>
          <MessagesSquare className="hidden size-5 shrink-0 text-accent min-[360px]:block" />
          <div className="min-w-0 truncate font-bold">Thread</div>
          <span className="shrink-0 text-xs text-sub">{replies.length} {replies.length === 1 ? "reply" : "replies"}</span>
          <button type="button" onClick={onClose} className="ml-auto grid size-10 shrink-0 place-items-center rounded-full bg-white/10 transition active:scale-95" aria-label="Close thread">
            <X className="size-5" />
          </button>
        </header>

        <div ref={scrollRef} data-thread-scroll-region className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-3 min-[400px]:p-4">
          {!root && <p className="py-6 text-center text-sm text-sub">This thread isn't loaded anymore.</p>}
          {root && (
            <div data-thread-root-card className="max-h-[34dvh] overflow-y-auto overscroll-contain rounded-xl bg-accent/10 ring-1 ring-accent/30 max-lg:landscape:max-h-[48dvh] sm:max-h-[30dvh]">
              <ThreadMessageRow message={root} isRoot />
            </div>
          )}
          {replies.map((m) => (
            <ThreadMessageRow key={m.id} message={m} />
          ))}
          {root && replies.length === 0 && <p className="text-center text-xs text-sub">No replies yet — start the thread below.</p>}
        </div>

        <div data-thread-composer className="flex shrink-0 items-center gap-2 border-t border-line px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))]">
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
            className="min-w-0 flex-1 rounded-xl bg-black/25 px-3 py-2.5 text-base outline-none placeholder:text-sub sm:text-sm"
            aria-label="Reply in thread"
          />
          <button
            type="button"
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
