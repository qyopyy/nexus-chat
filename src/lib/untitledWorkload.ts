/** What the cut list already says about unfinished work. */

export type WorkCut = {
  title: string;
  trackCount: number;
  listenCount: number;
  visibility: string;
  updatedAt: string;
};

const STALE_MS = 21 * 86_400_000;

export function workload(cuts: WorkCut[], now = Date.now()) {
  const unheard = cuts.filter((cut) => (cut.listenCount ?? 0) === 0);
  const empty = cuts.filter((cut) => !Number.isFinite(cut.trackCount) || cut.trackCount <= 0);
  const shared = cuts.filter((cut) => cut.visibility === "public" || cut.visibility === "unlisted");
  const stale = cuts.filter((cut) => {
    const at = Date.parse(cut.updatedAt);
    return Number.isFinite(at) && now - at > STALE_MS;
  });
  return {
    total: cuts.length,
    unheard: unheard.map((cut) => cut.title.trim() || "Untitled"),
    empty: empty.map((cut) => cut.title.trim() || "Untitled"),
    shared: shared.length,
    stale: stale.map((cut) => cut.title.trim() || "Untitled"),
  };
}

export function workloadText(report: ReturnType<typeof workload>) {
  return [
    `${report.total} cuts.`,
    `${report.shared} shared (public or unlisted).`,
    report.unheard.length ? `Never heard: ${report.unheard.join(", ")}` : "Every cut has at least one listen.",
    report.empty.length ? `No tracks yet: ${report.empty.join(", ")}` : "Every cut has a track.",
    report.stale.length ? `Not touched in 21 days: ${report.stale.join(", ")}` : "Nothing has sat for 21 days.",
  ].join("\n");
}
