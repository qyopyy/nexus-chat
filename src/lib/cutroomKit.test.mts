import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CUT_SORTS,
  DEFAULT_HOME_PREFS,
  DEFAULT_PLAYER_PREFS,
  EXPIRY_PRESETS,
  MAX_CUES,
  PLAYER_KEYS,
  RATES,
  TRACK_SORTS,
  VISIBILITY,
  addCue,
  clampVolume,
  cleanHours,
  cuesText,
  cutStats,
  cutsCsv,
  digitSeek,
  downloadName,
  expiryText,
  filterCuts,
  filterTracks,
  fmtClock,
  fmtLength,
  fmtSize,
  folderCounts,
  initials,
  isExpired,
  listenSummary,
  listensByDay,
  listensCsv,
  makePassword,
  neighbour,
  nextRepeat,
  parseCues,
  parseHomePrefs,
  parsePlayerPrefs,
  parseRecent,
  pushRecent,
  putCapped,
  playOrder,
  playerKey,
  plural,
  removeCue,
  reorder,
  resumeAt,
  seekBy,
  shareMessage,
  shuffled,
  sortCuts,
  sortTracks,
  stepRate,
  timeAgo,
  trackNumber,
  trackTotals,
  type CutLike,
  type ListenLike,
  type TrackLike,
} from "./cutroomKit.ts";

const NOW = Date.parse("2026-12-27T20:00:00Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const cut = (id: string, o: Partial<CutLike> = {}): CutLike => ({ id, title: id, visibility: "private", track_count: 1, listen_count: 0, created_at: ago(DAY), updated_at: ago(HOUR), ...o });
const track = (id: string, o: Partial<TrackLike> = {}): TrackLike => ({ id, title: id, duration: 60, bytes: 1000, position: 1, folder: null, version: 1, listen_count: 0, created_at: ago(DAY), ...o });

test("words and numbers read the way people say them", () => {
  assert.equal(plural(1, "track"), "1 track");
  assert.equal(plural(0, "track"), "0 tracks");
  assert.equal(plural(2, "reply", "replies"), "2 replies");
  assert.equal(fmtClock(75), "1:15");
  assert.equal(fmtClock(0), "0:00");
  assert.equal(fmtClock(3723.9), "1:02:03");
  assert.equal(fmtClock(null), "–:––");
  assert.equal(fmtClock(Number.NaN), "–:––");
  assert.equal(fmtClock(-3), "–:––");
  assert.equal(fmtLength(45), "45 s");
  assert.equal(fmtLength(1122), "18 min 42 s");
  assert.equal(fmtLength(600), "10 min");
  assert.equal(fmtLength(3720), "1 h 2 min");
  assert.equal(fmtLength(7200), "2 h");
  assert.equal(fmtSize(0), "0 KB");
  assert.equal(fmtSize(900), "1 KB");
  assert.equal(fmtSize(5.5 * 1024 ** 2), "5.5 MB");
  assert.equal(fmtSize(212 * 1024 ** 2), "212 MB");
  assert.equal(fmtSize(2.25 * 1024 ** 3), "2.3 GB");
  assert.equal(trackNumber(3), "03");
  assert.equal(trackNumber(12), "12");
  assert.equal(initials("Night drive"), "ND");
  assert.equal(initials("demo"), "DE");
  assert.equal(initials("  "), "♩");
  assert.equal(initials("é a"), "ÉA");
});

test("timeAgo goes from 'just now' to a date", () => {
  assert.equal(timeAgo(ago(20_000), NOW), "just now");
  assert.equal(timeAgo(ago(5 * MIN), NOW), "5 min ago");
  assert.equal(timeAgo(ago(3 * HOUR), NOW), "3 h ago");
  assert.equal(timeAgo(ago(30 * HOUR), NOW), "yesterday");
  assert.equal(timeAgo(ago(4 * DAY), NOW), "4 days ago");
  assert.match(timeAgo(ago(90 * DAY), NOW), /2026/);
  assert.equal(timeAgo(null, NOW), "");
  assert.equal(timeAgo("not a date", NOW), "");
  assert.equal(timeAgo(new Date(NOW + HOUR).toISOString(), NOW), "just now", "a clock that is ahead is not 'in the future'");
});

test("cuts sort every offered way, pins first, ties by title", () => {
  const cuts = [
    cut("b", { title: "Beta", updated_at: ago(2 * HOUR), created_at: ago(5 * DAY), listen_count: 9, track_count: 2 }),
    cut("a", { title: "alpha", updated_at: ago(HOUR), created_at: ago(9 * DAY), listen_count: 0, track_count: 7 }),
    cut("c", { title: "Gamma 10", updated_at: ago(3 * HOUR), created_at: ago(DAY), listen_count: 9, track_count: 2 }),
    cut("d", { title: "Gamma 2", updated_at: ago(3 * HOUR), created_at: ago(2 * DAY), listen_count: 4, track_count: 2 }),
  ];
  const ids = (sort: Parameters<typeof sortCuts>[1], pins: string[] = []) => sortCuts(cuts, sort, pins).map((c) => c.id).join("");
  assert.equal(ids("updated"), "abdc", "newest change first; equal times fall back to the title, where 2 comes before 10");
  assert.equal(ids("created"), "cdba");
  assert.equal(ids("oldest"), "abdc");
  assert.equal(ids("title"), "abdc");
  assert.equal(ids("listens"), "bcda");
  assert.equal(ids("quiet"), "adbc");
  assert.equal(ids("tracks"), "abdc");
  assert.equal(ids("updated", ["c"]), "cabd", "a pinned cut leads whatever the order");
  assert.equal(ids("title", ["d", "b"]), "bdac", "pinned cuts keep the chosen order among themselves");
  assert.equal(cuts[0].id, "b", "the list handed in is not changed");
  assert.deepEqual(CUT_SORTS.map((s) => s.id), ["updated", "created", "oldest", "title", "listens", "quiet", "tracks"]);
  // a cut with no creation date sorts by when it last changed
  assert.equal(sortCuts([cut("x", { created_at: undefined, updated_at: ago(MIN) }), cut("y", { created_at: ago(HOUR) })], "created")[0].id, "x");
});

test("cuts filter by words, visibility and 'unheard', and add up", () => {
  const cuts = [
    cut("1", { title: "Night drive", note: "needs a bridge", visibility: "public", listen_count: 4, track_count: 3 }),
    cut("2", { title: "Morning", note: null, visibility: "private", listen_count: 0, track_count: 1 }),
    cut("3", { title: "Bridge idea", visibility: "unlisted", listen_count: 0, track_count: 2 }),
  ];
  const ids = (f: Parameters<typeof filterCuts>[1]) => filterCuts(cuts, f).map((c) => c.id).join("");
  assert.equal(ids({}), "123");
  assert.equal(ids({ query: "  BRIDGE " }), "13", "titles and notes, any case");
  assert.equal(ids({ visibility: "private" }), "2");
  assert.equal(ids({ visibility: "all", unheard: true }), "23");
  assert.equal(ids({ query: "bridge", unheard: true, visibility: "unlisted" }), "3");
  assert.equal(ids({ query: "zzz" }), "");
  assert.deepEqual(cutStats(cuts), { cuts: 3, tracks: 6, listens: 4, private: 1, unlisted: 1, public: 1, unheard: 2 });
  assert.deepEqual(cutStats([]), { cuts: 0, tracks: 0, listens: 0, private: 0, unlisted: 0, public: 0, unheard: 0 });
  for (const v of ["private", "unlisted", "public"] as const) assert.ok(VISIBILITY[v].label && VISIBILITY[v].blurb.length > 20);
  assert.equal(cutsCsv(cuts).split("\n").length, 4);
  assert.equal(cutsCsv([cut("q", { title: 'He said "hi", twice' })]).split("\n")[1].startsWith('"He said ""hi"", twice",1,0,private,'), true);
});

test("home preferences survive storage, and junk falls back to the defaults", () => {
  assert.deepEqual(parseHomePrefs({ sort: "quiet", view: "grid", visibility: "public", unheard: true }), { sort: "quiet", view: "grid", visibility: "public", unheard: true });
  assert.deepEqual(parseHomePrefs({ sort: "by-vibes", view: "carousel", visibility: "secret", unheard: "yes" }), DEFAULT_HOME_PREFS);
  for (const junk of [null, 7, "x", []]) assert.deepEqual(parseHomePrefs(junk), DEFAULT_HOME_PREFS);
});

test("tracks sort, filter, count by folder, add up and reorder", () => {
  const tracks = [
    track("t1", { title: "Verse", position: 1, duration: 100, bytes: 5, folder: "Vocals", listen_count: 2, created_at: ago(3 * DAY) }),
    track("t2", { title: "beat", position: 2, duration: null, bytes: 7, folder: null, listen_count: 9, created_at: ago(DAY) }),
    track("t3", { title: "Hook 2", position: 3, duration: 250, bytes: 9, folder: "Vocals", listen_count: 2, created_at: ago(2 * DAY) }),
    track("t4", { title: "Hook 10", position: 4, duration: 30, bytes: 1, folder: "Stems 2", listen_count: 0, created_at: ago(4 * DAY) }),
  ];
  const ids = (sort: Parameters<typeof sortTracks>[1]) => sortTracks(tracks, sort).map((t) => t.id).join(" ");
  assert.equal(ids("order"), "t1 t2 t3 t4");
  assert.equal(ids("title"), "t2 t3 t4 t1");
  assert.equal(ids("newest"), "t2 t3 t1 t4");
  assert.equal(ids("longest"), "t3 t1 t4 t2", "a track of unknown length goes last");
  assert.equal(ids("listens"), "t2 t1 t3 t4", "ties keep the person's own order");
  assert.deepEqual(TRACK_SORTS.map((s) => s.id), ["order", "title", "newest", "longest", "listens"]);

  const shown = (q: string, folder: string) => filterTracks(tracks, q, folder).map((t) => t.id).join(" ");
  assert.equal(shown("", "all"), "t1 t2 t3 t4");
  assert.equal(shown("hook", "all"), "t3 t4");
  assert.equal(shown("", "Vocals"), "t1 t3");
  assert.equal(shown("", ""), "t2", "the empty name means 'in no folder'");
  assert.equal(shown("verse", "Stems 2"), "");

  assert.deepEqual(folderCounts(tracks), { folders: [{ name: "Stems 2", count: 1 }, { name: "Vocals", count: 2 }], loose: 1 });
  assert.deepEqual(folderCounts([]), { folders: [], loose: 0 });
  assert.deepEqual(trackTotals(tracks), { seconds: 380, bytes: 22, unknown: 1 });

  assert.deepEqual(reorder(["a", "b", "c", "d"], 0, 3), ["b", "c", "d", "a"]);
  assert.deepEqual(reorder(["a", "b", "c", "d"], 3, 0), ["d", "a", "b", "c"]);
  assert.deepEqual(reorder(["a", "b", "c"], 1, 1), ["a", "b", "c"]);
  assert.deepEqual(reorder(["a", "b", "c"], -1, 2), ["a", "b", "c"]);
  assert.deepEqual(reorder(["a", "b", "c"], 0, 9), ["a", "b", "c"]);
});

test("a downloaded track is named after its title, with the extension its file has", () => {
  assert.equal(downloadName("Verse take", "u/p/abc.wav"), "Verse take.wav");
  assert.equal(downloadName("mix: v2 / final?", "u/p/abc.MP3"), "mix v2 final.mp3");
  assert.equal(downloadName("Hook", "u/p/noext", "audio/mp4; codecs=mp4a"), "Hook.m4a");
  assert.equal(downloadName("Hook", "u/p/noext", null), "Hook.mp3");
  assert.equal(downloadName("already.wav", "u/p/x.wav"), "already.wav");
  assert.equal(downloadName("   ", "u/p/x.flac"), "track.flac");
  assert.equal(downloadName("..hidden", "u/p/x.ogg"), "hidden.ogg");
});

test("the player: speed steps, volume, seeking, repeat", () => {
  assert.equal(stepRate(1, 1), 1.1);
  assert.equal(stepRate(1, -1), 0.9);
  assert.equal(stepRate(2, 1), 2, "stops at the fastest");
  assert.equal(stepRate(0.5, -1), 0.5, "and at the slowest");
  assert.equal(stepRate(1.3, 1), 1.5, "an odd speed snaps to the nearest step first");
  assert.ok(RATES.includes(1));
  assert.equal(clampVolume(1.4), 1);
  assert.equal(clampVolume(-2), 0);
  assert.equal(clampVolume(0.456), 0.46);
  assert.equal(clampVolume(Number.NaN), 1);
  assert.equal(seekBy(10, 5, 60), 15);
  assert.equal(seekBy(2, -5, 60), 0);
  assert.equal(seekBy(58, 15, 60), 60);
  assert.equal(seekBy(10, 5, Number.NaN), 0);
  assert.equal(digitSeek(5, 200), 100);
  assert.equal(digitSeek(0, 200), 0);
  assert.equal(digitSeek(9, 200), 180);
  assert.equal(digitSeek(3, 0), 0);
  assert.equal(nextRepeat("off"), "all");
  assert.equal(nextRepeat("all"), "one");
  assert.equal(nextRepeat("one"), "off");
  assert.equal(resumeAt(90, 200), 90);
  assert.equal(resumeAt(3, 200), 0, "the first seconds are not worth resuming");
  assert.equal(resumeAt(196, 200), 0, "nor is the very end");
  assert.equal(resumeAt(null, 200), 0);
  assert.equal(resumeAt(50, 0), 0);
});

test("the queue: order, shuffle that can be walked back, and what plays next", () => {
  const q = ["a", "b", "c", "d", "e"];
  assert.deepEqual(playOrder(q, false, 7), q);
  const mixed = playOrder(q, true, 7, "c");
  assert.equal(mixed[0], "c", "the track that is playing stays first");
  assert.deepEqual([...mixed].sort(), q, "every track once");
  assert.deepEqual(playOrder(q, true, 7, "c"), mixed, "the same seed gives the same order");
  assert.notDeepEqual(playOrder(q, true, 8, "c"), mixed);
  assert.deepEqual([...shuffled(q, 3)].sort(), q);
  assert.deepEqual(shuffled([], 3), []);
  assert.deepEqual(playOrder(q, true, 7, "zzz").length, 5, "a start that is not in the queue is not invented");

  assert.equal(neighbour(q, "b", 1, "off"), "c");
  assert.equal(neighbour(q, "b", -1, "off"), "a");
  assert.equal(neighbour(q, "e", 1, "off"), null, "the end of the cut is the end");
  assert.equal(neighbour(q, "a", -1, "off"), null);
  assert.equal(neighbour(q, "e", 1, "all"), "a", "repeat all wraps round");
  assert.equal(neighbour(q, "a", -1, "all"), "e");
  assert.equal(neighbour(q, "b", 1, "one", true), "b", "a track that ends by itself repeats");
  assert.equal(neighbour(q, "b", 1, "one", false), "c", "pressing Next still moves on");
  assert.equal(neighbour(q, "zzz", 1, "off"), "a");
  assert.equal(neighbour([], "a", 1, "all"), null);
});

test("the player's keys", () => {
  const k = (key: string, mods: { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean } = {}) => playerKey({ key, ...mods });
  assert.equal(k(" "), "toggle");
  assert.equal(k("K"), "toggle");
  assert.equal(k("ArrowLeft"), "back5");
  assert.equal(k("ArrowRight", { shiftKey: true }), "forward15");
  assert.equal(k("ArrowUp"), "volumeUp");
  assert.equal(k("m"), "mute");
  assert.equal(k("N", { shiftKey: true }), "next");
  assert.equal(k("n"), null, "a bare N is left for 'new cut'");
  assert.equal(k("P", { shiftKey: true }), "previous");
  assert.equal(k("l"), "loop");
  assert.equal(k("["), "loopA");
  assert.equal(k("]"), "loopB");
  assert.equal(k("r"), "repeat");
  assert.equal(k("S", { shiftKey: true }), "shuffle");
  assert.equal(k("s"), null);
  assert.equal(k(","), "slower");
  assert.equal(k(">", { shiftKey: true }), "faster");
  assert.equal(k("C", { shiftKey: true }), "cue");
  assert.deepEqual(k("7"), { seekDigit: 7 });
  assert.equal(k("x"), null);
  assert.equal(k("Enter"), null);
  for (const mod of ["ctrlKey", "metaKey", "altKey"] as const) assert.equal(k(" ", { [mod]: true }), null, `${mod} leaves the key to the browser`);
  assert.ok(PLAYER_KEYS.length >= 10 && PLAYER_KEYS.every((row) => row.keys && row.does));
});

test("cue notes stay in time order, are cut to size, and read as a list", () => {
  let cues = addCue([], 42.34, "  the hat is late  ", "c1");
  cues = addCue(cues, 5, "intro too long", "c2");
  cues = addCue(cues, 120, "x".repeat(500), "c3");
  assert.deepEqual(cues.map((c) => [c.id, c.at]), [["c2", 5], ["c1", 42.3], ["c3", 120]]);
  assert.equal(cues[1].text, "the hat is late");
  assert.equal(cues[2].text.length, 200);
  assert.equal(addCue(cues, 1, "   ", "c4").length, 3, "an empty note is not a note");
  assert.equal(addCue(cues, -9, "before the start", "c5")[0].at, 0);
  assert.deepEqual(removeCue(cues, "c1").map((c) => c.id), ["c2", "c3"]);
  assert.equal(cuesText("Verse", cues.slice(0, 2)), "Verse\n0:05  intro too long\n0:42  the hat is late");
  assert.equal(cuesText("Verse", []), "Verse: no notes");
  let full: ReturnType<typeof addCue> = [];
  for (let i = 0; i < MAX_CUES + 5; i++) full = addCue(full, i, "n", `id${i}`);
  assert.equal(full.length, MAX_CUES);
  assert.deepEqual(parseCues([{ id: "a", at: 9, text: "late" }, { id: "b", at: 2, text: "early" }, { id: 3, at: 1, text: "bad id" }, { id: "c", at: "x", text: "bad time" }, { id: "d", at: 4, text: "  " }, null]), [
    { id: "b", at: 2, text: "early" },
    { id: "a", at: 9, text: "late" },
  ]);
  assert.deepEqual(parseCues("nope"), []);
});

test("share links: hours, expiry, passwords and the message to send", () => {
  assert.equal(cleanHours("24"), 24);
  assert.equal(cleanHours(" 1.6 "), 2);
  assert.equal(cleanHours(0), null);
  assert.equal(cleanHours(-3), null);
  assert.equal(cleanHours("soon"), null);
  assert.equal(cleanHours(""), null);
  assert.equal(cleanHours(99999), 8760, "a year at most");
  assert.equal(cleanHours(0.2), 1);
  assert.deepEqual(EXPIRY_PRESETS.map((p) => p.hours), [1, 24, 168, 720, null]);

  const at = (ms: number) => new Date(NOW + ms).toISOString();
  assert.equal(expiryText(null, NOW), "never expires");
  assert.equal(expiryText(at(-MIN), NOW), "expired");
  assert.equal(expiryText(at(40 * MIN), NOW), "expires in 40 min");
  assert.equal(expiryText(at(5 * HOUR), NOW), "expires in 5 h");
  assert.equal(expiryText(at(3 * DAY), NOW), "expires in 3 days");
  assert.equal(expiryText(at(20_000), NOW), "expires in 1 min");
  assert.equal(isExpired(at(-1), NOW), true);
  assert.equal(isExpired(at(MIN), NOW), false);
  assert.equal(isExpired(null, NOW), false);

  const pass = makePassword(new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 200]));
  assert.match(pass, /^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
  assert.equal(/[lio01]/.test(pass), false, "nothing that is misread aloud");
  assert.equal(makePassword(new Uint8Array(12).fill(255)), makePassword(new Uint8Array(12).fill(255)));
  assert.notEqual(makePassword(new Uint8Array(12).fill(1)), makePassword(new Uint8Array(12).fill(2)));
  assert.match(makePassword(new Uint8Array(3)), /^[a-z2-9]{4}-[a-z2-9x]{4}-[a-z2-9x]{4}$/, "short input still gives a full password");

  assert.equal(shareMessage("Night drive", "https://x/t/abc"), "Night drive (work in progress)\nhttps://x/t/abc");
  assert.equal(shareMessage("Night drive", "https://x/t/abc", { password: "abcd-efgh-jkmn", expiresAt: at(5 * HOUR), now: NOW }), "Night drive (work in progress)\nhttps://x/t/abc\nPassword: abcd-efgh-jkmn\nThe link expires in 5 h.");
});

test("who listened: totals, the top track, days, and a spreadsheet", () => {
  const listens: ListenLike[] = [
    { id: 1, track_id: "t1", listener_id: "u1", guest_name: null, created_at: ago(HOUR) },
    { id: 2, track_id: "t1", listener_id: "u1", guest_name: null, created_at: ago(2 * HOUR) },
    { id: 3, track_id: "t2", listener_id: null, guest_name: "Anna", created_at: ago(30 * HOUR) },
    { id: 4, track_id: null, listener_id: null, guest_name: null, created_at: ago(10 * DAY) },
    { id: 5, track_id: "t1", listener_id: "u2", guest_name: null, created_at: ago(3 * DAY) },
  ];
  assert.deepEqual(listenSummary(listens, NOW), { total: 5, today: 2, week: 4, people: 4, topTrackId: "t1", topCount: 3 });
  assert.deepEqual(listenSummary([], NOW), { total: 0, today: 0, week: 0, people: 0, topTrackId: null, topCount: 0 });

  const days = listensByDay(listens, NOW);
  assert.equal(days[0].day, "Today");
  assert.deepEqual(days[0].items.map((l) => l.id), [1, 2]);
  assert.equal(days[1].day, "Yesterday");
  assert.equal(days.length, 4);
  assert.equal(days.reduce((n, d) => n + d.items.length, 0), 5, "every listen is under exactly one day");

  const csv = listensCsv(listens.slice(0, 3), (l) => l.guest_name ?? `@${l.listener_id}`, (id) => (id === "t1" ? 'Verse, "final"' : "Hook"));
  assert.deepEqual(csv.split("\n").map((row) => row.split(",")[1]), ["Listener", "@u1", "@u1", "Anna"]);
  assert.ok(csv.includes('"Verse, ""final"""'));
});

test("what the device remembers: player settings, capped records, recent plays", () => {
  assert.deepEqual(parsePlayerPrefs({ volume: 0.4, muted: true, rate: 1.25, repeat: "one", shuffle: true, expanded: false }), { volume: 0.4, muted: true, rate: 1.25, repeat: "one", shuffle: true, expanded: false });
  assert.deepEqual(parsePlayerPrefs(null), DEFAULT_PLAYER_PREFS);
  assert.deepEqual(parsePlayerPrefs({ volume: 9, rate: 40, repeat: "forever", shuffle: "y" }), { ...DEFAULT_PLAYER_PREFS, volume: 1, rate: 2 });
  assert.equal(parsePlayerPrefs({ rate: 0.1 }).rate, 0.5);
  assert.equal(parsePlayerPrefs({ rate: Number.NaN }).rate, 1);

  let map: Record<string, number> = {};
  for (const k of ["a", "b", "c"]) map = putCapped(map, k, 1, 3);
  map = putCapped(map, "d", 4, 3);
  assert.deepEqual(Object.keys(map), ["b", "c", "d"], "the oldest entry goes first");
  map = putCapped(map, "b", 9, 3);
  assert.deepEqual(Object.keys(map), ["c", "d", "b"], "writing a key again makes it the newest");
  assert.equal(map.b, 9);

  const play = (trackId: string, at: number) => ({ projectId: "p", trackId, title: trackId, at });
  let recent = pushRecent([], play("t1", 1));
  recent = pushRecent(recent, play("t2", 2));
  recent = pushRecent(recent, play("t1", 3));
  assert.deepEqual(recent.map((r) => [r.trackId, r.at]), [["t1", 3], ["t2", 2]], "one entry per track, newest first");
  for (let i = 0; i < 20; i++) recent = pushRecent(recent, play(`x${i}`, 10 + i));
  assert.equal(recent.length, 8);
  assert.deepEqual(parseRecent([play("t1", 1), { projectId: 1 }, null, "x"]), [play("t1", 1)]);
  assert.deepEqual(parseRecent({}), []);
});
