import { test } from "node:test";
import assert from "node:assert/strict";
import { openMicrophone } from "./microphone.ts";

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

test("default follows the system while an explicit wired mic requests its ID", async () => {
  const mock = capture("wired");
  await openMicrophone({}, "default", mock.devices);
  await openMicrophone({}, "wired", mock.devices);
  assert.deepEqual(mock.calls, [{audio: {}}, {audio: {deviceId: {exact: "wired"}}}]);
});
