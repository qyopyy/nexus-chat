export type AcetateSort = "new" | "title" | "bpm";

type TrackSortRow = { title: string; updated_at: string; bpm?: number | null };

export function sortAcetateTracks<T extends TrackSortRow>(rows: T[], sort: AcetateSort): T[] {
  return rows.slice().sort((a, b) => {
    if (sort === "title") return a.title.localeCompare(b.title) || cmpUpdated(a, b);
    if (sort === "bpm") return (a.bpm ?? 999) - (b.bpm ?? 999) || a.title.localeCompare(b.title);
    return cmpUpdated(a, b) || a.title.localeCompare(b.title);
  });
}

function cmpUpdated(a: TrackSortRow, b: TrackSortRow) {
  if (a.updated_at === b.updated_at) return 0;
  return a.updated_at < b.updated_at ? 1 : -1;
}
