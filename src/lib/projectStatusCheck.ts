export function cleanStatus(input: { emoji: string; text: string }) {
  const emoji = input.emoji.trim();
  const text = input.text.trim();
  if (emoji.length > 8 || text.length > 80) return null;
  if (!emoji && !text) return null;
  return { emoji, text };
}
