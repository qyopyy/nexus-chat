export type PrivacyMarks = {
  twoFactor: boolean;
  passkey: boolean;
  stripTrackers: boolean;
  mediaProxy: boolean;
  relayCalls: boolean;
  watchlist: boolean;
  spotifyWatch: boolean;
  sealPhotos: boolean;
  friendsOnlyCalls: boolean;
  hideListening: boolean;
  confirmDownloads: boolean;
  manualDone: number;
  manualTotal: number;
};

export type PrivacyGap = { id: string; label: string };

const GAPS: { id: keyof PrivacyMarks; label: string }[] = [
  { id: "twoFactor", label: "Turn on two-factor authentication" },
  { id: "passkey", label: "Add a passkey" },
  { id: "stripTrackers", label: "Strip tracking from links you send" },
  { id: "mediaProxy", label: "Hide your IP in link previews" },
  { id: "relayCalls", label: "Relay calls so others never see your IP" },
  { id: "watchlist", label: "Watch at least one link" },
  { id: "spotifyWatch", label: "Protect a Spotify track link" },
  { id: "sealPhotos", label: "Seal chat photos until you tap" },
  { id: "friendsOnlyCalls", label: "Allow direct calls from friends only" },
  { id: "hideListening", label: "Hide what you are listening to" },
  { id: "confirmDownloads", label: "Ask before a file download" },
];

export function privacyScore(marks: PrivacyMarks) {
  const flags = GAPS.map((gap) => Boolean(marks[gap.id]));
  const done = flags.filter(Boolean).length + marks.manualDone;
  const total = flags.length + marks.manualTotal;
  const pct = total ? Math.round((done / total) * 100) : 0;
  const gaps: PrivacyGap[] = GAPS.filter((gap) => !marks[gap.id]).map((gap) => ({ id: gap.id, label: gap.label }));
  return { done, total, pct, gaps };
}

/** How many links a plan can keep on the 24/7 watchlist. The database cap is 25. */
export function watchLimit(tier: number) {
  if (tier >= 2) return 25;
  if (tier >= 1) return 15;
  return 5;
}
