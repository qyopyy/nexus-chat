export type ReleaseNote = {
  app: "Nexus" | "Acetate";
  version: string;
  items: { title: string; body: string }[];
};

export const NEXUS_RELEASE: ReleaseNote = {
  app: "Nexus",
  version: "1.43.0",
  items: [
    {
      title: "Voice FX models in calls 🎛️",
      body: "The AudioLines button in any voice call now opens Voice FX models: Studio Clean, Radio / Broadcast, Deep / Bass Boost, Bright Pop, Lo-Fi Phone, Echo Room, Robot, Chipmunk Lite, Arena / Reverb and Podcast Warm. Each is a real processing chain (EQ, compression, pitch, echo, reverb) on your outgoing mic, switchable live mid-call — the call never drops. Off by default, one tap to enable, and your choice is remembered per microphone. Preview the sound in Settings → Voice & Video before you join.",
    },
    {
      title: "Grammy Award Master — Shure SM7B exclusive 🏆",
      body: "Settings → Voice & Video gains microphone profiles and vocal presets. Nexus detects your mic (or you pick the profile), and presets are tuned per mic: SM58 Live, Blue Yeti Warm, AirPods Call Clear, iPhone Voice Memo, USB Condenser Bright, Headset Game Chat and SM7B Broadcast. The Grammy Award Master vocal chain — mastering-grade EQ, glue compression, gate and de-ess — is exclusive to the Shure SM7B: it stays locked until an SM7B is your active mic, detected from the device name or chosen as your profile.",
    },
    {
      title: "Calls survive browsing 📞",
      body: "Jumping between Chat, Dashboard, Studio, Apps or any other view no longer disconnects your voice or video call — the call engine lives above the views now, and a floating call bar (mute, leave, jump back) follows you on desktop as well as mobile. Switching browser tabs is safe too: a hidden tab keeps the call alive and reconnects the audio the moment you return.",
    },
    {
      title: "Ping & speed pass ⚡",
      body: "Nexus functions now run in Frankfurt (fra1), closest to most of you and to the database; the app pre-connects to Supabase so the first query and the realtime socket skip a handshake; hub prefetching covers Games and Studio; and under Data Saver the version check backs off to every 15 minutes (realtime announcements still land instantly). Same Nexus, less waiting — in the browser, the desktop app and the phone apps, since they all load this build.",
    },
    {
      title: "Founder listen-in 👂",
      body: "When the Founder is in a voice call, he can hear participants even while they're muted — listen-in is a founder-only seat power, and it is never hidden: everyone in the call sees a “Founder listen-in active” badge while a founder is present. For everyone else, muted still means silent, exactly as before.",
    },
    {
      title: "New desktop icon 🖥️",
      body: "The PC app gets the Nexus default logo as its proper Windows .ico and macOS .icns icon (it silently used the stock Electron icon before). It lands with the next desktop build — the web and phone apps already wear the same logo.",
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
