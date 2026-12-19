/** Celebrate Wump explored-area milestones without extra network calls. */

export const EXPLORE_MILESTONES = [10, 25, 50, 75, 100] as const;

export function nextExploreMilestone(percent: number, seen: number[]) {
  const pct = Math.max(0, Math.min(100, Number(percent) || 0));
  const known = new Set(seen);
  let hit: number | null = null;
  for (const mark of EXPLORE_MILESTONES) {
    if (pct + 1e-6 >= mark && !known.has(mark)) hit = mark;
  }
  return hit;
}

export function exploreMilestoneCopy(mark: number) {
  if (mark >= 100) return "You mapped this whole nearby area.";
  if (mark >= 75) return "Most of the nearby streets are on your map.";
  if (mark >= 50) return "Halfway around this neighborhood.";
  if (mark >= 25) return "A quarter of the nearby area is explored.";
  return "You started filling in the nearby map.";
}

const KEY = "nx.wump.explore.milestones";

export function readExploreMilestones(): number[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "[]") as unknown;
    return Array.isArray(raw) ? raw.map(Number).filter((n) => EXPLORE_MILESTONES.includes(n as (typeof EXPLORE_MILESTONES)[number])) : [];
  } catch {
    return [];
  }
}

export function rememberExploreMilestone(mark: number) {
  const reached = EXPLORE_MILESTONES.filter((n) => n <= mark);
  const next = [...new Set([...readExploreMilestones(), ...reached])];
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode */
  }
  return next;
}
