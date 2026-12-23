/**
 * Per-chat notification modes (1.61.0) — pure logic.
 *
 * Each conversation can be set to:
 *  - "all": every message notifies (the long-standing default),
 *  - "mentions": only messages that @-mention you notify; others still
 *    count as unread silently (same treatment the existing mute sources
 *    get in focusedChat.decideIncomingMessage),
 *  - "muted": nothing notifies (sound, banner and push all suppressed;
 *    unread counting is unchanged, exactly like the existing mute).
 *
 * The mode lives in prefs.chatNotifyModes; this module only decides.
 */

export type ChatNotifyMode = "all" | "mentions" | "muted";

export const CHAT_NOTIFY_MODES: { id: ChatNotifyMode; label: string; hint: string }[] = [
  { id: "all", label: "All messages", hint: "Notify for every message" },
  { id: "mentions", label: "Mentions only", hint: "Notify only when you are @-mentioned" },
  { id: "muted", label: "Muted", hint: "No sounds or banners from this chat" },
];

export function notifyModeFor(map: Record<string, ChatNotifyMode> | undefined | null, conversationId: string): ChatNotifyMode {
  const m = map?.[conversationId];
  return m === "mentions" || m === "muted" ? m : "all";
}

/** True when the message text @-mentions the given username (word-boundary, case-insensitive). */
export function mentionsUser(content: string | null | undefined, username: string | null | undefined): boolean {
  if (!content || !username) return false;
  const needle = `@${username.toLowerCase()}`;
  const hay = content.toLowerCase();
  let i = hay.indexOf(needle);
  while (i !== -1) {
    const after = hay[i + needle.length];
    if (after === undefined || !/[a-z0-9._-]/.test(after)) return true;
    i = hay.indexOf(needle, i + 1);
  }
  return false;
}

/**
 * Whether the per-chat mode silences this message. Silenced means: no
 * sound, no banner, no push — unread counting still happens (matching how
 * the existing mute/DND sources behave).
 */
export function silencedByMode(mode: ChatNotifyMode, content: string | null | undefined, myUsername: string | null | undefined): boolean {
  if (mode === "muted") return true;
  if (mode === "mentions") return !mentionsUser(content, myUsername);
  return false;
}
