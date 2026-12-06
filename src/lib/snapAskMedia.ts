import { maxFrameChars, type SnapFrame } from "./snapAsk";

function waitFor(el: HTMLMediaElement | HTMLImageElement, event: string, action: () => void, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      el.removeEventListener(event, ready);
      el.removeEventListener("error", fail);
      signal.removeEventListener("abort", fail);
    };
    const ready = () => { cleanup(); resolve(); };
    const fail = () => { cleanup(); reject(new Error("Could not read that file. Try a JPG, PNG or MP4.")); };
    const timer = setTimeout(fail, 15000);
    el.addEventListener(event, ready);
    el.addEventListener("error", fail);
    signal.addEventListener("abort", fail);
    if (signal.aborted) fail();
    else { try { action(); } catch { fail(); } }
  });
}

function snapshot(source: HTMLVideoElement | HTMLImageElement, w: number, h: number) {
  if (!w || !h) throw new Error("The file has no readable picture.");
  const scale = Math.min(1, 1280 / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This device could not prepare the picture.");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.83, 0.65, 0.45]) {
    const jpeg = canvas.toDataURL("image/jpeg", quality);
    if (jpeg.startsWith("data:image/jpeg;") && jpeg.length <= maxFrameChars) return jpeg;
  }
  throw new Error("Try a smaller image.");
}

export async function prepareSnapMedia(file: File, signal: AbortSignal): Promise<SnapFrame[]> {
  const video = file.type.startsWith("video/") || (!file.type && /\.(mp4|mov|webm|m4v)$/i.test(file.name));
  if (!file.size || file.size > 200 * 1024 * 1024) throw new Error("Choose a nonempty file under 200 MB.");
  const url = URL.createObjectURL(file);
  const clip = video ? document.createElement("video") : null;
  try {
    if (!clip) {
      const img = new Image();
      await waitFor(img, "load", () => { img.src = url; }, signal);
      return [{ image: snapshot(img, img.naturalWidth, img.naturalHeight) }];
    }
    clip.muted = true;
    clip.playsInline = true;
    clip.preload = "auto";
    await waitFor(clip, "loadedmetadata", () => { clip.src = url; }, signal);
    const duration = clip.duration;
    if (!Number.isFinite(duration) || duration <= 0) throw new Error("This video needs a seekable duration. Try exporting it as MP4.");
    const frames: SnapFrame[] = [];
    for (const fraction of [0.05, 0.35, 0.65, 0.95]) {
      const seconds = duration * fraction;
      await waitFor(clip, "seeked", () => { clip.currentTime = seconds; }, signal);
      frames.push({ seconds, image: snapshot(clip, clip.videoWidth, clip.videoHeight) });
    }
    return frames;
  } finally {
    if (clip) { clip.removeAttribute("src"); clip.load(); }
    URL.revokeObjectURL(url);
  }
}
