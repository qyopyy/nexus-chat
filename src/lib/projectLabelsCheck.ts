const COLORS = new Set(["slate", "teal", "gold", "rose", "violet"]);

function cleanUuid(value: string) {
  const id = value.trim().toLowerCase();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id) ? id : null;
}

export function cleanLabel(input: { conversationId: string; label: string; color: string }) {
  const conversationId = cleanUuid(input.conversationId);
  const label = input.label.trim();
  if (!conversationId || label.length < 1 || label.length > 24 || !COLORS.has(input.color)) return null;
  return { conversationId, label, color: input.color };
}
