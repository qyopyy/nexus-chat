"use client";

/**
 * Raw microphone audio for the server recognizer (1.102.0).
 *
 * Opens the microphone and hands over mono blocks of samples as they are
 * captured, until closed. The audio thread does the capturing through the
 * same small worklet 999 Studio records with; older web views fall back to
 * a script processor. Nothing is played back and nothing is kept: what
 * happens to the blocks is up to the caller (lib/speechSession.ts cuts them
 * into phrases and sends each phrase to the Nexus server).
 */
export async function openMicCapture(onBlock: (samples: Float32Array, rate: number) => void): Promise<{ close(): void }> {
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx || typeof navigator.mediaDevices?.getUserMedia !== "function") throw new DOMException("No microphone API here", "NotSupportedError");
  // Created before the first await: a phone only starts audio from inside the tap that asked for it.
  const ctx = new Ctx();
  let stream: MediaStream | null = null;
  const undo: (() => void)[] = [];
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    await ctx.resume?.().catch(() => undefined);
    const input = ctx.createMediaStreamSource(stream);
    // The graph has to end somewhere for the audio thread to run it; this end is silent.
    const sink = ctx.createGain();
    sink.gain.value = 0;
    sink.connect(ctx.destination);
    let viaWorklet = false;
    if (ctx.audioWorklet && typeof AudioWorkletNode !== "undefined") {
      const loaded = await ctx.audioWorklet.addModule("/daw/recorder-worklet.js").then(
        () => true,
        () => false,
      );
      if (loaded) {
        try {
          const node = new AudioWorkletNode(ctx, "daw-recorder", { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: "explicit" });
          node.port.onmessage = (e: MessageEvent<{ data: Float32Array }>) => onBlock(e.data.data, ctx.sampleRate);
          input.connect(node);
          node.connect(sink);
          undo.push(() => {
            node.port.postMessage("stop");
            node.port.onmessage = null;
            node.disconnect();
          });
          viaWorklet = true;
        } catch {
          viaWorklet = false;
        }
      }
    }
    if (!viaWorklet) {
      const proc = ctx.createScriptProcessor(4096, 1, 1);
      proc.onaudioprocess = (e) => onBlock(new Float32Array(e.inputBuffer.getChannelData(0)), ctx.sampleRate);
      input.connect(proc);
      proc.connect(sink);
      undo.push(() => {
        proc.onaudioprocess = null;
        proc.disconnect();
      });
    }
    undo.push(() => input.disconnect());
  } catch (err) {
    stream?.getTracks().forEach((t) => t.stop());
    void ctx.close().catch(() => undefined);
    throw err;
  }
  const tracks = stream;
  let closed = false;
  return {
    close() {
      if (closed) return;
      closed = true;
      for (const step of undo) {
        try {
          step();
        } catch {
          /* already gone */
        }
      }
      tracks.getTracks().forEach((t) => t.stop());
      void ctx.close().catch(() => undefined);
    },
  };
}
