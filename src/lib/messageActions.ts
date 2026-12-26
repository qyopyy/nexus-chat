/**
 * Reorderable message long-press actions (founder request, 2026-12-24).
 *
 * The message action sheet's main group is assembled from the entries
 * below. Each user can reorder them in Settings → Chat → Message actions;
 * the chosen order persists in the device prefs store (`messageActionOrder`
 * in src/lib/prefs.ts). An empty/invalid stored value means the default
 * order. The six "Remind me…" entries are a generated family, so they move
 * as one block ("remind"). Report and Delete stay in their own trailing
 * groups on purpose (safety convention) and are not reorderable.
 */

export type MessageActionId =
  | "reply"
  | "thread"
  | "translate"
  | "readAloud"
  | "forward"
  | "save"
  | "star"
  | "saveDrive"
  | "remind"
  | "whoReacted"
  | "editHistory"
  | "pin"
  | "quoteCard"
  | "copyText"
  | "copyLink"
  | "replayEffect"
  | "playTogether"
  | "edit";

export const MESSAGE_ACTIONS: { id: MessageActionId; label: string }[] = [
  { id: "reply", label: "Reply" },
  { id: "thread", label: "Reply in thread" },
  { id: "translate", label: "Translate" },
  { id: "readAloud", label: "Read aloud" },
  { id: "forward", label: "Forward" },
  { id: "save", label: "Save message" },
  { id: "star", label: "Star message" },
  { id: "saveDrive", label: "Save to Drive" },
  { id: "remind", label: "Remind me… (all times)" },
  { id: "whoReacted", label: "Who reacted" },
  { id: "editHistory", label: "Edit history" },
  { id: "pin", label: "Pin to chat" },
  { id: "quoteCard", label: "Copy as quote card" },
  { id: "copyText", label: "Copy text" },
  { id: "copyLink", label: "Copy link to message" },
  { id: "replayEffect", label: "Replay effect" },
  { id: "playTogether", label: "Play in Listen Together" },
  { id: "edit", label: "Edit" },
];

export const DEFAULT_MESSAGE_ACTION_ORDER: MessageActionId[] = MESSAGE_ACTIONS.map((a) => a.id);

const KNOWN = new Set<string>(DEFAULT_MESSAGE_ACTION_ORDER);

/**
 * Turn any stored value into a complete, valid order: known ids only,
 * duplicates dropped, and any id missing from the stored list appended in
 * default order (so actions added in later versions still appear).
 */
export function sanitizeMessageActionOrder(input: unknown): MessageActionId[] {
  const out: MessageActionId[] = [];
  if (Array.isArray(input)) {
    for (const v of input) {
      if (typeof v === "string" && KNOWN.has(v) && !out.includes(v as MessageActionId)) out.push(v as MessageActionId);
    }
  }
  for (const id of DEFAULT_MESSAGE_ACTION_ORDER) if (!out.includes(id)) out.push(id);
  return out;
}

/** Sort the ids that are actually present in a menu by the user's order. */
export function applyMessageActionOrder<T extends string>(present: T[], order: unknown): T[] {
  const rank = new Map(sanitizeMessageActionOrder(order).map((id, i) => [id as string, i]));
  return [...present].sort((a, b) => (rank.get(a) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b) ?? Number.MAX_SAFE_INTEGER));
}

/** Move one action up (-1) or down (+1) in a stored order; returns a new complete order. */
export function moveMessageAction(order: unknown, id: MessageActionId, dir: -1 | 1): MessageActionId[] {
  const list = sanitizeMessageActionOrder(order);
  const i = list.indexOf(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return list;
  [list[i], list[j]] = [list[j], list[i]];
  return list;
}
