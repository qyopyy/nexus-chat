import assert from "node:assert/strict";
import test from "node:test";
import { addToQueue, advanceQueue, duetSinger, karaokeProgress, karaokeScore, parseKaraokeSong, parseWatchItems, parseWatchUrl, sortQueue, voteItem, type WatchItem } from "./partyRooms.ts";

const item = (id: string, votes: number, addedAt: number): WatchItem => ({ id, url: `https://youtu.be/${id}`, title: id, addedBy: "me", votes, addedAt });

test("watch urls: youtube + vimeo embed, files direct, others link-only", () => {
  assert.equal(parseWatchUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ")?.embedUrl, "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
  assert.equal(parseWatchUrl("youtu.be/dQw4w9WgXcQ")?.kind, "youtube");
  assert.equal(parseWatchUrl("https://vimeo.com/123456")?.embedUrl, "https://player.vimeo.com/video/123456");
  assert.equal(parseWatchUrl("https://example.com/movie.mp4")?.kind, "file");
  assert.deepEqual(parseWatchUrl("https://example.com/page"), { kind: "link", embedUrl: null });
  assert.equal(parseWatchUrl("javascript:alert(1)"), null);
  assert.equal(parseWatchUrl(""), null);
});

test("queue sorts by votes then age, dedupes urls, advances", () => {
  let q = [item("a", 1, 3), item("b", 5, 2), item("c", 5, 1)];
  assert.deepEqual(sortQueue(q).map((i) => i.id), ["c", "b", "a"]);
  q = addToQueue(q, item("a", 0, 9));
  assert.equal(q.length, 3); // same url as "a"
  q = voteItem(q, "a", 1);
  assert.equal(q.find((i) => i.id === "a")?.votes, 2);
  const adv = advanceQueue(q);
  assert.equal(adv.now?.id, "b");
  assert.equal(adv.queue.length, 2);
});

test("parseWatchItems clamps and survives junk", () => {
  assert.deepEqual(parseWatchItems("nope"), []);
  const rows = parseWatchItems(JSON.stringify([{ id: "1", url: "https://x", title: "t", addedBy: "me", votes: -3, addedAt: 5 }]));
  assert.equal(rows[0].votes, 0);
});

test("karaoke: duet alternates, progress tracks the active line", () => {
  const song = parseKaraokeSong("[00:01.00]one\n[00:05.00]two\n[00:09.00]three");
  assert.equal(song.lines.length, 3);
  assert.equal(duetSinger(0), "A");
  assert.equal(duetSinger(1), "B");
  const p = karaokeProgress(song.lines, 6);
  assert.equal(p.index, 1);
  assert.equal(p.done, false);
});

test("karaoke score grades taps against line starts", () => {
  const lines = [{ t: 10, text: "a" }, { t: 20, text: "b" }, { t: 30, text: "c" }];
  const perfect = karaokeScore(lines, [10.5, 20.4, 29.8]);
  assert.equal(perfect.score, 100);
  assert.equal(perfect.perfect, 3);
  const sloppy = karaokeScore(lines, [12.2, 40]);
  assert.equal(sloppy.good, 1);
  assert.equal(sloppy.score, 17);
  assert.equal(karaokeScore([], [1]).total, 0);
});
