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
  version: "1.107.0",
  items: [
    {
      title: "Skypost: a new game on the sky boardwalk 📮",
      body: "Meet Pip, a puffin courier with mail for every island. Skypost is an original three-lane runner in 3D: swipe sideways to change lanes, up to hop parcels, barrels and gaps, down to belly-slide under sign beams. Play it at nexusproject.cc/skypost/app, with no account needed. On iPhone, add it to your Home Screen and it opens full screen.",
    },
    {
      title: "999 Studio: six themes 🎨",
      body: "Look and motion gives the studio six themes: Galaxy, Midnight, Aurora, Ember, Orchid and Graphite. The surfaces, the main colour and the sky behind them change together, and your theme is in place before the studio appears. Find it under the palette button on your projects, or in the studio menu.",
    },
    {
      title: "999 Studio: tabs that slide, and you pick how ✨",
      body: "Open a tab and its panel slides in from the side you are moving towards, while a line under the tabs travels to the open one. Sheets come up from the bottom and leave the way they came. Prefer something else? Choose Slide, Rise, Fade, Zoom, Spring or Off, each with a preview.",
    },
    {
      title: "Skypost: gates, power-ups, missions and upgrades ⭐",
      body: "A mailbox gate every 250 m raises your multiplier. Magnet pulls stars in from every lane, Bubble takes one knock, Double counts every star twice, and Kite lifts Pip over everything along a ribbon of stars. Finish a set of three missions to rank up, which starts every run at a higher multiplier, and spend stars to make power-ups last longer.",
    },
    {
      title: "Skypost: three skies and its own tune 🌌",
      body: "The run goes from Morning Isles to Amber Cliffs to Aurora Night, with lamps that light as it gets dark. The music is Skypost's own: it picks up speed with Pip and turns minor at night. Music and sound each have a switch on the title screen.",
    },
    {
      title: "999 Studio: three animation speeds 🎚️",
      body: "Calm, Normal or Quick sets how long every animation in the studio takes. If your device is set to reduce motion, the studio holds still whatever you pick.",
    },
    {
      title: "Skypost plays fair 🎯",
      body: "Every stretch of the course can be passed, and the game is checked for it by a script that runs kilometres of it. A jump pressed a moment early still happens on landing, a jump a moment after an edge still takes off, and the kite never sets Pip down into a gap.",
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
