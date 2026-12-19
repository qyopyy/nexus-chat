export type DeviceLock = { salt: string; verifier: string; biometric: boolean };
export const lockKey = (user: string) => "nexus.chat.lock.v1." + user;
const hex = (b: Uint8Array) =>
  Array.from(b, (n) => n.toString(16).padStart(2, "0")).join("");

export function readLock(user: string): DeviceLock | null {
  const raw = localStorage.getItem(lockKey(user));
  if (raw === null) return null;
  const r = JSON.parse(raw);
  if (
    !r ||
    !/^[0-9a-f]{32}$/.test(r.salt) ||
    !/^[0-9a-f]{64}$/.test(r.verifier) ||
    typeof r.biometric !== "boolean"
  ) {
    throw new Error("Cannot read the app lock on this device.");
  }
  return r;
}

async function verifier(password: string, salt: string, user: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      iterations: 600000,
      salt: new TextEncoder().encode("nexus.chat.lock:" + user + ":" + salt),
    },
    key,
    256,
  );
  return hex(new Uint8Array(bits));
}

export async function makeLock(
  password: string,
  user: string,
): Promise<DeviceLock> {
  if (password.length < 8)
    throw new Error("Use at least eight characters for your app password.");
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  return {
    salt,
    verifier: await verifier(password, salt, user),
    biometric: false,
  };
}

export async function checkLock(
  password: string,
  record: DeviceLock,
  user: string,
) {
  return (await verifier(password, record.salt, user)) === record.verifier;
}

type BiometricBridge = {
  checkBiometry(): Promise<{ isAvailable: boolean; biometryType: number }>;
  internalAuthenticate(options: {
    reason: string;
    allowDeviceCredential: boolean;
  }): Promise<void>;
};
function nativeBiometry() {
  const cap = (
    window as unknown as {
      Capacitor?: {
        getPlatform?: () => string;
        Plugins?: { BiometricAuthNative?: BiometricBridge };
      };
    }
  ).Capacitor;
  return cap?.getPlatform?.() === "ios"
    ? cap.Plugins?.BiometricAuthNative
    : undefined;
}
export async function hasFaceId() {
  try {
    const status = await nativeBiometry()?.checkBiometry();
    return !!status?.isAvailable && status.biometryType === 2;
  } catch {
    return false;
  }
}
export async function verifyFaceId() {
  const bridge = nativeBiometry();
  if (!bridge || !(await hasFaceId()))
    throw new Error("Face ID is unavailable. Use your app password.");
  await bridge.internalAuthenticate({
    reason: "Unlock Nexus Chat",
    allowDeviceCredential: false,
  });
}
