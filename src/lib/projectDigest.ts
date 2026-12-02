export function nextDigest(from = new Date()) {
  const next = new Date(from);
  next.setUTCHours(5, 0, 0, 0);
  if (next.getTime() <= from.getTime()) next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString();
}

export const DIGEST_LINES = [
  "The health route answered",
  "The cron clock is 05:00 UTC",
  "No message text is included",
];
