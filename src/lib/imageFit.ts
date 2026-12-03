// Smaller copies of public profile pictures. Supabase can resize on the way out; if this project
// can't, the picture element falls back to the original and we stop asking.

const FLAG = "nx.imgfit";

function flag(): "1" | "0" | null {
  try {
    if (typeof sessionStorage === "undefined") return null;
    const v = sessionStorage.getItem(FLAG);
    return v === "1" || v === "0" ? v : null;
  } catch {
    return null;
  }
}

export function markImageFit(ok: boolean) {
  try {
    sessionStorage.setItem(FLAG, ok ? "1" : "0");
  } catch {
    /* private mode */
  }
}

export function imageFitReady() {
  return flag() === "1";
}

/** Rewrite a public Storage object URL into a resized render URL. Null when it isn't one of ours. */
export function renderImageUrl(url: string, width: number): string | null {
  if (!/^https?:\/\//i.test(url)) return null;
  if (/\.gif(\?|#|$)/i.test(url)) return null;
  if (url.includes("/render/image/")) return null;
  const mark = "/storage/v1/object/public/";
  const i = url.indexOf(mark);
  if (i < 0) return null;
  const px = Math.max(48, Math.min(1600, Math.round(width)));
  const base = `${url.slice(0, i)}/storage/v1/render/image/public/${url.slice(i + mark.length)}`;
  const hash = base.indexOf("#");
  const path = hash === -1 ? base : base.slice(0, hash);
  const join = path.includes("?") ? "&" : "?";
  return `${path}${join}width=${px}&quality=72&resize=cover${hash === -1 ? "" : base.slice(hash)}`;
}

/** Always the original file. This project's Storage does not serve resized copies, and a rewritten URL comes back blank. */
export function fitPublicImage(url: string | null | undefined, _width: number): string | null | undefined {
  return url;
}

/** A photo we can paint. Empty and resized addresses are skipped so the circle shows initials instead of a blank image. */
export function profilePhotoUrl(url: string | null | undefined): string | null {
  const s = (url ?? "").trim();
  if (!s || s.includes("/render/image/")) return null;
  return s;
}
