/** A rehearsal card from the queue you already have. Breaks are placed only on known lengths. */

export type RehearsalCut = { title: string; durationSec: number | null };

export function rehearsalPlan(cuts: RehearsalCut[], breakEveryMin = 25) {
  const every = Number.isFinite(breakEveryMin) && breakEveryMin > 0 ? breakEveryMin : 25;
  let known = 0;
  let missing = 0;
  let cursor = 0;
  let longest: { title: string; durationSec: number } | null = null;
  const breaks: { afterTitle: string; atMin: number }[] = [];
  let sinceBreak = 0;
  for (const cut of cuts) {
    const title = cut.title.trim() || "Untitled";
    if (cut.durationSec == null || !Number.isFinite(cut.durationSec) || cut.durationSec <= 0) {
      missing += 1;
      continue;
    }
    known += cut.durationSec;
    cursor += cut.durationSec;
    sinceBreak += cut.durationSec;
    if (!longest || cut.durationSec > longest.durationSec) longest = { title, durationSec: cut.durationSec };
    if (sinceBreak >= every * 60) {
      breaks.push({ afterTitle: title, atMin: Math.round(cursor / 60) });
      sinceBreak = 0;
    }
  }
  return { knownSeconds: known, missing, longest, breaks, breakEveryMin: every };
}

export function rehearsalText(plan: ReturnType<typeof rehearsalPlan>) {
  const lines = [
    `${Math.floor(plan.knownSeconds / 60)} min of tracks that have a length.`,
    plan.missing ? `${plan.missing} without a length, left out of the total.` : "Every track in this queue has a length.",
  ];
  if (plan.longest) lines.push(`Longest: ${plan.longest.title} (${Math.floor(plan.longest.durationSec / 60)}:${String(Math.round(plan.longest.durationSec % 60)).padStart(2, "0")}).`);
  if (!plan.breaks.length) lines.push(`No break yet. One is suggested every ${plan.breakEveryMin} min of known audio.`);
  else lines.push(...plan.breaks.map((row) => `Break after ${row.afterTitle}, about ${row.atMin} min in.`));
  return lines.join("\n");
}
