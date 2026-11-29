"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDown, Bell, BellOff, Heart, Send, ShieldCheck, Type } from "lucide-react";
import { useApp } from "@/store/app";
import { cn } from "@/lib/utils";
import Avatar from "@/components/ui/Avatar";
import { banLiveUser, deleteLiveMessage, sendLiveChat, setLiveChatOn, setLiveMod, toggleLiveLike, unbanLiveUser, useLive } from "@/lib/live";
import { TIMEOUTS, compactCount, isRemoved } from "@/lib/liveCore";
import { CHAT_SIZE_CLASS, PING_KEY, loadChatSize, loadFlag, nextChatSize, playPing, saveChatSize, saveFlag, type ChatSize } from "@/lib/liveExtras";

/** Heart button + counter; hearts float up whenever the count goes up (yours or anyone's). */
export function LiveLike({ className }: { className?: string }) {
  const likes = useLive((s) => s.stream?.like_count ?? 0);
  const liked = useLive((s) => s.liked);
  const [hearts, setHearts] = useState<{ id: number; x: number }[]>([]);
  const last = useRef(likes);
  const seq = useRef(0);

  useEffect(() => {
    if (likes > last.current) {
      const n = Math.min(4, likes - last.current);
      const fresh = Array.from({ length: n }, () => ({ id: ++seq.current, x: Math.round(Math.random() * 50 - 25) }));
      setHearts((h) => [...h, ...fresh].slice(-12));
      const ids = new Set(fresh.map((f) => f.id));
      setTimeout(() => setHearts((h) => h.filter((x) => !ids.has(x.id))), 1700);
    }
    last.current = likes;
  }, [likes]);

  return (
    <div className={cn("relative flex flex-col items-center", className)}>
      {hearts.map((h) => (
        <Heart key={h.id} className="live-heart absolute bottom-10 size-6 fill-rose-500 text-rose-500" style={{ ["--hx" as string]: `${h.x}px` }} />
      ))}
      <button
        type="button"
        onClick={() => void toggleLiveLike()}
        aria-label={liked ? "Unlike" : "Like"}
        aria-pressed={liked}
        className="grid size-12 place-items-center rounded-full bg-black/45 text-white active:scale-90"
      >
        <Heart className={cn("size-6 transition-transform", liked && "scale-110 fill-rose-500 text-rose-500")} />
      </button>
      <span className="mt-0.5 text-xs font-bold text-white drop-shadow">{compactCount(likes)}</span>
    </div>
  );
}

/** Live chat list + input. Hosts, their chat moderators and site staff get delete / mute / ban on every message. */
export default function LiveChatPanel({ className, maxHeight = "38dvh" }: { className?: string; maxHeight?: string }) {
  const chat = useLive((s) => s.chat);
  const stream = useLive((s) => s.stream);
  const role = useLive((s) => s.role);
  const canMod = useLive((s) => s.canModerate);
  const mods = useLive((s) => s.mods);
  const me = useApp((s) => s.userId);
  const profiles = useApp((s) => s.profiles);
  const [text, setText] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const chatOn = stream?.chat_on !== false;
  const isHost = role === "host";
  const [size, setSize] = useState<ChatSize>("m");
  const [ping, setPing] = useState(false);
  const [behind, setBehind] = useState(false);
  const lastLen = useRef(chat.length);

  // text size and the ping choice are remembered on this device (read after mount so the server and phone agree)
  useEffect(() => {
    setSize(loadChatSize());
    setPing(loadFlag(PING_KEY, false));
  }, []);

  // a soft beep for the host when someone else writes
  useEffect(() => {
    const grew = chat.length > lastLen.current;
    lastLen.current = chat.length;
    if (!grew || !isHost || !ping) return;
    const last = chat[chat.length - 1];
    if (last && last.author_id !== me && !isRemoved(last)) playPing();
  }, [chat, isHost, ping, me]);

  useEffect(() => {
    const el = box.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
    else if (el) setBehind(true);
  }, [chat.length]);

  const send = async () => {
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    setText("");
    stick.current = true;
    await sendLiveChat(t);
    setBusy(false);
  };

  return (
    <div className={cn("relative flex min-h-0 flex-col", className)}>
      <div className="mb-1 flex items-center justify-end gap-1.5">
        <button
          type="button"
          onClick={() => {
            const n = nextChatSize(size);
            setSize(n);
            saveChatSize(n);
          }}
          aria-label={`Chat text size: ${size === "s" ? "small" : size === "m" ? "medium" : "large"}. Tap to change`}
          className="inline-flex h-8 items-center gap-1 rounded-full bg-white/15 px-2.5 text-[11px] font-semibold text-white active:scale-95"
        >
          <Type className="size-3.5" /> {size === "s" ? "S" : size === "m" ? "M" : "L"}
        </button>
        {isHost && (
          <button
            type="button"
            onClick={() => {
              setPing(!ping);
              saveFlag(PING_KEY, !ping);
              if (!ping) playPing();
            }}
            aria-label={ping ? "Turn message sound off" : "Turn message sound on"}
            aria-pressed={ping}
            className={cn("grid size-8 place-items-center rounded-full text-white active:scale-95", ping ? "bg-white text-black" : "bg-white/15")}
          >
            {ping ? <Bell className="size-3.5" /> : <BellOff className="size-3.5" />}
          </button>
        )}
      </div>
      {canMod && isHost && (
        <div className="mb-1 flex items-center gap-2 text-[11px] text-white/80">
          <ShieldCheck className="size-3.5 text-emerald-400" /> You can remove messages and mute or ban people.
          <button type="button" onClick={() => void setLiveChatOn(!chatOn)} className="ml-auto rounded-full bg-white/15 px-2.5 py-1 font-semibold active:bg-white/25">
            {chatOn ? "Turn chat off" : "Turn chat on"}
          </button>
        </div>
      )}
      <div
        ref={box}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
          if (stick.current) setBehind(false);
        }}
        className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain pr-1 [mask-image:linear-gradient(to_bottom,transparent,#000_14%)]"
        style={{ maxHeight }}
      >
        {chat.length === 0 && <p className="py-3 text-center text-xs text-white/60">No messages yet — say hi 👋</p>}
        {chat.map((m) => {
          const p = profiles[m.author_id];
          const name = p?.display_name || p?.username || "Someone";
          const removed = isRemoved(m);
          const mod = mods.includes(m.author_id) || m.author_id === stream?.host_id;
          const mine = m.author_id === me;
          const expanded = open === m.id && canMod && !mine && m.author_id !== stream?.host_id;
          return (
            <div key={m.id} className={cn("rounded-xl bg-black/40 px-2.5 py-1.5 text-white", CHAT_SIZE_CLASS[size])}>
              <button
                type="button"
                disabled={!canMod || mine || removed}
                onClick={() => setOpen(expanded ? null : m.id)}
                className="flex w-full items-start gap-2 text-left disabled:cursor-default"
              >
                <Avatar userId={m.author_id} name={name} color={p?.avatar_color} url={p?.avatar_url} size={22} plain />
                <span className="min-w-0 flex-1 break-words">
                  <b className={cn("mr-1", m.author_id === stream?.host_id ? "text-amber-300" : "text-white/90")}>{name}</b>
                  {mod && <span className="mr-1 rounded bg-emerald-500/25 px-1 text-[10px] font-bold text-emerald-300">{m.author_id === stream?.host_id ? "HOST" : "MOD"}</span>}
                  <span className={cn(removed && "italic text-white/45")}>{m.body}</span>
                </span>
              </button>
              {expanded && (
                <div className="mt-1.5 flex flex-wrap gap-1.5 pl-7">
                  <ModBtn label="Delete" onClick={() => void deleteLiveMessage(m.id).then(() => setOpen(null))} />
                  {TIMEOUTS.map((t) => (
                    <ModBtn key={t.label} label={t.minutes === null ? "Ban" : `Mute ${t.label}`} danger={t.minutes === null} onClick={() => void banLiveUser(m.author_id, t.minutes).then(() => setOpen(null))} />
                  ))}
                  <ModBtn label="Unban" onClick={() => void unbanLiveUser(m.author_id).then(() => setOpen(null))} />
                  {isHost && <ModBtn label={mods.includes(m.author_id) ? "Remove mod" : "Make mod"} onClick={() => void setLiveMod(m.author_id, !mods.includes(m.author_id)).then(() => setOpen(null))} />}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {behind && (
        <button
          type="button"
          onClick={() => {
            const el = box.current;
            if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
            stick.current = true;
            setBehind(false);
          }}
          className="absolute right-2 bottom-16 z-10 inline-flex h-8 items-center gap-1 rounded-full bg-white px-3 text-xs font-bold text-black shadow active:scale-95"
        >
          <ArrowDown className="size-3.5" /> New messages
        </button>
      )}
      <form
        className="mt-2 flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={500}
          disabled={!chatOn && !canMod}
          placeholder={chatOn || canMod ? "Say something…" : "Chat is off"}
          enterKeyHint="send"
          className="h-11 min-w-0 flex-1 rounded-full bg-black/55 px-4 text-base text-white outline-none placeholder:text-white/50 focus:ring-2 focus:ring-white/40 disabled:opacity-60"
        />
        <button type="submit" disabled={!text.trim() || busy} aria-label="Send" className="grid size-11 shrink-0 place-items-center rounded-full bg-white text-black disabled:opacity-40 active:scale-95">
          <Send className="size-5" />
        </button>
      </form>
    </div>
  );
}

function ModBtn({ label, onClick, danger }: { label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={cn("min-h-8 rounded-full px-3 text-xs font-semibold active:scale-95", danger ? "bg-rose-600 text-white" : "bg-white/20 text-white")}>
      {label}
    </button>
  );
}
