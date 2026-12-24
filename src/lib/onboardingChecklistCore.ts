/** Pure checklist defs (v1.70.0) — no imports, unit-testable. */

export type ChecklistSignals = {
  hasAvatar: boolean;
  joinedServer: boolean;
  sentMessage: boolean;
  hasFriend: boolean;
  playedGame: boolean;
  postedGram: boolean;
};

export type ChecklistItem = {
  id: keyof ChecklistSignals;
  label: string;
  hint: string;
  action: string;
};

export const CHECKLIST_ITEMS: ChecklistItem[] = [
  { id: "hasAvatar", label: "Set your avatar", hint: "Give yourself a face", action: "Open profile" },
  { id: "joinedServer", label: "Join a server", hint: "Find your people", action: "Browse servers" },
  { id: "sentMessage", label: "Send your first message", hint: "Say hi somewhere", action: "Open chats" },
  { id: "hasFriend", label: "Add a friend", hint: "Nexus is better together", action: "Find friends" },
  { id: "playedGame", label: "Try a game", hint: "The Games tab is stacked", action: "Open games" },
  { id: "postedGram", label: "Post on Gram", hint: "Share your first moment", action: "Open Gram" },
];

export function checklistProgress(s: ChecklistSignals): { done: number; total: number; complete: boolean } {
  const done = CHECKLIST_ITEMS.filter((i) => s[i.id]).length;
  return { done, total: CHECKLIST_ITEMS.length, complete: done === CHECKLIST_ITEMS.length };
}
