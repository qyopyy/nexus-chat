import { test } from "node:test";
import assert from "node:assert/strict";
import { openMicrophone, openMicrophoneDetailed, micAttemptPlan, micErrorAllowsFallback, micBlocker, micErrorInfo, micFailure, classifyMicKind, classifyMicDevices, preferredMicDevice, diffMicDevices, micRouteNotice } from "./microphone.ts";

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
    {channelCount: 2, deviceId: {ideal: "headset"}}, {deviceId: {ideal: "headset"}},
  ]);
});

test("attempt plan: ideal device first, quality dropped before the device, default last", () => {
  // explicit device + quality asks
  assert.deepEqual(micAttemptPlan({ sampleRate: 48000 }, "bt-1"), [
    { audio: { sampleRate: 48000, deviceId: { ideal: "bt-1" } }, via: "selected" },
    { audio: { deviceId: { ideal: "bt-1" } }, via: "selected-relaxed" },
    { audio: { sampleRate: 48000 }, via: "default" },
    { audio: true, via: "default-plain" },
  ]);
  // explicit device, no quality asks: no relaxed duplicate
  assert.deepEqual(micAttemptPlan({}, "bt-1").map((a) => a.via), ["selected", "default", "default-plain"]);
  // default route: quality, then plain audio
  assert.deepEqual(micAttemptPlan({ sampleRate: 48000 }, "default"), [
    { audio: { sampleRate: 48000 }, via: "selected" },
    { audio: true, via: "default-plain" },
  ]);
  assert.deepEqual(micAttemptPlan({}, "default"), [{ audio: {}, via: "selected" }]);
  // only device/constraint failures may fall back; permission and busy are final
  assert.equal(micErrorAllowsFallback(new DOMException("", "OverconstrainedError")), true);
  assert.equal(micErrorAllowsFallback(new DOMException("", "NotFoundError")), true);
  assert.equal(micErrorAllowsFallback(new DOMException("", "NotAllowedError")), false);
  assert.equal(micErrorAllowsFallback(new DOMException("", "NotReadableError")), false);
  assert.equal(micErrorAllowsFallback(new DOMException("", "SecurityError")), false);
});

test("a gone selected device falls back to the default input instead of failing", async () => {
  const mock = capture("phone", [new DOMException("", "NotFoundError"), new DOMException("", "NotFoundError")]);
  const opened = await openMicrophoneDetailed({ echoCancellation: true }, "wired", mock.devices);
  assert.equal(opened.via, "default");
  assert.equal(opened.fellBack, true);
  assert.equal(opened.deviceId, "phone");
  assert.deepEqual(mock.calls.map((c) => c.audio), [
    { echoCancellation: true, deviceId: { ideal: "wired" } },
    { deviceId: { ideal: "wired" } },
    { echoCancellation: true },
  ]);
});

test("denied permission is final — no fallback attempts", async () => {
  const error = new DOMException("", "NotAllowedError");
  const mock = capture("phone", [error]);
  await assert.rejects(openMicrophone({ echoCancellation: true }, "wired", mock.devices), (e) => e === error);
  assert.equal(mock.calls.length, 1);
});

test("a track reporting a different device id is accepted as a fallback, not killed (the iPhone case)", async () => {
  // iOS Safari routinely reports the opened mic under a different hashed
  // id than the one requested; pre-1.61.0 stopped this live track and
  // errored, so the built-in mic looked 'not picked up'.
  const mock = capture("phone");
  const opened = await openMicrophoneDetailed({}, "wired", mock.devices);
  assert.equal(opened.fellBack, true);
  assert.equal(opened.deviceId, "phone");
  assert.equal(mock.stopped(), false);
  assert.equal(mock.calls.length, 1);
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

test("mic inputs classify as bluetooth / usb / headset / builtin / default", () => {
  assert.equal(classifyMicKind("AirPods Pro", "abc"), "bluetooth");
  assert.equal(classifyMicKind("Galaxy Buds2", "abc"), "bluetooth");
  assert.equal(classifyMicKind("USB Audio Device", "abc"), "usb");
  assert.equal(classifyMicKind("Wired Headset", "abc"), "headset");
  assert.equal(classifyMicKind("Headphones (Hands-Free AG Audio)", "abc"), "headset");
  assert.equal(classifyMicKind("iPhone Microphone", "abc"), "builtin");
  assert.equal(classifyMicKind("Built-in Microphone", "abc"), "builtin");
  assert.equal(classifyMicKind("Default - AirPods Pro", "abc"), "default");
  assert.equal(classifyMicKind("Some Mic", "default"), "default");
  assert.equal(classifyMicKind("", "abc"), "unknown");
  assert.equal(classifyMicKind(null, null), "unknown");
});

test("classifyMicDevices keeps only audio inputs and names unnamed ones by kind", () => {
  const list = classifyMicDevices([
    { kind: "audioinput", deviceId: "default", label: "" },
    { kind: "audioinput", deviceId: "bt1", label: "AirPods Pro" },
    { kind: "audioinput", deviceId: "x1", label: "" },
    { kind: "audiooutput", deviceId: "spk", label: "Speaker" },
    { kind: "videoinput", deviceId: "cam", label: "Camera" },
    { kind: "audioinput", deviceId: "", label: "No id" },
  ]);
  assert.deepEqual(list.map((d) => d.deviceId), ["default", "bt1", "x1"]);
  assert.equal(list[0].displayName, "System default microphone");
  assert.equal(list[1].kind, "bluetooth");
  assert.equal(list[2].displayName, "Microphone 1");
  // preferred: the system-default alias wins so Bluetooth routing just works
  assert.equal(preferredMicDevice(list)?.deviceId, "default");
  assert.equal(preferredMicDevice([]), null);
});

test("device diffs drive bluetooth connect/disconnect notices", () => {
  const base = classifyMicDevices([
    { kind: "audioinput", deviceId: "default", label: "" },
    { kind: "audioinput", deviceId: "builtin1", label: "iPhone Microphone" },
  ]);
  const withBt = classifyMicDevices([
    { kind: "audioinput", deviceId: "default", label: "" },
    { kind: "audioinput", deviceId: "builtin1", label: "iPhone Microphone" },
    { kind: "audioinput", deviceId: "bt1", label: "AirPods Pro" },
  ]);
  const connect = micRouteNotice(diffMicDevices(base, withBt), preferredMicDevice(withBt));
  assert.ok(connect?.includes("Bluetooth microphone connected"));
  assert.ok(connect?.includes("AirPods Pro"));
  const disconnect = micRouteNotice(diffMicDevices(withBt, base), preferredMicDevice(base));
  assert.ok(disconnect?.includes("Bluetooth microphone disconnected"));
  assert.equal(micRouteNotice(diffMicDevices(base, base), preferredMicDevice(base)), null);
  assert.deepEqual(diffMicDevices(base, withBt).added.map((d) => d.deviceId), ["bt1"]);
  assert.deepEqual(diffMicDevices(withBt, base).removed.map((d) => d.deviceId), ["bt1"]);
});

test("default follows the system while an explicit wired mic requests its ID (as an ideal)", async () => {
  const mock = capture("wired");
  await openMicrophone({}, "default", mock.devices);
  const opened = await openMicrophoneDetailed({}, "wired", mock.devices);
  assert.deepEqual(mock.calls, [{audio: {}}, {audio: {deviceId: {ideal: "wired"}}}]);
  assert.equal(opened.fellBack, false);
  assert.equal(opened.via, "selected");
});
