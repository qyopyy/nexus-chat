/** Decides whether a chat or studio attachment must become an MP4, and what to call the result. */

export type TranscodePlan = {
  needs: boolean;
  outputName: string;
};

const CONTAINER = /\.(mov|mkv|avi|m4v)$/i;

export function transcodePlan(name: string, type = ""): TranscodePlan {
  const safe = (name || "video").trim() || "video";
  const needs = CONTAINER.test(safe) || /quicktime|matroska|x-msvideo|hevc|hvc1/i.test(type);
  const base = safe.replace(/\.[^.]+$/, "") || "video";
  return { needs, outputName: needs ? `${base}.mp4` : safe };
}
