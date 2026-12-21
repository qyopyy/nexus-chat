import { test } from "node:test";
import assert from "node:assert/strict";
import { openMicrophone, micBlocker, micErrorInfo, micFailure, classifyMicKind, classifyMicDevices, preferredMicDevice, diffMicDevices, micRouteNotice } from "./microphone.ts";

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

test("default follows the system while an explicit wired mic requests its ID", async () => {
  const mock = capture("wired");
  await openMicrophone({}, "default", mock.devices);
  await openMicrophone({}, "wired", mock.devices);
  assert.deepEqual(mock.calls, [{audio: {}}, {audio: {deviceId: {exact: "wired"}}}]);
});
