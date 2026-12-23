/** Rank chats, channels, and friends for the Nexus quick switcher. */

export type SwitchKind = "chat" | "channel" | "friend" | "hub" | "tool" | "action";

export type SwitchItem = {
  id: string;
  kind: SwitchKind;
  title: string;
  subtitle?: string;
  conversationId?: string;
  spaceId?: string | null;
  userId?: string;
  hub?: string;
  /** Apps tool id (kind "tool") — opened via hub "apps" + appsTool. */
  tool?: string;
  /** Named action (kind "action"): "mark-all-read" | "settings" | "shortcuts". */
  action?: string;
};

/**
 * Static places + actions the switcher can jump to (1.61.0: previously it
 * only knew two hubs). Hubs use the app's hub ids; tools use Apps tool ids.
 */
export const SWITCH_PLACES: SwitchItem[] = [
  { id: "hub:apps", kind: "hub", title: "Apps", subtitle: "All tools", hub: "apps" },
  { id: "hub:games", kind: "hub", title: "Games", subtitle: "Play", hub: "games" },
  { id: "hub:studio", kind: "hub", title: "Studio", subtitle: "Creator studio", hub: "studio" },
  { id: "hub:gram", kind: "hub", title: "NexusGram", subtitle: "Photos and shorts", hub: "gram" },
  { id: "hub:updates", kind: "hub", title: "Updates", subtitle: "What's new", hub: "updates" },
  { id: "tool:drive", kind: "tool", title: "Drive", subtitle: "Files", tool: "drive" },
  { id: "tool:nexusai", kind: "tool", title: "Nexus AI", subtitle: "Assistant, bots, help", tool: "nexusai" },
  { id: "tool:community", kind: "tool", title: "Community", subtitle: "Feature requests & bug fixes", tool: "community" },
  { id: "action:settings", kind: "action", title: "Settings", subtitle: "Open settings", action: "settings" },
  { id: "action:mark-all-read", kind: "action", title: "Mark all chats as read", subtitle: "Clear unread counters", action: "mark-all-read" },
  { id: "action:shortcuts", kind: "action", title: "Keyboard shortcuts", subtitle: "Show the shortcut list", action: "shortcuts" },
];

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
