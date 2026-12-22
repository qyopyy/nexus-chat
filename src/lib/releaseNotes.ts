export type ReleaseNote = {
  app: "Nexus" | "Acetate";
  version: string;
  items: { title: string; body: string }[];
};

export const NEXUS_RELEASE: ReleaseNote = {
  app: "Nexus",
  version: "1.42.0",
  items: [
    {
      title: "Updates now wait for you — no more surprise refreshes 🔄",
      body: "Nexus used to refresh itself the moment a new version landed — even mid-conversation, and it could drop you out of a voice call. Not anymore. When a new version is ready you get a quiet pill: “Update available — refresh when ready”. Nothing reloads until YOU tap Refresh (or refresh the page yourself). During a voice or video call, a screen share, a recording, or while a file is uploading or a message is still sending, the update doesn't even ask — it waits silently and only shows the pill once you're free. Checking for updates by hand now tells you honestly if one is waiting for a quieter moment.",
    },
    {
      title: "Word Grid — a daily five-letter duel 🟩",
      body: "Games → Word Grid: guess the day's five-letter Nexus word in six tries with green/yellow feedback and a proper on-screen keyboard. Everyone gets the same word each day, and a fresh puzzle lands at midnight. Wins feed your game scores like every other Nexus game.",
    },
    {
      title: "Pixel Logic — picture crosswords 🖼️",
      body: "Games → Pixel Logic: classic nonogram puzzles — fill the cells the number clues describe and a picture appears (heart, music note, rocket, skull, crown). Fill or mark mode, three mistakes ends the run, and finishing faster scores more.",
    },
    {
      title: "Color Flood 🌊",
      body: "Games → Color Flood: flood the whole board from the top-left corner in 22 taps or fewer. Pick your colour, watch the flood spread, and plan two moves ahead — the fewer taps, the bigger the score.",
    },
    {
      title: "Type Rush — how fast are your fingers? ⌨️",
      body: "Games → Type Rush: type real Nexus-flavoured passages against the clock with live words-per-minute and accuracy. Clean fast runs score big; sloppy ones don't — backspace is allowed, pride is not.",
    },
    {
      title: "Daily Challenge in the Games hub 🏆",
      body: "The Games hub now opens with a Daily Challenge card: one featured game a day on a rotating roster, a Play button, and a streak flame that counts the days you've shown up. Today's challenge is marked done the moment you play it from the card.",
    },
    {
      title: "Countdowns in Power Desk ⏳",
      body: "Power Desk → Plan: countdowns for releases, gigs and birthdays with big day numbers and get-ready milestones (30 days out, a week out, tomorrow, today!). Saved on your device, sorted soonest-first.",
    },
    {
      title: "Song structure planner 🧱",
      body: "Power Desk → Create: stack Intro / Verse / Chorus / Bridge / Drop sections, drag the order around, and see the energy curve and the exact runtime at your BPM before you bounce. A verdict line tells you if the shape runs long or lacks a chorus.",
    },
    {
      title: "Practice journal 🎹",
      body: "Power Desk → Create: log practice and production sessions with minutes and a focus, and watch the weekly chart, totals and your day streak grow. Small sessions count — the streak only cares that you showed up.",
    },
    {
      title: "Debt payoff planner 🧨",
      body: "Power Desk → Money: list your debts and a monthly budget, then compare Avalanche (kill the highest interest first) vs Snowball (quick wins first) — payoff order, months to debt-free, and total interest for each path, side by side in one plan.",
    },
    {
      title: "Decision maker ⚖️",
      body: "Power Desk → Everyday: stuck between two release dates, distributors or setlist orders? Give each option pros, cons and a gut score, see the weighted ranking — or spin the deterministic wheel when the numbers tie.",
    },
    {
      title: "Stopwatch & laps ⏱️",
      body: "Apps → Stopwatch & laps: a precise stopwatch with lap splits and fastest/slowest highlighting — for timing takes, drills and soundcheck turnarounds.",
    },
    {
      title: "Sound meter 🔊",
      body: "Apps → Sound meter: measure how loud the room is with your phone's mic — a live dB estimate with a peak hold and plain-English labels (Conversation, Club, Hearing risk). Handy for comparing rehearsal spaces; audio never leaves the device, and it's an estimate, not a calibrated meter.",
    },
    {
      title: "Focus sounds 🌧️",
      body: "Apps → Focus sounds: mix generated rain, deep rumble, soft hiss, wind and hum tones to mask a noisy room while you write or mix. Four presets (Rainy studio, Deep focus, Night train, Cafe air), per-layer sliders, and everything is generated on-device — nothing streams.",
    },
    {
      title: "Interval timer 🔁",
      body: "Apps → Interval timer: warm-up, work and rest rounds with phase beeps and a big phase readout — workouts, studio drills and vocal exercises. Beeps only ever sound after you press Start.",
    },
    {
      title: "Copy a link to any message 🔗",
      body: "Long-press (or open the actions of) any message → Copy link to message. Opening the link lands right in that conversation with the message jumped to and highlighted. Links only work for people who can already open the chat — they carry the message id, never access.",
    },
    {
      title: "Wallpaper presets for chats 🎨",
      body: "Chat wallpaper menu → Presets: six curated scenes — Midnight, Sunset, Forest, Ember, Sakura and Mono — rendered on your device and shared with everyone in the chat, just like an uploaded photo. They sit alongside Set from URL, Upload and Generate with AI.",
    },
    {
      title: "Dormant members watch 🌙 (Admin)",
      body: "Admin Panel → Ops: established accounts whose presence has gone quiet for 7+ days, dormant at 14+, and ghosts with no presence record at all — so staff can check in before members churn. Read-only, like every Ops tool.",
    },
    {
      title: "Shift notes 📝 (Admin)",
      body: "Admin Panel → Ops: timestamped handover notes next to the shift briefing. Notes stay on the staff device and are folded into the Copy handover briefing text automatically, so context survives the shift change.",
    },
    {
      title: "Accessibility pack ♿",
      body: "Settings → Appearance → Accessibility pack: Underline links (message links always underlined, not just coloured), Strong focus ring (a thick high-contrast outline for keyboard and switch navigation), and Reduce transparency (solid panels instead of glass blur, so text stays readable over busy wallpapers). They combine freely with Reduce motion and sync with your appearance like everything else.",
    },
    {
      title: "Wump map moves with one finger 🗺️",
      body: "The Wump map no longer asks you to hold two fingers down to move it. One finger pans, a pinch zooms — like every other map on your phone. The change applies to the Wump map everywhere it appears, in normal and car mode alike.",
    },
    {
      title: "Bus & rail checks inside Wump 🚆🚌",
      body: "Wump has a new Bus & rail panel: type two stations or towns and get real journeys from menetrendek.hu, split clearly into Rail and Bus with filter chips (All / Rail / Bus / Direct), journey times, changes, fares, and colour-coded legs so you can see exactly which train or bus each part rides. Departure boards on Nexus Map are grouped the same way — Rail first, then Bus & road — with the next departure highlighted, skeleton loading, and a proper Try again button when the timetable doesn't answer.",
    },
    {
      title: "Recent routes + favourite stops ⭐",
      body: "Every route you check — in Wump or in the Nexus Map journey planner — is remembered under Recent routes, so the trip home is one tap away. On any stop's departure board, tap 📌 Save stop and that stop joins your favourite stops in Wump, where each one expands to its next departures with the soonest ride marked Next. Saved paths in Wump also load more gracefully now, with skeletons while they fetch and a friendly empty state.",
    },
    {
      title: "Nexus Teams are here 🏆",
      body: "Apps → Teams: create a crew with a name, colour and emoji, and it gets its own 4-digit invite code and vanity link — nexusproject.cc/team/CODE. Anyone with the code joins instantly. Owners and admins can send invite DMs to friends (pick from your friends list or send to all of them): each friend gets a team card with a Join button right in your DM. Blocks and DM privacy are always respected, invites are capped per send, and strangers can't be spammed — the picker only offers friends. Teams have roles (owner / admin / member), a pinned announcement, member management, a regenerable code, and a team badge on your profile. Until the one-time server setup lands, teams are kept on your device and sync afterwards — invite DMs send for real either way.",
    },
    {
      title: "Add friends by ANY of their usernames 👥",
      body: "People own extra usernames besides their main one — and Add Friend finally honours all of them. Type or paste any of someone's names (even a full profile link) and the request goes to the real account; when an extra name matched, you'll see “via @alias”. The Add Friend tab now searches as you type across main names, extra names and display names, with the matched name shown on every result. Settings → Account → Usernames also got a live availability check when you claim a new name — taken, reserved and invalid names are flagged before you save, not after.",
    },
    {
      title: "Server Settings ⚙️",
      body: "Servers get a real Settings tab (server menu → Server Settings, or Server Hub → Settings): name, description and accent colour in one place, the Listen Together music toggle, join & member-permission prefs — including “Members can create invites”, which actually hides Invite People for regular members when off — a join-mode policy, and the owner danger zone. It sits alongside the existing Look, Invites, Roles, AutoMod and Onboarding tabs instead of replacing them.",
    },
    {
      title: "Glow names fixed + 4 new name animations ✨",
      body: "The Glow pulse username no longer shows a white bar under the name while it pulses — the pulse is now a glyph-shaped drop-shadow glow in your name colour, with no box behind the text on any surface (Me tab, chat, profile card). Four new animations join Gradient shine, Glow pulse, Rainbow and Bounce: Wave (letters ripple one by one), Neon flicker (a real neon-sign flicker), Shimmer sweep (a light band sweeps your colour) and Aurora flow (a slow multi-colour drift). The colour palette grows by 8 (crimson, royal blue, ice blue, violet, toxic green, sunset orange, rose, mint) and there are 6 two-colour gradient fills — Blood Moon, Royal Ice, Sunset Drive, Toxic Violet, Rose Gold, Mint Circuit. Glow and Neon take their colour from your colour or gradient start. Settings → Account → Username style. Animations still respect Reduce motion and Lite mode.",
    },
    {
      title: "Two new dark glow themes: Pentagon Black-Red + Obsidian Black-Blue 🖤",
      body: "Settings → Appearance → Glow: Pentagon Black-Red is near-black everywhere with deep red accents and a slow animated red glow breathing in the background; Obsidian Black-Blue is the same black base with electric blue accents and an animated blue glow. Picking either theme switches its glow background on with it, and your choice sticks like any other theme. The glow pauses under Data Saver, stops under Reduce motion, and Lite performance mode keeps it still.",
    },
    {
      title: "Nexus Drive: Email a copy 📧",
      body: "Every file in Nexus Drive now has Email a copy in its ⋯ menu: type an email address and the file is on its way. Files up to 10 MB arrive as a real attachment; bigger files are emailed as a download link that works for 7 days (a normal share link, so it shows in the file's links and can be turned off). Each file keeps a list of the copies you've sent — who, when, and whether it went as an attachment or a link. Only your own files can be emailed, and sending is rate-limited. One honest note: email runs on the same provider as Nexus support mail, so if the server's email key isn't set, Drive says email isn't switched on yet instead of pretending to send.",
    },
    {
      title: "AirPods & headphone audio, a real EQ, and a mastering preset 🎧",
      body: "Acetate's player now has a 10-band equalizer with presets — Flat, Bass Boost, Vocal, Treble, Phonk, Hard Techno, Lo-fi — plus Grammy Award Master, a mastering-style chain with a polished curve, glue compression and makeup gain. Sliders make any preset yours; Save my curve keeps it. A new Audio section detects what you're listening on (AirPods Pro get their own profile, suggested automatically when a Bluetooth mic is detected) with loudness normalization and a spatial room effect. Honest note: noise cancelling and transparency are controlled by your AirPods/iPhone — iOS gives no app or website a switch for them.",
    },
    {
      title: "Acetate: folders, better projects, 100 MB WAVs 🎚️",
      body: "Organise cuts into nested folders (Vocals/Live) — create, rename and delete folders from the library, tap one to filter, and move songs from the track editor. Projects can be renamed and re-typed (project/album/playlist) right from their card menu. WAV masters can now be up to 100 MB per file: big WAVs upload in parts and play back whole, never re-encoded.",
    },
    {
      title: "Nexus Drive grows up 🗄️",
      body: "Drive is more Proton-style: share links can carry your own page background (gradient presets, a custom two-colour gradient, or an image link) on top of the existing password, expiry, download caps and view-only options. File lists show real thumbnails — GIFs animate, videos show their first frame — GIFs play inline, and uploads are sturdier: if registering a finished upload hiccups, Drive retries instead of throwing the file away.",
    },
    {
      title: "Christmas Gifts, Nexus Health + a pro Studio 🎁",
      body: "Apps → Christmas Gifts is a daily Advent calendar: open one door every day of December for Premium days (up to a full week on the big days) plus a one-of-a-kind emoji token with a rarity tier (Common → Mythic) and its own serial ID, all kept in your token inventory. Missed a day? Doors stay open — catch up anytime. Admins can send Christmas presents (Premium days + rarity tokens) to any user from the Admin Panel, unlimited, and every present is audit-logged. Staff also get a Nexus Health panel (Admin Panel → Health): server uptime, domain ping, database status, online users, total users and messages, auto-refreshing every 30 seconds. And the Studio got a professional dashboard: stat cards for subscribers, views, watch time, videos and live releases, a cleaner sidebar, and a mobile drawer that closes properly and never clips the page behind it.",
    },
    {
      title: "Softer welcome + smarter mic detection 🎙️",
      body: "The “Welcome back, boss” voice and welcome jingle now play at half volume by default — tune them with the new Welcome volume slider in Settings → Sound FX & voice (50% unless you change it). Microphone detection is much better too: Settings → Voice shows your detected input and what kind it is (Bluetooth, USB, headset, built-in), Default follows your system route so AirPods and Bluetooth headsets are picked up automatically, and you get a notice when a Bluetooth mic connects or drops mid-session. The voice recorder shows which mic is live while you record. On iPhone, iOS still chooses the output route (speaker vs Bluetooth) itself — Nexus now says so instead of pretending.",
    },
    {
      title: "Link shortener + microphone fix 🔗🎙️",
      body: "Apps → Link shortener turns any long link into a short nexusproject.cc/s/ link: one tap to copy, your link history, live click counts, and delete anytime. Only http(s) links can be shortened, and Nexus links can't point at other Nexus links. Voice messages also got a proper microphone fix: a recording that failed used to leave the mic captured, so every retry failed with the same vague error — failed starts now release the mic, and errors say what's actually wrong (permission off, mic busy in another app, no mic found, or an unsupported browser) instead of 'check the connection'.",
    },
    {
      title: "Search everything, mention anyone 🔎",
      body: "Global search is rebuilt: Postgres now finds matches across all your chats and channels (not just recent ones), with All / Links / Files filters and a People section — tap a person to open your DM or filter results to just their messages. In any chat, type @ and pick from the autocomplete list to mention someone. The emoji picker has Favorites now (right-click an emoji to pin it), long chats get a First unread jump button, pressing ? anywhere opens a keyboard shortcuts hub, and your Me tab shows your daily activity streak — open Nexus every day to keep the 🔥 going.",
    },
    {
      title: "Links & long messages fit your screen 🔗",
      body: "Long links no longer push message bubbles off the side of your phone. Links now show a short, readable label — the site name plus the end of the address (drive.google.com/…/view) — while tapping still opens the full link. Long words, file names, quoted replies, images and attachment cards all wrap or shrink inside the bubble on every screen size, especially iPhone widths, and chat list previews truncate cleanly instead of overflowing.",
    },
    {
      title: "Networking + major stability update 🛜",
      body: "Nexus now handles bad connections properly. Write messages while offline and they queue on your device — you'll see them marked Queued — then send themselves when you're back, with automatic retries. Settings → Network has a new Connection center: live status, network type, Nexus ping (with a Test button), realtime state, and a one-tap diagnostics copy for support that never includes message contents or secrets. Under the hood: the realtime channel resyncs itself after a drop, presence signs off cleanly when you close the tab, uploads retry transient failures, each part of the app is crash-isolated so one broken screen can't take Nexus down, and slow connections automatically get lighter media. Recent errors are kept in a small on-device log in the same Settings page.",
    },
    {
      title: "Data Saver + data counter 📶",
      body: "Roaming or on a slow connection? Data Saver mode (Settings → Network, your user menu, or the Me tab) cuts Nexus traffic on every platform: profile GIF/MP4 backgrounds don't load, snow and lights pause, hubs aren't prefetched, and background update checks run far less often — deploys still land realtime. It turns on by itself when your browser asks to save data or the connection is 2G, and your explicit choice always wins. The new counter shows how many MB Nexus used this session, today, and in total, with a reset button.",
    },
    {
      title: "V-Avatar tracking upgrade + faster Nexus ⚡",
      body: "Face tracking is way steadier: your neutral pose is calibrated automatically (tap 🎯 Calibrate in the V-Avatar studio to re-learn it), head pose now blends MediaPipe's 3D facial matrix with landmarks, one wild detection can't whip your avatar around, and blink/mouth mapping has a proper deadzone. Hints tell you to move closer, center up, or add light. The studio is cleaner with section cards and a scrolling tab bar. Site-wide: snow renders at 30fps (less in lite mode), background tabs throttle avatar rendering and skip face analysis, and detection adapts to your device so calls stay smooth. Camera stays on your device — nothing is uploaded.",
    },
    {
      title: "Cleaner profile + FX sounds toggle 🔊",
      body: "Profiles are tidier: links and badges collapse with Show more, duplicate badges (Founder twice) are gone, long alias lists compact, and your own profile shows a completeness meter with what to add next. The profile popout now stays inside the screen instead of merging with other elements. FX sounds are on by default for everyone — turn them off anytime in Settings → Sound FX & voice, your user menu, or the Me tab, and off sticks across devices. The welcome back screen and voice now play once per page load — no more repeats when you navigate around; a refresh may greet you once again.",
    },
    {
      title: "MP3 downloader 🎵",
      body: "Music tab → MP3 downloader: paste a YouTube or SoundCloud link and save your own tracks and beats as MP3 (128/192/320 kbps or the original file) straight to your device. SoundCloud uses the official download for your tracks. YouTube extraction switches on once Martin sets COBALT_API_URL.",
    },

    {
      title: "Reversi, Word Vault, Stack Tower, Flow Connect + a bigger Power Desk",
      body: "Four new games join the Games tab — Reversi vs the bot, Word Vault hangman, Stack Tower and Flow Connect — and the hub now has search, star favorites and recently played. Staff get four more Admin Ops tools (queue SLA, staff activity, stickiness, incident timeline). Power Desk grows a creator studio (tap tempo & delay times, key & Camelot chords, release rollout planner), Money & focus (budget, habits, focus timer, gig invoices) and Everyday tools (password lab, text toolkit, world clock, contrast & palette studio). All local-first, nothing leaves your device.",
    },
    {
      title: "Daily server report stats",
      body: "A protected stats endpoint now feeds the nightly server report with real numbers: active users, new signups, messages sent and Spotify takedown activity for each day. Token-only access, counts only — no message contents ever leave the server.",
    },
    {
      title: "Downloads fixed + AI chat backgrounds 📥✨",
      body: "Saving photos and files on iPhone works now: chat attachments, music downloads, Snap photos and exports open the share sheet so you can Save Image to Photos or Save to Files. Chat backgrounds accept any photo (no more 2 MB rejection) and can be generated with AI — pick Christmas, Neon, Space and more styles or describe your own in the chat header wallpaper menu.",
    },
    {
      title: "Welcome back, boss 🔊",
      body: "Nexus now greets you out loud when the app opens — \"Welcome back, boss\" in a female voice by default, or switch to Male, Deep boss, Robot AI, Chipmunk or Narrator in Settings → Appearance → Sound FX & voice. Christmas sleigh-bell sound is on by default for the season, UI sound packs (Christmas / Classic / Sci-fi / Soft) cover clicks, messages, toasts and game wins, and your profile background can now be a GIF or an MP4 video up to 15 seconds, next to your colored animated username and avatar decoration in Profile style.",
    },
    {
      title: "Winter Christmas 🎄",
      body: "Nexus is dressed for Christmas: the Winter Christmas theme is on by default with falling snow, twinkling lights and a countdown to Dec 25. Switch back to Default — or any theme — in Settings → Appearance and your choice sticks, synced realtime across your devices. Plus Christmas avatar decorations, colored/font/animated usernames, and a button to use your V-Avatar as your profile picture. Admins can also permanently delete Message-deleted placeholders from chats.",
    },
    {
      title: "Checkers, Nexus Circuit, shift briefing, setlists",
      body: "Checkers vs the bot and the five-level Nexus Circuit puzzle join the Games tab. Staff get a shift briefing in Admin Ops with an attention score and a copy-ready handover. The menu remembers your recent tools and can go compact, and Power Desk gains a gig setlist builder that watches your slot, energy arc and tempo jumps.",
    },
    {
      title: "Seven new games, Admin Ops, cleaner menu",
      body: "Sudoku, Word Forge, Gem Cascade, Echo Pads, Lunar Lander, Nexus Defense and Bubble Pop join the Games tab. Staff get an Admin Ops tab with growth pulse, report triage, audit explorer, member risk and usage watch. The home menu is grouped, searchable and pinnable, and the new Power Desk at /power adds a kanban board, meeting agendas, event RSVP, packing lists and flashcards.",
    },
    {
      title: "Server bots, music, and moving backgrounds",
      body: "Staff can add every official bot to a server, including Mod, Welcome, Level, Poll, DJ, and Translate. Listen together has shuffle and repeat. GIF backgrounds stay animated, and Sakura, Ice, and Vinyl join the theme list.",
    },
    {
      title: "Jump, search, and quieter background work",
      body: "Ctrl/⌘ + K jumps to a chat, channel, friend, or hub. Search messages across chats from the home list. Jumping to a saved, pinned, or searched message loads older history until that line is on screen. Hidden tabs pause version checks, radio sync, and reminder polls.",
    },
    {
      title: "The ring plays on an open phone",
      body: "Phone Link rings above the rest of the screen, buzzes with the haptics module, and plays a tone plus a notification sound. The installed app counts as a phone even when its web view hides the word iPhone. Nexus Guide opens Music, Map, and the other hubs on the phone's tabs, and Apps → Phone check lists which modules are installed.",
    },
    {
      title: "Ring, coordinates, and live follower counts",
      body: "Phone Link can ring a phone you own and ask it for a fresh fix from its location services. On iPhone that is Core Location, shown with coordinates and an Apple Maps link. AirPods and the phone can be saved as locate items and stamped with that fix. A Nexus Link bio shows follower counts from the Instagram, TikTok, SoundCloud, X, YouTube, GitHub, Bluesky, and Mastodon links on the page, and refreshes them while the page is open.",
    },
    {
      title: "Map desk",
      body: "Nexus Map has a desk of 25 local tools: a sayable grid code, a leave-by clock, a fair meeting point, sun angle, rain hold, last ride, and a note that stays on that corner of the map.",
    },
    {
      title: "Chat desk",
      body: "The plus menu opens 30 draft tools: cool-off before a heated send, a bill split, quiet hours, spoiler wrap, a link check, and a guard that catches the same message sent twice.",
    },
    {
      title: "Catch-up, handoff, and a cloud tally",
      body: "Home can copy a list of unread chats. Phone Link writes a handoff from battery and last seen, without coordinates. Cloud shows how much each kind of file holds. Drop lists what expires from the times already stored. Admin shows how long a release has been in review.",
    },
    {
      title: "Places you name, and saved trips",
      body: "Locator can name the spot this phone is already sharing. It stays on the device and is not Find My. Wump can save a halfway point. Map can save a journey with the minutes the planner returned.",
    },
    {
      title: "Mail, Drive, and a steadier pet",
      body: "Nexus Mail writes a letter to a Nexus username and keeps drafts on this device. Drive can star files and filter by type, and it shows how much a folder holds. Nexus Pet now has a condition score, trust, a care suggestion, and three tricks. Night hours are gentler on the pet.",
    },
    {
      title: "Trains and buses move live",
      body: "Nexus Map takes positions from the MÁV, Volán and BKK feed and glides each vehicle to the next fix. Where that feed has no vehicle, the timetable still draws one. A big jump snaps into place instead of sliding across the city.",
    },
    {
      title: "Departure boards on the map",
      body: "Tap a bus stop or a train station and Nexus Map lists the next rides: line, destination, clock time, and how many minutes away. It refreshes every minute. Times come from menetrendek.hu, and from the MÁV timetable when that site does not answer. Walking time shows when this phone knows where you are.",
    },
    {
      title: "MOV and HEVC become MP4",
      body: "Chat, Drive, Drop, and Cloud convert those videos before upload. Apps also has a Video converter, and /convert opens the same tool.",
    },
    {
      title: "Phone protection, within what the phone allows",
      body: "Guard scans links, files you choose, and scam-like profile text. It cannot scan other apps on an iPhone or Android phone. Scam reports wait for the new database migration.",
    },
    {
      title: "Saved phrases",
      body: "The chat box keeps short phrases on this device. Tap one to drop it in, or save what you just typed.",
    },
    {
      title: "Drive folders, tightened",
      body: "Music and Music/ are the same folder. Breadcrumbs show where you are and how much is in it. Two files with the same name no longer share one progress bar.",
    },
    {
      title: "35 checks, and a place you can share",
      body: "Phone Link sorts batteries, copies a report, and can ask a phone for a fresh percentage. AirPods and tags stay yours to name. Nexus does not use Find My or iCloud. You can share one item's last place with a friend until it expires.",
    },
    {
      title: "MOV and MKV convert for real",
      body: "The studio converter re-encodes in the browser and offers a download only after a file exists. If a video cannot be decoded, it says so instead of claiming it became an MP4.",
    },
    {
      title: "Pause location for an hour",
      body: "Locator can stop this device from publishing for an hour without turning sharing off. Your other devices keep the switch you already chose.",
    },
    {
      title: "Find a drop",
      body: "Inbox, Received, and Sent each have a search box, so a long list does not hide the file you want.",
    },
    {
      title: "Copy the device code",
      body: "The six-digit sign-in code can be copied from the new device. It still expires, and it still needs approval from a signed-in phone.",
    },
    {
      title: "Copy a map point",
      body: "Nexus Map copies the coordinates of the place you selected. Wump can copy the halfway point of a meetup.",
    },
    {
      title: "Snap remembers the camera",
      body: "Flipping between the front and back camera is the camera Snap opens with next time.",
    },
    {
      title: "Phone Link fixed",
      body: "Ring, Vibrate, Flashlight, Play, Pause and the rest now work: phones accept commands from your own computers by default, and a sleeping phone gets a notification to tap. Battery updates the instant it changes, and the iPhone and Android apps keep reporting it in the background about every 15 minutes (iOS decides the exact timing).",
    },
    {
      title: "Nexus KRÉTA",
      body: "Apps → Nexus KRÉTA, also as its own iPhone and Android app. Sign in inside Nexus with your e-KRÉTA username, password and school (your password is never saved or logged). Marks with averages per subject, a what-do-I-need calculator, timetable with cancelled and substituted lessons, homework, tests and absences. New black and red look with custom themes. Unofficial; there is a demo mode to look around.",
    },
    {
      title: "Journey planner",
      body: "Map → 🚆 → Journey planner, or tap a station and choose Journeys from here. Trains, buses and HÉV between any two stations or towns, with times, changes and fares, from menetrendek.hu.",
    },
    {
      title: "Trains, trams, buses and ferries on Nexus Map",
      body: "Map → the 🚆 button. See stations, bus stops and tram stops, and watch trains, city trains (S and HÉV), metro, trams, trolleybuses, buses and ferries move live with a little model of each. They start, run and stop along the timetable, and use the operator's live feed where one is connected. Tap a vehicle or stop for details.",
    },
    {
      title: "Alerts for your favourite lines",
      body: "Add a line by type and number (InterCity, regional, S-line, HÉV, tram, day bus, night bus 9xx, express, Volán…), optionally with a stop, and pick how many minutes before. In the iPhone and Android apps the alert arrives even when Nexus is closed; in a browser only while it is open.",
    },
    {
      title: "Nexus Pet",
      body: "Apps → Nexus Pet, or the 🐾 in Snap. Take a photo of your cat or dog and get a cartoon version to feed, play with, dress up and see in AR. Daily quests, badges, reminders, and it waits at your house on Nexus Map.",
    },
    {
      title: "Magyar és még 40 nyelv",
      body: "Nexus Pet, the Map settings and the transit panel are now in Hungarian. Settings (Nexus, Map, Pet and Snap) has a Language switcher with 40+ languages; other languages are translated by AI the first time you pick them, then remembered on your device. More screens are being translated step by step.",
    },
    {
      title: "Nexus Map, much more",
      body: "Friends on the map, an EV mode with arrival battery, satellite view, your house, themes that follow your Nexus theme, Spotify controls while you drive, and a standalone Nexus Map app for iPhone and Android.",
    },
    {
      title: "Remember this device for 30 days",
      body: "When Nexus asks for your 2FA code you can tick Remember this device. That phone or computer skips the code for 30 days. Skip it on a shared device; Snap settings has a button to forget it.",
    },
    {
      title: "Nexus Snap",
      body: "A built-in camera for photos and videos, front and back. Tap the camera in the chat box, open Snap from Apps, or use /snap (also a separate Nexus Snap iPhone app). Pick quality, ratio and effects, browse everything in the gallery, and send any snap to another Nexus user by username or email. Everything is saved to your Nexus Drive vault (folder Snap) with a nexusproject.cc link, ready to copy, share or send in any chat. New: self-timer, flash, grid, zoom, captions, stickers and frames, and a full-body V-Avatar (your own, now with legs and shoes) that stands in 999 / Ksubi scenes or your own background picture, for photos and videos. Voice messages with a live Voice Memos style waveform, sent back and forth as normal Nexus voice messages. Smoother avatar face tracking. Nexus Drop: AirDrop style sending to any Nexus phone (it lands in their Nexus Drop inbox), to people nearby who switch Nearby on for 10 minutes, to your own other screens, or through the phone share sheet; if a Drop cannot be delivered the Drive link goes to their chat. Tap to focus, hold to lock, pinch to zoom and double-tap to flip; automatic resolution for every phone; a Back button instead of the logout button; and Settings with privacy, location and screen lock. Sign in with your Nexus account or Apple. Newest: a quick-unlock PIN for encrypted chats (Settings, Privacy), a rebuilt voice recorder with pause, delete, send and a live waveform, a slimmer one-row chat bar on phones, Live Control (the owner changes Snap and voice limits, a camera notice or a pause switch on the server and every open app follows within a second), link safety (tricky-looking links always ask first; optional Ask before opening links), Snap keyboard shutter and date stamp, voice messages show their waveform instantly and record at up to 510 kbps stereo (front and back camera audio too), zoomed photos on iPhones are upscaled and sharpened on device, an optional switch in Snap settings lets the iPhone shutter open the real iPhone Camera app (off by default), 23 ready-made avatar outfits plus pickers for tops, hats, glasses, chains and extras, smooth zoom with iPhone-style lens buttons and a ruler dial (digital zoom on iPhones), a new Snap app icon, your @username and photo on the camera, Find people to snap straight to them, and Profile sounds: pick a Spotify song to show on your profile for 24 hours (48 hours for VIP, moderators and admins).",
    },
    {
      title: "Artist website",
      body: "Every artist profile now has a public website at /bio/artist/<handle or Spotify ID>. It shows only this year's releases (pulled from Spotify, so it updates by itself), a verified checkmark for verified artists, and Listen-everywhere links for 16 streaming services plus lyrics and info sources. Open it from the artist page.",
    },
    {
      title: "Bulk takedowns",
      body: "Studio → Takedowns → Bulk Spotify takedown. Paste many songs, tick the releases you want removed, or file against a whole artist profile — one notice covers everything. Notices are now written in calm, factual wording with a live strength check, and a tracker reminds you to follow up (day 7) or escalate (day 14). Search an ISRC to find the label, then email the platform with the label/distributor in CC (or write to them directly). Claim details and address are saved to your account.",
    },
    {
      title: "Spotify checkmark roadmap",
      body: "Studio → Checkmark. A step-by-step claim + verified-badge checklist: it auto-detects what your profile already has, shows how many steps remain, tracks the rest, and includes a pitch planner with deadlines.",
    },
    {
      title: "New game: Cul-de-Sac Heroes",
      body: "Games → Cul-de-Sac Heroes. Turn-based co-op tactics: pick a kid hero, defend the street through 5 waves and a Mega Mower boss. Play a solo squad or 2–4 friends live with a room code.",
    },
    {
      title: "Encrypted DMs",
      body: "Settings → Privacy & Safety → Encrypted DMs. Turn it on (both of you) and the text of one-to-one DMs is encrypted on your device — Nexus servers, notifications and backups only see scrambled text. Photos, files and groups aren't covered yet.",
    },
    {
      title: "Edit link previews",
      body: "On your own messages, tap the pencil on a link card to change its title, description or picture, or hide the preview entirely.",
    },
    {
      title: ".mov → .mp4 everywhere",
      body: "iPhone .mov videos are converted to .mp4 automatically in chat, Nexus-gram, Drop, Cloud, posts and wallpapers so they play for everyone.",
    },
    {
      title: "Screen sharing, fixed",
      body: "Clearer errors when sharing is blocked, sharper text while presenting, live quality changes and system audio that no longer gets echo-cancelled.",
    },
    {
      title: "Nexus Guard",
      body: "Me tab → Nexus Guard. Scan any link before you tap it, keep a 24/7 watchlist that messages you if a link turns dangerous, and see a protection score with ad-blocking DNS, IP hiding and iOS privacy steps.",
    },
    {
      title: "Security keys for 2FA",
      body: "Settings → Account has a Security key option: link a Flipper Zero (U2F app), YubiKey or other hardware key as a second factor, next to Authy and passkeys. Existing accounts can turn it on there any time.",
    },
    {
      title: "Pre-save auto-scan",
      body: "Paste an ISRC, UPC, Spotify URI or any streaming link in a pre-save page and Nexus finds the release on Spotify, Apple Music, Deezer and more, then fills in your buttons.",
    },
    {
      title: "Share & Link, front and center",
      body: "Phone Link and Drop now have their own page (Me tab → Phone Link & Drop, or the sidebar). Send a file to your other devices or a friend over any network, and tap Save on iPhone to put it in Files or Photos.",
    },
    {
      title: "Faster to open",
      body: "Studio, Games, Apps, Radio, Live and the other big screens now load when you open them instead of with the app, so Nexus starts quicker.",
    },
    {
      title: "Distribution panel",
      body: "Panel is in the sidebar, Apps, and Settings. It opens the music distribution dashboard in a new tab, or in the iPhone in-app browser so that sign-in stays there.",
    },
    {
      title: "A note that stays with the chat",
      body: "Each conversation has a private scratch note. Only you can read it, and it follows you to your other signed-in devices.",
    },
    {
      title: "Drops wait until they open",
      body: "A file stays in your inbox if the browser blocks the download. It is marked taken only after a window actually opens.",
    },
    {
      title: "Phone Link finishes the action",
      body: "A command stays pending if the phone never confirms it, so a missed ring or a failed paste can run again. Two tabs on the same phone won't both fire it.",
    },
    {
      title: "Wump map, tightened",
      body: "Search stops when you leave the map. Naming a dropped pin no longer wipes a route. The live-friend count uses the same age as the pins, and a pin keeps the person you tapped.",
    },
    {
      title: "Location stays on your terms",
      body: "Leaving Locator stops the web watch. If you turn sharing off on another device, this one picks that up within a minute and stops publishing.",
    },
    {
      title: "Wilds on the map",
      body: "Catch original Wump creatures on your block. Invite friends with a room code. They see the same street block, not your exact pin.",
    },
    {
      title: "Voice memos on iPhone",
      body: "Memos record in a format the phone can play, and an empty recording is refused instead of saved.",
    },
    {
      title: "Cloud and polls",
      body: "One Cloud file that fails no longer blocks the rest of the queue. A poll vote snaps back if it did not save, and a poll that never posts is removed.",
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
