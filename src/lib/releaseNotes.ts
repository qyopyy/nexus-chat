export type ReleaseNote = {
  app: "Nexus" | "Acetate";
  version: string;
  items: { title: string; body: string }[];
};

/** How many items the on-open What's New sheet shows before "See all changes". */
export const RELEASE_HIGHLIGHT_COUNT = 4;

/** The showcase highlights for a release: its first items, in the notes' own order. */
export function releaseHighlights(release: ReleaseNote): ReleaseNote["items"] {
  return release.items.slice(0, RELEASE_HIGHLIGHT_COUNT);
}

/** True when the full log has more than the highlights show. */
export function releaseHasMore(release: ReleaseNote): boolean {
  return release.items.length > RELEASE_HIGHLIGHT_COUNT;
}

export const NEXUS_RELEASE: ReleaseNote = {
  app: "Nexus",
  version: "1.112.0",
  items: [
    {
      title: "999 Studio: hear yourself, with or without the beat 🎧",
      body: "Put headphones on and switch on Hear myself. You hear your voice through the effects at once, also while the song stands still, and it stays on while you play, record and try presets.",
    },
    {
      title: "999 Studio: AutoPitch on your live voice 🎤",
      body: "Presets with AutoPitch, such as Juice WRLD style or Hard Tune Trap, tune you while you sing. The AutoPitch tab lights up the note you are on.",
    },
    {
      title: "Fixed: 999 Studio signed you out of Nexus 🔑",
      body: "On an account with two-step sign-in, entering the code in one Nexus app could end the others. Now each app asks for the code once and stays signed in, and signing out of one leaves the rest alone.",
    },
    {
      title: "999 Studio: presets change while a take plays",
      body: "A take goes over to its new sound right where it is. It doesn’t start again, and it doesn’t drop back to untuned while the new tuning is worked out.",
    },
    {
      title: "999 Studio: microphone level",
      body: "The studio says when your voice comes in too quietly and raises it with one tap. With more than one microphone you can pick which one it uses.",
    },
    {
      title: "Fixed: an early metronome and late takes",
      body: "The metronome came 16 milliseconds before the beat, and takes landed 16 milliseconds after it. Both are in time now. A timing trim you set by hand was adjusted to match.",
    },
  ],
};

export const ACETATE_RELEASE: ReleaseNote = {
  app: "Acetate",
  version: "1.4.0",
  items: [
    {
      title: "Equalizer, headphone profiles & Grammy Award Master",
      body: "The player's EQ is now 10 bands with presets (Flat, Bass Boost, Vocal, Treble, Phonk, Hard Techno, Lo-fi) and Grammy Award Master — a mastering-style curve with glue compression. Listening on AirPods Pro, Bluetooth, wired or speakers applies the matching profile; spatial and loudness normalization live in the same panel. ANC/transparency stay on the earbuds — iOS doesn't expose them.",
    },
    {
      title: "Folders, project editing, 100 MB WAV",
      body: "Nested folders organise the library: create, rename, delete and filter from the Folders row, and set a song's folder in its editor. Project cards can be renamed and re-typed from their menu. WAV files can be up to 100 MB — larger ones upload in parts and play back whole.",
    },
    {
      title: "Set list",
      body: "The queue can be copied as a set list. Minutes are added only for tracks that already have a length.",
    },
    {
      title: "Sort the shelf and the Vault",
      body: "Search now includes Newest, Title, and BPM, for the library and for Vault.",
    },
    {
      title: "Play next",
      body: "In the queue, Next moves a cut so it plays immediately after the one you are hearing.",
    },
    {
      title: "Distribution panel",
      body: "Distribution is in the sidebar, the phone tabs, and Account. Releases and splits open on the panel. On iPhone that is the in-app browser.",
    },
    {
      title: "Vault tracks on this device",
      body: "Keep versions you own in Vault on the phone. They play from that copy when the signed link is gone, and Account lists what is saved so you can remove it.",
    },
    {
      title: "Queue and projects",
      body: "Move songs up or down, and clearing the queue clears it on your other devices. The queue comes back after a reload. Projects opens the project list.",
    },
    {
      title: "Vault uploads",
      body: "A batch shows which file is going up. One file that fails does not throw away the ones that already landed.",
    },
    {
      title: "Bring",
      body: "A SoundCloud import tells you when it lands in Vault. Saving a conversion keeps the format as the version label. A partial playlist says what that means.",
    },
  ],
};
