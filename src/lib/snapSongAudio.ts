"use client";

// Playing a song into a Snap video (1.111.0): unpack it, listen to a part of it, and mix it into what the recorder gets. The
// song goes into the video straight from the file, not through the microphone, so it sounds as it was made.

import { songSpan } from "@/lib/snapSong";

export interface SnapSong {
  title: string;
  /** only the part a video can need */
  part: AudioBuffer;
  /** where that part begins in the song, seconds */
  start: number;
  /** 0..1 */
  level: number;
  /** your voice is recorded with it */
  voice: boolean;
}

let ctx: AudioContext | null = null;
/** Made and woken inside a tap: an iPhone keeps it silent otherwise. */
export function songContext(): AudioContext | null {
  try {
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    if (!ctx || ctx.state === "closed") ctx = new C();
    if (ctx.state !== "running") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

export async function readSong(data: ArrayBuffer): Promise<AudioBuffer> {
  const c = songContext();
  if (!c) throw new Error("This browser can’t play songs into a video.");
  try {
    return await c.decodeAudioData(data);
  } catch {
    throw new Error("This file can’t be read as a song here. Try an MP3, M4A or WAV.");
  }
}

/** The part of the song a video can need, so the rest of it can leave the phone's memory. */
export function cutSong(song: AudioBuffer, start: number, maxVideoSec: number): AudioBuffer {
  const c = songContext();
  const from = Math.floor(start * song.sampleRate);
  const n = Math.max(1, Math.floor(songSpan(start, song.duration, maxVideoSec) * song.sampleRate));
  const out = (c ?? new OfflineAudioContext(1, 1, song.sampleRate)).createBuffer(Math.min(2, song.numberOfChannels), n, song.sampleRate);
  const fade = Math.min(n, Math.round(song.sampleRate * 0.012)); // starting in the middle of a wave would click
  for (let ch = 0; ch < out.numberOfChannels; ch++) {
    const to = out.getChannelData(ch);
    to.set(song.getChannelData(ch).subarray(from, from + n));
    for (let i = 0; i < fade; i++) to[i] *= i / fade;
  }
  return out;
}

/** Plays from a place in a song until it is stopped. `at` says where it is, in seconds. */
export function playSong(song: AudioBuffer, from: number, level: number, onEnd: () => void): { stop: () => void; at: () => number; level: (v: number) => void } | null {
  const c = songContext();
  if (!c) return null;
  const src = c.createBufferSource();
  const gain = c.createGain();
  gain.gain.value = level;
  src.buffer = song;
  src.connect(gain).connect(c.destination);
  const t0 = c.currentTime + 0.02;
  src.start(t0, from);
  let over = false;
  const end = () => {
    if (over) return;
    over = true;
    onEnd();
  };
  src.onended = end;
  return {
    stop: () => {
      over = true;
      try {
        src.stop();
      } catch {
        /* it had not begun */
      }
      src.disconnect();
      gain.disconnect();
    },
    at: () => from + Math.max(0, c.currentTime - t0),
    level: (v) => gain.gain.setTargetAtTime(v, c.currentTime, 0.03),
  };
}

export interface SongMix {
  /** the picture with the new sound, for the recorder */
  stream: MediaStream;
  start: () => void;
  stop: () => void;
}

/** The picture of `source` with the song under it, and your voice too when that is wanted. You hear the song while you film. */
export function mixSong(source: MediaStream, song: SnapSong): SongMix | null {
  const c = songContext();
  if (!c) return null;
  const out = c.createMediaStreamDestination();
  const gain = c.createGain();
  gain.gain.value = song.level;
  gain.connect(out);
  gain.connect(c.destination);
  let mic: MediaStreamAudioSourceNode | null = null;
  const heard = source.getAudioTracks();
  if (song.voice && heard.length) {
    mic = c.createMediaStreamSource(new MediaStream(heard));
    mic.connect(out); // only into the video: through the speaker it would howl
  }
  const src = c.createBufferSource();
  src.buffer = song.part;
  src.connect(gain);
  let begun = false;
  return {
    stream: new MediaStream([...source.getVideoTracks(), ...out.stream.getAudioTracks()]),
    start: () => {
      if (begun) return;
      begun = true;
      src.start();
    },
    stop: () => {
      if (begun) {
        try {
          src.stop();
        } catch {
          /* over already */
        }
      }
      src.disconnect();
      mic?.disconnect();
      gain.disconnect();
      out.stream.getTracks().forEach((t) => t.stop());
    },
  };
}
