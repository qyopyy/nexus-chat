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
  version: "1.109.1",
  items: [
    {
      title: "Snap keeps every recording 📸",
      body: "Videos recorded with Nexus Snap could disappear right after uploading, and photos could hang on Retrying upload, because their share link failed. Both are fixed: what you record stays in your gallery, and share links work again in Snap and Nexus Drive.",
    },
    {
      title: "Cutroom: a new player 🎧",
      body: "The player follows you through Cutroom: Next and Previous work from every screen, the bar can be dragged, and there is shuffle, repeat, a queue, Stop after this track and speed from 0.5× to 2×. A track picks up where you left it. Pin a note to a moment in a track and jump back to it later.",
    },
    {
      title: "999 Studio: a whole song in one file 📦",
      body: "Save a song as a .999studio project file: the song and every recording in one file you can keep, send or move to another device. Open it with Open a project file, or drop it on your projects. Opening a file never replaces a song you already have.",
    },
    {
      title: "999 Studio: back up every song",
      body: "Back up all puts every song, recordings included, into one .999backup file; opening it brings them all back. A song's menu says when it was last saved as a file and how big the file will be, and a song that changed since is marked on its card.",
    },
    {
      title: "999 Studio: a new icon, and a place in Apps ✨",
      body: "999 Studio is a tile in Apps now, with its iPhone app in the downloads list. Its new icon, three nines over the studio's violet sky, is on the iPhone app, the browser tab and your Home Screen.",
    },
    {
      title: "Cutroom: your cuts, easier to run",
      body: "Search titles and notes, filter by who can open a cut, sort seven ways, and switch between a list and a grid of covers. Totals show your cuts, tracks and listens, and which cuts nobody has heard yet. Rename, pin or delete a cut from its menu.",
    },
    {
      title: "Cutroom: tracks you can organise",
      body: "Sort and search inside a cut, move tracks into folders, write a note on a track, and select several to move or delete together. Uploads show which file is going up, and one file failing no longer stops the rest.",
    },
    {
      title: "Cutroom: share links with a name",
      body: "Name a link after the person it is for, give it a password that is easy to read out, and choose when it stops working. Each link shows how often it was opened and listened to. Listens are grouped by day and can be downloaded as a spreadsheet.",
    },
    {
      title: "999 Studio: sort and find your songs",
      body: "Sort your projects by last changed, name, age or tempo; the order is remembered on the device. With more than five songs a search box appears, and typing a tempo there finds the songs at that speed.",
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
