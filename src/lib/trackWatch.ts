const TRACK = /^[A-Za-z0-9]{22}$/;
const INSTALLER = /\.(apk|exe|msi|scr|bat|cmd|dmg|jar|ps1|vbs|iso|lnk)$/i;

/** A pasted Spotify track link or URI, rewritten to the public track page. */
export function spotifyTrackLink(raw: string): string | null {
  const text = raw.trim();
  const uri = text.match(/^spotify:track:([A-Za-z0-9]{22})$/);
  if (uri && TRACK.test(uri[1])) return `https://open.spotify.com/track/${uri[1]}`;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\./, "").toLowerCase();
  if (host !== "open.spotify.com") return null;
  const id = url.pathname.match(/\/track\/([A-Za-z0-9]{22})/)?.[1];
  if (!id || !TRACK.test(id)) return null;
  return `https://open.spotify.com/track/${id}`;
}

export function linkReady(raw: string) {
  try {
    const url = new URL(raw.trim());
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

/** A local hint before the network malware scan. Null means nothing extra to say. */
export function malwareDownloadHint(raw: string): string | null {
  const text = raw.trim();
  if (!text) return "Paste a link first.";
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return "That is not a full link.";
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return "Only a web link can be checked.";
  if (INSTALLER.test(url.pathname)) return "This link points at an installer or executable. Do not open it unless you asked for that file.";
  return null;
}
