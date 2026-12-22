/** Dormant members watch (1.42.0) — Admin Ops. From the member directory
 *  and recent activity, surface established accounts that have gone quiet,
 *  so staff can check in (or spot abandoned alts) before they churn. Pure
 *  logic over data AdminOps already loads — no new queries, no tracking. */

export type MemberLite = { id: string; username: string; created_at: string };

export type DormantRow = {
  id: string;
  username: string;
  accountAgeDays: number;
  /** days since their last message in the loaded activity window; null = never seen active */
  lastActiveDaysAgo: number | null;
  level: "quiet" | "dormant" | "ghost";
};

/**
 * @param members directory rows (id, username, created_at)
 * @param lastActiveByUser userId → epoch ms of their last presence heartbeat
 * @param now epoch ms
 * @param windowDays how far back the activity data reaches (older silence is "ghost")
 */
export function dormantMembers(
  members: MemberLite[],
  lastActiveByUser: Map<string, number>,
  now: number,
  windowDays = 14,
): DormantRow[] {
  const DAY = 86400000;
  const rows: DormantRow[] = [];
  for (const m of members) {
    const ageDays = Math.floor((now - Date.parse(m.created_at)) / DAY);
    if (!Number.isFinite(ageDays) || ageDays < 30) continue; // only established accounts
    const last = lastActiveByUser.get(m.id);
    const lastActiveDaysAgo = last ? Math.floor((now - last) / DAY) : null;
    let level: DormantRow["level"] | null = null;
    if (lastActiveDaysAgo === null) level = "ghost"; // no activity inside the window at all
    else if (lastActiveDaysAgo >= 14) level = "dormant";
    else if (lastActiveDaysAgo >= 7) level = "quiet";
    if (!level) continue;
    rows.push({ id: m.id, username: m.username, accountAgeDays: ageDays, lastActiveDaysAgo, level });
  }
  const rank = { ghost: 0, dormant: 1, quiet: 2 } as const;
  rows.sort((a, b) => rank[a.level] - rank[b.level] || (b.lastActiveDaysAgo ?? windowDays) - (a.lastActiveDaysAgo ?? windowDays));
  return rows;
}

export function dormantSummary(rows: DormantRow[]): { quiet: number; dormant: number; ghost: number } {
  return {
    quiet: rows.filter((r) => r.level === "quiet").length,
    dormant: rows.filter((r) => r.level === "dormant").length,
    ghost: rows.filter((r) => r.level === "ghost").length,
  };
}
