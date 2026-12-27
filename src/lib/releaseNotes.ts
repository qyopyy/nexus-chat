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
  version: "1.106.0",
  items: [
    {
      title: "First steps: a tour that takes you there 🧭",
      body: "New to Nexus? Home now opens with First steps — a progress ring and one clear next step at a time: set an avatar, join a server, say hi, add a friend. Each step's button takes you straight to the place it happens. The first-week checklist still tracks everything behind it.",
    },
    {
      title: "GRINCH is in the spotlight 🎄",
      body: "The Christmas drop from kicsiden, Martin & mxteen is featured on Home and at the top of search while it's fresh: play it on Spotify, or jump to its synced lyrics in Genius search. Dismiss it and it's gone for this release.",
    },
    {
      title: "TestFlight invites with a QR code 📱",
      body: "Apps → Invite testers now shows a QR code for each TestFlight invite — point a phone camera at it to join — plus copy-ready bio text with the link, ready to paste anywhere.",
    },
    {
      title: "Undo send ⏪",
      body: "Text messages now wait 5 seconds before they really send, with an Undo button counting down above the composer. Tap it and the text is back in the box. Change the wait — or turn it off — in Settings → Chat. Attachments, effects and commands still send immediately.",
    },
    {
      title: "999 Studio: arrange with sections 🧱",
      body: "A Sections lane under the timeline ruler: mark Intro, Verse, Hook and more, rename them, drag their edges by typing bar numbers, and loop a whole section in one tap. Sections are saved with the project.",
    },
    {
      title: "999 Studio: chop a sample to pads 🔪",
      body: "The new Chop tab slices any audio file into 8 equal pads. Preview each slice, tune it up or down in semitones, then add the chops to your project as a track you can move, trim and mix like any take.",
    },
    {
      title: "999 Studio: 808 glide 🎚️",
      body: "The instrument knobs gain Glide: notes that touch slide into each other instead of re-triggering — the classic 808 slide. Off by default; turn the knob and adjacent notes melt together, in playback and in exports.",
    },
    {
      title: "999 Studio: history & share 📜",
      body: "Every project keeps its last 10 saves on this device: open a project's menu → History to restore an earlier version (restoring keeps the version you left, too). The same menu can share the project as a file through the share sheet — recordings stay on the device, and the menu says so.",
    },
    {
      title: "Genius: countdown cards & karaoke clips 🎤",
      body: "A release countdown on a Genius page now has a Share card button — a story-size image with the title, artist and the ticking countdown. And while a song with synced lyrics plays, the new clip button records a 15-second vertical karaoke clip of the current lines, ready to post.",
    },
    {
      title: "Voice-note effects 🪄",
      body: "Before you send a voice note, tap the wand: Natural, Deep, Chipmunk, Robot or Echo. The effect is rendered into the note itself, so it sounds the same for everyone — the picker says that's permanent before you send.",
    },
    {
      title: "Chat folders show what's unread 🔢",
      body: "Folder chips on mobile and folder tabs on desktop now carry unread counts, so a quiet folder stays quiet and a busy one shows it. Muted chats don't count.",
    },
    {
      title: "A welcome for the server-less 🏠",
      body: "If you haven't joined any server yet, Home explains what servers are and offers the two ways in: browse the ones that exist, or create your own. No fake official server — just the real doors.",
    },
    {
      title: "Safer demo, kinder crashes, honest network 🛡️",
      body: "The public demo account no longer sees any staff surfaces. If the app ever crashes, the new full-screen boundary offers Reload and a Copy diagnostics button (no messages or secrets in it). And on a slow connection a small pill tells you what's happening — messages queue and send on their own when it improves. Empty screens across Chats, Drive, Games and Genius got proper designed states, too.",
    },
    {
      title: "One kind ask about notifications 🔔",
      body: "The first time notifications come up, Nexus now explains what they're for before the system prompt appears — the real prompt only fires when you tap Turn on. Miss it and the quiet card in Chats remains as a second chance.",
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
