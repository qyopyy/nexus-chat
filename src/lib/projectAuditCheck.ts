const ACTIONS = new Set(["prefs", "bookmark", "status", "reply", "label", "later", "mute", "report"]);

export function cleanAudit(input: { action: string; detail: string }) {
  const detail = input.detail.trim().slice(0, 200);
  if (!ACTIONS.has(input.action)) return null;
  return { action: input.action, detail };
}
