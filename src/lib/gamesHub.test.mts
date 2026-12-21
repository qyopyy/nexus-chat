import assert from "node:assert/strict";
import test from "node:test";
import { filterGames, pushRecent, sortGames, toggleFavorite } from "./gamesHub.ts";

const games = [
  { id: "reversi", name: "Reversi", tag: "Board", desc: "Flip discs against the bot" },
  { id: "hangman", name: "Word Vault", tag: "Word", desc: "Guess the music word" },
  { id: "stacker", name: "Stack Tower", tag: "Arcade", desc: "Drop blocks, build high" },
  { id: "flowlink", name: "Flow Connect", tag: "Puzzle", desc: "Link the coloured dots" },
  { id: "snake", name: "Snake", tag: "Arcade", desc: "Eat, grow, do not bite yourself" },
];
const ids = (list: { id: string }[]) => list.map((g) => g.id);

test("filterGames matches name/tag/desc, case-insensitive, all words", () => {
  assert.deepEqual(ids(filterGames(games, "")), ids(games));
  assert.deepEqual(ids(filterGames(games, "   ")), ids(games));
  assert.deepEqual(ids(filterGames(games, "REVERSI")), ["reversi"]);
  assert.deepEqual(ids(filterGames(games, "arcade")), ["stacker", "snake"]); // tag
  assert.deepEqual(ids(filterGames(games, "music")), ["hangman"]); // desc
  assert.deepEqual(ids(filterGames(games, "word vault")), ["hangman"]); // both in name
  assert.deepEqual(ids(filterGames(games, "arcade blocks")), ["stacker"]); // tag + desc
  assert.deepEqual(ids(filterGames(games, "arcade music")), []); // no game matches both
  assert.deepEqual(ids(filterGames(games, "zzz")), []);
  // input is not mutated and result is a copy
  const all = filterGames(games, "");
  assert.notEqual(all, games);
  assert.equal(games.length, 5);
});

test("toggleFavorite adds to front and removes", () => {
  assert.deepEqual(toggleFavorite([], "snake"), ["snake"]);
  assert.deepEqual(toggleFavorite(["snake"], "reversi"), ["reversi", "snake"]);
  assert.deepEqual(toggleFavorite(["reversi", "snake"], "reversi"), ["snake"]);
  assert.deepEqual(toggleFavorite(["snake"], "snake"), []);
  const before = ["snake"];
  toggleFavorite(before, "reversi");
  assert.deepEqual(before, ["snake"]); // no mutation
});

test("pushRecent dedupes, most-recent first, capped", () => {
  assert.deepEqual(pushRecent([], "snake"), ["snake"]);
  assert.deepEqual(pushRecent(["snake", "reversi"], "hangman"), ["hangman", "snake", "reversi"]);
  assert.deepEqual(pushRecent(["snake", "reversi", "hangman"], "reversi"), ["reversi", "snake", "hangman"]);
  assert.deepEqual(pushRecent(["a", "b", "c"], "d", 3), ["d", "a", "b"]);
  assert.deepEqual(pushRecent(["a", "b"], "a", 1), ["a"]);
  assert.deepEqual(pushRecent(["a"], "b", 0), []);
  // default cap is 8
  const many = Array.from({ length: 8 }, (_, i) => `g${i}`);
  assert.equal(pushRecent(many, "new").length, 8);
  assert.equal(pushRecent(many, "new")[0], "new");
});

test("sortGames featured keeps order, az sorts by name", () => {
  assert.deepEqual(ids(sortGames(games, [], [], "featured")), ids(games));
  assert.deepEqual(ids(sortGames(games, ["snake"], ["hangman"], "featured")), ids(games));
  assert.deepEqual(ids(sortGames(games, [], [], "az")), ["flowlink", "reversi", "snake", "stacker", "hangman"]);
  // az falls back to id when there is no name
  assert.deepEqual(ids(sortGames([{ id: "b" }, { id: "a" }], [], [], "az")), ["a", "b"]);
  // stable + no mutation of the input
  const input = [...games];
  sortGames(input, [], [], "az");
  assert.deepEqual(ids(input), ids(games));
});

test("sortGames favorites returns only favourites, favs order", () => {
  assert.deepEqual(ids(sortGames(games, [], [], "favorites")), []);
  assert.deepEqual(ids(sortGames(games, ["snake", "reversi"], [], "favorites")), ["snake", "reversi"]);
  assert.deepEqual(ids(sortGames(games, ["reversi", "snake"], [], "favorites")), ["reversi", "snake"]);
  // unknown ids are ignored
  assert.deepEqual(ids(sortGames(games, ["nope", "hangman"], [], "favorites")), ["hangman"]);
});

test("sortGames recent returns only recents, most-recent first", () => {
  assert.deepEqual(ids(sortGames(games, [], [], "recent")), []);
  assert.deepEqual(ids(sortGames(games, [], ["hangman", "snake", "reversi"], "recent")), ["hangman", "snake", "reversi"]);
  assert.deepEqual(ids(sortGames(games, [], ["ghost", "flowlink"], "recent")), ["flowlink"]);
  // recents order wins over featured order
  assert.deepEqual(ids(sortGames(games, [], ["snake", "reversi"], "recent")), ["snake", "reversi"]);
});
