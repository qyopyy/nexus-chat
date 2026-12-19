/** True while the admin shield is on and its timer has not run out. A missing timer means it stays on until an admin stops it. */
export function shieldIsOn(active: boolean, expiresAt: string | null | undefined, now = Date.now()) {
  if (!active) return false;
  if (!expiresAt) return true;
  const at = new Date(expiresAt).getTime();
  return Number.isFinite(at) && at > now;
}
