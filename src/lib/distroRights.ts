/** Cross-release rights check. It only reports codes and credits already stored on tracks. */

export type RightsTrack = {
  releaseId: string;
  releaseTitle: string;
  position: number;
  title: string;
  isrc: string | null;
  songwriter: string | null;
  splits: { name?: string; share: number }[];
};

export type IsrcClash = {
  isrc: string;
  uses: { releaseId: string; releaseTitle: string; title: string; position: number }[];
};

export function normalizeIsrc(raw: string | null | undefined) {
  return (raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function isrcClashes(tracks: RightsTrack[]): IsrcClash[] {
  const groups = new Map<string, IsrcClash["uses"]>();
  for (const track of tracks) {
    const code = normalizeIsrc(track.isrc);
    if (!/^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(code)) continue;
    const list = groups.get(code) ?? [];
    list.push({ releaseId: track.releaseId, releaseTitle: track.releaseTitle, title: track.title, position: track.position });
    groups.set(code, list);
  }
  const clashes: IsrcClash[] = [];
  for (const [isrc, uses] of groups) {
    const releases = new Set(uses.map((use) => use.releaseId));
    if (releases.size > 1) clashes.push({ isrc, uses });
  }
  clashes.sort((a, b) => a.isrc.localeCompare(b.isrc));
  return clashes;
}

export type SplitProblem = { releaseTitle: string; title: string; sum: number; reason: "short" | "over" | "empty" };

export function splitProblems(tracks: RightsTrack[]): SplitProblem[] {
  const out: SplitProblem[] = [];
  for (const track of tracks) {
    if (!track.splits.length) {
      out.push({ releaseTitle: track.releaseTitle, title: track.title, sum: 0, reason: "empty" });
      continue;
    }
    const sum = track.splits.reduce((total, split) => total + (Number.isFinite(split.share) ? split.share : 0), 0);
    const rounded = Math.round(sum * 100) / 100;
    if (rounded < 100) out.push({ releaseTitle: track.releaseTitle, title: track.title, sum: rounded, reason: "short" });
    else if (rounded > 100) out.push({ releaseTitle: track.releaseTitle, title: track.title, sum: rounded, reason: "over" });
  }
  return out;
}

export function writerGaps(tracks: RightsTrack[]) {
  return tracks.filter((track) => !track.songwriter?.trim()).map((track) => ({
    releaseTitle: track.releaseTitle,
    title: track.title || "Untitled track",
  }));
}

export function rightsText(tracks: RightsTrack[]) {
  const clashes = isrcClashes(tracks);
  const splits = splitProblems(tracks);
  const writers = writerGaps(tracks);
  const lines = [
    `${tracks.length} tracks checked.`,
    clashes.length ? `${clashes.length} ISRC ${clashes.length === 1 ? "code is" : "codes are"} on more than one release.` : "No ISRC is reused across releases.",
    ...clashes.map((clash) => `${clash.isrc}: ${clash.uses.map((use) => `${use.releaseTitle} / ${use.title}`).join("; ")}`),
    splits.length ? `${splits.length} split ${splits.length === 1 ? "sheet does" : "sheets do"} not add to 100%.` : "Every split sheet that exists adds to 100%.",
    ...splits.map((row) => `${row.releaseTitle} / ${row.title}: ${row.reason === "empty" ? "no splits" : `${row.sum}%`}`),
    writers.length ? `${writers.length} ${writers.length === 1 ? "track has" : "tracks have"} no songwriter.` : "Every track has a songwriter credit.",
    ...writers.map((row) => `${row.releaseTitle} / ${row.title}`),
  ];
  return lines.join("\n");
}
