/** In-memory ticket flood guard. Old hits expire; a full map drops the oldest keys instead of forgetting everyone. */

export function tooManyTickets(hits: Map<string, number[]>, ip: string, now = Date.now(), windowMs = 10 * 60_000, limit = 5) {
  const fresh = (hits.get(ip) ?? []).filter((t) => now - t < windowMs);
  fresh.push(now);
  hits.set(ip, fresh);
  if (hits.size > 5000) {
    const oldest = [...hits.keys()].slice(0, hits.size - 4000);
    for (const key of oldest) hits.delete(key);
  }
  return fresh.length > limit;
}
