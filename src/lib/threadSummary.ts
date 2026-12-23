/**
 * Thread Summary Cards (slate 2026-12-23) — an on-device, extractive digest
 * of a conversation: who talked, the messages people reacted to most, the
 * longest/most substantial posts, questions that may still be open, links
 * shared and decision-ish lines ("let's…", "we decided…"). No AI service —
 * the card says exactly how it was made. Pure and testable.
 */

export type SummaryMessage = {
  id: string;
  author_id: string;
  content: string | null;
  created_at: string;
  attachment_name?: string | null;
  reactions?: number;
};

export type ThreadDigest = {
  messageCount: number;
  participants: { userId: string; count: number }[];
  topReacted: SummaryMessage[];
  keyPoints: SummaryMessage[];
  openQuestions: SummaryMessage[];
  links: string[];
  decisions: SummaryMessage[];
  rangeLabel: string;
};

const URL_RE = /https?:\/\/[^\s<>"')]+/g;
const DECISION_RE = /\b(decided|we'll|lets|let's|agreed|final|confirmed|ship it|go with|deadline|due (on|by)|scheduled for)\b/i;
const SKIP_RE = /^\[?(gif|sticker|image|voice|file):/i;

function usable(m: SummaryMessage): string | null {
  const t = (m.content ?? "").trim();
  if (!t || SKIP_RE.test(t)) return null;
  if (t.startsWith("[") && t.includes("]") && t.length < 40) return null; // tokens/cards
  return t;
}

export function buildDigest(messages: readonly SummaryMessage[], nameOf: (userId: string) => string = () => "Someone"): ThreadDigest {
  const withText = messages
    .map((m) => ({ m, text: usable(m) }))
    .filter((x): x is { m: SummaryMessage; text: string } => !!x.text);

  const counts = new Map<string, number>();
  for (const m of messages) counts.set(m.author_id, (counts.get(m.author_id) ?? 0) + 1);
  const participants = [...counts.entries()]
    .map(([userId, count]) => ({ userId, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  const topReacted = [...withText]
    .filter((x) => (x.m.reactions ?? 0) > 0)
    .sort((a, b) => (b.m.reactions ?? 0) - (a.m.reactions ?? 0))
    .slice(0, 3)
    .map((x) => x.m);

  const keyPoints = [...withText]
    .filter((x) => x.text.length >= 90)
    .sort((a, b) => b.text.length - a.text.length)
    .slice(0, 3)
    .map((x) => x.m);

  const openQuestions = withText
    .filter((x) => x.text.includes("?") && !DECISION_RE.test(x.text))
    .slice(-3)
    .map((x) => x.m);

  const decisions = withText.filter((x) => DECISION_RE.test(x.text)).slice(-3).map((x) => x.m);

  const links: string[] = [];
  for (const x of withText) {
    for (const u of x.text.match(URL_RE) ?? []) {
      if (!links.includes(u)) links.push(u);
      if (links.length >= 5) break;
    }
    if (links.length >= 5) break;
  }

  const first = messages[0];
  const last = messages[messages.length - 1];
  const rangeLabel =
    first && last
      ? `${new Date(first.created_at).toLocaleDateString()} – ${new Date(last.created_at).toLocaleDateString()}`
      : "";

  void nameOf;
  return { messageCount: messages.length, participants, topReacted, keyPoints, openQuestions, links, decisions, rangeLabel };
}

export function digestToText(digest: ThreadDigest, title: string, nameOf: (userId: string) => string): string {
  const clip = (s: string | null, n = 220) => {
    const t = (s ?? "").replace(/\s+/g, " ").trim();
    return t.length > n ? `${t.slice(0, n - 1)}…` : t;
  };
  const lines = [
    `🧵 Thread summary — ${title}`,
    `${digest.messageCount} messages · ${digest.rangeLabel}`,
    digest.participants.length
      ? `Most active: ${digest.participants.map((p) => `${nameOf(p.userId)} (${p.count})`).join(", ")}`
      : "",
    digest.topReacted.length ? `\nMost reacted:\n${digest.topReacted.map((m) => `• ${nameOf(m.author_id)}: ${clip(m.content)}`).join("\n")}` : "",
    digest.keyPoints.length ? `\nKey points:\n${digest.keyPoints.map((m) => `• ${nameOf(m.author_id)}: ${clip(m.content)}`).join("\n")}` : "",
    digest.decisions.length ? `\nDecisions & plans:\n${digest.decisions.map((m) => `• ${clip(m.content)}`).join("\n")}` : "",
    digest.openQuestions.length ? `\nOpen questions:\n${digest.openQuestions.map((m) => `• ${clip(m.content, 160)}`).join("\n")}` : "",
    digest.links.length ? `\nLinks:\n${digest.links.map((l) => `• ${l}`).join("\n")}` : "",
    `\n(Made on-device from the messages above — no AI service involved.)`,
  ];
  return lines.filter(Boolean).join("\n");
}

const KEY = "nexus.threadDigests.v1";

export function loadPinnedDigest(conversationId: string): string | null {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, string>;
    return typeof all[conversationId] === "string" ? all[conversationId] : null;
  } catch {
    return null;
  }
}

export const DIGEST_CHANGED_EVENT = "nexus:digest-changed";

export function savePinnedDigest(conversationId: string, text: string | null): void {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, string>;
    if (text) all[conversationId] = text.slice(0, 6000);
    else delete all[conversationId];
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* device-local only */
  }
  try {
    window.dispatchEvent(new CustomEvent(DIGEST_CHANGED_EVENT, { detail: { conversationId } }));
  } catch {
    /* not in a browser */
  }
}
