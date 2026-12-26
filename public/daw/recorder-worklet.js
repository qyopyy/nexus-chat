// 999 Studio — microphone capture worklet (2.0).
//
// Runs on the audio thread and hands raw PCM to the engine in ~46 ms
// blocks, each stamped with the audio-clock frame of its first sample.
// That stamp is what lets the engine line a take up with the song to the
// sample instead of guessing from wall-clock timers. Input channels are
// averaged to mono (phone and laptop mics are mono; interfaces fold down).

const BLOCK = 2048;

class DawRecorderProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.active = true;
    this.buf = new Float32Array(BLOCK);
    this.fill = 0;
    this.firstFrame = 0;
    this.port.onmessage = (e) => {
      if (e.data === "stop") {
        this.flush();
        this.active = false;
      }
    };
  }

  flush() {
    if (this.fill === 0) return;
    const out = this.buf.slice(0, this.fill);
    this.port.postMessage({ frame: this.firstFrame, data: out }, [out.buffer]);
    this.fill = 0;
  }

  process(inputs) {
    if (!this.active) return false;
    const input = inputs[0];
    if (!input || input.length === 0 || !input[0]) return true;
    const n = input[0].length;
    const chans = input.length;
    for (let i = 0; i < n; i++) {
      if (this.fill === 0) this.firstFrame = currentFrame + i;
      let v = 0;
      for (let c = 0; c < chans; c++) v += input[c][i];
      this.buf[this.fill++] = v / chans;
      if (this.fill === BLOCK) this.flush();
    }
    return true;
  }
}

registerProcessor("daw-recorder", DawRecorderProcessor);
