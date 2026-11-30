/** True when a video should become an MP4 before it is uploaded or shared. */

export function videoNeedsMp4(name: string, type = "") {
  return /quicktime|hevc|hvc1|hev1|dolby|matroska|x-matroska|\.(mov|m4v|qt|mkv|hevc)$/i.test(`${type} ${name}`);
}

export function mp4FileName(name: string) {
  const base = (name || "video").replace(/\.[^.]+$/, "") || "video";
  return `${base}.mp4`;
}
