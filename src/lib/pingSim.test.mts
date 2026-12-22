import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PING_SIM_CHECK_ADDED_MS,
  PING_SIM_DURATION_MS,
  PING_SIM_MAX_ADDED_MS,
  PING_SIM_MAX_JITTER_MS,
  PING_SIM_PRESETS_MS,
  activePingSim,
  buildDetectionChecklist,
  canUsePingTester,
  clampAddedMs,
  clampJitterMs,
  currentPingDelayMs,
  evaluateSimulatedQuality,
  makePingSimConfig,
  pingSimActiveAt,
  pingSimRemainingMs,
  qualityBandForRtt,
  samplePingDelayMs,
  simulatedRttMs,
  startPingTester,
  stopPingTester,
  usePingSim,
} from "./pingSim.ts";

const mid = () => 0.5; // rng midpoint → zero jitter spread

test("founder gate: rank 5 only — owner (4) and admins never qualify", () => {
  assert.equal(canUsePingTester(5), true);
  assert.equal(canUsePingTester(4), false);
  assert.equal(canUsePingTester(3), false);
  assert.equal(canUsePingTester(2), false);
  assert.equal(canUsePingTester(0), false);
  assert.equal(canUsePingTester(null), false);
  assert.equal(canUsePingTester(undefined), false);
});

test("caps: added latency clamps to 0–2000, jitter to 0–250, presets inside the cap", () => {
  assert.equal(PING_SIM_MAX_ADDED_MS, 2000);
  assert.equal(PING_SIM_MAX_JITTER_MS, 250);
  assert.equal(clampAddedMs(2500), 2000);
  assert.equal(clampAddedMs(-50), 0);
  assert.equal(clampAddedMs(600.4), 600);
  assert.equal(clampAddedMs(Number.NaN), 0);
  assert.equal(clampJitterMs(999), 250);
  assert.equal(clampJitterMs(-1), 0);
  assert.deepEqual([...PING_SIM_PRESETS_MS], [150, 300, 600, 1000, 1500]);
  for (const p of PING_SIM_PRESETS_MS) assert.ok(p <= PING_SIM_MAX_ADDED_MS);
});

test("config: expiry is always start + 2 minutes, inputs clamped", () => {
  const cfg = makePingSimConfig(1_000_000, 5000, 900);
  assert.equal(cfg.addedMs, 2000);
  assert.equal(cfg.jitterMs, 250);
  assert.equal(cfg.startedAt, 1_000_000);
  assert.equal(cfg.expiresAt - cfg.startedAt, PING_SIM_DURATION_MS);
  assert.equal(PING_SIM_DURATION_MS, 120_000);
});

test("active window: live inside [start, expiry), dead at/after expiry and with 0 ms added", () => {
  const cfg = makePingSimConfig(1000, 600, 50);
  assert.equal(pingSimActiveAt(cfg, 999), false);
  assert.equal(pingSimActiveAt(cfg, 1000), true);
  assert.equal(pingSimActiveAt(cfg, 1000 + 119_999), true);
  assert.equal(pingSimActiveAt(cfg, 1000 + 120_000), false);
  assert.equal(pingSimActiveAt(makePingSimConfig(1000, 0, 50), 1000), false);
  assert.equal(pingSimActiveAt(null, 1000), false);
  assert.equal(pingSimRemainingMs(cfg, 1000), 120_000);
  assert.equal(pingSimRemainingMs(cfg, 1000 + 120_000), 0);
  assert.equal(pingSimRemainingMs(null, 1000), 0);
});

test("delay sampling: added ± jitter, never negative, zero when inactive/expired", () => {
  const cfg = makePingSimConfig(1000, 600, 50);
  assert.equal(samplePingDelayMs(cfg, 2000, mid), 600);
  assert.equal(samplePingDelayMs(cfg, 2000, () => 1), 650);
  assert.equal(samplePingDelayMs(cfg, 2000, () => 0), 550);
  assert.equal(samplePingDelayMs(cfg, 1000 + 120_000, mid), 0, "expired run samples 0");
  assert.equal(samplePingDelayMs(null, 2000, mid), 0);
  const low = makePingSimConfig(1000, 30, 250);
  assert.equal(samplePingDelayMs(low, 2000, () => 0), 0, "jitter can never push the delay below 0");
});

test("simulated RTT: real + sample while live; real passes through untouched when off", () => {
  const cfg = makePingSimConfig(1000, 600, 50);
  assert.equal(simulatedRttMs(40, cfg, 2000, mid), 640);
  assert.equal(simulatedRttMs(null, cfg, 2000, mid), 600, "no real measurement yet → the sample is the floor");
  assert.equal(simulatedRttMs(40, cfg, 1000 + 120_000, mid), 40, "expired → real value untouched");
  assert.equal(simulatedRttMs(40, null, 2000, mid), 40);
  assert.equal(simulatedRttMs(null, null, 2000, mid), null);
});

test("quality bands mirror the call sampler thresholds; 600 ms simulated flags Poor", () => {
  assert.equal(qualityBandForRtt(80), "good");
  assert.equal(qualityBandForRtt(200), "good");
  assert.equal(qualityBandForRtt(201), "ok");
  assert.equal(qualityBandForRtt(400), "ok");
  assert.equal(qualityBandForRtt(401), "poor");
  assert.equal(qualityBandForRtt(null), null);
  const cfg = makePingSimConfig(1000, PING_SIM_CHECK_ADDED_MS, 50);
  const ev = evaluateSimulatedQuality({ realRttMs: 35, config: cfg, now: 2000, rng: mid });
  assert.equal(ev.simulatedRttMs, 635);
  assert.equal(ev.band, "poor");
  assert.equal(ev.detectedPoor, true);
  const off = evaluateSimulatedQuality({ realRttMs: 35, config: null, now: 2000, rng: mid });
  assert.equal(off.detectedPoor, false);
});

test("store: start is refused for non-founders and for 0 ms; founder run auto-expires", () => {
  stopPingTester();
  assert.equal(startPingTester(4, 600, 50, 5000), false, "owner cannot start a run");
  assert.equal(usePingSim.getState().config, null);
  assert.equal(startPingTester(5, 0, 50, 5000), false, "0 ms is not a run");
  assert.equal(startPingTester(5, 600, 50, 5000), true);
  assert.equal(activePingSim(5000)?.addedMs, 600);
  assert.equal(currentPingDelayMs(6000, mid), 600);
  assert.equal(activePingSim(5000 + 120_000), null, "at expiry the run is gone");
  assert.equal(usePingSim.getState().config, null, "lazy expiry cleared the store");
  assert.equal(startPingTester(5, 300, 0, 9000), true);
  stopPingTester();
  assert.equal(activePingSim(9000), null);
});

test("detection checklist: founder + reachable + 600 ms simulated → all pass", () => {
  const items = buildDetectionChecklist({
    rank: 5,
    healthReachable: true,
    realPingMs: 35,
    simAddedMs: 600,
    simJitterMs: 50,
    simulatedPingMs: 635,
    band: "poor",
    expiresInMs: 120_000,
  });
  assert.deepEqual(
    items.map((i) => i.id),
    ["gate", "health", "applied", "detected", "expiry"],
  );
  assert.ok(items.every((i) => i.pass), JSON.stringify(items));
});

test("detection checklist: non-founder and dead health fail their rows", () => {
  const items = buildDetectionChecklist({
    rank: 4,
    healthReachable: false,
    realPingMs: null,
    simAddedMs: 600,
    simJitterMs: 50,
    simulatedPingMs: null,
    band: null,
    expiresInMs: null,
  });
  const byId = Object.fromEntries(items.map((i) => [i.id, i.pass]));
  assert.equal(byId.gate, false);
  assert.equal(byId.health, false);
  assert.equal(byId.applied, false);
  assert.equal(byId.detected, false);
  assert.equal(byId.expiry, false);
});
