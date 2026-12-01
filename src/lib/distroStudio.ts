/**
 * Distro catalog tools. Every number comes from the releases and tracks passed in.
 * Nothing here invents streams, royalties, or pre-save clicks.
 */

export const ART_MIN_PX = 1400;
export const ART_BEST_PX = 3000;
export const ART_MAX_BYTES = 10 * 1024 * 1024;
export const STALE_DRAFT_DAYS = 14;

export type StudioLevel = "required" | "recommended";
export type WizardStep = "metadata" | "tracks" | "artwork" | "codes" | "credits" | "review";

export type StudioIssue = {
  step: WizardStep;
  level: StudioLevel;
  code: string;
  message: string;
  track?: number;
};

export type LintTrack = {
  title: string;
  explicit: boolean;
  isrc: string | null;
  songwriter: string | null;
  featured: string | null;
  splits: { share: number }[];
};

export type LintRelease = {
  id?: string;
  title: string;
  artist: string;
  type: "Single" | "EP" | "Album";
  genre: string;
  language: string | null;
  releaseDate: string;
  label: string;
  explicit: boolean;
  copyrightYear: number | null;
  copyrightHolder: string | null;
  upc: string | null;
  status: string;
  artwork: boolean;
  /** null when the caller has not loaded tracks. An empty list means there are none. */
  tracks: LintTrack[] | null;
};

export type ArtworkProbe = {
  width: number;
  height: number;
  bytes: number;
  mime: string;
};

const FEAT = /\b(feat\.?|ft\.?|featuring)\b/i;
const PAST_OK = new Set(["live", "taken_down", "takedown_requested"]);

export function dayKey(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

export function daysUntil(date: string, now: number): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const target = Date.parse(`${date}T00:00:00Z`);
  const today = Date.parse(`${dayKey(now)}T00:00:00Z`);
  if (!Number.isFinite(target) || !Number.isFinite(today)) return null;
  return Math.round((target - today) / 86_400_000);
}

export function normalizeIsrc(raw: string | null | undefined): string {
  return (raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function isrcOk(raw: string | null | undefined): boolean {
  return /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(normalizeIsrc(raw));
}

/** UPC-A (12) or EAN-13. A 12-digit code is checked as EAN-13 with a leading zero. */
export function upcOk(raw: string | null | undefined): boolean {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (digits.length !== 12 && digits.length !== 13) return false;
  const body = digits.length === 12 ? `0${digits}` : digits;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(body[i]) * (i % 2 === 0 ? 1 : 3);
  const check = (10 - (sum % 10)) % 10;
  return check === Number(body[12]);
}

function allCaps(title: string): boolean {
  const text = title.trim();
  return text.length > 4 && text === text.toUpperCase() && /[A-Z]/.test(text);
}

function issue(step: WizardStep, level: StudioLevel, code: string, message: string, track?: number): StudioIssue {
  return track == null ? { step, level, code, message } : { step, level, code, message, track };
}

export function artworkCheck(probe: ArtworkProbe | null): StudioIssue[] {
  if (!probe) return [issue("artwork", "required", "art-missing", "Add a square JPG or PNG cover.")];
  const out: StudioIssue[] = [];
  const mime = probe.mime.toLowerCase();
  if (mime !== "image/jpeg" && mime !== "image/png") {
    out.push(issue("artwork", "required", "art-type", "Cover art has to be a JPG or PNG."));
  }
  if (!Number.isFinite(probe.width) || !Number.isFinite(probe.height) || probe.width < 1 || probe.height < 1) {
    out.push(issue("artwork", "required", "art-size", "Could not read the cover's width and height."));
    return out;
  }
  if (probe.width !== probe.height) {
    out.push(issue("artwork", "required", "art-ratio", `Cover is ${probe.width}×${probe.height}. Stores want a square.`));
  }
  const side = Math.min(probe.width, probe.height);
  if (side < ART_MIN_PX) {
    out.push(issue("artwork", "required", "art-small", `Cover is ${probe.width}×${probe.height}. The short side has to be at least ${ART_MIN_PX}px.`));
  } else if (side < ART_BEST_PX) {
    out.push(issue("artwork", "recommended", "art-best", `Cover is ${probe.width}×${probe.height}. ${ART_BEST_PX}×${ART_BEST_PX} is the size stores prefer.`));
  }
  if (!Number.isFinite(probe.bytes) || probe.bytes <= 0) {
    out.push(issue("artwork", "required", "art-empty", "The cover file is empty."));
  } else if (probe.bytes > ART_MAX_BYTES) {
    out.push(issue("artwork", "required", "art-heavy", "Cover files over 10 MB are rejected by most stores."));
  }
  return out;
}

export function lintRelease(row: LintRelease, opts?: { genres?: readonly string[]; now?: number }): StudioIssue[] {
  const now = opts?.now ?? Date.now();
  const out: StudioIssue[] = [];
  const title = row.title.trim();
  if (title.length < 1 || title.length > 200) {
    out.push(issue("metadata", "required", "title", "Title has to be between 1 and 200 characters."));
  }
  if (!row.artist.trim()) out.push(issue("metadata", "required", "artist", "Add the primary artist."));
  if (!row.genre.trim()) out.push(issue("metadata", "required", "genre", "Pick a primary genre."));
  else if (opts?.genres && !opts.genres.includes(row.genre)) {
    out.push(issue("metadata", "required", "genre-list", `"${row.genre}" is not one of the genres the stores in this workspace use.`));
  }
  if (!row.language?.trim()) out.push(issue("metadata", "recommended", "language", "Set the release language, or Instrumental."));
  if (!row.label.trim()) out.push(issue("metadata", "recommended", "label", "Add the label name that should print on the release."));
  if (!row.copyrightHolder?.trim() || row.copyrightYear == null) {
    out.push(issue("metadata", "required", "copyright", "Add the ℗ / © holder and year."));
  } else if (row.copyrightYear < 1900 || row.copyrightYear > new Date(now).getUTCFullYear() + 1) {
    out.push(issue("metadata", "required", "copyright-year", "Copyright year looks wrong."));
  }
  if (allCaps(title)) out.push(issue("metadata", "recommended", "caps", "The title is ALL CAPS. Stores prefer normal casing."));
  if (FEAT.test(title)) out.push(issue("metadata", "required", "feat", "Take “feat.” out of the title and use the featured artists field."));

  const days = daysUntil(row.releaseDate, now);
  if (days == null) out.push(issue("metadata", "required", "date", "Release date has to be a real YYYY-MM-DD."));
  else if (days < 0 && !PAST_OK.has(row.status)) {
    out.push(issue("metadata", "required", "date-past", "This release date is already in the past."));
  } else if (days >= 0 && days < 21 && !PAST_OK.has(row.status)) {
    out.push(issue("metadata", "recommended", "date-lead", `${days} day${days === 1 ? "" : "s"} until release. Editorial pitches usually need 21.`));
  }

  const upc = row.upc?.trim() ?? "";
  if (!upc) {
    out.push(issue("codes", row.status === "draft" ? "recommended" : "required", "upc-missing", row.status === "draft" ? "A UPC can wait until you submit." : "Submitted releases need a UPC."));
  } else if (!upcOk(upc)) {
    out.push(issue("codes", "required", "upc-bad", "That UPC does not pass the check digit."));
  }

  if (!row.artwork && row.status !== "draft") {
    out.push(issue("artwork", "required", "art-missing", "This release has no cover."));
  }

  if (row.tracks == null) return out;

  if (row.tracks.length === 0) out.push(issue("tracks", "required", "tracks", "Add at least one track."));
  if (row.type === "Single" && row.tracks.length > 3) {
    out.push(issue("tracks", "required", "type-fit", "A single can have up to 3 tracks. Choose EP or Album."));
  }
  if (row.type === "EP" && (row.tracks.length < 2 || row.tracks.length > 7)) {
    out.push(issue("tracks", "required", "type-fit", "An EP needs 2 to 7 tracks."));
  }
  if (row.type === "Album" && row.tracks.length > 0 && row.tracks.length < 2) {
    out.push(issue("tracks", "recommended", "type-fit", "An album with one track is usually filed as a single."));
  }

  const seenTitle = new Set<string>();
  const seenIsrc = new Set<string>();
  let anyExplicit = false;
  row.tracks.forEach((track, index) => {
    const n = index + 1;
    const trackTitle = track.title.trim();
    if (!trackTitle) out.push(issue("tracks", "required", "track-title", `Track ${n} needs a title.`, n));
    if (trackTitle && FEAT.test(trackTitle)) {
      out.push(issue("tracks", "required", "feat", `Track ${n} has “feat.” in the title. Use the featured artists field.`, n));
    }
    if (trackTitle && allCaps(trackTitle)) out.push(issue("tracks", "recommended", "caps", `Track ${n} is ALL CAPS.`, n));
    const key = trackTitle.toLowerCase();
    if (key && seenTitle.has(key)) out.push(issue("tracks", "recommended", "dup-title", `“${trackTitle}” is used on more than one track.`, n));
    if (key) seenTitle.add(key);
    if (!track.songwriter?.trim()) out.push(issue("credits", "recommended", "writer", `Track ${n} has no songwriter credit.`, n));
    const isrc = track.isrc?.trim() ?? "";
    if (!isrc) out.push(issue("codes", "recommended", "isrc-missing", `Track ${n} has no ISRC yet.`, n));
    else if (!isrcOk(isrc)) out.push(issue("codes", "required", "isrc-bad", `Track ${n} ISRC should look like CCXXXYYNNNNN.`, n));
    else if (seenIsrc.has(normalizeIsrc(isrc))) out.push(issue("codes", "required", "isrc-dup", `Track ${n} reuses an ISRC from this release.`, n));
    if (isrcOk(isrc)) seenIsrc.add(normalizeIsrc(isrc));
    if (track.explicit) anyExplicit = true;
    if (track.splits.length > 0) {
      const sum = track.splits.reduce((total, split) => total + (Number.isFinite(split.share) ? split.share : 0), 0);
      if (Math.round(sum) !== 100) out.push(issue("credits", "required", "splits", `Track ${n} splits add up to ${Math.round(sum)}%, not 100%.`, n));
    } else {
      out.push(issue("credits", "recommended", "splits-missing", `Track ${n} has no split sheet.`, n));
    }
  });
  if (row.explicit && row.tracks.length > 0 && !anyExplicit) {
    out.push(issue("metadata", "recommended", "explicit", "The release is marked explicit, but no track is."));
  }
  if (!row.explicit && anyExplicit) {
    out.push(issue("metadata", "required", "explicit", "A track is explicit, so the release has to be explicit too."));
  }
  return out;
}

export const WIZARD_STEPS: { id: WizardStep; label: string }[] = [
  { id: "metadata", label: "Metadata" },
  { id: "tracks", label: "Tracks" },
  { id: "artwork", label: "Artwork" },
  { id: "codes", label: "ISRC and UPC" },
  { id: "credits", label: "Credits" },
  { id: "review", label: "Review" },
];

export type WizardTrack = LintTrack & { featured: string | null };
export type WizardDraft = Omit<LintRelease, "artwork" | "tracks" | "status"> & {
  tracks: WizardTrack[];
  artwork: ArtworkProbe | null;
};

export function emptyDraft(now = Date.now()): WizardDraft {
  const year = new Date(now).getUTCFullYear();
  return {
    title: "",
    artist: "",
    type: "Single",
    genre: "",
    language: "English",
    releaseDate: dayKey(now + 21 * 86_400_000),
    label: "",
    explicit: false,
    copyrightYear: year,
    copyrightHolder: "",
    upc: "",
    tracks: [{ title: "", explicit: false, isrc: "", songwriter: "", featured: "", splits: [{ share: 100 }] }],
    artwork: null,
  };
}

export function draftToLint(draft: WizardDraft): LintRelease {
  return {
    title: draft.title,
    artist: draft.artist,
    type: draft.type,
    genre: draft.genre,
    language: draft.language,
    releaseDate: draft.releaseDate,
    label: draft.label,
    explicit: draft.explicit,
    copyrightYear: draft.copyrightYear,
    copyrightHolder: draft.copyrightHolder,
    upc: draft.upc,
    status: "draft",
    artwork: !!draft.artwork && artworkCheck(draft.artwork).every((item) => item.level !== "required"),
    tracks: draft.tracks,
  };
}

export function wizardIssues(draft: WizardDraft, opts?: { genres?: readonly string[]; now?: number }): StudioIssue[] {
  return [...artworkCheck(draft.artwork), ...lintRelease(draftToLint(draft), opts)];
}

export function stepIssues(issues: StudioIssue[], step: WizardStep): StudioIssue[] {
  if (step === "review") return issues;
  return issues.filter((item) => item.step === step);
}

export function stepBlocked(issues: StudioIssue[], step: WizardStep): boolean {
  return stepIssues(issues, step).some((item) => item.level === "required");
}

export type ReleaseRow = {
  id: string;
  title: string;
  artist: string;
  status: string;
  releaseDate: string;
  artwork: boolean;
  upc: string | null;
  genre: string;
  type: string;
  updatedAt: string;
  explicit: boolean;
};

export type CatalogFacts = {
  releases: number;
  byStatus: { status: string; count: number }[];
  artworkShare: number | null;
  withArtwork: number;
  submitted: number;
  submittedWithUpc: number;
  upcShareOfSubmitted: number | null;
  upcoming: { id: string; title: string; date: string; days: number }[];
};

export function catalogFacts(rows: ReleaseRow[], now = Date.now()): CatalogFacts {
  const byStatusMap = new Map<string, number>();
  let withArtwork = 0;
  let submitted = 0;
  let submittedWithUpc = 0;
  const upcoming: CatalogFacts["upcoming"] = [];
  for (const row of rows) {
    byStatusMap.set(row.status, (byStatusMap.get(row.status) ?? 0) + 1);
    if (row.artwork) withArtwork += 1;
    if (row.status !== "draft") {
      submitted += 1;
      if (row.upc?.trim()) submittedWithUpc += 1;
    }
    const days = daysUntil(row.releaseDate, now);
    if (days != null && days >= 0 && row.status !== "taken_down" && row.status !== "takedown_requested") {
      upcoming.push({ id: row.id, title: row.title, date: row.releaseDate, days });
    }
  }
  upcoming.sort((a, b) => a.days - b.days || a.title.localeCompare(b.title));
  const releases = rows.length;
  return {
    releases,
    byStatus: [...byStatusMap.entries()].map(([status, count]) => ({ status, count })).sort((a, b) => b.count - a.count || a.status.localeCompare(b.status)),
    artworkShare: releases ? withArtwork / releases : null,
    withArtwork,
    submitted,
    submittedWithUpc,
    upcShareOfSubmitted: submitted ? submittedWithUpc / submitted : null,
    upcoming,
  };
}

export type TrackFact = { releaseId: string; isrc: string | null; explicit: boolean; duration: number | null };

export type TrackFacts = {
  tracks: number;
  withIsrc: number;
  isrcShare: number | null;
  explicitTracks: number;
  knownSeconds: number;
  unknownDuration: number;
};

export function trackFacts(tracks: TrackFact[]): TrackFacts {
  let withIsrc = 0;
  let explicitTracks = 0;
  let knownSeconds = 0;
  let unknownDuration = 0;
  for (const track of tracks) {
    if (isrcOk(track.isrc)) withIsrc += 1;
    if (track.explicit) explicitTracks += 1;
    if (track.duration != null && Number.isFinite(track.duration) && track.duration > 0) knownSeconds += track.duration;
    else unknownDuration += 1;
  }
  return {
    tracks: tracks.length,
    withIsrc,
    isrcShare: tracks.length ? withIsrc / tracks.length : null,
    explicitTracks,
    knownSeconds,
    unknownDuration,
  };
}

export function monthGrid(year: number, monthIndex: number, rows: ReleaseRow[]) {
  const dim = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const prefix = `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
  const days: { day: number; releases: ReleaseRow[] }[] = [];
  for (let day = 1; day <= dim; day++) {
    const key = `${prefix}-${String(day).padStart(2, "0")}`;
    days.push({ day, releases: rows.filter((row) => row.releaseDate === key) });
  }
  const first = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
  return { days, lead: (first + 6) % 7 };
}

export type ArtistCard = {
  id: string;
  name: string;
  spotifyId: string | null;
  appleId: string | null;
  bio: string | null;
};

export function artistDossier(artist: ArtistCard, rows: ReleaseRow[], now = Date.now(), linkedIds?: ReadonlySet<string>) {
  const mine = rows.filter((row) => linkedIds?.has(row.id) || row.artist === artist.name);
  const genres = [...new Set(mine.map((row) => row.genre.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const next = catalogFacts(mine, now).upcoming[0] ?? null;
  const live = mine.filter((row) => row.status === "live").length;
  return { releases: mine, genres, next, live };
}

const BULK_KEYS = ["genre", "label", "language", "explicit", "copyrightHolder", "copyrightYear"] as const;
export type BulkPatch = Partial<{
  genre: string;
  label: string;
  language: string;
  explicit: boolean;
  copyrightHolder: string;
  copyrightYear: number;
}>;

export function bulkPlan(rows: { id: string; title: string; status: string }[], ids: string[], patch: BulkPatch, now = Date.now()) {
  const keys = BULK_KEYS.filter((key) => patch[key] !== undefined);
  if (!keys.length) return { ok: false as const, reason: "Choose a field to change." };
  if (patch.genre !== undefined && !patch.genre.trim()) return { ok: false as const, reason: "Genre cannot be empty." };
  if (patch.copyrightYear !== undefined && (patch.copyrightYear < 1900 || patch.copyrightYear > new Date(now).getUTCFullYear() + 1)) {
    return { ok: false as const, reason: "Copyright year looks wrong." };
  }
  const editable = new Set(["draft", "changes_requested", "rejected"]);
  const chosen = new Set(ids);
  const apply: string[] = [];
  const skipped: { id: string; title: string; reason: string }[] = [];
  for (const row of rows) {
    if (!chosen.has(row.id)) continue;
    if (!editable.has(row.status)) skipped.push({ id: row.id, title: row.title, reason: "Only drafts, rejections, and releases sent back for changes can be bulk edited." });
    else apply.push(row.id);
  }
  if (!apply.length) return { ok: false as const, reason: skipped[0]?.reason ?? "Select at least one release." };
  return { ok: true as const, apply, skipped, patch: Object.fromEntries(keys.map((key) => [key, patch[key]])) as BulkPatch };
}

function csvCell(value: unknown): string {
  return `"${String(value ?? "").replace(/"/g, '""')}"`;
}

export function catalogCsv(rows: ReleaseRow[], tracks: { releaseId: string; position: number; title: string; isrc: string | null; explicit: boolean }[] = []): string {
  const head = ["title", "artist", "type", "status", "release_date", "genre", "upc", "track_no", "track_title", "isrc", "explicit"];
  const lines = [head.join(",")];
  for (const row of rows) {
    const mine = tracks.filter((track) => track.releaseId === row.id).sort((a, b) => a.position - b.position);
    const base = [row.title, row.artist, row.type, row.status, row.releaseDate, row.genre, row.upc ?? ""];
    if (!mine.length) lines.push([...base, "", "", "", ""].map(csvCell).join(","));
    for (const track of mine) lines.push([...base, track.position, track.title, track.isrc ?? "", track.explicit ? "yes" : "no"].map(csvCell).join(","));
  }
  return lines.join("\r\n");
}

export function catalogJson(rows: ReleaseRow[], tracks: { releaseId: string; position: number; title: string; isrc: string | null; explicit: boolean; duration: number | null }[], exportedAt: string) {
  return JSON.stringify({
    exportedAt,
    note: "Catalog export from releases stored in Distro. No stream counts are included.",
    releases: rows.map((row) => ({
      ...row,
      tracks: tracks.filter((track) => track.releaseId === row.id).sort((a, b) => a.position - b.position),
    })),
  }, null, 2);
}

export type TrailEvent = { at: string | null; label: string };

export function statusTrail(row: { status: string; createdAt: string | null; submittedAt: string | null; sentAt: string | null; releaseDate: string }, now = Date.now()): TrailEvent[] {
  const events: TrailEvent[] = [];
  if (row.createdAt) events.push({ at: row.createdAt, label: "Created" });
  if (row.submittedAt) events.push({ at: row.submittedAt, label: "Sent for review" });
  if (row.sentAt) events.push({ at: row.sentAt, label: "Sent to the distributor" });
  events.push({ at: null, label: `Status is ${row.status.replace(/_/g, " ")}` });
  const days = daysUntil(row.releaseDate, now);
  if (days != null && days >= 0 && !PAST_OK.has(row.status)) {
    events.push({ at: `${row.releaseDate}T00:00:00Z`, label: days === 0 ? "Release day" : `Scheduled in ${days} day${days === 1 ? "" : "s"}` });
  } else if (days != null && days < 0 && row.status === "live") {
    events.push({ at: `${row.releaseDate}T00:00:00Z`, label: "Release date" });
  }
  return events;
}

export type PresaveStats = { views: number; clicks: number };

export function presaveTie(
  row: { releaseDate: string; status: string },
  link: { slug: string; enabled: boolean } | null,
  stats: PresaveStats | null,
  now = Date.now(),
) {
  const days = daysUntil(row.releaseDate, now);
  const views = stats && Number.isFinite(stats.views) && stats.views >= 0 ? stats.views : null;
  const clicks = stats && Number.isFinite(stats.clicks) && stats.clicks >= 0 ? stats.clicks : null;
  if (!link) return { state: "no-link" as const, days, slug: null, views: null, clicks: null };
  if (!link.enabled) return { state: "paused" as const, days, slug: link.slug, views, clicks };
  if (row.status === "live" || (days != null && days < 0)) return { state: "out" as const, days, slug: link.slug, views, clicks };
  return { state: "scheduled" as const, days, slug: link.slug, views, clicks };
}

export type CatalogNotice = { id: string; releaseId: string; text: string };

export function catalogNotices(rows: { id: string; title: string; status: string; releaseDate: string; artwork: boolean; updatedAt: string }[], now = Date.now()): CatalogNotice[] {
  const notices: CatalogNotice[] = [];
  for (const row of rows) {
    const days = daysUntil(row.releaseDate, now);
    if (days != null && days >= 0 && days <= 7 && !PAST_OK.has(row.status) && row.status !== "draft") {
      notices.push({ id: `soon-${row.id}`, releaseId: row.id, text: days === 0 ? `${row.title} is scheduled for today.` : `${row.title} is ${days} day${days === 1 ? "" : "s"} out.` });
    }
    if (!row.artwork && row.status !== "draft") {
      notices.push({ id: `art-${row.id}`, releaseId: row.id, text: `${row.title} has no cover.` });
    }
    if (row.status === "draft") {
      const updated = Date.parse(row.updatedAt);
      if (Number.isFinite(updated) && now - updated > STALE_DRAFT_DAYS * 86_400_000) {
        notices.push({ id: `stale-${row.id}`, releaseId: row.id, text: `${row.title} is a draft that has not been touched in ${STALE_DRAFT_DAYS} days.` });
      }
    }
  }
  return notices;
}

export function shareText(share: number | null): string {
  if (share == null) return "—";
  return `${Math.round(share * 100)}%`;
}
