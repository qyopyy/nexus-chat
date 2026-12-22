import { test } from "node:test";
import assert from "node:assert/strict";
import {
  GIF_CATEGORIES,
  GIF_RECENTS_MAX,
  STARTER_GIFS,
  filterGifs,
  gifMessageContent,
  gifRenderMode,
  gifsForTab,
  isGifFavorite,
  isValidGifUrl,
  parseGifContent,
  pushGifRecent,
  toggleGifFavorite,
  type GifItem,
} from "./gifs.ts";

const gif = (id: string, url = `https://media.giphy.com/media/${id}/giphy.gif`): GifItem => ({ id, url, title: id, source: "giphy" });

test("gif token round-trips through message content", () => {
  const url = "https://media.giphy.com/media/abc123/giphy.gif";
  assert.equal(parseGifContent(gifMessageContent(url)), url);
  assert.equal(parseGifContent("hello [gif:https://media.tenor.com/x/y.gif] bye"), "https://media.tenor.com/x/y.gif");
  assert.equal(parseGifContent("just text"), null);
  assert.equal(parseGifContent(null), null);
  assert.equal(parseGifContent("[gif:http://insecure.example/x.gif]"), null);
});

test("url validation: https + gif-ish target only", () => {
  assert.equal(isValidGifUrl("https://media.giphy.com/media/x/giphy.gif"), true);
  assert.equal(isValidGifUrl("https://media.tenor.com/xyz/tenor.gif"), true);
  assert.equal(isValidGifUrl("https://example.com/pic.gif"), true);
  assert.equal(isValidGifUrl("https://example.com/clip.mp4"), true);
  assert.equal(isValidGifUrl("https://example.com/anim.webp"), true);
  assert.equal(isValidGifUrl("http://media.giphy.com/media/x/giphy.gif"), false);
  assert.equal(isValidGifUrl("https://user:pass@media.giphy.com/media/x/giphy.gif"), false);
  assert.equal(isValidGifUrl("https://example.com/page.html"), false);
  assert.equal(isValidGifUrl("javascript:alert(1)"), false);
  assert.equal(isValidGifUrl(""), false);
  assert.equal(isValidGifUrl(null), false);
  assert.equal(isValidGifUrl("not a url"), false);
});

test("render mode: saver / reduced motion / pause all force the poster", () => {
  assert.equal(gifRenderMode({}), "play");
  assert.equal(gifRenderMode({ reduceMotion: true }), "poster");
  assert.equal(gifRenderMode({ dataSaver: true }), "poster");
  assert.equal(gifRenderMode({ paused: true }), "poster");
  assert.equal(gifRenderMode({ reduceMotion: false, dataSaver: false, paused: false }), "play");
});

test("starter pack is valid and categories exist", () => {
  assert.ok(STARTER_GIFS.length >= 6);
  for (const g of STARTER_GIFS) assert.equal(isValidGifUrl(g.url), true, g.id);
  assert.ok(GIF_CATEGORIES.includes("Trending"));
  assert.ok(GIF_CATEGORIES.includes("Memes"));
});

test("favorites toggle adds then removes, newest first", () => {
  let favs: GifItem[] = [];
  favs = toggleGifFavorite(favs, gif("a"));
  favs = toggleGifFavorite(favs, gif("b"));
  assert.deepEqual(favs.map((g) => g.id), ["b", "a"]);
  assert.equal(isGifFavorite(favs, gif("a").url), true);
  favs = toggleGifFavorite(favs, gif("a"));
  assert.deepEqual(favs.map((g) => g.id), ["b"]);
});

test("recents dedupe and cap", () => {
  let recents: GifItem[] = [];
  for (let i = 0; i < GIF_RECENTS_MAX + 5; i++) recents = pushGifRecent(recents, gif(`g${i}`));
  assert.equal(recents.length, GIF_RECENTS_MAX);
  recents = pushGifRecent(recents, gif("g10"));
  assert.equal(recents[0].id, "g10");
  assert.equal(recents.filter((g) => g.id === "g10").length, 1);
});

test("tab pools + local filter", () => {
  const pools = { trending: [gif("t")], favorites: [gif("f")], recents: [gif("r")] };
  assert.equal(gifsForTab("trending", pools)[0].id, "t");
  assert.equal(gifsForTab("favorites", pools)[0].id, "f");
  assert.equal(gifsForTab("recents", pools)[0].id, "r");
  const list = [gif("cat party"), gif("dog nap")];
  assert.deepEqual(filterGifs(list, "CAT").map((g) => g.id), ["cat party"]);
  assert.equal(filterGifs(list, "  ").length, 2);
});
