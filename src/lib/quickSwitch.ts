/** Rank chats, channels, and friends for the Nexus quick switcher. */

export type SwitchKind = "chat" | "channel" | "friend" | "hub";

export type SwitchItem = {
  id: string;
  kind: SwitchKind;
  title: string;
  subtitle?: string;
  conversationId?: string;
  spaceId?: string | null;
  userId?: string;
  hub?: string;
};

export function scoreSwitch(query: string, title: string, subtitle = "") {
  const q = query.trim().toLowerCase();
  if (!q) return 1;
  const t = title.toLowerCase();
  const s = subtitle.toLowerCase();
  if (t === q) return 100;
  if (t.startsWith(q)) return 80;
  if (t.includes(q)) return 50;
  if (s.includes(q)) return 20;
  return 0;
}

export function filterSwitchItems(items: SwitchItem[], query: string, limit = 12) {
  return items
    .map((item) => ({ item, score: scoreSwitch(query, item.title, item.subtitle) }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title))
    .slice(0, limit)
    .map((row) => row.item);
}
