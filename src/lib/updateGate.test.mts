import assert from "node:assert/strict";
import test from "node:test";
import {
  IDLE_SNAPSHOT, beginUploadBusy, busyNotice, busyReasons, canApplyNow, decideUpdate,
  isBusy, registeredBusy, setUpdateBusyFlag, type ActivitySnapshot,
} from "./updateGate.ts";

const busy = (patch: Partial<ActivitySnapshot>): ActivitySnapshot => ({ ...IDLE_SNAPSHOT, ...patch });

test("idle snapshot is never busy", () => {
  assert.deepEqual(busyReasons(IDLE_SNAPSHOT), []);
  assert.equal(isBusy(IDLE_SNAPSHOT), false);
  assert.equal(canApplyNow(IDLE_SNAPSHOT).ok, true);
  assert.equal(busyNotice([]), null);
});

test("an active or ringing call suppresses updates", () => {
  for (const s of [busy({ callStatus: "connected" }), busy({ callStatus: "connecting" }), busy({ callRinging: true })]) {
    assert.deepEqual(busyReasons(s), ["call"]);
    assert.equal(decideUpdate({ currentBuild: "a", serverBuild: "b", activity: s }).action, "defer");
    assert.equal(canApplyNow(s).ok, false);
  }
});

test("screen share, recording, uploads and unsent messages each block applying", () => {
  assert.deepEqual(busyReasons(busy({ screenSharing: true })), ["screenshare"]);
  assert.deepEqual(busyReasons(busy({ recording: true })), ["recording"]);
  assert.deepEqual(busyReasons(busy({ uploadsInFlight: 2 })), ["upload"]);
  assert.deepEqual(busyReasons(busy({ unsentQueued: 1 })), ["unsent"]);
  const all = busy({ callStatus: "connected", screenSharing: true, recording: true, uploadsInFlight: 1, unsentQueued: 3 });
  assert.deepEqual(busyReasons(all), ["call", "screenshare", "recording", "upload", "unsent"]);
  assert.match(busyNotice(busyReasons(all))!, /in a call/);
});

test("a new build while idle only ever shows the notice — never a reload decision", () => {
  const d = decideUpdate({ currentBuild: "aaa", serverBuild: "bbb", activity: IDLE_SNAPSHOT });
  assert.deepEqual(d, { action: "show-notice", build: "bbb" });
});

test("no decision when builds match or either build is unknown", () => {
  assert.equal(decideUpdate({ currentBuild: "a", serverBuild: "a", activity: IDLE_SNAPSHOT }).action, "none");
  assert.equal(decideUpdate({ currentBuild: null, serverBuild: "b", activity: IDLE_SNAPSHOT }).action, "none");
  assert.equal(decideUpdate({ currentBuild: "a", serverBuild: null, activity: IDLE_SNAPSHOT }).action, "none");
});

test("deferred decision carries the build and the reasons", () => {
  const d = decideUpdate({ currentBuild: "a", serverBuild: "b", activity: busy({ uploadsInFlight: 1 }) });
  assert.deepEqual(d, { action: "defer", build: "b", reasons: ["upload"] });
});

test("upload registry refcounts and flags toggle", () => {
  const end1 = beginUploadBusy();
  const end2 = beginUploadBusy();
  assert.equal(registeredBusy().uploadsInFlight, 2);
  end1(); end1();
  assert.equal(registeredBusy().uploadsInFlight, 1);
  end2();
  assert.equal(registeredBusy().uploadsInFlight, 0);
  setUpdateBusyFlag("recording", true);
  assert.equal(registeredBusy().recording, true);
  setUpdateBusyFlag("recording", false);
  assert.equal(registeredBusy().recording, false);
});
