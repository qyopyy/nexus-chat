/**
 * Background call audio (1.64.0) — keeping a voice call audible while the
 * app is not in front.
 *
 * Why a call dies in the background even though nothing tears it down:
 * the call graph is module-level (peers, realtime channel, WebAudio), so
 * switching views/tabs never disconnects it — but *playback* still depends
 * on the browser keeping our AudioContext running and our hidden remote
 * <audio> sink elements playing. Browsers suspend both when a page is
 * backgrounded, and iOS additionally interrupts the context for Siri,
 * another call, or a route change. Three aids, all honest about limits:
 *
 *  1. A call-scoped silent keep-alive loop: a tiny looping <audio>
 *     element playing digital silence (unmuted — a muted element does not
 *     hold an audio session). It keeps the page's audio session in the
 *     "media playing" class on Android Chrome / desktop browsers and in
 *     the installed app, so the OS is far less eager to freeze us.
 *  2. The Media Session API: the call registers as media with metadata
 *     and (where the browser offers them) call action handlers, so OS
 *     media controls / headset buttons treat it as a call, not a page.
 *  3. Recovery, in call.ts: the AudioContext's statechange and the call
 *     tick re-resume the context and re-play the sink elements whenever
 *     the platform drops them, instead of waiting for a tap.
 *
 * Platform limit, stated plainly (also in the Guide): a *web page* in
 * iOS Safari that is fully closed / swiped away cannot keep playing —
 * WebKit gives web content no background-audio entitlement. The aids
 * above cover backgrounded-but-alive pages on most browsers, and the
 * installed Nexus app (which carries the iOS `audio` background mode)
 * keeps calls audible best.
 */

/** Whether the silent keep-alive loop should be running. Pure. */
export function keepAliveWanted(opts: { inCall: boolean; settingOn: boolean }): boolean {
  return opts.inCall && opts.settingOn;
}

/**
 * Media Session lines for a call. Pure.
 * `partner` is the first other participant's display name when known.
 */
export function callMediaSessionText(opts: { partner?: string | null; others?: number }): { title: string; artist: string } {
  const partner = (opts.partner ?? "").trim();
  const others = Math.max(0, opts.others ?? 0);
  if (partner && others > 0) return { title: `Call with ${partner} + ${others} more`, artist: "Nexus Chat voice call" };
  if (partner) return { title: `Call with ${partner}`, artist: "Nexus Chat voice call" };
  return { title: "Nexus Chat voice call", artist: "Nexus Chat" };
}

/* ── silent keep-alive loop ────────────────────────────────────────── */

let keepAliveEl: HTMLAudioElement | null = null;
let silentUrl: string | null = null;

/** A 1-second silent WAV, built in memory (44-byte header + zero samples). */
function silentWavUrl(): string {
  if (silentUrl) return silentUrl;
  const sampleRate = 8000;
  const samples = sampleRate; // 1 s of silence
  const bytes = new Uint8Array(44 + samples * 2);
  const view = new DataView(bytes.buffer);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + samples * 2, true);
  writeStr(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, samples * 2, true);
  silentUrl = URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
  return silentUrl;
}

export function startCallKeepAlive(): void {
  if (typeof document === "undefined") return;
  if (!keepAliveEl) {
    keepAliveEl = new Audio();
    keepAliveEl.loop = true;
    keepAliveEl.src = silentWavUrl();
    keepAliveEl.setAttribute("playsinline", "");
    // NOT muted: a muted element does not hold an audio session open.
    // The file itself is digital silence, so nothing is audible.
    keepAliveEl.volume = 1;
  }
  if (keepAliveEl.paused) void keepAliveEl.play().catch(() => {});
}

/** Re-play the keep-alive if the browser paused it while hidden. */
export function nudgeCallKeepAlive(): void {
  if (keepAliveEl && keepAliveEl.paused) void keepAliveEl.play().catch(() => {});
}

export function stopCallKeepAlive(): void {
  if (!keepAliveEl) return;
  try {
    keepAliveEl.pause();
    keepAliveEl.removeAttribute("src");
    keepAliveEl.load();
  } catch {
    /* element already gone */
  }
  keepAliveEl = null;
}

/* ── Media Session ─────────────────────────────────────────────────── */

export type CallMediaSessionHandlers = {
  onToggleMicrophone?: () => void;
  onToggleCamera?: () => void;
  onHangup?: () => void;
};

// The call actions are newer than this project's TS DOM lib, so they are
// handled as plain strings and cast at the setActionHandler call site.
const CALL_ACTIONS: readonly string[] = ["togglemicrophone", "togglecamera", "togglescreenshare", "hangup"];

/**
 * Register (or refresh) the call with the OS media session. `null`
 * clears it. Action handlers are best-effort: browsers that don't know
 * the call actions (most, outside Chromium's WebRTC media session)
 * simply skip them.
 */
export function syncCallMediaSession(
  info: { title: string; artist: string } | null,
  handlers?: CallMediaSessionHandlers,
): void {
  if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
  const ms = navigator.mediaSession;
  try {
    if (!info) {
      ms.metadata = null;
      ms.playbackState = "none";
      for (const a of CALL_ACTIONS) {
        try {
          ms.setActionHandler(a as MediaSessionAction, null);
        } catch {
          /* unknown action in this browser */
        }
      }
      return;
    }
    ms.metadata = new MediaMetadata({ title: info.title, artist: info.artist, album: "Nexus Chat" });
    ms.playbackState = "playing";
    const map: Record<string, (() => void) | undefined> = {
      togglemicrophone: handlers?.onToggleMicrophone,
      togglecamera: handlers?.onToggleCamera,
      hangup: handlers?.onHangup,
    };
    for (const [action, fn] of Object.entries(map)) {
      if (!fn) continue;
      try {
        ms.setActionHandler(action as MediaSessionAction, () => fn());
      } catch {
        /* unknown action in this browser */
      }
    }
  } catch {
    /* Media Session is an enhancement — never let it break a call */
  }
}
