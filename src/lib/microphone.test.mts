import { test } from "node:test";
import assert from "node:assert/strict";
import { openMicrophone, micBlocker, micErrorInfo, micFailure } from "./microphone.ts";

function capture(actual: string, failures: Error[] = []) {
  const calls: MediaStreamConstraints[] = [];
  let stopped = false;
  const track = { getSettings: () => ({ deviceId: actual }), stop() { stopped = true; } };
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] };
  const devices = { async getUserMedia(constraints: MediaStreamConstraints) {
    calls.push(constraints);
    const error = failures.shift();
    if (error) throw error;
    return stream;
  } } as unknown as MediaDevices;
  return { calls, devices, stopped: () => stopped };
}

test("a mono Bluetooth mic stays selected when studio constraints are relaxed", async () => {
  const mock = capture("headset", [Object.assign(new DOMException("Mono only", "OverconstrainedError"), {constraint: "channelCount"})]);
  await openMicrophone({ channelCount: 2 }, "headset", mock.devices);
  assert.deepEqual(mock.calls.map(c => c.audio), [
    {channelCount: 2, deviceId: {exact: "headset"}}, {deviceId: {exact: "headset"}},
  ]);
});

test("disconnection and denied permission never open the built-in mic", async () => {
  for (const error of [new DOMException("", "NotFoundError"), new DOMException("", "NotAllowedError"),
    Object.assign(new DOMException("", "OverconstrainedError"), {constraint: "deviceId"})]) {
    const mock = capture("phone", [error]);
    await assert.rejects(openMicrophone({echoCancellation: true}, "wired", mock.devices), e => e === error);
    assert.equal(mock.calls.length, 1);
  }
  const ignored = capture("phone");
  await assert.rejects(openMicrophone({}, "wired", ignored.devices), { name: "NotFoundError" });
  assert.equal(ignored.stopped(), true);
});

test("default input falls back to plain audio when quality constraints fail", async () => {
  const mock = capture("phone", [Object.assign(new DOMException("Too much", "OverconstrainedError"), { constraint: "sampleRate" })]);
  await openMicrophone({ sampleRate: { ideal: 48000 } }, "default", mock.devices);
  assert.deepEqual(mock.calls.map(c => c.audio), [{ sampleRate: { ideal: 48000 } }, true]);
});

test("a missing getUserMedia is an unsupported error, not a generic one", async () => {
  await assert.rejects(
    openMicrophone({}, "default", {} as unknown as MediaDevices),
    (e: unknown) => (e as DOMException).name === "NotSupportedError",
  );
});

test("mic errors map to specific causes instead of one generic line", () => {
  const cases: [string, string][] = [
    ["NotAllowedError", "denied"],
    ["SecurityError", "insecure"],
    ["NotFoundError", "not-found"],
    ["NotReadableError", "busy"],
    ["TrackStartError", "busy"],
    ["OverconstrainedError", "constraints"],
    ["AbortError", "aborted"],
    ["NotSupportedError", "unsupported"],
    ["SomethingElse", "unknown"],
  ];
  for (const [name, code] of cases) {
    const info = micErrorInfo(new DOMException("x", name as never));
    assert.equal(info.code, code, name);
    assert.ok(info.message.length > 10, name);
    assert.equal(micFailure(new DOMException("x", name as never)), info.message);
  }
  // the busy case is the iPhone repeat-failure from the screenshot: it must
  // not collapse into the old "check the connection" wording
  assert.ok(!micErrorInfo(new DOMException("x", "NotReadableError")).message.includes("Check the connection"));
  assert.equal(micErrorInfo(null).code, "unknown");
  assert.equal(micErrorInfo("a string").code, "unknown");
});

test("micBlocker explains unsupported and insecure contexts up front", () => {
  assert.equal(micBlocker(true, true), null);
  assert.equal(micBlocker(false, true)?.code, "unsupported");
  assert.equal(micBlocker(true, false)?.code, "insecure");
  assert.equal(micBlocker(false, false)?.code, "unsupported");
});

test("default follows the system while an explicit wired mic requests its ID", async () => {
  const mock = capture("wired");
  await openMicrophone({}, "default", mock.devices);
  await openMicrophone({}, "wired", mock.devices);
  assert.deepEqual(mock.calls, [{audio: {}}, {audio: {deviceId: {exact: "wired"}}}]);
});
