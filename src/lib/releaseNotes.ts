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
  version: "1.97.0",
  items: [
    {
      title: "999 Studio is here — a pocket DAW in the dark 🩸",
      body: "A whole new app joins the family: 999 Studio, a mobile-first DAW in near-black and red. Sign in with your Nexus account at nexusproject.cc/daw/app (or in its own app) and you're in a real studio: multi-track timeline, synthesized drum machine, playable synth keys, a piano-roll editor, a mixer with live meters, per-track effects and vocal recording. It opens with a seeded demo loop so there's something playing the second you arrive.",
    },
    {
      title: "Drums, keys and a piano roll that actually edits 🥁",
      body: "Eight synthesized drums (kick, snare, clap, hats, rim, tom, crash — no sample files, all Web Audio) on chunky pads plus a 16-step-per-bar sequencer. Keys tracks get five original synth presets (Chrome Pluck, Glass Keys, Satin Pad, 808 Sub, Velvet Bass) with Tone/Attack/Release/Detune knobs and a four-octave playable piano that marks your project's scale. The Editor is a true piano roll: tap to add notes, drag to move, stretch the right edge, set velocity.",
    },
    {
      title: "Mixer, effects and honest vocal Tune 🎚️",
      body: "Every track gets a channel strip (fader, pan, mute/solo, live level meter) and an effects chain: BPM-synced dotted-8th delay, generated-impulse reverb, waveshaper drive, chorus and a filter sweep. Audio tracks record straight from the mic onto the timeline with a drawn waveform. The Tune panel is honest about what it is: a presence-EQ + chorus polish that makes a take sit in the mix — plus a real per-take transpose stepper that genuinely re-pitches your recording.",
    },
    {
      title: "Your projects, on your device — and a WAV export 💾",
      body: "Projects (patterns, notes, mixer, effects) save on the device you're using, recordings live in the browser's local database, and the home screen labels it exactly that way — no fake cloud. Hit Export WAV in the studio menu and the loop renders offline, drums, keys and takes included, and downloads as a proper .wav named after your project.",
    },
    {
      title: "999 Studio gets its own app 📱",
      body: "Like Gram and Drive before it, 999 Studio ships as its own standalone app — its own black-and-red 999 icon, name and start screen, booting straight into the studio and staying there. The unsigned IPA pipeline is prepared with this release; the build publishes to the GitHub releases page as soon as its workflow and icon are uploaded.",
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
