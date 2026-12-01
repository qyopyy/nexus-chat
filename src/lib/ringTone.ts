/** A short alarm tone the phone can play without a sound file. */

export function beepWav(seconds = 0.45, freq = 880, rate = 8000): Uint8Array {
  const n = Math.max(1, Math.floor(rate * seconds));
  const bytes = new Uint8Array(44 + n * 2);
  const view = new DataView(bytes.buffer);
  const write = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) bytes[offset + i] = text.charCodeAt(i);
  };
  write(0, "RIFF");
  view.setUint32(4, 36 + n * 2, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const env = Math.min(1, i / 200, (n - i) / 200);
    const sample = Math.sin((2 * Math.PI * freq * i) / rate) * env * 0.85;
    view.setInt16(44 + i * 2, Math.round(sample * 32767), true);
  }
  return bytes;
}

export function wavDataUri(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  const btoaFn = typeof btoa === "function" ? btoa : (value: string) => Buffer.from(value, "binary").toString("base64");
  return `data:audio/wav;base64,${btoaFn(bin)}`;
}
