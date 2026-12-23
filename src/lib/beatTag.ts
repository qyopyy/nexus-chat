/**
 * Beat Tag Placer (slate 2026-12-23) — plan and render an audio watermark /
 * producer tag over a track: the tag repeats on an interval (with intro and
 * outro offsets and a dip under the tag), the placement maths is pure and
 * tested, and the render mixes both files in an OfflineAudioContext and
 * downloads a WAV via the shared encoder. Nothing leaves the device.
 */
/** Minimal 16-bit WAV encoder, inlined so this module stays dependency-free
 *  (dsp.ts pulls in the wider audio graph and isn't import-safe in tests). */
function encodeWav16(buf: AudioBuffer): Blob {
  const chs = Math.min(2, buf.numberOfChannels);
  const n = buf.length;
  const data = new DataView(new ArrayBuffer(44 + n * chs * 2));
  const str = (o: number, s: string) => [...s].forEach((c, i) => data.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  data.setUint32(4, 36 + n * chs * 2, true);
  str(8, "WAVE");
  str(12, "fmt ");
  data.setUint32(16, 16, true);
  data.setUint16(20, 1, true);
  data.setUint16(22, chs, true);
  data.setUint32(24, buf.sampleRate, true);
  data.setUint32(28, buf.sampleRate * chs * 2, true);
  data.setUint16(32, chs * 2, true);
  data.setUint16(34, 16, true);
  str(36, "data");
  data.setUint32(40, n * chs * 2, true);
  const ch = Array.from({ length: chs }, (_, k) => buf.getChannelData(k));
  let o = 44;
  for (let i = 0; i < n; i++)
    for (let k = 0; k < chs; k++) {
      const v = Math.max(-1, Math.min(1, ch[k][i]));
      data.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true);
      o += 2;
    }
  return new Blob([data.buffer], { type: "audio/wav" });
}

export type TagPlan = {
  /** seconds from track start to the first tag */
  firstAt: number;
  /** seconds between tag starts */
  every: number;
  /** skip a tag this close to the end (seconds) */
  outroGuard: number;
  /** 0–1 tag volume */
  tagGain: number;
  /** 0–1 how far the track dips while the tag plays */
  dip: number;
};

export const DEFAULT_TAG_PLAN: TagPlan = { firstAt: 2, every: 30, outroGuard: 4, tagGain: 0.9, dip: 0.35 };

/** Tag start times for a track of `duration` seconds (tag length matters: a
 *  tag never starts so late that it would run past the outro guard). */
export function tagPlacements(duration: number, tagLength: number, plan: TagPlan): number[] {
  if (!(duration > 0) || !(tagLength > 0)) return [];
  const every = Math.max(5, plan.every || 30);
  const first = Math.max(0, plan.firstAt || 0);
  const lastStart = duration - tagLength - Math.max(0, plan.outroGuard || 0);
  const out: number[] = [];
  for (let t = first; t <= lastStart && out.length < 200; t += every) out.push(Math.round(t * 100) / 100);
  return out;
}

export function tagCueSheet(title: string, duration: number, tagLength: number, plan: TagPlan): string {
  const at = tagPlacements(duration, tagLength, plan);
  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  return [
    `BEAT TAG CUES — ${title || "Untitled"}`,
    `Track ${fmt(duration)} · tag ${tagLength.toFixed(1)}s · every ${plan.every}s · first at ${fmt(plan.firstAt)} · ${at.length} placements`,
    ...at.map((t, i) => `  ${String(i + 1).padStart(2, "0")}. ${fmt(t)}`),
  ].join("\n");
}

async function decode(ctx: BaseAudioContext, file: File): Promise<AudioBuffer> {
  const buf = await file.arrayBuffer();
  return ctx.decodeAudioData(buf);
}

/**
 * Render track + tag into one WAV blob. The track dips by `plan.dip` while
 * each tag plays (simple gain automation), the tag sits at `plan.tagGain`.
 */
export async function renderTaggedWav(track: File, tag: File, plan: TagPlan): Promise<{ blob: Blob; placements: number[] }> {
  const probe = new OfflineAudioContext(1, 1, 44100);
  const [trackBuf, tagBuf] = await Promise.all([decode(probe, track), decode(probe, tag)]);
  const rate = 44100;
  const frames = Math.max(1, Math.ceil(trackBuf.duration * rate));
  const ctx = new OfflineAudioContext(2, frames, rate);

  const trackSrc = ctx.createBufferSource();
  trackSrc.buffer = trackBuf;
  const trackGain = ctx.createGain();
  trackGain.gain.value = 1;
  trackSrc.connect(trackGain).connect(ctx.destination);
  trackSrc.start(0);

  const placements = tagPlacements(trackBuf.duration, tagBuf.duration, plan);
  for (const at of placements) {
    const src = ctx.createBufferSource();
    src.buffer = tagBuf;
    const g = ctx.createGain();
    g.gain.value = plan.tagGain;
    src.connect(g).connect(ctx.destination);
    src.start(at);
    if (plan.dip > 0) {
      const dipTo = Math.max(0.05, 1 - plan.dip);
      trackGain.gain.setValueAtTime(trackGain.gain.value, Math.max(0, at - 0.05));
      trackGain.gain.linearRampToValueAtTime(dipTo, at + 0.08);
      trackGain.gain.setValueAtTime(dipTo, at + tagBuf.duration - 0.05);
      trackGain.gain.linearRampToValueAtTime(1, at + tagBuf.duration + 0.12);
    }
  }

  const rendered = await ctx.startRendering();
  return { blob: encodeWav16(rendered), placements };
}
