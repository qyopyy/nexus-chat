import assert from "node:assert/strict";
import test from "node:test";
import { dedupeName, UploadQueue } from "./uploadQueue.ts";

const tick = () => new Promise((r) => setTimeout(r, 5));

test("dedupeName suffixes duplicates with (1), (2), …", () => {
  const taken = new Set<string>(["song.mp3", "notes"]);
  assert.equal(dedupeName("song.mp3", taken), "song (1).mp3");
  assert.equal(dedupeName("song.mp3", taken), "song (2).mp3");
  assert.equal(dedupeName("notes", taken), "notes (1)");
  assert.equal(dedupeName("fresh.wav", taken), "fresh.wav");
  assert.equal(dedupeName("SONG.MP3", taken), "SONG (3).MP3"); // case-insensitive clash
});

test("queue uploads everything with bounded concurrency and byte progress", async () => {
  let inFlight = 0;
  let maxInFlight = 0;
  const q = new UploadQueue<string, string>({
    concurrency: 2,
    retryDelayMs: 1,
    upload: async (payload, _item, onProgress) => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      onProgress(0.5);
      await tick();
      inFlight--;
      return `ok:${payload}`;
    },
  });
  q.add([
    { name: "a", size: 100, payload: "a" },
    { name: "b", size: 300, payload: "b" },
    { name: "c", size: 100, payload: "c" },
  ]);
  q.start();
  const s = await q.whenSettled();
  assert.deepEqual(s, { total: 3, done: 3, failed: 0, cancelled: 0 });
  assert.equal(maxInFlight, 2);
  assert.equal(q.overallProgress(), 1);
  assert.deepEqual(
    q.snapshot().map((i) => i.result),
    ["ok:a", "ok:b", "ok:c"],
  );
});

test("a network failure gets exactly one automatic retry", async () => {
  let calls = 0;
  const q = new UploadQueue<string, string>({
    retryDelayMs: 1,
    upload: async () => {
      calls++;
      if (calls === 1) throw new Error("Failed to fetch");
      return "recovered";
    },
  });
  q.add([{ name: "a", size: 10, payload: "a" }]);
  q.start();
  const s = await q.whenSettled();
  assert.equal(calls, 2);
  assert.equal(s.done, 1);
  assert.equal(q.snapshot()[0].attempts, 2);
});

test("a non-network failure does not auto-retry, but manual retry works", async () => {
  let calls = 0;
  const q = new UploadQueue<string, string>({
    retryDelayMs: 1,
    upload: async () => {
      calls++;
      if (calls === 1) throw new Error("File too large");
      return "ok";
    },
  });
  const [item] = q.add([{ name: "a", size: 10, payload: "a" }]);
  q.start();
  let s = await q.whenSettled();
  assert.equal(calls, 1);
  assert.equal(s.failed, 1);
  q.retry(item.id);
  s = await q.whenSettled();
  assert.equal(calls, 2);
  assert.equal(s.done, 1);
});

test("persistent network failure ends failed after the single auto-retry", async () => {
  let calls = 0;
  const q = new UploadQueue<string, string>({
    retryDelayMs: 1,
    upload: async () => {
      calls++;
      throw new Error("NetworkError: load failed");
    },
  });
  q.add([{ name: "a", size: 10, payload: "a" }]);
  q.start();
  const s = await q.whenSettled();
  assert.equal(calls, 2);
  assert.equal(s.failed, 1);
  assert.match(q.snapshot()[0].error ?? "", /NetworkError/);
});

test("cancelling an in-flight upload discards its late result", async () => {
  const discarded: string[] = [];
  let release!: (v: string) => void;
  const gate = new Promise<string>((r) => (release = r));
  const q = new UploadQueue<string, string>({
    retryDelayMs: 1,
    upload: () => gate,
    onDiscarded: (_item, result) => discarded.push(result),
  });
  const [item] = q.add([{ name: "a", size: 10, payload: "a" }]);
  q.start();
  await tick();
  q.cancel(item.id);
  release("late-result");
  const s = await q.whenSettled();
  assert.equal(s.cancelled, 1);
  assert.equal(s.done, 0);
  assert.deepEqual(discarded, ["late-result"]);
  assert.equal(q.snapshot()[0].result, null);
});

test("cancelling a queued item means it never uploads", async () => {
  let calls = 0;
  const q = new UploadQueue<string, string>({
    concurrency: 1,
    retryDelayMs: 1,
    upload: async () => {
      calls++;
      await tick();
      return "ok";
    },
  });
  const [a, b] = q.add([
    { name: "a", size: 1, payload: "a" },
    { name: "b", size: 1, payload: "b" },
  ]);
  q.start();
  q.cancel(b.id);
  const s = await q.whenSettled();
  assert.equal(calls, 1);
  assert.deepEqual(s, { total: 2, done: 1, failed: 0, cancelled: 1 });
  void a;
});
