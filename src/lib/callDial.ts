/** People you talk to most, from the calls already stored on this device. */

export type DialCall = { who: string; name: string; at: number };

export function speedDial(recents: DialCall[], limit = 6) {
  const byWho = new Map<string, { who: string; name: string; count: number; last: number }>();
  for (const call of recents) {
    if (!call.who || !Number.isFinite(call.at)) continue;
    const prev = byWho.get(call.who);
    const name = call.name.trim() || prev?.name || call.who;
    if (!prev) byWho.set(call.who, { who: call.who, name, count: 1, last: call.at });
    else byWho.set(call.who, { who: call.who, name, count: prev.count + 1, last: Math.max(prev.last, call.at) });
  }
  return [...byWho.values()].sort((a, b) => b.count - a.count || b.last - a.last).slice(0, Math.max(1, limit));
}
