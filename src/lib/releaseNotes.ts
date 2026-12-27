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
  version: "1.105.0",
  items: [
    {
      title: "999 Studio: join a song with a six-digit code 🔑",
      body: "Working on a song with someone is now six digits away. In the song, open Work on this song together and choose Code: the studio shows a six-digit code that works for 15 minutes. Your friend opens 999 Studio, taps Join with a code on the projects screen and types it in. They are on your song as soon as the digits match, and you are told the moment they are in. From there you can both record at the same time, edit and delete, and each of you sees the other's changes within a couple of seconds.",
    },
    {
      title: "999 Studio: invite your Nexus friends 🤝",
      body: "The same sheet now lists your Nexus friends. Tap Add next to a friend and the song shows up under Shared with you in their 999 Studio. Anyone else can still be found by username, and the invite link is still there under Link.",
    },
    {
      title: "999 Studio fits every iPhone 📱",
      body: "The studio now fills the screen properly on every iPhone, from the smallest to the largest, upright or turned on its side. Turn your phone and the song sits on the left with the panel beside it, and Play and Record move into the top bar. Nothing hides under the notch or the home bar any more, the projects screen scrolls with your finger, small phones show more of the song, and the switches and mixer buttons are bigger under a thumb.",
    },
    {
      title: "999 Studio in deep space 🌌",
      body: "999 Studio has a new look: a purple spiral galaxy behind every screen, deep-violet surfaces, and buttons that light up and give way when you press them. Small animations answer what you tap: sheets slide up, a new effect lands in the chain, and a ring of light breathes round Play while your song plays. In a song the sky holds still, so nothing moves behind your work. If your device is set to reduce motion, the animations stay off.",
    },
    {
      title: "999 Studio: your effects as a chain 🎛️",
      body: "Effects now shows a track's effects as a row of tiles, in the order the sound passes through them. Tap a tile to open it, switch it off without losing its settings or remove it, and tap + to add one. The EQ draws its curve: drag a point up or down to shape the sound. Two new effects join the chain: Noise remover quiets the room between phrases, and De-esser turns harsh “s” sounds down.",
    },
    {
      title: "999 Studio: AutoPitch has its own tab 🎤",
      body: "Select a voice track and open AutoPitch. Pick a style, then choose the key and scale for that track, or tap the twelve note keys to say exactly which notes your voice is pulled to. Learn key listens to what you recorded and suggests a key, and Detune shifts the tuning by up to half a semitone for a beat that isn't at standard pitch.",
    },
    {
      title: "Dictation types what you say ✍️",
      body: "Voice typing no longer translates. Pick Hungarian, speak Hungarian, and Hungarian is typed. The red message about translation not being set up is gone with it, because dictation has nothing to translate any more.",
    },
    {
      title: "Your words appear as you speak ⚡",
      body: "What you say goes into the message box while you are saying it, and is tidied when you pause. You can type by hand in between, Undo takes back the last thing you said, and nothing is sent until you tap Send.",
    },
    {
      title: "999 Studio: Yeat, Juice WRLD, Nettspend and OsamaSon style presets 🎚️",
      body: "Four vocal chains to start from. Yeat style and Juice WRLD style are in the built-in presets; Nettspend style and OsamaSon style are in the library, under Shared. They are our own settings in the spirit of those sounds, not made with or endorsed by the artists, so tune them to your voice and save your version.",
    },
    {
      title: "999 Studio: bring a preset in from BandLab 📥",
      body: "BandLab shares presets only as links that open inside BandLab, so 999 Studio can't read one. Instead, type or paste the effects the preset uses (for example “AutoPitch hard, EQ bright, compressor heavy, reverb hall 40%”) and 999 Studio builds the chain, shows what each line became and saves it to your presets. Effects → Preset → Mine → Bring one in from BandLab or another app.",
    },
    {
      title: "56 dictation languages 🌐",
      body: "Sixteen more: Amharic, Armenian, Bengali, Georgian, Gujarati, Kannada, Khmer, Lao, Malayalam, Marathi, Nepali, Sinhala, Swahili, Tamil, Telugu and Urdu. Which ones you get depends on your device, and Settings → Chat → Voice typing shows the list. A language your device doesn't have appears with a cloud when speech recognition is switched on for the Nexus server: what you say in it is sent there to be recognised, a phrase at a time, and the listening panel says so.",
    },
    {
      title: "Translate any message, on any device 🌍",
      body: "Translate now works in the iPhone app and in every browser, not only in Chrome on a computer. A Translate link appears under messages written in a language that isn't one of yours; tap it and the translation shows under the message. Nothing is sent anywhere until you tap. Where your device has no translator of its own, the message goes to the Nexus server to be translated; if the server has no translation set up either, the Translate controls are simply not shown. You can turn the link off in Settings → Chat.",
    },
    {
      title: "Read aloud 🔊",
      body: "Hold a message and choose Read aloud (on a computer, point at the message and use the speaker button). It is read in the language it is written in, with your device's voice for that language. Choose it again to stop.",
    },
    {
      title: "Hold the mic to talk 🎙️",
      body: "Keep the dictation mic held and it listens until you let go; a tap still switches it on and off, and so does Alt+M on the keyboard (Control+M on a Mac). The mic shows when a chat has its own dictation language. Voice notes and call captions follow your languages too, Polish (the wand in text formatting) can translate your draft before you send it, and spoken punctuation now also works in Portuguese, Dutch and Polish.",
    },
    {
      title: "999 Studio: chords, bass lines and rhythms in a tap 🎹",
      body: "Open a pattern and tap Tools. Write one of twelve chord progressions in your song's key as chords, an arpeggio or a bass line, then humanize it, fit it to the key, make it legato or reverse it. In the step sequencer, spread a drum's hits evenly across the bar, shift a row a step, or copy bar one over the rest.",
    },
    {
      title: "999 Studio: MIDI export 🎼",
      body: "Export → MIDI file saves your notes as a standard MIDI file, with the tempo and time signature, drums on the drum channel and each instrument on its own track, so a song can continue in another music program.",
    },
    {
      title: "Voice typing chooses the language for each chat 🎙️",
      body: "On Auto the dictation mic picks the language for each chat: the one you chose there last, the language of what you have already typed, or the language you write in that chat, and the panel tells you which and why. One tap switches between your own languages; the full list is one tap further. Speech recognition cannot tell which language is being spoken, so Nexus chooses it for you rather than detecting it.",
    },
    {
      title: "Dictation that behaves ✍️",
      body: "Words land where your cursor is, also after a draft comes back. Undo takes back the last dictated words. With Spoken punctuation on, saying “comma”, “question mark” or “new line” types them (English, Hungarian, German, Spanish, French, Italian). Send ends dictation and leaves the box empty, and a recognizer that keeps failing turns itself off and says why. In the iPhone app only the languages Apple's recognizer has on your phone are offered.",
    },
    {
      title: "999 Studio 2.0: write the whole song 🎛️",
      body: "999 Studio grew from a loop machine into a full studio at nexusproject.cc/daw/app and in its iPhone app. Songs are as long as you want: arrange parts on a timeline, move and trim them, split at the playhead, loop a section, undo anything. Projects from the first version open as they were.",
    },
    {
      title: "AutoPitch and automation 🎤",
      body: "AutoPitch tunes a recorded take to your song's key, from a gentle Natural to Hard tune, Robot, Duet and Octave, with strength and speed knobs. Automation lanes let you draw volume, pan, filter, reverb and delay moves across the song, and the export follows them.",
    },
    {
      title: "25 instruments, six drum kits, 49 loops 🥁",
      body: "Keys, plucks, leads, pads, basses and winds, six kits of sixteen pads each, and loops in nine styles from Trap to Reggaeton that follow your song's key and tempo. Start from a 16-bar sketch in any style, play from the screen, your computer keyboard or a MIDI keyboard, and edit every note in the piano roll.",
    },
    {
      title: "Record vocals and guitar in time 🎙️",
      body: "Takes are captured as full-quality audio and placed where you played them, with a count-in, a metronome and an input meter. Trim, fade, reverse, transpose and normalize a take, and run it through 26 effect presets for voice, guitar, bass, keys and drums.",
    },
    {
      title: "Your own presets, and sharing them 💾",
      body: "Save a whole effects rack under a name: AutoPitch, EQ and every other effect in one preset, ready for any track. Send a preset to a Nexus user, list it in the library for everyone, or share it with a link.",
    },
    {
      title: "Work on a song together 👥",
      body: "Add Nexus users to a song by username or send them an invite link. Everyone works on the same song, changes reach the others within a couple of seconds, you see who is in the song with you, and undo only takes back your own steps.",
    },
    {
      title: "Mix, master and export 🎚️",
      body: "A mixer with EQ, compression, drive, chorus, delay and three reverbs on every track, and six mastering presets on the way out. Export WAV (16 or 24-bit) or MP3, stems for mixing elsewhere, or a project bundle to carry a song to another device. On iPhone the file goes through the share sheet, so you can save it to Files or send it on.",
    },
    {
      title: "Publish to Cutroom 🔗",
      body: "One button renders your song, puts it in your Cutroom and gives you a listen link to share.",
    },
    {
      title: "Where your songs live ☁️",
      body: "Projects, recordings and presets are saved on the device you're using, per account, so someone else signing in on the same browser never sees them. They are kept in your Nexus account too, so they open on your other devices, on the web and in the iPhone app; working on a song together and sharing presets build on that. Offline, the studio carries on with what is on the device and catches up when you are back, and a project bundle still moves a song with its recordings by hand.",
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
