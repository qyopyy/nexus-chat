export const SHORTCUTS = [
  { keys: "Ctrl K", does: "Open search where the hub provides it" },
  { keys: "Esc", does: "Close the open dialog" },
  { keys: "Enter", does: "Send the message in the composer" },
  { keys: "Shift Enter", does: "Add a line in the composer" },
  { keys: "?", does: "Open this shortcut list from the Project desk" },
] as const;

export function matchShortcut(query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return SHORTCUTS;
  return SHORTCUTS.filter((item) => item.keys.toLowerCase().includes(q) || item.does.toLowerCase().includes(q));
}
