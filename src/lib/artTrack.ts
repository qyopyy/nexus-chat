"use client";

import { ART_TRACK_MAX_BYTES, ART_TRACK_MAX_SECONDS } from "./originalsCore";

/** Still cover + the audio file, muxed to an H.264/AAC MP4 YouTube can publish as a video. */

function mixdown(buffer: AudioBuffer) {
  const channels = Math.min(2, buffer.numberOfChannels);
  const out: Float32Array[] = [];
  for (let i = 0; i < channels; i += 1) out.push(buffer.getChannelData(i));
  return { channels: out, rate: buffer.sampleRate };
}

function resample(input: Float32Array, from: number, to: number) {
  if (from === to) return input;
  const length = Math.max(1, Math.round((input.length * to) / from));
  const out = new Float32Array(length);
  const ratio = from / to;
  for (let i = 0; i < length; i += 1) {
    const pos = i * ratio;
    const left = Math.floor(pos);
    const right = Math.min(input.length - 1, left + 1);
    const mix = pos - left;
    out[i] = (input[left] || 0) * (1 - mix) + (input[right] || 0) * mix;
  }
  return out;
}

async function decodeAudio(file: Blob) {
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) throw new Error("This browser can't read audio.");
  const ctx = new Ctx();
  try {
    return await ctx.decodeAudioData((await file.arrayBuffer()).slice(0));
  } catch {
    throw new Error("Couldn't read that audio. Use MP3, WAV, M4A, or AAC.");
  } finally {
    await ctx.close().catch(() => undefined);
  }
}

function coverCanvas(bitmap: ImageBitmap) {
  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Couldn't draw the cover.");
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, 1280, 720);
  const scale = Math.min(1280 / bitmap.width, 720 / bitmap.height);
  const dw = bitmap.width * scale;
  const dh = bitmap.height * scale;
  ctx.drawImage(bitmap, (1280 - dw) / 2, (720 - dh) / 2, dw, dh);
  return canvas;
}

export async function buildArtTrack(audio: Blob, cover: Blob, onProgress?: (label: string) => void) {
  if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined" || typeof AudioEncoder === "undefined") {
    throw new Error("This browser can't build a YouTube art track. Use Chrome or Edge on a computer.");
  }
  if (audio.size <= 0 || audio.size > ART_TRACK_MAX_BYTES) throw new Error("Audio must be under 48 MB.");
  if (cover.size <= 0 || cover.size > 12 * 1024 * 1024) throw new Error("Cover image must be under 12 MB.");
  onProgress?.("Reading the song…");
  const decoded = await decodeAudio(audio);
  if (!Number.isFinite(decoded.duration) || decoded.duration < 1 || decoded.duration > ART_TRACK_MAX_SECONDS) {
    throw new Error("The song needs to be between 1 second and 8 minutes.");
  }
  const mixed = mixdown(decoded);
  const rate = mixed.rate === 48000 ? 48000 : 44100;
  const pcm = mixed.channels.map((channel) => resample(channel, mixed.rate, rate));
  onProgress?.("Drawing the cover…");
  const bitmap = await createImageBitmap(cover);
  const canvas = coverCanvas(bitmap);
  bitmap.close();

  const { Muxer, ArrayBufferTarget } = await import("mp4-muxer");
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: "avc", width: 1280, height: 720 },
    audio: { codec: "aac", numberOfChannels: pcm.length, sampleRate: rate },
    fastStart: "in-memory",
    firstTimestampBehavior: "offset",
  });

  let videoMeta: EncodedVideoChunkMetadata | undefined;
  let audioMeta: EncodedAudioChunkMetadata | undefined;
  let failed: Error | null = null;
  const video = new VideoEncoder({
    output: (chunk, meta) => {
      if (meta) videoMeta = meta;
      muxer.addVideoChunk(chunk, videoMeta);
    },
    error: (error) => {
      failed = error;
    },
  });
  const audioEncoder = new AudioEncoder({
    output: (chunk, meta) => {
      if (meta) audioMeta = meta;
      muxer.addAudioChunk(chunk, audioMeta);
    },
    error: (error) => {
      failed = error;
    },
  });
  const videoConfig: VideoEncoderConfig = {
    codec: "avc1.42001f",
    width: 1280,
    height: 720,
    bitrate: 800_000,
    avc: { format: "avc" },
  };
  const audioConfig: AudioEncoderConfig = {
    codec: "mp4a.40.2",
    numberOfChannels: pcm.length,
    sampleRate: rate,
    bitrate: 192_000,
  };
  if (!(await VideoEncoder.isConfigSupported(videoConfig)).supported || !(await AudioEncoder.isConfigSupported(audioConfig)).supported) {
    throw new Error("This browser can't encode an H.264 art track. Use Chrome or Edge.");
  }
  video.configure(videoConfig);
  audioEncoder.configure(audioConfig);
  const durationUs = Math.round(decoded.duration * 1_000_000);
  const still = new VideoFrame(canvas, { timestamp: 0, duration: durationUs });
  video.encode(still, { keyFrame: true });
  still.close();
  const tail = new VideoFrame(canvas, { timestamp: Math.max(1, durationUs - 1) });
  video.encode(tail, { keyFrame: true });
  tail.close();

  onProgress?.("Encoding audio…");
  const step = 1024;
  const total = pcm[0].length;
  for (let start = 0; start < total; start += step) {
    if (failed) throw failed;
    const count = Math.min(step, total - start);
    const planar = new Float32Array(count * pcm.length);
    for (let channel = 0; channel < pcm.length; channel += 1) planar.set(pcm[channel].subarray(start, start + count), channel * count);
    const data = new AudioData({
      format: "f32-planar",
      sampleRate: rate,
      numberOfFrames: count,
      numberOfChannels: pcm.length,
      timestamp: Math.round((start / rate) * 1_000_000),
      data: planar,
    });
    audioEncoder.encode(data);
    data.close();
  }
  await video.flush();
  await audioEncoder.flush();
  video.close();
  audioEncoder.close();
  if (failed) throw failed;
  muxer.finalize();
  return new Blob([target.buffer], { type: "video/mp4" });
}
