/**
 * Focused-conversation notification suppression (1.48.0) — pure logic.
 *
 * Rule: a message that lands in the conversation the user is *right now*
 * looking at (that chat is open AND the app window is focused AND the
 * document is visible) is already seen. It must NOT increment any unread /
 * new-notification counter, must NOT sync the app badge, and must NOT play
 * the incoming-message notification sound. The moment the app is
 * backgrounded, the window loses focus, or another conversation is open,
 * counting works exactly as before.
 *
 * Before 1.48.0 the realtime path only checked `document.hidden` — a
 * visible-but-unfocused window (another app on top, split view) still
 * swallowed counters via markRead, while the notification-inbox realtime
 * subscription incremented its counter for *every* insert, including the
 * open chat, and the message SFX fired even for the chat on screen.
 *
 * 1.63.0: suppression also needs a *fresh heartbeat*. iOS suspends a
 * backgrounded PWA/WebView without reliably firing blur/visibilitychange,
 * so the focus snapshot could claim "still looking at this chat" long
 * after the phone was locked — and that chat's notifications never showed.
 * The tracker now beats every 5 s while visible+focused; a stale beat
 * (older than VIEWING_HEARTBEAT_FRESH_MS) ends suppression.
 */

export type ViewingState = {
  /** Conversation the incoming row/message belongs to. */
  conversationId: string | null | undefined;
  /** Conversation currently open in the chat view. */
  openConversationId: string | null | undefined;
  /** document.hidden — tab/screen not visible at all. */
  documentHidden?: boolean | null;
  /** Window focus — false when another window/app is in front. */
  windowFocused?: boolean | null;
  /**
   * Last heartbeat tick (ms epoch) proving the page was alive, visible and
   * focused (1.63.0). iOS can suspend a backgrounded PWA/WebView without
   * reliably firing blur/visibilitychange, so a focus snapshot alone can go
   * stale and make a chat look "viewed" forever — suppressing its counters,
   * sounds and notifications indefinitely. When supplied (together with
   * `now`), the heartbeat must be fresh for suppression to apply.
   */
  focusAliveAt?: number | null;
  /** Evaluation time (ms epoch) for the heartbeat check; defaults to Date.now(). */
  now?: number | null;
};

/** A viewing heartbeat older than this no longer counts as "looking at it". */
export const VIEWING_HEARTBEAT_FRESH_MS = 15_000;

/** True only when the user is actively looking at this conversation. */
export function isViewingConversation(v: ViewingState): boolean {
  if (!v.conversationId || !v.openConversationId) return false;
  if (v.conversationId !== v.openConversationId) return false;
  if (v.documentHidden) return false;
  if (v.windowFocused === false) return false;
  if (typeof v.focusAliveAt === "number") {
    const now = typeof v.now === "number" ? v.now : Date.now();
    if (now - v.focusAliveAt > VIEWING_HEARTBEAT_FRESH_MS) return false;
  }
  return true;
}

/**
 * Whether the in-app local-notification fallback may be skipped because a
 * server push will show instead (1.63.0). Only skip when push is believed on
 * AND a live subscription was actually verified on this device — a cached
 * "on" state with a dead/expired subscription (iOS PWA subscriptions are
 * invalidated silently, and the server deletes dead endpoints) must fall
 * back to a local notification rather than show nothing at all.
 */
export function shouldSkipLocalFallback(pushState: string, subscriptionLive: boolean | null): boolean {
  return pushState === "on" && subscriptionLive === true;
}

export type IncomingDecision = {
  /** Add to unread counters / app badge. */
  countUnread: boolean;
  /** Play the incoming-message notification sound. */
  playSound: boolean;
  /** Fire a system/push-style notification. */
  notify: boolean;
  /** Mark the conversation read right away (it is on screen). */
  markReadNow: boolean;
};

/**
 * Decide what an incoming message from someone else may do. `muted` covers
 * the existing silence sources (DND, conversation/space mute, snooze,
 * phone-focus) — those already suppress sound + notify but historically
 * still counted unread, which stays unchanged.
 */
export function decideIncomingMessage(v: ViewingState & { fromMe?: boolean; muted?: boolean }): IncomingDecision {
  if (v.fromMe) return { countUnread: false, playSound: false, notify: false, markReadNow: false };
  if (isViewingConversation(v)) {
    return { countUnread: false, playSound: false, notify: false, markReadNow: true };
  }
  return {
    countUnread: true,
    playSound: !v.muted,
    notify: !v.muted,
    markReadNow: false,
  };
}

/**
 * Unread map with the currently-viewed conversation forced to zero —
 * applied after server refreshes (get_unread_counts / inbox reload) so a
 * periodic resync can never resurrect a counter for the chat on screen.
 */
export function suppressViewedUnread<T extends Record<string, number>>(unread: T, v: ViewingState): T {
  if (!isViewingConversation(v) || !v.conversationId) return unread;
  if (!unread[v.conversationId]) return unread;
  return { ...unread, [v.conversationId]: 0 };
}

/* ── live focus tracking (browser) ──────────────────────────────────── */

let trackedFocus: boolean | null = null;
let trackingStarted = false;
let aliveAt: number | null = null;
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

/** Current window-focus state; defaults to "focused" before tracking starts (SSR/first paint). */
export function appWindowFocused(): boolean {
  if (typeof document === "undefined") return true;
  if (typeof document.hasFocus === "function") {
    try {
      return document.hasFocus();
    } catch {
      /* fall through */
    }
  }
  return trackedFocus ?? true;
}

/** Last tick at which the page proved it was alive + visible + focused. */
export function viewingHeartbeatAt(): number | null {
  return aliveAt;
}

/** Start listening to focus/blur/visibility once (idempotent). */
export function startFocusTracking(): void {
  if (trackingStarted || typeof window === "undefined") return;
  trackingStarted = true;
  const beat = () => {
    if (typeof document !== "undefined" && !document.hidden && appWindowFocused()) aliveAt = Date.now();
  };
  const update = () => {
    trackedFocus = appWindowFocused();
    beat();
  };
  window.addEventListener("focus", update);
  window.addEventListener("blur", update);
  document.addEventListener("visibilitychange", update);
  update();
  // The heartbeat is what makes suppression self-healing: a suspended page
  // (iOS backgrounding/lock) stops beating, so its "viewing" claim goes
  // stale within VIEWING_HEARTBEAT_FRESH_MS instead of lasting forever.
  heartbeatTimer = setInterval(beat, 5_000);
  void heartbeatTimer;
}

/** Viewing state for a conversation id, read from the live browser. */
export function liveViewingState(conversationId: string | null | undefined, openConversationId: string | null | undefined): ViewingState {
  startFocusTracking();
  return {
    conversationId,
    openConversationId,
    documentHidden: typeof document !== "undefined" ? document.hidden : false,
    windowFocused: appWindowFocused(),
    focusAliveAt: aliveAt,
    now: Date.now(),
  };
}
