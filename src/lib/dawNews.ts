// 999 Studio — what is new, said once on the projects screen to people who used the studio before (1.111.0). The studio is an
// app of its own on the iPhone, so Nexus's release notes don't reach everybody who uses it.

export interface NewsItem {
  icon: "lock" | "words" | "takes" | "clean" | "beat" | "video" | "loud" | "drive" | "shield";
  title: string;
  text: string;
  /** the way there */
  where: string;
}

/** Changes with each release that has something to say here. */
export const NEWS_ID = "1.111";
export const NEWS: NewsItem[] = [
  { icon: "words", title: "Prompter", text: "Your lyrics in large type while you record. Tap each line once, and they follow the song.", where: "Lyrics, Prompter" },
  { icon: "takes", title: "Takes round the loop", text: "Record with the loop on: every round is a take, and you pick the best one.", where: "Turn the loop on, then record" },
  { icon: "clean", title: "Less noise, more voices", text: "Take the background noise out of a take, and make doubles and harmonies from it.", where: "Tap a recording, Editor" },
  { icon: "beat", title: "Beats that fit", text: "A beat you bring in sets the song to its tempo and key, or is stretched to your song.", where: "Import audio, or tap a recording, Editor" },
  { icon: "video", title: "A video for your song", text: "With your cover and your lyrics, for TikTok, Reels, Shorts and YouTube.", where: "Export, Song video" },
  { icon: "loud", title: "Loudness, FLAC and 48 kHz", text: "See how loud a mix is, and export it at the level streaming services play.", where: "Export" },
  { icon: "lock", title: "Locks", text: "Face ID, a PIN or a password for the app, or for a single song. A locked song is encrypted.", where: "Menu, Lock this song, or Privacy and security" },
  { icon: "drive", title: "Nexus Drive", text: "Save songs and exports there and open them from there.", where: "Menu, Save to Nexus Drive" },
  { icon: "shield", title: "Shield 360", text: "Register a finished song to you, with a dated seal.", where: "Menu, Protect in Shield 360" },
];

const KEY = "daw999.news";
/** Someone without a song yet has enough to look at: it waits until there is one. */
export function newsWaiting(hasSongs: boolean, store: Pick<Storage, "getItem" | "setItem"> | null): boolean {
  if (!store) return false;
  try {
    if (store.getItem(KEY) === NEWS_ID) return false;
    if (!hasSongs) return false;
    return true;
  } catch {
    return false;
  }
}
export function newsSeen(store: Pick<Storage, "setItem"> | null): void {
  try {
    store?.setItem(KEY, NEWS_ID);
  } catch {
    /* it is shown once more */
  }
}
