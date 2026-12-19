import test from "node:test";
import assert from "node:assert/strict";
import {
  makeLock,
  checkLock,
  hasFaceId,
  verifyFaceId,
} from "./chatDeviceLock.ts";

test("password verification is specific to the account and salt", async () => {
  const password = "test password";
  const record = await makeLock(password, "alice");
  assert.notEqual(record.salt, (await makeLock(password, "alice")).salt);
  assert.equal(await checkLock(password, record, "alice"), true);
  assert.equal(await checkLock(password, record, "bob"), false);
  assert.equal(await checkLock("wrong", record, "alice"), false);
  await assert.rejects(makeLock("short", "alice"));
});

test("Face ID requires an available iOS face sensor and successful native authentication", async () => {
  let cancelled = true;
  let biometryType = 1;
  const bridge = {
    checkBiometry: async () => ({ isAvailable: true, biometryType }),
    internalAuthenticate: async (options: {
      allowDeviceCredential: boolean;
    }) => {
      assert.equal(options.allowDeviceCredential, false);
      if (cancelled) throw new Error("cancelled");
    },
  };
  const platform = {
    getPlatform: () => "ios",
    Plugins: { BiometricAuthNative: bridge },
  };
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { Capacitor: platform },
  });
  try {
    assert.equal(await hasFaceId(), false);
    await assert.rejects(verifyFaceId());
    biometryType = 2;
    await assert.rejects(verifyFaceId(), /cancelled/);
    cancelled = false;
    await verifyFaceId();
    platform.getPlatform = () => "web";
    assert.equal(await hasFaceId(), false);
  } finally {
    Reflect.deleteProperty(globalThis, "window");
  }
});
