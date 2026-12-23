/**
 * Holiday Radio Room (slate 2026-12-23) — a seasonal room inside Nexus Radio:
 * live Christmas stations (public SomaFM streams — live radio is inherently
 * in sync for everyone) plus a community queue of holiday picks added to the
 * main Nexus Radio queue with a 🎄 marker, so the whole room hears them on
 * the shared station clock. Pure data + helpers; RadioHub owns playback.
 */

export type HolidayStation = { id: string; name: string; desc: string; url: string; emoji: string };

export const HOLIDAY_STATIONS: HolidayStation[] = [
  {
    id: "christmas-lounge",
    name: "Christmas Lounge",
    desc: "Mellow holiday favourites, SomaFM's seasonal classic.",
    url: "https://ice1.somafm.com/christmas-128-mp3",
    emoji: "🎄",
  },
  {
    id: "xmas-in-frisko",
    name: "Xmas in Frisko",
    desc: "Eclectic, oddball Christmas from San Francisco.",
    url: "https://ice1.somafm.com/xmasinfrisko-128-mp3",
    emoji: "🌁",
  },
  {
    id: "xmas-rocks",
    name: "Xmas Rocks",
    desc: "Rock and indie Christmas — guitars, not sleigh bells.",
    url: "https://ice1.somafm.com/xmasrocks-128-mp3",
    emoji: "🎸",
  },
  {
    id: "jolly-ol-soul",
    name: "Jolly Ol' Soul",
    desc: "Soul, Motown and R&B holiday classics.",
    url: "https://ice1.somafm.com/jollysoul-128-mp3",
    emoji: "🕯️",
  },
];

/** Community holiday picks ride the main radio queue with this title marker. */
export const HOLIDAY_MARK = "🎄 Holiday:";

export function holidayTitle(title: string): string {
  const t = title.trim();
  return t.startsWith(HOLIDAY_MARK) ? t : `${HOLIDAY_MARK} ${t}`;
}

export function isHolidayTitle(title: string | null | undefined): boolean {
  return !!title && title.startsWith(HOLIDAY_MARK);
}

/** The room is promoted Dec 20 – Jan 2; stations stay listed all year. */
export function holidaySeason(now: Date = new Date()): boolean {
  const m = now.getMonth();
  const d = now.getDate();
  return (m === 11 && d >= 20) || (m === 0 && d <= 2);
}
