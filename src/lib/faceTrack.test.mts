import { test } from "node:test";
import assert from "node:assert/strict";
import { PoseCalibrator, OutlierGate, blinkOpenness, mouthOpenness, poseFromMatrix, blendHeadPose, trackQuality, detectIntervalMs, type PoseLike } from "./faceTrack.ts";

const pose = (p: Partial<PoseLike> = {}): PoseLike => ({ yaw: 0, pitch: 0, roll: 0, blinkL: 1, blinkR: 1, mouth: 0, smile: 0.3, gazeX: 0, gazeY: 0, brow: 0, ...p });

test("blink/mouth mapping has deadzone and clamps", () => {
  assert.equal(blinkOpenness(0), 1);
  assert.equal(blinkOpenness(1), 0);
  assert.ok(blinkOpenness(0.37) > 0.3 && blinkOpenness(0.37) < 0.7);
  assert.equal(mouthOpenness(0.02), 0);
  assert.equal(mouthOpenness(1), 1);
});

test("calibrator offsets neutral head pose after enough samples", () => {
  const c = new PoseCalibrator(3);
  c.apply(pose({ yaw: 0.2, pitch: -0.1 }));
  c.apply(pose({ yaw: 0.2, pitch: -0.1 }));
  assert.equal(c.calibrating, true);
  c.apply(pose({ yaw: 0.2, pitch: -0.1 }));
  assert.equal(c.calibrating, false);
  const out = c.apply(pose({ yaw: 0.2, pitch: -0.1 }));
  assert.ok(Math.abs(out.yaw) < 1e-9 && Math.abs(out.pitch) < 1e-9);
  assert.ok(Math.abs(c.apply(pose({ yaw: 0.7 })).yaw - 0.5) < 1e-9);
  c.recalibrate();
  assert.equal(c.calibrating, true);
});

test("outlier gate holds one wild frame, accepts confirmed movement", () => {
  const g = new OutlierGate();
  g.accept(pose());
  assert.equal(g.accept(pose({ yaw: 1.2 })).yaw, 0); // held
  assert.equal(g.accept(pose({ yaw: 1.25 })).yaw, 1.25); // confirmed
  assert.equal(g.accept(pose({ yaw: 1.3 })).yaw, 1.3); // normal
});

test("matrix pose: identity is neutral, degenerate is null, blend falls back", () => {
  const id = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
  assert.ok(Math.abs(poseFromMatrix(id)!.yaw) === 0);
  assert.equal(poseFromMatrix(null), null);
  assert.equal(poseFromMatrix([0,0,0,0]), null);
  const lm = { yaw: 0.4, pitch: 0, roll: 0 };
  assert.equal(blendHeadPose(lm, null), lm);
  const blended = blendHeadPose(lm, { yaw: 0.5, pitch: 0, roll: 0 });
  assert.ok(blended.yaw > 0.4 && blended.yaw < 0.8);
});

test("quality hints and adaptive interval", () => {
  assert.equal(trackQuality(0, 0.5, 0.5).hint, "lost");
  assert.equal(trackQuality(0.1, 0.5, 0.5).hint, "closer");
  assert.equal(trackQuality(0.4, 0.95, 0.5).hint, "center");
  assert.equal(trackQuality(0.4, 0.5, 0.5, 0.05).hint, "light");
  assert.equal(trackQuality(0.4, 0.5, 0.5, 0.6).hint, "good");
  assert.equal(detectIntervalMs(5, true), 50);
  assert.equal(detectIntervalMs(5, false), 33);
  assert.ok(detectIntervalMs(100, false) <= 250);
});
