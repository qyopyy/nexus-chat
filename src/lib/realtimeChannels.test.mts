import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

/**
 * Realtime channel audit guard (nightly 2026-12-28).
 *
 * Every Supabase Realtime channel costs a websocket subscription and a
 * share of the project's realtime quota. The 2026-12-28 audit walked
 * every `.channel(` call site in src: all of them remove their channel
 * on teardown except the entries on the allowlist below, which are
 * deliberate app-lifetime singletons (subscribed once per session,
 * guarded by a `started` flag) or the fenced replay prototype that
 * nothing imports. This test keeps it that way: a new channel without
 * a removeChannel (or an allowlist entry with a written reason) fails.
 *
 * A Map (not a plain object) so prototype keys can never collide.
 */
const SINGLETONS = new Map<string, string>([
  ["src/lib/liveConfig.ts", "Live Control follows owner settings for the whole session; subscribed once behind the `started` flag."],
  ["src/lib/radio.ts", "The radio station channel (tracks + presence) lives for the session; created once behind the `started` flag."],
  ["src/lib/realtimeReplay.ts", "Fenced prototype (REPLAY_PROTOTYPE_ENABLED = false, imported nowhere); its lifecycle is part of the parked readiness review."],
]);

function walk(dir: string, out: string[]): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.mts$/.test(name)) out.push(p);
  }
  return out;
}

test("every realtime channel is removed on teardown, or is a documented singleton", () => {
  const root = process.cwd();
  const files = walk(join(root, "src"), []);
  const offenders: string[] = [];
  let channelFiles = 0;
  for (const file of files) {
    const src = readFileSync(file, "utf8");
    if (!src.includes(".channel(")) continue;
    channelFiles++;
    const rel = file.slice(root.length + 1);
    if (src.includes("removeChannel") || src.includes(".unsubscribe()")) continue;
    if (SINGLETONS.has(rel)) continue;
    offenders.push(rel);
  }
  assert.ok(channelFiles >= 30, `audit should see the full channel inventory (saw ${channelFiles})`);
  assert.deepEqual(offenders, [], "channels without cleanup and without an allowlist reason");
});

test("allowlist entries still exist and still lack removeChannel (keep the list honest)", () => {
  const root = process.cwd();
  for (const rel of SINGLETONS.keys()) {
    const src = readFileSync(join(root, rel), "utf8");
    assert.ok(src.includes(".channel("), `${rel} no longer opens a channel — remove it from the allowlist`);
    assert.ok(!src.includes("removeChannel"), `${rel} now removes its channel — remove it from the allowlist`);
  }
});
