/** Phone Link locate lines. Coordinates come from the phone's own location services, not Find My. */

export function fixLine(lat: number, lng: number, accuracy: number | null) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const coords = `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
  if (accuracy == null || !Number.isFinite(accuracy) || accuracy < 0) return coords;
  return `${coords} · ±${Math.round(accuracy)} m`;
}

export function applePlaceUrl(lat: number, lng: number, name: string) {
  const ll = `${lat.toFixed(6)},${lng.toFixed(6)}`;
  const q = encodeURIComponent(name.trim() || "Nexus");
  return `https://maps.apple.com/?ll=${ll}&q=${q}`;
}

export function fixAge(iso: string | null | undefined, now: number) {
  if (!iso) return "No fix yet";
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return "No fix yet";
  const sec = Math.max(0, Math.round((now - at) / 1000));
  if (sec < 15) return "Just now";
  if (sec < 90) return `${sec}s ago`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${min} min ago`;
  const hours = Math.round(min / 60);
  if (hours < 36) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}

export function isBudKind(kind: string) {
  return kind === "airpods" || kind === "earbuds" || kind === "headphones";
}
