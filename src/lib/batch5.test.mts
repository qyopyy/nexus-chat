import assert from "node:assert/strict";
import test from "node:test";
import { shiftBrief } from "./adminBrief.ts";
import { checkersApply, checkersBotMove, checkersMoves, checkersStart, circuitLevel, circuitPress, circuitScore } from "./powerGames3.ts";
import { moveSong, setlistStats, setlistText, type SetSong } from "./setlist.ts";
import { pushRecent, recentItems, type MenuItemDef } from "./menuClean.ts";

test("shift briefing scores attention and writes a handover", () => {
  const now = Date.parse("2026-12-20T12:00:00Z");
  const calm = shiftBrief({ stats: { users: 100, messages_24h: 50, new_users_7d: 2, open_reports: 0, banned: 0 }, days: [], reports: [], audit: [], now });
  assert.equal(calm.level, "calm");
  assert.match(calm.text, /Nexus shift briefing/);
  const hot = shiftBrief({
    stats: { users: 100, messages_24h: 500, new_users_7d: 40, open_reports: 9, banned: 10 },
    days: [],
    reports: Array.from({ length: 5 }, (_, i) => ({ id: String(i), reason: "scam", status: "open", target_user: "x", created_at: new Date(now - 100 * 3600e3).toISOString() })) as never,
    audit: [],
    now,
  });
  assert.ok(hot.attention > calm.attention);
  assert.ok(hot.actions.length >= 2);
});

test("checkers: start position, forced captures, crowning, bot moves", () => {
  const start = checkersStart();
  assert.equal(start.filter((p) => p?.color === "red").length, 12);
  assert.equal(checkersMoves(start, "red").length, 7);
  const board = Array(64).fill(null);
  board[5 * 8 + 2] = { color: "red", king: false };
  board[4 * 8 + 3] = { color: "black", king: false };
  board[6 * 8 + 6] = { color: "red", king: false };
  const moves = checkersMoves(board, "red");
  assert.equal(moves.length, 1); // capture is forced
  assert.equal(moves[0].capture, 4 * 8 + 3);
  const after = checkersApply(board, moves[0]).board;
  assert.equal(after[4 * 8 + 3], null);
  const crownBoard = Array(64).fill(null);
  crownBoard[1 * 8 + 2] = { color: "red", king: false };
  const crowned = checkersApply(crownBoard, { from: 1 * 8 + 2, to: 0 * 8 + 1 });
  assert.equal(crowned.crowned, true);
  assert.ok(checkersBotMove(checkersStart(), () => 0));
});

test("circuit levels are solvable-shaped and scoring rewards par", () => {
  const grid = circuitLevel(42, 5, 6);
  assert.equal(grid.length, 25);
  assert.ok(grid.some(Boolean));
  const pressed = circuitPress(grid, 5, 12);
  assert.notDeepEqual(pressed, grid);
  assert.deepEqual(circuitPress(pressed, 5, 12), grid); // pressing twice undoes
  assert.ok(circuitScore(3, 6, 6, 30) > circuitScore(3, 16, 6, 30));
});

test("setlist stats warn on over-slot and energy cliffs, text has clock times", () => {
  const songs: SetSong[] = [
    { id: "a", title: "Opener", minutes: 4, bpm: 140, energy: 5 },
    { id: "b", title: "Ballad", minutes: 5, bpm: 80, energy: 1 },
    { id: "c", title: "Closer", minutes: 4, energy: 2 },
  ];
  const stats = setlistStats(songs, 10);
  assert.equal(stats.total, 13);
  assert.equal(stats.overBy, 3);
  assert.ok(stats.warnings.some((w) => w.includes("Over the slot")));
  assert.ok(stats.warnings.some((w) => w.includes("Energy cliff")));
  assert.match(setlistText("Gig", songs, 10), /2\. Ballad \(4:00\)/);
  assert.deepEqual(moveSong(songs, "b", -1).map((s) => s.id), ["b", "a", "c"]);
  assert.deepEqual(moveSong(songs, "a", -1).map((s) => s.id), ["a", "b", "c"]);
});

test("menu recents de-duplicate, cap and resolve items", () => {
  assert.deepEqual(pushRecent(["a", "b"], "b"), ["b", "a"]);
  assert.deepEqual(pushRecent(["a", "b", "c", "d"], "e"), ["e", "a", "b", "c"]);
  const items: MenuItemDef[] = [
    { id: "a", label: "A", group: "tools", keywords: "" },
    { id: "b", label: "B", group: "tools", keywords: "" },
  ];
  assert.deepEqual(recentItems(items, ["b", "missing", "a"], ["a"]).map((i) => i.id), ["b"]);
});
