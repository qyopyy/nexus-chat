/** A headset selection is an input choice; callers may relax recording quality, but keep the source. */
export function savedMicId(): string {
  try {
    const id = JSON.parse(localStorage.getItem("nexus.voice") || "{}").inputDeviceId;
    return typeof id === "string" && id ? id : "default";
  } catch { return "default"; }
}

export type MicErrorCode =
  | "denied"
  | "insecure"
  | "not-found"
  | "busy"
  | "constraints"
  | "aborted"
  | "unsupported"
  | "unknown";

/**
 * Map a getUserMedia / MediaRecorder failure to a specific, actionable
 * message. The old single "check the connection" text hid the real cause:
 * on iPhone the common ones are permission off, the mic already held by
 * another stream/app (NotReadableError), or a browser/webview with no
 * recording support at all.
 */
export function micErrorInfo(error: unknown): { code: MicErrorCode; message: string } {
  const name = (error as { name?: string } | null)?.name ?? "";
  switch (name) {
    case "NotAllowedError":
      return { code: "denied", message: "Microphone permission is off for Nexus. Allow it in your browser or device settings, then try again." };
    case "SecurityError":
      return { code: "insecure", message: "The microphone is blocked on this page. Nexus needs a secure (HTTPS) connection and mic permission — open nexusproject.cc directly and try again." };
    case "NotFoundError":
    case "DevicesNotFoundError":
      return { code: "not-found", message: "No microphone was found. Reconnect your headset or choose another input in Settings → Voice." };
    case "NotReadableError":
    case "TrackStartError":
      return { code: "busy", message: "The microphone is busy — another app, a call, or another Nexus feature is using it. Close that first, then try again." };
    case "OverconstrainedError":
    case "ConstraintNotSatisfiedError":
      return { code: "constraints", message: "This microphone can't use the requested audio settings. Switch to the default input in Settings → Voice and try again." };
    case "AbortError":
      return { code: "aborted", message: "Opening the microphone was interrupted. Tap the mic button and try again." };
    case "NotSupportedError":
    case "TypeError":
      return { code: "unsupported", message: "Voice recording isn't supported in this browser or in-app webview. Try Nexus in Safari or Chrome, or the Nexus app." };
    default:
      return { code: "unknown", message: "Couldn't open the microphone. Check that no other app is using it, then try again." };
  }
}

export function micFailure(error: unknown) {
  return micErrorInfo(error).message;
}

/** Pure environment check: why the mic can't even be asked for, or null when it can. */
export function micBlocker(hasGetUserMedia: boolean, isSecureContext: boolean): { code: MicErrorCode; message: string } | null {
  if (!hasGetUserMedia) {
    return { code: "unsupported", message: "Voice recording isn't supported in this browser or in-app webview. Try Nexus in Safari or Chrome, or the Nexus app." };
  }
  if (!isSecureContext) {
    return { code: "insecure", message: "The microphone needs a secure (HTTPS) connection. Open nexusproject.cc directly and try again." };
  }
  return null;
}

/** micBlocker() read from the live browser environment. */
export function currentMicBlocker(): { code: MicErrorCode; message: string } | null {
  if (typeof navigator === "undefined") return micBlocker(false, false);
  const has = typeof navigator.mediaDevices?.getUserMedia === "function";
  const secure = typeof window === "undefined" ? false : window.isSecureContext !== false;
  return micBlocker(has, secure);
}

export async function openMicrophone(quality: MediaTrackConstraints, id = savedMicId(), devices = navigator.mediaDevices) {
  if (!devices || typeof devices.getUserMedia !== "function") {
    throw new DOMException("getUserMedia is not available in this browser.", "NotSupportedError");
  }
  const explicit = Boolean(id && id !== "default");
  const source: MediaTrackConstraints = explicit ? { deviceId: { exact: id } } : {};
  const request = (audio: MediaTrackConstraints | true) => devices.getUserMedia({ audio });
  let stream: MediaStream;
  try {
    stream = await request(explicit ? { ...quality, ...source } : { ...quality });
  } catch (error) {
    const e = error as DOMException & { constraint?: string };
    // Only constraint failures are worth a retry, and only by dropping the
    // fancy quality asks — never the caller's chosen source. With an explicit
    // device, a deviceId failure (or a permission/device error) is final:
    // silently falling back to the built-in mic would record from the wrong
    // input. With the default input, plain { audio: true } is the last try.
    if (e?.name !== "OverconstrainedError" || e.constraint === "deviceId" || !Object.keys(quality).length) throw error;
    try {
      stream = await request(explicit ? source : true);
    } catch {
      throw error;
    }
  }
  const track = stream.getAudioTracks()[0];
  const actual = track?.getSettings?.().deviceId;
  // Some webviews ignore exact deviceId. The "communications" alias may resolve to a physical ID.
  if (!track || (source.deviceId && id !== "communications" && actual && actual !== id)) {
    stream.getTracks().forEach(t => t.stop());
    throw new DOMException("The selected microphone is unavailable.", "NotFoundError");
  }
  return stream;
}
