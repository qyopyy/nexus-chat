"use client";

import { useCallback, useEffect, useState } from "react";
import { Pin, Star, StickyNote, X } from "lucide-react";
import { listPins, unpinMessage, type PinRow } from "@/lib/chatDelight";
import { loadStarred, saveStarred, starredInChat, toggleStar, type StarredMsg } from "@/lib/nightly198";
import { PIN_HISTORY_KEY, mergePinHistory, parsePinHistory } from "@/lib/nightly25Chat";
import { loadPinNotes, savePinNote, type PinNotes } from "@/lib/megaChat";
import { useApp } from "@/store/app";
import { useChat } from "@/store/chat";
import { cn } from "@/lib/utils";

export default function PinsBar({ conversationId }: { conversationId: string }) {
  const profiles = useApp((s) => s.profiles);
  const [pins, setPins] = useState<PinRow[]>([]);
  const [pinNotes, setPinNotes] = useState<PinNotes>(() => loadPinNotes());
  const [i, setI] = useState(0);

  const load = useCallback(async () => {
    const rows = await listPins(conversationId);
    setPins(rows);
    setI(0);
    // Pin History (v1.87.0): remember every pin this device sees, so pins
    // stay findable after they're unpinned. Device-local only.
    try {
      const seen = rows.flatMap((pin) => {
        const msg = Array.isArray(pin.messages) ? pin.messages[0] : pin.messages;
        return msg ? [{ messageId: pin.message_id, conversationId, author: msg.author_id, preview: msg.content || msg.attachment_name || "Attachment" }] : [];
      });
      if (seen.length) {
        const merged = mergePinHistory(parsePinHistory(localStorage.getItem(PIN_HISTORY_KEY)), seen, new Date().toISOString());
        localStorage.setItem(PIN_HISTORY_KEY, JSON.stringify(merged));
      }
    } catch {
      /* private mode — history just won't persist */
    }
  }, [conversationId]);

  useEffect(() => {
    void load();
  }, [load]);

  // expose refresh for pin actions
  useEffect(() => {
    const h = () => void load();
    window.addEventListener("nexus:pins", h);
    return () => window.removeEventListener("nexus:pins", h);
  }, [load]);

  const live = pins.filter((pin) => {
    const msg = Array.isArray(pin.messages) ? pin.messages[0] : pin.messages;
    return msg && !msg.deleted_at;
  });
  if (!live.length) return null;
  const pin = live[Math.min(i, live.length - 1)];
  const msg = Array.isArray(pin.messages) ? pin.messages[0] : pin.messages;
  if (!msg) return null;

  return (
    <div className="flex shrink-0 items-center gap-2 border-b border-black/20 bg-side/80 px-3 py-1.5 backdrop-blur">
      <Pin className="size-3.5 shrink-0 text-accent" />
      <button
        onClick={() => useChat.setState({ jumpTo: pin.message_id })}
        className="min-w-0 flex-1 truncate text-left text-xs"
      >
        <span className="font-semibold text-accent">{profiles[msg.author_id]?.display_name ?? "Pinned"} · </span>
        <span className="text-sub">{msg.content || msg.attachment_name || "Attachment"}</span>
        {pinNotes[pin.message_id] && <span className="text-idle"> · 📝 {pinNotes[pin.message_id]}</span>}
      </button>
      <button
        onClick={() => {
          const note = window.prompt("Note for this pin (this device only — clear it by saving empty)", pinNotes[pin.message_id] ?? "");
          if (note !== null) setPinNotes(savePinNote(pin.message_id, note || null));
        }}
        className="grid size-6 shrink-0 place-items-center rounded-full text-sub hover:text-txt"
        aria-label="Pin note"
        title="Add a note to this pin (this device)"
      >
        <StickyNote className="size-3.5" />
      </button>
      {live.length > 1 && (
        <button
          onClick={() => setI((x) => (x + 1) % live.length)}
          className={cn("shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-sub")}
        >
          {i + 1}/{live.length}
        </button>
      )}
      <button
        onClick={async () => {
          await unpinMessage(pin.message_id);
          void load();
        }}
        className="grid size-6 shrink-0 place-items-center rounded-full text-sub hover:text-txt"
        aria-label="Unpin"
        title="Unpin"
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
}

export function refreshPins() {
  window.dispatchEvent(new Event("nexus:pins"));
}

/**
 * Starred messages in this chat (1.98.0) — device-local stars from the
 * message action sheet. Tap to jump to the message; ✕ removes the star.
 */
export function StarredMessagesMenu({ conversationId, onJump }: { conversationId: string; onJump?: () => void }) {
  const [starred, setStarred] = useState<StarredMsg[]>(() => starredInChat(loadStarred(), conversationId));
  useEffect(() => {
    setStarred(starredInChat(loadStarred(), conversationId));
  }, [conversationId]);
  return (
    <div className="mb-1 border-b border-white/10 pb-1">
      <div className="px-3 py-1 text-[11px] font-bold tracking-wide text-sub uppercase">Starred in this chat</div>
      {starred.length === 0 && <p className="px-3 py-2 text-xs text-sub">No starred messages here yet — long-press a message and tap Star.</p>}
      <div className="max-h-40 overflow-y-auto">
        {starred.map((s) => (
          <div key={s.messageId} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 hover:bg-hover">
            <button
              type="button"
              onClick={() => {
                useChat.setState({ jumpTo: s.messageId });
                onJump?.();
              }}
              className="flex min-w-0 flex-1 items-center gap-2 text-left"
            >
              <Star className="size-3.5 shrink-0 fill-amber-300 text-amber-300" />
              <span className="min-w-0 flex-1 truncate text-xs">
                <span className="font-semibold">{s.author} · </span>
                <span className="text-sub">{s.preview}</span>
              </span>
            </button>
            <button
              type="button"
              aria-label="Remove star"
              onClick={() => {
                const next = toggleStar(loadStarred(), s);
                saveStarred(next);
                setStarred(starredInChat(next, conversationId));
              }}
              className="shrink-0 text-sub hover:text-txt"
            >
              <X className="size-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function PinnedMessagesMenu({ conversationId, onJump }: { conversationId: string; onJump?: () => void }) {
  const profiles = useApp((s) => s.profiles);
  const [pins, setPins] = useState<PinRow[]>([]);

  const load = useCallback(async () => {
    setPins(await listPins(conversationId));
  }, [conversationId]);

  useEffect(() => {
    void load();
    const h = () => void load();
    window.addEventListener("nexus:pins", h);
    return () => window.removeEventListener("nexus:pins", h);
  }, [load]);

  const live = pins.filter((pin) => {
    const msg = Array.isArray(pin.messages) ? pin.messages[0] : pin.messages;
    return msg && !msg.deleted_at;
  });

  return (
    <div className="mb-1 border-b border-white/10 pb-1">
      <div className="px-3 py-1 text-[11px] font-bold tracking-wide text-sub uppercase">Pinned messages</div>
      {live.length === 0 && <p className="px-3 py-2 text-xs text-sub">Nothing pinned in this chat.</p>}
      <div className="max-h-40 overflow-y-auto">
        {live.map((pin) => {
          const msg = Array.isArray(pin.messages) ? pin.messages[0] : pin.messages;
          if (!msg) return null;
          return (
            <button
              key={pin.message_id}
              type="button"
              onClick={() => {
                useChat.setState({ jumpTo: pin.message_id });
                onJump?.();
              }}
              className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left hover:bg-hover"
            >
              <Pin className="size-3.5 shrink-0 text-accent" />
              <span className="min-w-0 flex-1 truncate text-xs">
                <span className="font-semibold">{profiles[msg.author_id]?.display_name ?? "Pinned"} · </span>
                <span className="text-sub">{msg.content || msg.attachment_name || "Attachment"}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
