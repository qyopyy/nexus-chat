// 999 Studio — what is new, said once on the projects screen to people who used the studio before (1.111.0). The studio is an
// app of its own on the iPhone, so Nexus's release notes don't reach everybody who uses it.

export interface NewsItem {
  icon: "hear" | "tune" | "takes" | "level" | "lock" | "words" | "clean" | "beat" | "video" | "loud" | "drive" | "shield";
  title: string;
  text: string;
  /** the way there */
  where: string;
}

/** Changes with each release that has something to say here. */
export const NEWS_ID = "1.112";
/** What the card says before it is opened. */
export const NEWS_LINE = "Hear yourself live, with AutoPitch, beat or no beat";
export const NEWS: NewsItem[] = [
  { icon: "hear", title: "Hear myself", text: "Your voice through the effects, live, with the beat or without it. Headphones on first.", where: "The headphones beside the metronome" },
  { icon: "tune", title: "AutoPitch as you sing", text: "It works on your live voice now, so a preset sounds the way your take will.", where: "Hear myself on, then Effects, Preset" },
  { icon: "takes", title: "Presets while a take plays", text: "Pick another preset and the take goes over to it where it is, without starting again.", where: "Effects, Preset" },
  { icon: "level", title: "Microphone level", text: "Too quiet? The studio says so and raises it. With several microphones, pick the one to use.", where: "A voice track, Instrument" },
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
