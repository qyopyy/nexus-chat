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

// ------------------------------------------------------------------ input detection

export type MicKind = "default" | "bluetooth" | "usb" | "headset" | "builtin" | "unknown";

export interface MicDevice {
  deviceId: string;
  /** Browser label; empty until mic permission has been granted once. */
  label: string;
  kind: MicKind;
  /** Human name for UI: the label when known, else a kind-based fallback. */
  displayName: string;
}

const KIND_NAMES: Record<MicKind, string> = {
  default: "System default microphone",
  bluetooth: "Bluetooth microphone",
  usb: "USB microphone",
  headset: "Headset microphone",
  builtin: "Built-in microphone",
  unknown: "Microphone",
};

/**
 * Classify one audio input from its deviceId + label. Browsers only
 * expose labels after a mic permission grant; with no label the kind
 * is "unknown" (or "default" for the system-default alias) and the UI
 * falls back to a generic name — detection sharpens after first use.
 * Order matters: "default" wins, then connection type, then form.
 */
export function classifyMicKind(label: string | null | undefined, deviceId: string | null | undefined): MicKind {
  if (deviceId === "default") return "default";
  const l = (label ?? "").toLowerCase();
  if (/^default\b/.test(l)) return "default";
  if (/bluetooth|airpods|galaxy buds|pixel buds|wireless|bt[-\s]/.test(l)) return "bluetooth";
  if (/\busb\b|usb audio/.test(l)) return "usb";
  if (/iphone|built[-\s]?in|internal|device microphone|phone microphone|macbook|imac/.test(l)) return "builtin";
  if (/headset|headphones|earbuds|earphones|wired|hands[-\s]?free|\bhfp\b/.test(l)) return "headset";
  return "unknown";
}

/** Turn raw enumerateDevices() output into classified audio inputs. */
export function classifyMicDevices(devices: readonly { kind: string; deviceId: string; label: string }[]): MicDevice[] {
  const out: MicDevice[] = [];
  let unnamed = 0;
  for (const d of devices) {
    if (d.kind !== "audioinput" || !d.deviceId) continue;
    const kind = classifyMicKind(d.label, d.deviceId);
    const label = (d.label ?? "").trim();
    let displayName = label;
    if (!displayName) {
      if (kind === "unknown") unnamed += 1;
      displayName = kind === "unknown" ? `${KIND_NAMES.unknown} ${unnamed}` : KIND_NAMES[kind];
    } else if (kind === "default" && !/^default/i.test(displayName)) {
      displayName = `${displayName} (system default)`;
    }
    out.push({ deviceId: d.deviceId, label, kind, displayName });
  }
  return out;
}

/**
 * The input Nexus records from when the saved choice is "default":
 * the browser's system-default alias when listed, else the first
 * input. The OS routes the default to Bluetooth when a headset is
 * connected, so following it is what makes AirPods just work.
 */
export function preferredMicDevice(devices: readonly MicDevice[]): MicDevice | null {
  return devices.find((d) => d.kind === "default") ?? devices[0] ?? null;
}

export interface MicDeviceDiff {
  added: MicDevice[];
  removed: MicDevice[];
}

/** What changed between two enumerations (devicechange events). */
export function diffMicDevices(prev: readonly MicDevice[], next: readonly MicDevice[]): MicDeviceDiff {
  const prevIds = new Set(prev.map((d) => d.deviceId));
  const nextIds = new Set(next.map((d) => d.deviceId));
  return {
    added: next.filter((d) => !prevIds.has(d.deviceId)),
    removed: prev.filter((d) => !nextIds.has(d.deviceId)),
  };
}

/**
 * One-line notice for a devicechange, or null when nothing worth
 * saying happened. Bluetooth connects/disconnects are the headline:
 * with the default input the OS silently re-routes, so the user
 * should know which mic is live now.
 */
export function micRouteNotice(diff: MicDeviceDiff, activeAfter: MicDevice | null): string | null {
  const btAdded = diff.added.find((d) => d.kind === "bluetooth");
  if (btAdded) return `Bluetooth microphone connected: ${btAdded.displayName}. New recordings will use it when the input is set to Default.`;
  const btRemoved = diff.removed.find((d) => d.kind === "bluetooth");
  if (btRemoved) {
    return activeAfter
      ? `Bluetooth microphone disconnected. Recordings now use: ${activeAfter.displayName}.`
      : "Bluetooth microphone disconnected.";
  }
  if (diff.added.length) return `Microphone connected: ${diff.added[0].displayName}.`;
  if (diff.removed.length) {
    return activeAfter
      ? `Microphone disconnected. Recordings now use: ${activeAfter.displayName}.`
      : "Microphone disconnected.";
  }
  return null;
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

export type MicAttemptVia = "selected" | "selected-relaxed" | "default" | "default-plain";

export type MicAttempt = { audio: MediaTrackConstraints | true; via: MicAttemptVia };

/**
 * The getUserMedia attempts for one mic open, in order (1.61.0).
 *
 * The pre-1.61.0 version requested the saved device with an EXACT
 * deviceId and treated any deviceId failure — or a returned track
 * whose reported deviceId differed — as fatal. On iPhone that is
 * exactly how the built-in mic got rejected: Safari rotates hashed
 * deviceIds, reports the default route under a different id, and
 * refuses exact ids for devices that are merely asleep (AirPods in
 * their case), so a perfectly good microphone was opened and then
 * thrown away, or never opened at all.
 *
 * Now: the saved device is requested with an IDEAL deviceId (a strong
 * preference, not a hard demand), quality asks are dropped before the
 * device is, and if the selected device genuinely can't be opened the
 * plan falls back to the default input and finally to plain
 * `{ audio: true }`. Callers learn about a fallback from
 * openMicrophoneDetailed and surface it — the fallback is never silent.
 */
export function micAttemptPlan(quality: MediaTrackConstraints, id: string | null | undefined): MicAttempt[] {
  const explicit = Boolean(id && id !== "default");
  const hasQuality = Object.keys(quality).length > 0;
  const plan: MicAttempt[] = [];
  plan.push({ audio: explicit ? { ...quality, deviceId: { ideal: id as string } } : { ...quality }, via: "selected" });
  if (hasQuality) {
    plan.push(explicit ? { audio: { deviceId: { ideal: id as string } }, via: "selected-relaxed" } : { audio: true, via: "default-plain" });
  }
  if (explicit) {
    plan.push({ audio: { ...quality }, via: "default" });
    plan.push({ audio: true, via: "default-plain" });
  }
  return plan;
}

/** Errors after which trying the next attempt in the plan can help. Permission, busy and security failures are final. */
export function micErrorAllowsFallback(error: unknown): boolean {
  const name = (error as { name?: string } | null)?.name ?? "";
  return name === "OverconstrainedError" || name === "ConstraintNotSatisfiedError" || name === "NotFoundError" || name === "DevicesNotFoundError";
}

export type OpenedMicrophone = {
  stream: MediaStream;
  /** the device the track actually came from, when the browser reports it */
  deviceId: string | null;
  /** a specific device was requested but the track came from a different one (or a default attempt won) */
  fellBack: boolean;
  via: MicAttemptVia;
};

export async function openMicrophoneDetailed(quality: MediaTrackConstraints, id = savedMicId(), devices = navigator.mediaDevices): Promise<OpenedMicrophone> {
  if (!devices || typeof devices.getUserMedia !== "function") {
    throw new DOMException("getUserMedia is not available in this browser.", "NotSupportedError");
  }
  const explicit = Boolean(id && id !== "default");
  const plan = micAttemptPlan(quality, id);
  let lastError: unknown = null;
  for (const attempt of plan) {
    let stream: MediaStream;
    try {
      stream = await devices.getUserMedia({ audio: attempt.audio });
    } catch (error) {
      lastError = error;
      if (!micErrorAllowsFallback(error)) throw error;
      continue;
    }
    const track = stream.getAudioTracks()[0];
    if (!track) {
      // a stream with no audio track is a failed open, not a microphone
      stream.getTracks().forEach((t) => t.stop());
      lastError = new DOMException("The microphone returned no audio track.", "NotFoundError");
      continue;
    }
    const actual = track.getSettings?.().deviceId || null;
    // A track reporting a DIFFERENT concrete device than the selected one
    // means the browser routed us elsewhere (the selected device is gone
    // or asleep): accept the working mic and report the fallback instead
    // of killing a live track, which is what pre-1.61.0 did on iPhone.
    const fellBack = attempt.via === "default" || attempt.via === "default-plain" ? explicit : explicit && !!actual && actual !== id;
    return { stream, deviceId: actual, fellBack, via: attempt.via };
  }
  throw lastError ?? new DOMException("The selected microphone is unavailable.", "NotFoundError");
}

export async function openMicrophone(quality: MediaTrackConstraints, id = savedMicId(), devices = navigator.mediaDevices) {
  return (await openMicrophoneDetailed(quality, id, devices)).stream;
}
