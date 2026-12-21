import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseYouTubeLink,
  parseSoundCloudLink,
  parseDownloadLink,
  downloadLinkError,
  downloadFileBase,
  formatDuration,
  isMp3Quality,
  pushHistory,
  withId3Tags,
} from "./mp3Downloader.ts";

test("youtube links normalize", () => {
  const id = "dQw4w9WgXcQ";
  for (const raw of [
    `https://www.youtube.com/watch?v=${id}&list=PL123&t=4`,
    `https://youtu.be/${id}?si=abc`,
    `https://music.youtube.com/watch?v=${id}`,
    `https://www.youtube.com/shorts/${id}`,
    `https://m.youtube.com/watch?v=${id}`,
    `youtube.com/watch?v=${id}`,
  ]) {
    assert.deepEqual(parseYouTubeLink(raw), { id, url: `https://www.youtube.com/watch?v=${id}` }, raw);
  }
});

test("youtube rejects non-video and foreign links", () => {
  assert.equal(parseYouTubeLink("https://www.youtube.com/@someone"), null);
  assert.equal(parseYouTubeLink("https://www.youtube.com/watch?v=short"), null);
  assert.equal(parseYouTubeLink("https://evil-youtube.com/watch?v=dQw4w9WgXcQ"), null);
  assert.equal(parseYouTubeLink("https://soundcloud.com/a/b"), null);
  assert.equal(parseYouTubeLink("not a link"), null);
  assert.equal(parseYouTubeLink(""), null);
});

test("soundcloud track links normalize, profiles/sets rejected", () => {
  assert.deepEqual(parseSoundCloudLink("https://soundcloud.com/martin/my-beat?si=xyz&utm=1"), {
    url: "https://soundcloud.com/martin/my-beat",
  });
  assert.deepEqual(parseSoundCloudLink("https://m.soundcloud.com/martin/my-beat"), {
    url: "https://soundcloud.com/martin/my-beat",
  });
  assert.equal(parseSoundCloudLink("https://soundcloud.com/martin"), null);
  assert.equal(parseSoundCloudLink("https://soundcloud.com/martin/sets/my-set"), null);
  assert.equal(parseSoundCloudLink("https://api.soundcloud.com/tracks/123/stream"), null);
  assert.equal(parseSoundCloudLink("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), null);
});

test("parseDownloadLink + cross-tab error hints", () => {
  assert.equal(parseDownloadLink("https://youtu.be/dQw4w9WgXcQ")?.source, "youtube");
  assert.equal(parseDownloadLink("https://soundcloud.com/a/b")?.source, "soundcloud");
  assert.match(downloadLinkError("https://soundcloud.com/a/b", "youtube"), /SoundCloud tab/);
  assert.match(downloadLinkError("https://youtu.be/dQw4w9WgXcQ", "soundcloud"), /YouTube tab/);
  assert.match(downloadLinkError("", "youtube"), /Paste/);
});

test("filename sanitization", () => {
  assert.equal(downloadFileBase("My Beat / Final?.mp3", "Martin"), "Martin - My Beat Final");
  assert.equal(downloadFileBase("Martin - My Beat", "Martin"), "Martin - My Beat");
  assert.equal(downloadFileBase(""), "Nexus download");
  assert.ok(downloadFileBase("x".repeat(200)).length <= 80);
});

test("duration + quality", () => {
  assert.equal(formatDuration(187_000), "3:07");
  assert.equal(formatDuration(3_723_000), "1:02:03");
  assert.equal(formatDuration(null), null);
  assert.ok(isMp3Quality(320) && isMp3Quality("original") && !isMp3Quality(999));
});

test("history dedupes and caps", () => {
  const item = { source: "youtube" as const, title: "T", artist: null, url: "u", quality: "320", at: 1 };
  assert.equal(pushHistory([item], { ...item, at: 2 }).length, 1);
  let list = [] as ReturnType<typeof pushHistory>;
  for (let i = 0; i < 30; i += 1) list = pushHistory(list, { ...item, url: `u${i}` });
  assert.equal(list.length, 20);
});

test("id3 tag prepended once", () => {
  const mp3 = new Uint8Array([0xff, 0xfb, 1, 2, 3]);
  const tagged = withId3Tags(mp3, "My Beat", "Martin");
  assert.equal(String.fromCharCode(...tagged.subarray(0, 3)), "ID3");
  assert.ok(tagged.length > mp3.length);
  assert.deepEqual(withId3Tags(tagged, "Again"), tagged);
});
