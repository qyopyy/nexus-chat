export function cleanPrefs(input: { accent: string; quietStart: number; quietEnd: number }) {
  const accents = new Set(["teal", "gold", "violet", "rose"]);
  if (!accents.has(input.accent)) return null;
  if (!Number.isInteger(input.quietStart) || !Number.isInteger(input.quietEnd)) return null;
  if (input.quietStart < 0 || input.quietStart > 23 || input.quietEnd < 0 || input.quietEnd > 23) return null;
  return input;
}
