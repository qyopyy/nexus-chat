import assert from "node:assert/strict";
import test from "node:test";
import {
  ART_MIN_PX,
  artistDossier,
  artworkCheck,
  bulkPlan,
  catalogCsv,
  catalogFacts,
  catalogJson,
  catalogNotices,
  daysUntil,
  isrcOk,
  lintRelease,
  monthGrid,
  presaveTie,
  shareText,
  statusTrail,
  stepBlocked,
  trackFacts,
  upcOk,
  wizardIssues,
  emptyDraft,
} from "./distroStudio.ts";

const now = Date.parse("2026-12-01T12:00:00Z");

const base = {
  title: "Night Bus",
  artist: "Mira",
  type: "Single" as const,
  genre: "Pop",
  language: "English",
  releaseDate: "2026-12-22",
  label: "Audia",
  explicit: false,
  copyrightYear: 2026,
  copyrightHolder: "Mira",
  upc: "012345678905",
  status: "draft",
  artwork: true,
  tracks: [
    { title: "Night Bus", explicit: false, isrc: "USRC17607839", songwriter: "Mira", featured: "", splits: [{ share: 100 }] },
  ],
};

test("UPC and ISRC checks reject bad check digits and keep a known good UPC", () => {
  assert.equal(upcOk("012345678905"), true);
  assert.equal(upcOk("012345678906"), false);
  assert.equal(upcOk("123"), false);
  assert.equal(isrcOk("us-rc1-76-07839"), true);
  assert.equal(isrcOk("USRC1760783"), false);
});

test("artwork validator requires a square JPG or PNG of at least 1400px", () => {
  assert.equal(artworkCheck(null)[0]?.code, "art-missing");
  const square = artworkCheck({ width: 3000, height: 3000, bytes: 200_000, mime: "image/jpeg" });
  assert.equal(square.length, 0);
  const wide = artworkCheck({ width: 3000, height: 2000, bytes: 200_000, mime: "image/png" });
  assert.equal(wide.some((item) => item.code === "art-ratio"), true);
  const small = artworkCheck({ width: ART_MIN_PX - 1, height: ART_MIN_PX - 1, bytes: 200_000, mime: "image/jpeg" });
  assert.equal(small.some((item) => item.code === "art-small"), true);
  const heavy = artworkCheck({ width: 3000, height: 3000, bytes: 11 * 1024 * 1024, mime: "image/jpeg" });
  assert.equal(heavy.some((item) => item.code === "art-heavy"), true);
});

test("metadata lint flags feat titles, bad type fit, split totals, and a past date", () => {
  const issues = lintRelease({
    ...base,
    title: "SONG FEAT. NOAH",
    releaseDate: "2026-11-01",
    type: "EP",
    explicit: false,
    tracks: [
      { title: "SONG", explicit: true, isrc: "nope", songwriter: "", featured: "", splits: [{ share: 40 }, { share: 40 }] },
      { title: "SONG", explicit: false, isrc: "USRC17607839", songwriter: "Mira", featured: "", splits: [] },
    ],
  }, { genres: ["Pop"], now });
  const codes = issues.map((item) => item.code);
  assert.equal(codes.includes("feat"), true);
  assert.equal(codes.includes("date-past"), true);
  assert.equal(codes.includes("explicit"), true);
  assert.equal(codes.includes("isrc-bad"), true);
  assert.equal(codes.includes("splits"), true);
  assert.equal(codes.includes("dup-title"), true);
});

test("a clean draft is not blocked on review, and an empty cover is", () => {
  const draft = emptyDraft(now);
  draft.title = "Night Bus";
  draft.artist = "Mira";
  draft.genre = "Pop";
  draft.label = "Audia";
  draft.copyrightHolder = "Mira";
  draft.upc = "012345678905";
  draft.artwork = { width: 3000, height: 3000, bytes: 1000, mime: "image/jpeg" };
  draft.tracks[0] = { title: "Night Bus", explicit: false, isrc: "USRC17607839", songwriter: "Mira", featured: "", splits: [{ share: 100 }] };
  const issues = wizardIssues(draft, { genres: ["Pop"], now });
  assert.equal(stepBlocked(issues, "review"), false);
  draft.artwork = null;
  assert.equal(stepBlocked(wizardIssues(draft, { genres: ["Pop"], now }), "artwork"), true);
});

test("catalog facts use only the rows given and skip a share when the catalog is empty", () => {
  assert.equal(catalogFacts([], now).artworkShare, null);
  assert.equal(shareText(null), "—");
  const facts = catalogFacts([
    { id: "a", title: "A", artist: "Mira", status: "live", releaseDate: "2026-12-10", artwork: true, upc: "012345678905", genre: "Pop", type: "Single", updatedAt: "2026-12-01T00:00:00Z", explicit: false },
    { id: "b", title: "B", artist: "Mira", status: "draft", releaseDate: "2026-12-03", artwork: false, upc: null, genre: "Pop", type: "Single", updatedAt: "2026-11-01T00:00:00Z", explicit: false },
    { id: "c", title: "C", artist: "Noah", status: "in_review", releaseDate: "2026-11-01", artwork: false, upc: "", genre: "Jazz", type: "EP", updatedAt: "2026-12-01T00:00:00Z", explicit: true },
  ], now);
  assert.equal(facts.releases, 3);
  assert.equal(facts.withArtwork, 1);
  assert.equal(facts.artworkShare, 1 / 3);
  assert.equal(facts.submitted, 2);
  assert.equal(facts.submittedWithUpc, 1);
  assert.deepEqual(facts.upcoming.map((row) => row.id), ["b", "a"]);
  const tracks = trackFacts([
    { releaseId: "a", isrc: "USRC17607839", explicit: false, duration: 180 },
    { releaseId: "a", isrc: "", explicit: true, duration: null },
  ]);
  assert.equal(tracks.withIsrc, 1);
  assert.equal(tracks.isrcShare, 0.5);
  assert.equal(tracks.knownSeconds, 180);
  assert.equal(tracks.unknownDuration, 1);
});

test("calendar, artist dossier, bulk edit, export, trail, pre-save, and notices stay on real fields", () => {
  const rows = [
    { id: "a", title: "A", artist: "Mira", status: "draft", releaseDate: "2026-12-10", artwork: true, upc: null, genre: "Pop", type: "Single", updatedAt: "2026-11-01T00:00:00Z", explicit: false },
    { id: "b", title: "B", artist: "Noah", status: "live", releaseDate: "2026-12-10", artwork: true, upc: "012345678905", genre: "Jazz", type: "Album", updatedAt: "2026-12-01T00:00:00Z", explicit: false },
  ];
  const grid = monthGrid(2026, 11, rows);
  assert.equal(grid.days.find((day) => day.day === 10)?.releases.length, 2);
  const dossier = artistDossier({ id: "1", name: "Mira", spotifyId: "abc", appleId: null, bio: null }, rows, now);
  assert.equal(dossier.releases.length, 1);
  assert.deepEqual(dossier.genres, ["Pop"]);
  assert.equal(dossier.next?.id, "a");
  const plan = bulkPlan(rows, ["a", "b"], { genre: "House" }, now);
  assert.equal(plan.ok, true);
  if (plan.ok) {
    assert.deepEqual(plan.apply, ["a"]);
    assert.equal(plan.skipped[0]?.id, "b");
  }
  assert.equal(bulkPlan(rows, ["b"], {}, now).ok, false);
  const csv = catalogCsv(rows, [{ releaseId: "a", position: 1, title: "A1", isrc: null, explicit: false }]);
  assert.match(csv, /Night|A1|"A"/);
  const json = JSON.parse(catalogJson(rows, [], "2026-12-01T00:00:00Z")) as { note: string; releases: unknown[] };
  assert.match(json.note, /No stream counts/);
  assert.equal(json.releases.length, 2);
  const trail = statusTrail({ status: "in_review", createdAt: "2026-11-01T00:00:00Z", submittedAt: "2026-11-02T00:00:00Z", sentAt: null, releaseDate: "2026-12-20" }, now);
  assert.deepEqual(trail.map((event) => event.label), ["Created", "Sent for review", "Status is in review", "Scheduled in 19 days"]);
  const open = presaveTie({ releaseDate: "2026-12-20", status: "draft" }, { slug: "night-bus", enabled: true }, null, now);
  assert.equal(open.state, "scheduled");
  assert.equal(open.views, null);
  assert.equal(open.clicks, null);
  const counted = presaveTie({ releaseDate: "2026-12-20", status: "draft" }, { slug: "night-bus", enabled: true }, { views: 4, clicks: 1 }, now);
  assert.equal(counted.views, 4);
  assert.equal(counted.clicks, 1);
  assert.equal(presaveTie({ releaseDate: "2026-12-20", status: "draft" }, null, { views: 9, clicks: 9 }, now).views, null);
  const notices = catalogNotices(rows, now);
  assert.equal(notices.some((item) => item.id === "stale-a"), true);
  assert.equal(daysUntil("2026-12-01", now), 0);
});
