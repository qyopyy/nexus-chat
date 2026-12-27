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
  version: "1.108.0",
  items: [
    {
      title: "Skypost: 29 new couriers 🐦",
      body: "Pip has company: 29 more couriers to hire with stars, from Tuppence the wren to Cinder the firebird and Fold the paper crane. Each is its own bird, with its own shape, colours, beak and tail. Tap the courier on the title screen to see them all. Who runs is for show: everyone jumps and slides alike.",
    },
    {
      title: "Music, NexusGram and Videos: a new look ✨",
      body: "The three media tabs share one look: a near-black canvas with a slow aurora in each tab's own colours, glass panels, and light where you tap. In Music, Listen, Radio and Cutroom are now a row to swipe through. On iPhone the empty band under the countdown is gone, in every hub.",
    },
    {
      title: "Videos: carry on where you stopped ▶️",
      body: "Videos remembers how far into a video you got and offers it again under Continue watching. New chips under the tabs change the order (newest, most viewed, longest, shortest), filter by length, switch between cards and a list, and pick a video for you with Surprise me.",
    },
    {
      title: "999 Studio: ten new tools 🎹",
      body: "In the piano roll's Tools row: Staccato, Mirror, Swell, Fade, Accent, Swing, 2× fast, ½ speed, + Octave and Shuffle. They act on the notes you have selected, or on every note. In the mixer, Hear all takes every solo and mute off, and Centre pans puts every track back in the middle.",
    },
    {
      title: "Music: find, pin and reopen tools",
      body: "Type in Find a tool to filter the music tools. Tap a tool's star to keep it at the front. The last three tools you opened are a tap away under Recent.",
    },
    {
      title: "NexusGram: filter the feed",
      body: "Chips under the stories narrow the feed to Photos, Videos or Words. Once you have scrolled well down, an arrow takes you back to the top.",
    },
    {
      title: "Skypost: real shadows and a new boardwalk",
      body: "The sun now casts real shadows across the deck, the Morning Isles boardwalk is built from boards of different lengths with inlaid lane edges, and the courier turns into a lane change and flattens on landing. Phones that fall behind drop the shadows by themselves.",
    },
    {
      title: "The countdown is heard again 🎆",
      body: "Tap the New Year countdown at the top and a firework goes up with a whistle, a thump and a crackle. It follows UI sounds in Settings, and on an iPhone the silent switch.",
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
