"use client";

import { useEffect } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { useApp, toast } from "@/store/app";
import { useChat } from "@/store/chat";
import { useCall, receiveRing, cancelRing, declineRing } from "./call";
import {
  addReactionLocal,
  bumpChatList,
  loadMessages,
  loadProfiles,
  loadSpace,
  markRead,
  mergeProfiles,
  refreshChatList,
  refreshFriends,
  refreshSpaces,
  refreshUnread,
  removeReactionLocal,
  isTimerNotice,
  loadTtl,
} from "./data";
import { logDiag } from "./diagLog";
import { sfx } from "./sounds";
import { useChatFx } from "./chatFx";
import { onInviteRow, loadPendingInvites } from "./gameInvites";
import { onScoreChallengeMessage, SCORE_CHALLENGE_RE } from "./scoreChallenges";
import { isEffect, playEffect } from "./effects";
import { isMuted } from "@/store/prefs";
import { isSpaceMuted } from "./spacePrefs";
import { phoneFocusActive } from "./phoneFocus";
import { conversationSnoozed } from "./chatReminders";
import { haptic } from "./haptics";
import { refreshBadges } from "./admin";
import { keepDeletedAt } from "./deletedBy";
import { ensureWebPush, nativeLocalNotify, usePush, webPushSubLive } from "./push";
import { syncAppBadge, totalUnread } from "./badge";
import { useMessageBanner } from "./messageBanner";
import { isNativeApp } from "./useMobile";
import { isPhoneDevice } from "./handset";
import type { Message, PresenceState, Profile, Reaction } from "./types";
import { decryptMessage } from "./e2ee";
import { decideIncomingMessage, liveViewingState, shouldSkipLocalFallback } from "./focusedChat";
import { prefs as libPrefs } from "./prefs";
import { notifyModeFor, silencedByMode } from "./notifyModes";

/** 1.61.0: per-chat notification mode (all / mentions / muted) as a silence source. */
function silencedByChatMode(m: Message): boolean {
  const s = useApp.getState();
  const myUsername = s.userId ? s.profiles[s.userId]?.username : null;
  return silencedByMode(notifyModeFor(libPrefs().chatNotifyModes, m.conversation_id), m.content, myUsername);
}
import {
  channelStillOpen,
  connectionLabel,
  inboxShouldToast,
  inboxToast,
  isLatestPreview,
  quietBaseline,
  sameRead,
  offlineKind,
  pinEventName,
  placesEventName,
  privacyEventName,
  privacyFromRow,
  rememberMessage,
  removedChannel,
  shouldPingTrail,
  toastPlace,
  trailEventName,
} from "./hundred";

type CallEvent = { id: string; conversation_id: string; caller_id: string; kind: "ring" | "cancel" | "decline"; created_at: string };

function spaceIdForConv(convId: string): string | null {
  const channels = useApp.getState().channels;
  for (const [sid, list] of Object.entries(channels)) {
    if (list.some((c) => c.id === convId)) return sid;
  }
  return null;
}

function notify(m: Message, opts?: { skipSound?: boolean }) {
  const s = useApp.getState();
  const sid = spaceIdForConv(m.conversation_id);
  if (s.myStatus === "dnd" || isMuted(m.conversation_id) || (sid && isSpaceMuted(sid)) || phoneFocusActive() || conversationSnoozed(m.conversation_id) || silencedByChatMode(m)) return;
  if (!opts?.skipSound) {
    sfx.messageFor(m.conversation_id);
    haptic.light();
  }
  const author = s.profiles[m.author_id]?.display_name ?? "New message";
  const body = m.content || m.attachment_name || "Sent an attachment";
  const chatOpen = useChat.getState().conversationId === m.conversation_id;

  // Telegram-style in-app banner when the app is visible but this chat isn't focused
  if (!document.hidden && !chatOpen) {
    useMessageBanner.getState().show({ conversationId: m.conversation_id, title: author, body });
  }

  if (isNativeApp()) {
    // System banner while backgrounded; in-app MessageBanner covers the foreground case
    if (document.hidden) void nativeLocalNotify(author, body, m.conversation_id, totalUnread());
    void syncAppBadge();
    return;
  }
  // With Web Push on AND a verified-live subscription, the service worker
  // shows background notifications (no duplicates). 1.63.0: the cached "on"
  // state alone is not proof — iOS kills PWA subscriptions silently and the
  // server deletes dead endpoints, so trusting the belief suppressed the
  // local fallback too and some chats simply never notified. When the
  // belief and reality disagree, heal the subscription in the background
  // and fall through to the local notification below.
  if (shouldSkipLocalFallback(usePush.getState().state, webPushSubLive())) return;
  if (usePush.getState().state === "on") void ensureWebPush();
  if (typeof Notification === "undefined" || Notification.permission !== "granted" || !document.hidden) return;
  try {
    const n = new Notification(author, { body, tag: m.conversation_id });
    n.onclick = () => window.focus();
  } catch {
    /* notifications blocked */
  }
}

const recentMessageIds = new Set<string>();

async function onMessageInsert(raw: Message) {
  if (!raw?.id || !rememberMessage(recentMessageIds, raw.id)) return;
  const m = await decryptMessage(raw);
  const app = useApp.getState();
  const me = app.userId;
  await loadProfiles([m.author_id]);

  const chat = useChat.getState();
  const isOpen = chat.conversationId === m.conversation_id;
  if (isTimerNotice(m)) void loadTtl(m.conversation_id);
  if (isOpen && m.author_id !== me && isEffect(m.effect) && Date.now() - new Date(m.created_at).getTime() < 60_000) playEffect(m.effect);
  if (isOpen) {
    useChat.setState((s) => {
      if (s.messages.some((x) => x.id === m.id)) return s;
      const live = { ...s.live };
      delete live[m.author_id];
      return { messages: [...s.messages, m], typing: { ...s.typing, [m.author_id]: 0 }, live };
    });
  }

  if (m.author_id !== me) {
    const sid = spaceIdForConv(m.conversation_id);
    const silenced =
      useApp.getState().myStatus === "dnd" ||
      isMuted(m.conversation_id) ||
      (!!sid && isSpaceMuted(sid)) ||
      phoneFocusActive() ||
      silencedByChatMode(m) ||
      conversationSnoozed(m.conversation_id);
    // 1.48.0: a message landing in the conversation the user is actively
    // viewing (open + window focused + visible) is already seen — no SFX,
    // no unread increment, no badge sync; it just marks read. Before, the
    // SFX fired anyway and a visible-but-unfocused window swallowed the
    // counter via markRead because only document.hidden was checked.
    const decision = decideIncomingMessage({ ...liveViewingState(m.conversation_id, chat.conversationId), muted: silenced });
    if (decision.playSound) {
      sfx.messageFor(m.conversation_id);
      haptic.light();
    }
    if (decision.markReadNow) {
      void markRead(m.conversation_id);
    } else if (decision.countUnread) {
      useApp.setState((s) => ({ unread: { ...s.unread, [m.conversation_id]: (s.unread[m.conversation_id] ?? 0) + 1 } }));
      notify(m, { skipSound: true }); // sound already played above (notify self-guards mutes/banners)
      if (isPhoneDevice()) {
        const name = useApp.getState().profiles[m.author_id]?.display_name || useApp.getState().profiles[m.author_id]?.username || "Nexus";
        void import("@/lib/phoneLink").then(({ recordChatNotice }) =>
          recordChatNotice({ title: name, body: (m.content || "New message").slice(0, 180), href: `/?conv=${m.conversation_id}` }),
        );
      }
      void syncAppBadge();
    }
    // schema-free arcade score duels arrive as DMs with a parseable 🎯 line
    if (m.content && SCORE_CHALLENGE_RE.test(m.content)) {
      onScoreChallengeMessage(m.author_id, m.content, m.id, m.created_at);
    }
  }

  const kind = useApp.getState().convKinds[m.conversation_id];
  if (kind === "dm" || kind === "group") {
    if (useApp.getState().chatList.some((c) => c.id === m.conversation_id)) bumpChatList(m);
    else void refreshChatList();
  } else if (!kind) {
    void refreshChatList();
  }
}

function onMessageUpdate(raw: Message) {
  void applyMessageUpdate(raw);
}
async function applyMessageUpdate(raw: Message) {
  const m = await decryptMessage(raw);
  const openId = useChat.getState().conversationId;
  if (m.conversation_id === openId) {
    useChat.setState((s) => ({
      messages: s.messages.map((x) => (x.id === m.id ? { ...x, ...m, deleted_at: keepDeletedAt(x.deleted_at, m.deleted_at), pending: false } : x)),
    }));
  }
  const row = useApp.getState().chatList.find((c) => c.id === m.conversation_id);
  if (row && isLatestPreview(row.last_message_at, m.created_at)) bumpChatList(m);
  else refreshChatListDebounced();
}

let chatListTimer: ReturnType<typeof setTimeout> | null = null;
function refreshChatListDebounced() {
  if (chatListTimer) clearTimeout(chatListTimer);
  chatListTimer = setTimeout(() => void refreshChatList(), 400);
}

function onCallEvent(e: CallEvent) {
  const s = useApp.getState();
  if (e.caller_id === s.userId) return;
  void loadProfiles([e.caller_id]);
  if (e.kind === "ring") {
    if (Date.now() - new Date(e.created_at).getTime() < 30000 && s.myStatus !== "dnd") receiveRing(e.conversation_id, e.caller_id);
  } else if (e.kind === "cancel") {
    cancelRing(e.conversation_id);
  } else if (e.kind === "decline") {
    if (useCall.getState().outgoingRing === e.conversation_id) {
      declineRing(e.conversation_id);
      const name = useApp.getState().profiles[e.caller_id]?.display_name ?? "They";
      toast(`${name} declined the call`);
    }
  }
}

let onlineChannel: RealtimeChannel | null = null;
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

/** Mirror Realtime presence into DB so public Link pages can show online (anon-safe). */
function beatPresence(status?: string) {
  const s = useApp.getState();
  if (!s.userId) return;
  const st = status ?? (s.myStatus === "invisible" ? "invisible" : s.myStatus);
  void supabase.rpc("presence_heartbeat", { p_status: st });
}

function trackPresence() {
  const ch = onlineChannel;
  const s = useApp.getState();
  if (!ch || !s.userId) return;
  if (s.myStatus === "invisible") {
    void ch.untrack();
    beatPresence("invisible");
    return;
  }
  const c = useCall.getState();
  const state: PresenceState = {
    user_id: s.userId,
    status: s.myStatus,
    voice: c.status !== "idle" ? c.conversationId : null,
    muted: c.muted,
    deafened: c.deafened,
    video: !!c.localCam,
    screen: !!c.localScreen,
    online_at: new Date().toISOString(),
  };
  void ch.track(state);
  beatPresence(s.myStatus);
}

let trackTimer: ReturnType<typeof setTimeout> | null = null;
function trackSoon() {
  if (trackTimer) clearTimeout(trackTimer);
  trackTimer = setTimeout(trackPresence, 150);
}

/** Broadcast the db channel state for the connection status center. */
function tellRealtimeState(status: string) {
  try {
    window.dispatchEvent(new CustomEvent("nexus:realtime", { detail: status }));
  } catch {
    /* old browsers */
  }
}

export function useRealtime(userId: string | null) {
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    let dbWasDown = false;

    const db = supabase
      .channel(`db:${userId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, ({ new: row }) => {
        void onMessageInsert(row as Message);
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages" }, ({ new: row }) => {
        onMessageUpdate(row as Message);
      })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "messages" }, ({ old }) => {
        // Hard-deleted row (e.g. purged tombstone) — drop it live for everyone.
        const id = (old as { id?: string })?.id;
        if (id) useChat.setState((s) => ({ messages: s.messages.filter((m) => m.id !== id) }));
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "message_reactions" }, ({ new: row }) => {
        const r = row as Reaction;
        if (useChat.getState().conversationId === r.conversation_id) addReactionLocal(r);
      })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "message_reactions" }, ({ old }) => {
        const r = old as Partial<Reaction>;
        if (r.message_id && r.user_id && r.emoji) removeReactionLocal(r as Reaction);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "friendships" }, () => {
        void refreshFriends();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "conversation_members" }, () => {
        refreshChatListDebounced();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "conversations" }, ({ new: row }) => {
        const c = row as { space_id?: string | null };
        if (c?.space_id) void loadSpace(c.space_id);
        else refreshChatListDebounced();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "space_members" }, ({ new: row }) => {
        void refreshSpaces();
        const sm = row as { space_id?: string };
        if (sm?.space_id && useApp.getState().channels[sm.space_id]) void loadSpace(sm.space_id);
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "call_events" }, ({ new: row }) => {
        onCallEvent(row as CallEvent);
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "game_invites" }, ({ new: row }) => {
        onInviteRow(row as Parameters<typeof onInviteRow>[0]);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "user_badges" }, () => {
        void refreshBadges();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "badges" }, () => {
        void refreshBadges();
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "profiles" }, ({ new: row }) => {
        const p = row as Profile;
        if (useApp.getState().profiles[p.id]) mergeProfiles([p]);
      })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "conversations" }, ({ old }) => {
        const id = (old as { id?: string }).id;
        if (!id) return;
        useApp.setState((s) => ({
          chatList: s.chatList.filter((c) => c.id !== id),
          channels: removedChannel(s.channels, id) as typeof s.channels,
        }));
        if (channelStillOpen(useChat.getState().conversationId, id)) {
          useChat.setState({ conversationId: null, messages: [], reads: {} });
        }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "read_states" }, ({ new: row }) => {
        const r = row as { user_id?: string; conversation_id?: string; last_read_at?: string };
        if (!r.user_id || !r.conversation_id || !r.last_read_at) return;
        if (useChat.getState().conversationId !== r.conversation_id) return;
        if (sameRead(useChat.getState().reads[r.user_id], r.last_read_at)) return;
        useChat.setState((s) => ({ reads: { ...s.reads, [r.user_id!]: r.last_read_at! } }));
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "message_pins" }, ({ new: row, old }) => {
        const conv = (row as { conversation_id?: string })?.conversation_id || (old as { conversation_id?: string })?.conversation_id;
        if (conv && useChat.getState().conversationId === conv) window.dispatchEvent(new Event(pinEventName()));
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notification_inbox", filter: `user_id=eq.${userId}` }, ({ new: row }) => {
        const n = row as { kind?: string; title?: string; body?: string };
        if (!inboxShouldToast(n.kind) || document.hidden) return;
        toast(inboxToast(n.title, n.body), "info");
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "user_privacy", filter: `user_id=eq.${userId}` }, ({ new: row }) => {
        const patch = privacyFromRow(row as Record<string, unknown>);
        if (patch) window.dispatchEvent(new CustomEvent(privacyEventName(), { detail: patch }));
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "wump_place_events", filter: `user_id=eq.${userId}` }, ({ new: row }) => {
        const ev = row as { kind?: string; place_name?: string };
        if (quietBaseline(ev.kind || "")) toast(toastPlace(ev.kind || "arrive", ev.place_name || ""), "info");
        window.dispatchEvent(new Event(placesEventName()));
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "wump_trail_points", filter: `user_id=eq.${userId}` }, ({ new: row }) => {
        const pt = row as { user_id?: string };
        if (shouldPingTrail(userId, pt.user_id)) window.dispatchEvent(new Event(trailEventName()));
      })
      .subscribe((status) => {
        tellRealtimeState(status);
        if (status === "SUBSCRIBED") {
          void loadPendingInvites();
          // Reconnect resync (1.31.0): the socket auto-reconnects with
          // backoff, but events missed while it was down are gone —
          // pull the current state back in once we're live again.
          if (dbWasDown && !cancelled) {
            dbWasDown = false;
            void refreshChatList();
            void refreshUnread().then(() => syncAppBadge());
            const conv = useChat.getState().conversationId;
            if (conv) void loadMessages(conv);
          }
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          if (!dbWasDown) logDiag("realtime", `Main channel ${status.toLowerCase().replace("_", " ")} — reconnecting`);
          dbWasDown = true;
        }
      });

    // Separate channel: pin_call_guests is not on the live database yet, and a missing
    // table on the main channel would stop message delivery.
    const pinInvites = supabase
      .channel(`pin-invites:${userId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "pin_call_guests", filter: `user_id=eq.${userId}` }, ({ new: row }) => {
        if (row.invited && useApp.getState().myStatus !== "dnd") toast("New group call invitation. Open Call rooms in a chat to join.");
      })
      .subscribe();

    const online = supabase.channel("online", { config: { private: true, presence: { key: userId } } });
    online
      .on("presence", { event: "sync" }, () => {
        const state = online.presenceState() as unknown as Record<string, PresenceState[]>;
        const presence: Record<string, PresenceState> = {};
        for (const [key, metas] of Object.entries(state)) {
          const last = metas[metas.length - 1];
          if (last) presence[key] = last;
        }
        useApp.setState({ presence });
        void loadProfiles(Object.keys(presence));
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED" && !cancelled) trackPresence();
      });
    onlineChannel = online;
    beatPresence();
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    heartbeatTimer = setInterval(() => {
      if (document.hidden) return;
      beatPresence();
    }, 60_000);

    const unsubCall = useCall.subscribe((c, p) => {
      if (
        c.status !== p.status ||
        c.conversationId !== p.conversationId ||
        c.muted !== p.muted ||
        c.deafened !== p.deafened ||
        c.localCam !== p.localCam ||
        c.localScreen !== p.localScreen
      )
        trackSoon();
    });
    const unsubApp = useApp.subscribe((a, p) => {
      if (a.myStatus !== p.myStatus) trackSoon();
    });

    // Re-sync when the tab / iPhone app comes back (sleep, backgrounded WebView…)
    const onVisible = () => {
      if (document.hidden) return;
      beatPresence();
      const conv = useChat.getState().conversationId;
      if (conv) void markRead(conv);
      void refreshChatList();
      void refreshUnread().then(() => syncAppBadge());
    };
    const onNet = () => {
      const online = navigator.onLine;
      toast(connectionLabel(online), offlineKind(online));
      if (online) {
        void refreshChatList();
        void refreshUnread();
      }
    };
    window.addEventListener("online", onNet);
    window.addEventListener("offline", onNet);

    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);

    // Presence cleanup on tab close (1.31.0): pagehide is the last
    // reliable moment to tell the server we're gone, so friends don't
    // see a ghost "online" until the heartbeat ages out.
    const onPageHide = () => beatPresence("offline");
    window.addEventListener("pagehide", onPageHide);

    return () => {
      cancelled = true;
      unsubCall();
      unsubApp();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener("online", onNet);
      window.removeEventListener("offline", onNet);
      window.removeEventListener("pagehide", onPageHide);
      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
      beatPresence("offline");
      void supabase.removeChannel(db);
      void supabase.removeChannel(pinInvites);
      void supabase.removeChannel(online);
      onlineChannel = null;
    };
  }, [userId]);
}

/** Typing indicator channel for the open conversation */
export function useTypingChannel(convId: string | null, userId: string | null) {
  useEffect(() => {
    if (!convId || !userId) return;
    const ch = supabase.channel(`chat:${convId}`, { config: { private: true, broadcast: { self: false } } });
    ch.on("broadcast", { event: "typing" }, ({ payload }) => {
      const from = (payload as { from: string }).from;
      if (from === userId) return;
      useChat.setState((s) => ({ typing: { ...s.typing, [from]: Date.now() + 4000 } }));
    })
      .on("broadcast", { event: "five" }, ({ payload }) => {
        const { from, kind, to } = payload as { from: string; kind: "ask" | "back"; to?: string };
        if (from === userId) return;
        if (kind === "ask") useChat.setState({ five: { from, at: Date.now() } });
        else if (kind === "back" && to === userId) {
          playEffect("fireworks");
          haptic.heavy();
          const n = useApp.getState().profiles[from]?.display_name ?? "Your friend";
          toast(`🙌 ${n} high-fived you back!`, "success");
        }
      })
      .on("broadcast", { event: "live" }, ({ payload }) => {
        const { from, text } = payload as { from: string; text: string };
        if (from === userId || typeof text !== "string") return;
        useChat.setState((s) => {
          const live = { ...s.live };
          if (text) live[from] = { text: text.slice(0, 500), exp: Date.now() + 6000 };
          else delete live[from];
          return { live, typing: { ...s.typing, [from]: text ? Date.now() + 4000 : 0 } };
        });
      })
      .subscribe();
    typingChannel = ch;
    const sweep = setInterval(() => {
      const now = Date.now();
      const t = useChat.getState().typing;
      if (Object.values(t).some((exp) => exp && exp < now)) {
        const next: Record<string, number> = {};
        for (const [k, v] of Object.entries(t)) if (v > now) next[k] = v;
        useChat.setState({ typing: next });
      }
      const lv = useChat.getState().live;
      if (Object.values(lv).some((x) => x.exp < now)) {
        const next: typeof lv = {};
        for (const [k, v] of Object.entries(lv)) if (v.exp > now) next[k] = v;
        useChat.setState({ live: next });
      }
    }, 1000);
    return () => {
      clearInterval(sweep);
      // A pending live-typing flush must not fire into the next chat's
      // channel after a switch (1.31.0 race fix).
      if (liveTimer) {
        clearTimeout(liveTimer);
        liveTimer = null;
      }
      pendingLive = null;
      liveShown = false;
      useChat.setState({ live: {} });
      if (typingChannel === ch) typingChannel = null;
      void supabase.removeChannel(ch);
    };
  }, [convId, userId]);
}

let typingChannel: RealtimeChannel | null = null;
let lastTypingSent = 0;
export function sendTyping(userId: string) {
  const now = Date.now();
  if (!useChatFx.getState().showTyping) return;
  if (!typingChannel || now - lastTypingSent < 2500) return;
  lastTypingSent = now;
  void typingChannel.send({ type: "broadcast", event: "typing", payload: { from: userId } });
}

/** live typing: others see your draft as you type (only if you turned it on) */
let liveTimer: ReturnType<typeof setTimeout> | null = null;
let lastLive = 0;
let pendingLive: string | null = null;
let liveShown = false;
export function sendLive(userId: string, text: string) {
  const fx = useChatFx.getState();
  if (!typingChannel || !fx.showTyping || !fx.liveTyping) {
    if (liveShown && typingChannel) void typingChannel.send({ type: "broadcast", event: "live", payload: { from: userId, text: "" } });
    liveShown = false;
    return;
  }
  pendingLive = text;
  const flush = () => {
    liveTimer = null;
    if (pendingLive === null || !typingChannel) return;
    lastLive = Date.now();
    liveShown = !!pendingLive;
    void typingChannel.send({ type: "broadcast", event: "live", payload: { from: userId, text: pendingLive.slice(0, 500) } });
    pendingLive = null;
  };
  if (!text) return flush(); // clear immediately (sent / deleted)
  if (liveTimer) return;
  const wait = Math.max(0, 110 - (Date.now() - lastLive));
  liveTimer = setTimeout(flush, wait);
}

/** ✋ ask everyone in the open chat for a high five */
let lastFive = 0;
export function sendFive(userId: string) {
  if (!typingChannel || Date.now() - lastFive < 3000) return false;
  lastFive = Date.now();
  void typingChannel.send({ type: "broadcast", event: "five", payload: { from: userId, kind: "ask" } });
  return true;
}
export function answerFive(userId: string, to: string) {
  useChat.setState({ five: null });
  if (!typingChannel) return;
  void typingChannel.send({ type: "broadcast", event: "five", payload: { from: userId, kind: "back", to } });
  playEffect("fireworks");
  haptic.heavy();
}
