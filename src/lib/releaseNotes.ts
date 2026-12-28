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
  version: "1.110.0",
  items: [
    {
      title: "999 Studio: locked, private, and no account needed 🔒",
      body: "Lock the app or a single song with Face ID, a PIN or a password. A locked song is encrypted on your device, and nobody opens it without you. You can use the whole studio without an account, and Privacy and security shows what it stores, deletes it, and signs out your other devices.",
    },
    {
      title: "999 Studio: your songs in Nexus Drive and Shield 360 ☁️",
      body: "Save project files and exports straight into Nexus Drive and open them from there, or let a song keep its copy in Drive up to date. When a song is finished, Export has Protect in Shield 360.",
    },
    {
      title: "999 Studio: lyrics that follow, and a video for your song 🎬",
      body: "Read your lyrics in large type while you record: tap each line once when it starts, and they follow the song. Then make a video with your song, cover and lyrics, for TikTok, Reels, Shorts or YouTube.",
    },
    {
      title: "Snap: a quick gallery, and songs in your videos 📸",
      body: "The gallery opens at once and shows every snap. A deleted one can come back for 30 days. In Video, Add a song plays a track from Nexus Drive while you film, and its clean sound is in the video.",
    },
    {
      title: "999 Studio: better takes 🎤",
      body: "Turn the loop on and record: every round is a take, and you pick the best one after. Make doubles and harmonies from a single take, and take the background noise out of it.",
    },
    {
      title: "999 Studio: beats that fit 🥁",
      body: "Bring in a beat, and the song sets itself to its tempo and key. Or stretch the beat to your song: faster or slower, at the same pitch.",
    },
    {
      title: "999 Studio: loud enough, not too loud",
      body: "Export says how loud your mix is and can bring it to the level streaming services play, with the peaks held. FLAC, 24-bit and 48 kHz are there too.",
    },
    {
      title: "Fixed: long recordings that never synced",
      body: "One recording over 50 MB kept its whole song from reaching your account. It goes up as FLAC now, which sounds the same and takes less room.",
    },
    {
      title: "Fixed: deleting your account",
      body: "The account goes first now, and then all of its files. A mistyped name, or a server with members, no longer costs you your files.",
    },
    {
      title: "Sign-in shows what works",
      body: "The sign-in screens offer only the ways in that are switched on.",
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
