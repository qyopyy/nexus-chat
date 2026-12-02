export function cleanReport(input: { url: string; reason: string }) {
  const url = input.url.trim();
  const reason = input.reason.trim();
  if (!url.startsWith("https://") || url.length > 2000) return null;
  if (reason.length < 1 || reason.length > 280) return null;
  return { url, reason };
}
