"use client";

import { CloudOff, Send, Trash2 } from "lucide-react";
import { useOutbox, flushOutbox, discardQueued } from "@/lib/outbox";

/** Bar above the composer while this chat has messages waiting in the offline outbox. */
export default function OutboxBar({ conversationId }: { conversationId: string }) {
  const entries = useOutbox((s) => s.entries);
  const mine = entries.filter((e) => e.convId === conversationId);
  if (!mine.length) return null;
  const failed = mine.some((e) => e.failed);
  return (
    <div className="mx-3 mb-2 flex items-center gap-2 rounded-2xl bg-idle/10 px-3 py-2 text-[13px] ring-1 ring-idle/30">
      <CloudOff className="size-4 shrink-0 text-idle" />
      <span className="min-w-0 flex-1 truncate">
        {mine.length} message{mine.length === 1 ? "" : "s"} queued{failed ? " — some couldn't send" : " — will send when you're back online"}
      </span>
      <button
        type="button"
        onClick={() => void flushOutbox()}
        className="flex shrink-0 items-center gap-1 rounded-full bg-accent px-2.5 py-1 text-xs font-bold text-white active:scale-95"
      >
        <Send className="size-3" /> Send now
      </button>
      <button
        type="button"
        aria-label="Discard queued messages"
        onClick={() => mine.forEach((e) => discardQueued(e.id))}
        className="grid size-7 shrink-0 place-items-center rounded-full text-sub hover:bg-hover active:scale-95"
      >
        <Trash2 className="size-3.5" />
      </button>
    </div>
  );
}
