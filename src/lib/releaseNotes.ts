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
      title: "Translation fails quietly now 🌍",
      body: "When the translation service can't answer, Nexus used to keep asking — hundreds of failed requests and a wall of errors. Now it asks twice, then pauses, tells you plainly in the language picker (“Translation is unavailable — showing English”), and retries by itself later. A Retry button is there when you want it sooner.",
    },
    {
      title: "The iPhone launch card 🚀",
      body: "What's New now carries the launch state honestly: the iOS app is in review with Apple, set to release the moment it's approved — and the TestFlight public beta is one tap away if you can't wait.",
    },
    {
      title: "A reviewer tour for the demo account 🧭",
      body: "The shared demo account (the one in the App Store review notes) now opens to a guided tour instead of the new-user checklist: try a conversation, report & block, make a call, and see in-app account deletion — the four things a reviewer checks.",
    },
    {
      title: "GRINCH spotlight: week 2 🎄",
      body: "The GRINCH spotlight rotates in its second week: new copy, a pink accent, and a prompt to clip your favourite 15 seconds with the karaoke share clip and send it on.",
    },
    {
      title: "Nexus Write says when AI isn't set up",
      body: "Write's AI tones and deep review now check the server first and disable themselves with an explanation when the AI key isn't configured — no more buttons that only fail when tapped. The on-device checker never gates and works fully either way.",
    },
    {
      title: "The Guide stays quiet too",
      body: "The Nexus Guide's answer translations ride the same failure guard: while translation is down, the Guide answers in English without spending a request per message.",
    },
    {
      title: "Huge photos stop eating storage",
      body: "A photo over 20 MB used to skip compression entirely and upload at full size. It now shrinks to a 2048-pixel WebP when that's smaller — faster to send, cheaper to store. Your HD originals setting still wins: HD photos upload untouched.",
    },
    {
      title: "Images load from your device, not the cloud",
      body: "Avatars, attachments and covers you've already seen are kept in a small on-device cache and paint instantly next time, refreshing quietly in the background — less repeat downloading while the storage org is over quota. Signed links are never cached.",
    },
    {
      title: "Chat memory stays lean",
      body: "The in-app cache of recently opened chats is capped at the twelve newest conversations; older ones simply refetch their latest page when you open them. Long sessions on a phone stop accumulating every chat you ever opened.",
    },
    {
      title: "Realtime channels audited",
      body: "Every live channel in the app was checked for clean-up on close: all of them unsubscribe properly, and the two intentional always-on ones (Live Control and the radio) are now pinned by a guard test so a future channel can't leak a subscription.",
    },
    {
      title: "Admin: which services are wired up",
      body: "Nexus Health now shows an Upstreams card — AI, GIFs, YouTube extraction, email and the call relay — each with what breaks while it's missing and the exact fix. Presence only: the server reports whether a key exists, never its value.",
    },
    {
      title: "Admin: storage at a glance",
      body: "Health also carries a storage summary now: total stored, file count, the biggest buckets and how many members hold files — with the Supabase quota deadline (2027-01-08) in view. The deep tools stay in Admin → Storage.",
    },
    {
      title: "Calls are ready for short-lived relay credentials",
      body: "The app can now fetch short-lived TURN credentials from the server (they expire within the hour) and prefers them over the long-lived one bundled in the app. The server side switches on when the founder sets the TURN secret — until then, calls work exactly as before.",
    },
    {
      title: "Admin: the TURN card tells the truth",
      body: "Health's call-relay card says plainly which state calls are in — short-lived credentials, the long-lived shipped credential (with the four exact steps to retire it), or no relay — so the known risk stays visible instead of buried.",
    },
    {
      title: "A coach for bad connections",
      body: "When a call partner's connection stays bad — high packet loss or jitter across several seconds — a one-time tip appears in the call with a button that turns on low-bandwidth mode, the thing that usually fixes it. Once per person per call; it never nags.",
    },
    {
      title: "Realtime Replay: parked, on the record",
      body: "The Realtime Replay prototype stays switched off, and the readiness doc now records why: missed messages already resync on reconnect, replay would only cover ephemeral typing signals, and its database-policy checks were never run live. A new guard test also pins the Supabase client version Replay would need.",
    },
    {
      title: "The old controller glyph is gone",
      body: "Push notifications, favicons, the Drive app and the share pages pointed at an old teal game-controller icon. They all use the Nexus “N” artwork now — the same icon as the iPhone app.",
    },
    {
      title: "TestFlight invites say what to try",
      body: "The invite QR card now lists what's new in the current release, so a tester scanning the code knows what this build is about before installing.",
    },
    {
      title: "Founder launch checklist",
      body: "The Founder tab opens with a launch checklist: App Store review state, the TestFlight bridge, the Supabase quota countdown, the AI and YouTube keys, and the TURN rotation — each row with its status and the exact next step.",
    },
    {
      title: "Under the hood",
      body: "Twenty review-week hardening changes, 2,400+ automated tests, no database migration, no new server secrets. Gentle Updates as always: nothing reloads until you refresh.",
    },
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
