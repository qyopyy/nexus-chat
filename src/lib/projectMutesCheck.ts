export function cleanUntil(value: string) {
  if (!value.trim()) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  if (date.getTime() < Date.now() - 60_000) return null;
  return date.toISOString();
}
