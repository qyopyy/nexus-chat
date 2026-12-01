/** Which native modules the open Nexus app actually has. Missing ones are reported, never invented. */

export const PHONE_PLUGINS = ["Haptics", "LocalNotifications", "Geolocation", "Device", "PushNotifications", "Badge"] as const;

export type PhonePluginName = (typeof PHONE_PLUGINS)[number];

export function pluginReport(present: Partial<Record<PhonePluginName, boolean>>) {
  return PHONE_PLUGINS.map((name) => ({ name, on: present[name] === true }));
}

export function newestHandset<T extends { kind: string; platform?: string | null; last_seen: string }>(rows: T[]): T | null {
  const phones = rows.filter((row) => row.kind === "phone" || row.platform === "ios" || row.platform === "android" || row.platform === "ipados");
  return phones.sort((a, b) => Date.parse(b.last_seen) - Date.parse(a.last_seen))[0] ?? null;
}

export function ringPath(report: { name: string; on: boolean }[]) {
  const on = (name: string) => report.some((row) => row.name === name && row.on);
  return {
    haptics: on("Haptics"),
    banner: on("LocalNotifications"),
    location: on("Geolocation"),
  };
}
