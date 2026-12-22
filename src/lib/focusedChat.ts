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
};

/** True only when the user is actively looking at this conversation. */
export function isViewingConversation(v: ViewingState): boolean {
  if (!v.conversationId || !v.openConversationId) return false;
  if (v.conversationId !== v.openConversationId) return false;
  if (v.documentHidden) return false;
  if (v.windowFocused === false) return false;
  return true;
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

/** Start listening to focus/blur/visibility once (idempotent). */
export function startFocusTracking(): void {
  if (trackingStarted || typeof window === "undefined") return;
  trackingStarted = true;
  const update = () => {
    trackedFocus = appWindowFocused();
  };
  window.addEventListener("focus", update);
  window.addEventListener("blur", update);
  document.addEventListener("visibilitychange", update);
  update();
}

/** Viewing state for a conversation id, read from the live browser. */
export function liveViewingState(conversationId: string | null | undefined, openConversationId: string | null | undefined): ViewingState {
  startFocusTracking();
  return {
    conversationId,
    openConversationId,
    documentHidden: typeof document !== "undefined" ? document.hidden : false,
    windowFocused: appWindowFocused(),
  };
}
