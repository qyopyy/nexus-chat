/**
 * Startup page (1.93.0) — pure decision for where Nexus opens on a
 * fresh load. Kept dependency-free so the rules are unit-tested:
 * a deep link (a shared link that names a hub or a chat) always wins;
 * otherwise the device pref decides, with "last" falling back to
 * Home when nothing valid was recorded.
 */

export type StartupHub = "home" | "music" | "games";
export type StartupPagePref = "home" | "last" | "music" | "games";

const LAST_HUB_KEY = "nexus.startup.lastHub.v1";

export function isStartupHub(v: unknown): v is StartupHub {
  return v === "home" || v === "music" || v === "games";
}

/** The hub to open, or null to leave the shell's default alone. */
export function resolveStartupHub(pref: StartupPagePref, lastHub: unknown, hasDeepLink: boolean): StartupHub | null {
  if (hasDeepLink) return null;
  if (pref === "music") return "music";
  if (pref === "games") return "games";
  if (pref === "last") return isStartupHub(lastHub) ? lastHub : "home";
  return "home";
}

export function readLastHub(): string | null {
  try {
    return localStorage.getItem(LAST_HUB_KEY);
  } catch {
    return null;
  }
}

export function recordLastHub(hub: string): void {
  if (!isStartupHub(hub)) return;
  try {
    localStorage.setItem(LAST_HUB_KEY, hub);
  } catch {
    /* private mode */
  }
}
