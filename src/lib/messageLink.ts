/** Message links (1.42.0) — copy a link to any message; opening it lands in
 *  the conversation with that message jumped to and highlighted. The link
 *  only works for people who can already open the conversation — it carries
 *  ids, not access. */

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const PARAM_RE = new RegExp(`^(${UUID}):(${UUID})$`, "i");

export function messageLink(origin: string, conversationId: string, messageId: string): string {
  const base = origin.replace(/\/$/, "");
  return `${base}/?msg=${encodeURIComponent(`${conversationId}:${messageId}`)}`;
}

export function parseMessageLinkParam(raw: string | null): { conversationId: string; messageId: string } | null {
  if (!raw) return null;
  const m = PARAM_RE.exec(raw.trim());
  if (!m) return null;
  return { conversationId: m[1]!.toLowerCase(), messageId: m[2]!.toLowerCase() };
}

const STASH_KEY = "nexus.pendingMessageLink";

/** AppShell stashes the target; the chat view consumes it once it can jump. */
export function stashMessageLink(conversationId: string, messageId: string) {
  try {
    sessionStorage.setItem(STASH_KEY, JSON.stringify({ conversationId, messageId }));
  } catch {
    /* private mode */
  }
}

export function takeMessageLink(): { conversationId: string; messageId: string } | null {
  try {
    const raw = sessionStorage.getItem(STASH_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(STASH_KEY);
    const v = JSON.parse(raw) as { conversationId?: string; messageId?: string };
    if (v.conversationId && v.messageId && parseMessageLinkParam(`${v.conversationId}:${v.messageId}`)) {
      return { conversationId: v.conversationId, messageId: v.messageId };
    }
  } catch {
    /* ignore */
  }
  return null;
}
