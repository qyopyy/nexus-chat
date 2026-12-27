import assert from "node:assert/strict";
import test from "node:test";
import {
  REPLAY_LIMIT,
  REPLAY_PROTOTYPE_ENABLED,
  REPLAY_WINDOW_MS,
  createReplayConversationChannel,
  isReplayed,
  replayChannelConfig,
  replaySince,
  replayedHandling,
  sendPersisted,
} from "./realtimeReplay.ts";

test("prototype ships fenced off", () => {
  assert.equal(REPLAY_PROTOTYPE_ENABLED, false);
});

test("replay request is capped at 100 messages on a private channel", () => {
  const cfg = replayChannelConfig(1_700_000_000_000);
  assert.equal(cfg.private, true);
  assert.equal(cfg.broadcast.self, false);
  assert.equal(cfg.broadcast.replay.limit, 100);
  assert.equal(cfg.broadcast.replay.limit, REPLAY_LIMIT);
  assert.equal(cfg.broadcast.replay.since, 1_700_000_000_000);
});

test("replaySince goes back one window and never below zero", () => {
  assert.equal(replaySince(60 * 60 * 1000), 60 * 60 * 1000 - REPLAY_WINDOW_MS);
  assert.equal(replaySince(1000, 5000), 0);
  assert.equal(replaySince(10_000, 5_000), 5_000);
});

test("sendPersisted adds persist to the broadcast send", async () => {
  const sent: unknown[] = [];
  const fakeChannel = {
    send: (args: unknown) => {
      sent.push(args);
      return Promise.resolve("ok");
    },
  };
  await sendPersisted(fakeChannel, "typing", { from: "u1" });
  assert.deepEqual(sent[0], {
    type: "broadcast",
    event: "typing",
    payload: { from: "u1" },
    persist: true,
  });
  await sendPersisted(fakeChannel, "live", { from: "u1", text: "hi" }, { ttl: 60 });
  assert.deepEqual(sent[1], {
    type: "broadcast",
    event: "live",
    payload: { from: "u1", text: "hi" },
    persist: { ttl: 60 },
  });
});

test("isReplayed reads meta.replayed only", () => {
  assert.equal(isReplayed({ replayed: true }), true);
  assert.equal(isReplayed({ replayed: false }), false);
  assert.equal(isReplayed({}), false);
  assert.equal(isReplayed(undefined), false);
  assert.equal(isReplayed(null), false);
  assert.equal(isReplayed("true"), false);
});

test("replayed side-effect policy: five drops, signals are state-only, live applies", () => {
  assert.equal(replayedHandling("five", false), "apply");
  assert.equal(replayedHandling("typing", false), "apply");
  assert.equal(replayedHandling("five", true), "drop");
  assert.equal(replayedHandling("typing", true), "state-only");
  assert.equal(replayedHandling("live", true), "state-only");
  assert.equal(replayedHandling("anything-else", true), "state-only");
});

test("channel factory is never touched while the prototype is off", () => {
  let calls = 0;
  const fakeClient = {
    channel: () => {
      calls += 1;
      throw new Error("must not be called");
    },
  };
  const ch = createReplayConversationChannel(fakeClient, "conv-1", {
    onEvent: () => {},
  });
  assert.equal(ch, null);
  assert.equal(calls, 0);
});

test("supabase-js stays at or above the 2.119.0 persist floor (2026-12-28 guard)", async () => {
  const { readFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const root = process.cwd();
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { dependencies?: Record<string, string> };
  const spec = pkg.dependencies?.["@supabase/supabase-js"] ?? "";
  const m = spec.match(/(\d+)\.(\d+)\.(\d+)/);
  assert.ok(m, `unparseable supabase-js spec: ${spec}`);
  const [maj, min] = [Number(m[1]), Number(m[2])];
  assert.ok(maj > 2 || (maj === 2 && min >= 119), `supabase-js ${spec} is below the 2.119.0 Realtime Replay persist floor`);
  // The prototype module stays fenced and unimported by the app.
  const mod = readFileSync(join(root, "src/lib/realtimeReplay.ts"), "utf8");
  assert.ok(mod.includes("REPLAY_PROTOTYPE_ENABLED = false"));
});
