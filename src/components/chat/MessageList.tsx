"use client";

import TypingBubbles from "./TypingBubbles";
import { HighFivePrompt } from "./Extras";

import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ChevronDown, Check, Timer } from "lucide-react";
import { useApp } from "@/store/app";
import { useChat } from "@/store/chat";
import { clearChatWallpaper, getChatWallpaper, loadSharedWallpaper, setChatWallpaper, subscribeChatWallpapers } from "@/lib/chatWallpaper";
import { supabase } from "@/lib/supabase";
import { TTL_OPTIONS, expired, isTimerNotice, loadOlder, loadProfiles, loadUntilMessage, purgeExpired } from "@/lib/data";
import { formatDay, sameDay } from "@/lib/utils";
import MessageBubble from "./MessageBubble";
import HiddenMessage from "./HiddenMessage";
import { usePrefs } from "@/lib/prefs";
import { loadBlocks } from "@/lib/blocks";
import type { Message } from "@/lib/types";
import { dmSeenTitle, groupSeenTitle, latestOwnId, prefersReducedMotion, seenCount, seenLabel, srNewMessage } from "@/lib/hundred";
import { selectable, toggleSelected } from "@/lib/messageSelect";
import { canSeeDeletedTombstone } from "@/lib/deletedBy";
import EmptyState from "@/components/ui/EmptyState";

const GROUP_GAP = 5 * 60 * 1000;

export default function MessageList({ conversationId, initialUnread }: { conversationId: string; initialUnread: number }) {
  const allMessages = useChat((s) => s.messages);
  const ttl = useApp((s) => s.convTtl[conversationId]);
  const profiles = useApp((s) => s.profiles);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    void loadBlocks();
  }, []);
  useEffect(() => {
    if (!ttl) return;
    const every = ttl <= 300 ? 1000 : 30_000;
    const t = setInterval(() => setNow(Date.now()), every);
    const purge = setInterval(() => purgeExpired(conversationId), ttl <= 3600 ? 15_000 : 60_000);
    return () => {
      clearInterval(t);
      clearInterval(purge);
    };
  }, [ttl, conversationId]);
  // disappearing messages: hide anything past the timer right away (the server deletes it within ~15 min)
  const myRole = useApp((s) => (s.userId ? s.profiles[s.userId]?.site_role : undefined));
  const seeDeleted = canSeeDeletedTombstone(myRole);
  const meId = useApp((s) => s.userId);
  useEffect(() => {
    if (meId && !myRole) void loadProfiles([meId]);
  }, [meId, myRole]);
  const messages = useMemo(() => {
    const live = ttl ? allMessages.filter((m) => !expired(m, ttl, now)) : allMessages;
    return seeDeleted ? live : live.filter((m) => !m.deleted_at);
  }, [allMessages, ttl, now, seeDeleted]);
  const loading = useChat((s) => s.loading);
  const hasMore = useChat((s) => s.hasMore);
  const jumpTo = useChat((s) => s.jumpTo);
  const selectMode = useChat((s) => s.selectMode);
  const selectedIds = useChat((s) => s.selectedIds);
  const me = useApp((s) => s.userId);
  const kind = useApp((s) => s.convKinds[conversationId]);
  const reads = useChat((s) => s.reads);
  const lastOwn = latestOwnId(messages, me);
  const lastMsg = messages[messages.length - 1];
  const liveText = lastMsg && lastMsg.author_id !== me ? srNewMessage(profiles[lastMsg.author_id]?.display_name, lastMsg.deleted_at && seeDeleted ? "deleted a message" : lastMsg.content || "sent a message") : "";
  const showNames = kind !== "dm";
  const previewsOn = usePrefs((s) => s.linkPreviews);
  const linkEmbeds = (kind === "dm" || kind === "group") && previewsOn;

  const ref = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const snapshot = useRef<{ height: number; top: number; firstId: string | undefined } | null>(null);
  const lastCount = useRef(0);
  const [showJump, setShowJump] = useState(false);
  const [unreadMarker, setUnreadMarker] = useState<string | null>(null);

  // place the "NEW" divider once, on first load
  useEffect(() => {
    if (unreadMarker || initialUnread <= 0 || messages.length === 0) return;
    const others = messages.filter((m) => m.author_id !== me);
    const target = others[Math.max(0, others.length - initialUnread)];
    if (target) setUnreadMarker(target.id);
  }, [messages, initialUnread, me, unreadMarker]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const snap = snapshot.current;
    if (snap && messages[0]?.id !== snap.firstId) {
      // older messages were prepended — keep the viewport anchored
      el.scrollTop = el.scrollHeight - snap.height + snap.top;
      snapshot.current = null;
    } else if (messages.length !== lastCount.current) {
      const last = messages[messages.length - 1];
      const firstLoad = lastCount.current === 0;
      if (firstLoad || atBottom.current || last?.author_id === me) {
        el.scrollTop = el.scrollHeight;
      }
    }
    lastCount.current = messages.length;
  }, [messages, me]);

  // keep pinned to bottom while images load
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      if (atBottom.current) el.scrollTop = el.scrollHeight;
    });
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!jumpTo) return;
    let gone = false;
    const flash = () => {
      const node = ref.current?.querySelector<HTMLElement>(`[data-mid="${jumpTo}"]`);
      if (!node) return false;
      node.scrollIntoView({ block: "center", behavior: prefersReducedMotion() ? "auto" : "smooth" });
      node.classList.remove("flash");
      void node.offsetWidth;
      node.classList.add("flash");
      return true;
    };
    void (async () => {
      if (!flash()) await loadUntilMessage(jumpTo);
      if (gone) return;
      flash();
      useChat.setState({ jumpTo: null });
    })();
    return () => {
      gone = true;
    };
  }, [jumpTo]);

  function onScroll() {
    const el = ref.current;
    if (!el) return;
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    atBottom.current = dist < 120;
    setShowJump(dist > 600);
    if (el.scrollTop < 240 && hasMore && !loading && !snapshot.current) {
      snapshot.current = { height: el.scrollHeight, top: el.scrollTop, firstId: messages[0]?.id };
      void loadOlder().then(() => {
        // nothing was prepended → release snapshot
        if (snapshot.current && useChat.getState().messages[0]?.id === snapshot.current.firstId) snapshot.current = null;
      });
    }
  }

  const byId = useMemo(() => {
    const map: Record<string, Message> = {};
    for (const m of messages) map[m.id] = m;
    return map;
  }, [messages]);

  const wallpaper = useSyncExternalStore(
    subscribeChatWallpapers,
    () => getChatWallpaper(conversationId),
    () => null,
  );

  useEffect(() => {
    void loadSharedWallpaper(conversationId);
    const channel = supabase
      .channel(`wall-${conversationId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "conversations", filter: `id=eq.${conversationId}` }, (payload) => {
        const url = (payload.new as { wallpaper_url?: string | null }).wallpaper_url;
        if (url) setChatWallpaper(conversationId, url);
        else clearChatWallpaper(conversationId);
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [conversationId]);

  return (
    <div className="relative min-h-0 flex-1">
      {wallpaper && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 overflow-hidden"
          style={{
            backgroundColor: "var(--color-wall, #1b2733)",
            backgroundImage: `url(${JSON.stringify(wallpaper)})`,
            backgroundSize: "cover",
            backgroundPosition: "center",
            backgroundRepeat: "no-repeat",
            // Match global glass wallpaper: subtle blur + dim from appearance prefs
            filter: "blur(var(--app-bg-blur, 0px)) brightness(var(--app-bg-dim, .75))",
            transform: "scale(1.04)",
          }}
        />
      )}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveText}
      </div>
      <div
        ref={ref}
        onScroll={onScroll}
        onClickCapture={(e) => {
          // multi-select: taps toggle selection instead of activating the message
          if (!selectMode) return;
          const node = (e.target as HTMLElement).closest?.("[data-mid]");
          const id = node?.getAttribute("data-mid");
          if (!id) return;
          const target = byId[id];
          if (!target || !selectable(target)) return;
          e.preventDefault();
          e.stopPropagation();
          useChat.setState({ selectedIds: toggleSelected(useChat.getState().selectedIds, id) });
        }}
        className="chat-wallpaper relative h-full overflow-y-auto"
        style={wallpaper ? { backgroundImage: "none", backgroundColor: "transparent" } : undefined}
      >
        <div className="mx-auto flex max-w-4xl flex-col px-2 py-4 sm:px-6">
          {!!ttl && (
            <div className="sticky top-2 z-20 mb-2 flex items-center gap-1.5 self-center rounded-full bg-accent/20 px-3 py-1 text-xs font-semibold text-txt backdrop-blur">
              <Timer className="size-3.5" /> Messages disappear after {TTL_OPTIONS.find((o) => o.secs === ttl)?.label ?? "a while"}
            </div>
          )}
          {!hasMore && messages.length > 0 && (
            <div className="mb-6 self-center rounded-2xl bg-black/30 px-4 py-2 text-center text-sm text-sub">This is the beginning of the conversation ✨</div>
          )}
          {loading && messages.length === 0 && <SkeletonRows />}
          {!loading && messages.length === 0 && (
            <EmptyState className="mt-16" icon="👋" title="No messages here yet" body="Send a message or drop a file to get things started." />
          )}
          {messages.map((m, i) => {
            const prev = messages[i - 1];
            const next = messages[i + 1];
            const d = new Date(m.created_at);
            const newDay = !prev || !sameDay(new Date(prev.created_at), d);
            const joinsPrev =
              !!prev && !newDay && prev.author_id === m.author_id && d.getTime() - new Date(prev.created_at).getTime() < GROUP_GAP;
            const joinsNext =
              !!next &&
              next.author_id === m.author_id &&
              sameDay(new Date(next.created_at), d) &&
              new Date(next.created_at).getTime() - d.getTime() < GROUP_GAP &&
              next.id !== unreadMarker;
            return (
              <Fragment key={m.id}>
                {newDay && (
                  <div className="sticky top-2 z-30 my-3 self-center rounded-full bg-black/40 px-3 py-1 text-xs font-medium text-white/90 backdrop-blur">
                    {formatDay(m.created_at)}
                  </div>
                )}
                {m.id === unreadMarker && (
                  <div className="my-2 flex items-center gap-2">
                    <div className="h-px flex-1 bg-dnd" />
                    <span className="rounded bg-dnd px-1.5 text-[10px] font-bold text-white">NEW</span>
                  </div>
                )}
                <div className={selectMode ? "msg-row relative pl-9" : "msg-row"}>
                {selectMode && (
                  <button
                    type="button"
                    data-mid={m.id}
                    aria-label={selectedIds.includes(m.id) ? "Deselect message" : "Select message"}
                    aria-pressed={selectedIds.includes(m.id)}
                    className={`absolute top-1/2 left-1 z-20 grid size-6 -translate-y-1/2 place-items-center rounded-full border-2 ${selectedIds.includes(m.id) ? "border-accent bg-accent text-white" : "border-sub/60 bg-black/30 text-transparent"}`}
                  >
                    <Check className="size-4" strokeWidth={3} />
                  </button>
                )}
                {isTimerNotice(m) ? (
                  <div className="my-2 flex items-center gap-1.5 self-center rounded-full bg-black/30 px-3 py-1 text-xs text-sub">
                    <Timer className="size-3.5" />
                    <span className="font-semibold">{m.author_id === me ? "You" : (profiles[m.author_id]?.display_name ?? "Someone")}</span>
                    <span>{m.content!.slice(2).replace(/^Set/, "set").replace(/^Turned/, "turned")}</span>
                  </div>
                ) : (
                <HiddenMessage authorId={m.author_id} content={m.content} mine={m.author_id === me} deleted={!!m.deleted_at}>
                <MessageBubble
                  message={m}
                  mine={m.author_id === me}
                  first={!joinsPrev || m.id === unreadMarker}
                  last={!joinsNext}
                  showNames={showNames}
                  replied={m.reply_to_id ? byId[m.reply_to_id] ?? null : null}
                  linkEmbeds={linkEmbeds}
                  seen={m.id === lastOwn ? seenCount(m.created_at, reads, me, m.pending, m.deleted_at) : 0}
                  seenText={m.id === lastOwn ? seenLabel(seenCount(m.created_at, reads, me, m.pending, m.deleted_at), kind) : null}
                  seenTitle={kind === "dm" ? dmSeenTitle() : groupSeenTitle(seenCount(m.created_at, reads, me, m.pending, m.deleted_at))}
                />
                </HiddenMessage>
                )}
                </div>
              </Fragment>
            );
          })}
          <TypingBubbles />
        </div>
      </div>
      {unreadMarker && showJump && (
        <button
          type="button"
          onClick={() => useChat.setState({ jumpTo: unreadMarker })}
          className="absolute bottom-4 left-5 z-10 inline-flex animate-pop items-center gap-1.5 rounded-full border border-accent/50 bg-accent/90 px-3.5 py-2.5 text-sm font-semibold text-white shadow-xl backdrop-blur-md hover:bg-accent"
          aria-label="Jump to first unread message"
        >
          <span className="pr-0.5">First unread</span>
        </button>
      )}
      {showJump && (
        <button
          type="button"
          onClick={() => {
            const el = ref.current;
            if (!el) return;
            el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
            atBottom.current = true;
            setShowJump(false);
          }}
          className="absolute right-5 bottom-4 z-10 inline-flex animate-pop items-center gap-1.5 rounded-full border border-line/80 bg-side/95 px-3.5 py-2.5 text-sm font-semibold text-txt shadow-xl backdrop-blur-md hover:bg-hover"
          aria-label="Jump to latest messages"
        >
          <ChevronDown className="size-5" />
          <span className="pr-0.5">Latest</span>
        </button>
      )}
      <HighFivePrompt />
    </div>
  );
}

function SkeletonRows() {
  return (
    <div className="space-y-4">
      {[60, 40, 75, 30, 55].map((w, i) => (
        <div key={i} className={i % 2 ? "flex justify-end" : "flex"}>
          <div className="h-10 animate-pulse rounded-2xl bg-white/5" style={{ width: `${w}%` }} />
        </div>
      ))}
    </div>
  );
}
