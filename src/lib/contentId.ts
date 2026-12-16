// Content ID decisions shared by the upload gates.
// A screen recording is a video with a system-audio track. The old check treated any ACRCloud
// hit that carried a YouTube id as a hard block, including low or missing scores from silence,
// notification blips, and UI noise. Screenshots are images and are never audio.

export const CID_SCORE_MIN = 70;
/** Audible Magic's score is match duration in seconds × 10. 40 ≈ 4s, long enough to be a soundtrack. */
export const CID_AM_SCORE_MIN = 40;
/** Screen captures need a clearer hit: background tabs and system sounds sit in the 70s. */
export const CID_CAPTURE_SCORE_MIN = 90;
export const CID_CAPTURE_AM_MIN = 70;

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|heic|heif|avif|bmp|tiff?)$/i;
const CAPTURE_NAME =
  /^(?:screen[_\s.-]*(?:recording|shot|capture)|screenshots?|screencapture|rpreplay|replaykit|live[_\s.-]*photo)(?![a-z0-9])/i;

const MARKERS = [
  "ReplayKit",
  "replayd",
  "com.apple.replaykit",
  "ScreenCaptureKit",
  "screencapturekit",
  "com.apple.screencapture",
  "com.apple.quicktime.live-photo",
  "live-photo-bundle",
];

/** Everyday uploads respect the Settings switch. Store delivery and the manual checker stay on. */
export function contentIdEnabledFor(context: string, pref: boolean | undefined) {
  if (context === "release" || context === "send" || context === "tool") return true;
  return pref !== false;
}

export function isImageAttachment(name: string, type = "") {
  return /^image\//i.test(type) || IMAGE_EXT.test(name);
}

export function isScreenCaptureName(name: string) {
  const base = name.split(/[/\\]/).pop() ?? name;
  return CAPTURE_NAME.test(base);
}

export function imageMagic(bytes: Uint8Array) {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return true;
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return true;
  if (bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return true;
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return true;
  }
  if (bytes.length >= 12 && String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]) === "ftyp") {
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
    if (/^(heic|heix|heif|mif1|msf1|avif|avis)$/i.test(brand)) return true;
  }
  return false;
}

export function bytesHaveScreenCaptureMarker(bytes: Uint8Array) {
  const s = latin1(bytes);
  return MARKERS.some((m) => s.includes(m));
}

function latin1(bytes: Uint8Array) {
  let s = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    s += String.fromCharCode(...bytes.subarray(i, Math.min(bytes.length, i + step)));
  }
  return s;
}

export async function fileIsRasterImage(file: Blob & { name?: string; type?: string }) {
  if (isImageAttachment(file.name || "", file.type || "")) return true;
  const head = new Uint8Array(await file.slice(0, 32).arrayBuffer());
  return imageMagic(head);
}

/** Filename or container metadata from ReplayKit, ScreenCaptureKit, or a Live Photo. */
export async function fileLooksLikeScreenCapture(file: Blob & { name?: string }) {
  if (isScreenCaptureName(file.name || "")) return true;
  const headLen = Math.min(file.size, 512 * 1024);
  const head = new Uint8Array(await file.slice(0, headLen).arrayBuffer());
  if (imageMagic(head)) return false;
  if (bytesHaveScreenCaptureMarker(head)) return true;
  if (file.size > headLen + 4096) {
    const tailLen = Math.min(256 * 1024, file.size);
    const tail = new Uint8Array(await file.slice(file.size - tailLen).arrayBuffer());
    if (bytesHaveScreenCaptureMarker(tail)) return true;
  }
  return false;
}

export type CidMatch = {
  score?: number | null;
  youtube_id?: string | null;
  rule?: string | null;
  shield?: boolean;
  own?: boolean;
};

export function amRuleBlocks(rule: string | null | undefined) {
  return !!rule && /block|deny|reject|prohibit/i.test(rule);
}

/**
 * Hard-block only a confident commercial hit.
 * A YouTube id with a low or missing score is not enough — that is what blocked screen recordings.
 */
export function cidHardBlock(matches: CidMatch[] | null | undefined, opts?: { capture?: boolean }) {
  const min = opts?.capture ? CID_CAPTURE_SCORE_MIN : CID_SCORE_MIN;
  const amMin = opts?.capture ? CID_CAPTURE_AM_MIN : CID_AM_SCORE_MIN;
  return (matches ?? []).some((m) => {
    if (m.shield || m.own) return false;
    const score = typeof m.score === "number" && Number.isFinite(m.score) ? m.score : 0;
    if (amRuleBlocks(m.rule)) return score >= amMin;
    return score >= min;
  });
}

/** PCM from the 16-bit mono WAV this app sends to Content ID. */
export function pcmFromCidWav(bytes: Uint8Array): Float32Array | null {
  if (bytes.length < 46) return null;
  if (String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== "RIFF") return null;
  const n = Math.floor((bytes.length - 44) / 2);
  if (n < 400) return null;
  const x = new Float32Array(n);
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 0; i < n; i++) x[i] = v.getInt16(44 + i * 2, true) / 32768;
  return x;
}

const SILENCE_RMS = 0.005; // about −46 dBFS: noise floor, not a recording
const ACTIVE_RMS = 0.025; // about −32 dBFS: speech or music in a 50 ms window
const WIN = 400; // 50 ms at 8 kHz

export function wavLoudness(bytes: Uint8Array): { rms: number; active: number } | null {
  const x = pcmFromCidWav(bytes);
  if (!x) return null;
  let sum = 0;
  for (let i = 0; i < x.length; i++) sum += x[i] * x[i];
  const rms = Math.sqrt(sum / x.length);
  let active = 0;
  let windows = 0;
  for (let i = 0; i + WIN <= x.length; i += WIN) {
    let s = 0;
    for (let j = 0; j < WIN; j++) s += x[i + j] * x[i + j];
    windows++;
    if (Math.sqrt(s / WIN) >= ACTIVE_RMS) active++;
  }
  return { rms, active: windows ? active / windows : 0 };
}

export function wavIsSilence(bytes: Uint8Array) {
  const s = wavLoudness(bytes);
  if (!s) return true;
  return s.rms < SILENCE_RMS;
}

/** Quiet, or only a short blip (a notification in an otherwise silent screen recording). */
export function wavIsNonMusical(bytes: Uint8Array) {
  const s = wavLoudness(bytes);
  if (!s) return true;
  if (s.rms < SILENCE_RMS) return true;
  return s.active < 0.22;
}
