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
  version: "1.98.0",
  items: [
    {
      title: "Four new games: Blackjack, Word Ladder, Word Search & Mini Crossword 🃏",
      body: "Blackjack deals you against the dealer with a 100-chip bankroll, doubling down and proper 3:2 blackjack payouts. Word Ladder climbs from COLD to WARM one letter at a time against par. Word Search hides ten words in a letter grid — drag to find them. Mini Crossword brings three small themed grids with a check button. All four keep local bests and join the online leaderboards.",
    },
    {
      title: "Star messages and mark chats as unread ⭐",
      body: "Long-press any message and tap Star to keep it — your starred messages for a chat live in the chat header's menu, one tap jumps straight to them. And when you want a reminder to come back to a chat, mark it as unread: right-click it on desktop or use the long-press menu on mobile. The badge stays until you open the chat.",
    },
    {
      title: "Ban appeals are real now ⚖️",
      body: "Permanently banned accounts get an appeal form right on the banned screen — explain your side, staff read it in the new Admin → Appeals inbox and mark it reviewed or dismissed. One open appeal at a time, and reviewing never unbans by itself: staff still unban from Members when an appeal convinces them.",
    },
    {
      title: "999 Studio projects travel + Genius release countdowns 🎛️",
      body: "999 Studio can now export projects (one or all) as JSON and import them on another device — patterns, notes and mixer settings travel; recorded takes stay on the device that recorded them, and the screen says so. Genius pages gain a release countdown: set a title and date in the editor and your profile shows a live countdown card that flips to OUT NOW on release day.",
    },
    {
      title: "Import .lrc files into Genius 🎤",
      body: "The Genius editor takes .lrc and .txt files now — pick one or drop it on the lyrics box. Timed lines arrive already synced and the file's title/artist headers fill the song fields, exactly like pasting LRC text.",
    },
    {
      title: "Profile glow-up: gradient Pack 2, Sparkle & Outline names, completion meter 🎨",
      body: "Banners get a second gradient pack with three-stop gradients (plus a mid-colour picker for your own blends). Names get two new effects — Sparkle, an animated glitter clipped to your letters, and Outline, a clean hollow stroke. And Settings → My Account now shows a profile completion meter with a hint for every missing piece.",
    },
    {
      title: "Staff tools: AutoMod packs, note templates, bulk reports, watchlist 🛡️",
      body: "Server AutoMod gains one-tap preset packs (Scam & phishing, Spam classics, Slurs & harassment) that merge into your word list. Staff notes get six one-tap templates, the report queue gets checkboxes with bulk resolve/dismiss, and Ops gains a staff watchlist with live open-report counts per watched member.",
    },
    {
      title: "Power Desk: Paycheck Lab, Energy Cost Lab, invoice PDFs 💸",
      body: "Paycheck Lab turns an hourly rate and schedule into weekly, monthly and yearly take-home estimates with an overtime split. Energy Cost Lab prices any appliance from watts and hours. And Studio invoices can now be downloaded as a proper PDF with your business name on it.",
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
