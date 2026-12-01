/** People who called you and have not been called back, from the recents already on this device. */

export type CallRow = { who: string; name: string; at: number; dir: "in" | "out" };

export function needsCallback(recents: CallRow[]) {
  const latestOut = new Map<string, number>();
  for (const call of recents) {
    if (call.dir !== "out" || !Number.isFinite(call.at)) continue;
    const prev = latestOut.get(call.who);
    if (prev == null || call.at > prev) latestOut.set(call.who, call.at);
  }
  const waiting = new Map<string, { who: string; name: string; at: number }>();
  for (const call of recents) {
    if (call.dir !== "in" || !call.who || !Number.isFinite(call.at)) continue;
    const replied = latestOut.get(call.who);
    if (replied != null && replied >= call.at) continue;
    const prev = waiting.get(call.who);
    if (!prev || call.at > prev.at) waiting.set(call.who, { who: call.who, name: call.name.trim() || call.who, at: call.at });
  }
  return [...waiting.values()].sort((a, b) => b.at - a.at);
}
