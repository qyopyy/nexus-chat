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
  version: "1.96.0",
  items: [
    {
      title: "Genius VFX: the Pentagram FLASHES now ⚡",
      body: "The Genius stage learned to flash. A new flash channel in the effects engine fires only on the song's strongest hits — never a free-running strobe — and the scenes spend it differently: the Pentagram strobes white-hot at its core, Hellgate's heart flares white-orange, the Blood Moon grows a hot rim, the Ritual Circle's sigil is struck in pale gold, and Inferno breathes a wash of hot light up from the lava floor. Glitch Storm and Lightning Storm feed on the same signal. Reduced motion and Data Saver still switch every effect off, exactly as before.",
    },
    {
      title: "Four new flashing scenes: Flashing Ghost, Apparition, Poltergeist, Jack-o'-Lantern 👻",
      body: "Flashing Ghost: a ghost that isn't there — until a beat lands and it flashes into view, glowing, stamps a fading outline where it stood, then melts away; little wisps flicker in on the high hits. Apparition: pale faces hang in the dark, and the stronger the hit the more of them surface before dissolving. Poltergeist: a dark room where the furniture won't sit still — books, frames, plates and a candle jerk and flash on the beats and fly on the drops. Jack-o'-Lantern: a carved grin guttering like a candle, blazing alight on the heavy beats. Auto choreography deals the new scenes into rising and peak sections.",
    },
    {
      title: "Every scene got a little more alive ✨",
      body: "The same pass sharpened the rest of the shelf: Neon Pulse's halo and EQ bars surge on the flash, Starfall's stars flare, Aurora's curtains brighten, Neon Rain and Glyph Rain streak hotter, Ocean's foam sparkles harder and the Fireflies glow bolder on the big hits. The lyric legibility scrim is untouched — the words still win.",
    },
    {
      title: "Voice typing, fixed for real: native speech recognition 🎙️",
      body: "Dictation inside the app now runs on a native speech-recognition engine instead of the web view's — and that changes everything. The first time you tap the dictation mic in the new app build, iOS itself asks for speech permission, and from then on Nexus is properly listed under iOS Settings → Privacy & Security → Speech Recognition, where you can allow or revoke it any time. Partial words stream into the message box exactly as before (same popover, same EN/HU setting, never auto-sent), and browsers keep using Web Speech. Settings → Chat now shows which engine you're on. Needs the new app build (TestFlight / latest IPA) — the web half is live on refresh.",
    },
    {
      title: "NexusGram and Nexus Drive are real apps now 📱",
      body: "No more dressed-up redirects: NexusGram and Nexus Drive each ship as their own standalone app — their own icon, name, splash and start screen, booting straight into Gram or Drive and staying there. The Gram app opens on your feed in its midnight-purple skin with no white flash; the Drive app gets a new violet icon and opens on your files. Fresh IPAs for both are on the GitHub releases page, and the main Nexus app keeps everything it had.",
    },
    {
      title: "Four new games: Battleship, Kakuro, Archery, Dominoes 🎲",
      body: "Battleship: hide your fleet and hunt the AI's — it hunts back with a real search pattern and targets your wounded ships. Kakuro: crossword arithmetic, fill 1–9 so every run hits its clue sum (every puzzle is generated with a guaranteed solution). Archery: a sweeping aim needle, changing wind, ten arrows, bullseyes worth 10. Dominoes: draw-game rules against the AI — match either end, draw when stuck, empty your hand to bank the pips left in theirs. All four keep local bests right away; online leaderboards follow once the scores-list update is applied on the server.",
    },
    {
      title: "Power Desk: 7 new tools + favourite pins ⭐",
      body: "New on the Desk: a Loan & Mortgage Planner (monthly payment, total interest, first-year split), a Fuel Cost Calculator with per-passenger splits, a BMI & TDEE Coach (Mifflin–St Jeor), a Download Time Calculator, a Screen & PPI Studio, a Stopwatch with lap splits, and a Breathing Coach with box and 4·7·8 pacers. And the Desk itself learns favourites: pin the tools you reach for and they sit in a one-tap strip up top — stored on this device, like everything on the Desk.",
    },
    {
      title: "Radio favourites 📻",
      body: "Heart any track in the Nexus Radio queue and it stays one tap away under the new Favourites filter. Hearts live on this device only — the queue itself is still the shared station everyone's listening to.",
    },
    {
      title: "Chat Lock re-locks itself 🔒",
      body: "Unlocking the Locked filter used to last until the app fully reloaded. Now Settings → Chat lets you pick an auto-relock delay — 1, 5 or 15 minutes — after which locked chats hide themselves again. Session-only is still there if you prefer it.",
    },
    {
      title: "Nexus Write: a daily word goal ✍️",
      body: "Write gains a small coach: set a daily goal (250–2000 words) and the Insights panel tracks how many words you've polished today, with a progress bar that fills as you fix and rewrite. Counted on this device from your Write history.",
    },
    {
      title: "Two new Genius VFX scenes: Ocean and Petal Drift 🌊",
      body: "The Genius stage gains Ocean — layered deep-blue waves that swell with the bass, foam sparkling on the beats — and Petal Drift, soft pink petals turning down through a plum dusk. Auto choreography weaves Ocean into calm and rising sections; both scenes are in the picker like the rest.",
    },
    {
      title: "Voice typing fixed on iPhone 🎙️",
      body: "Dictation in the chat composer was failing on iPhone with a vague microphone error — the real cause was in the app shell, not your mic: the iOS app was missing its speech-recognition permission description, so iOS refused recognition outright no matter what. The shell is fixed (new app build), and the web side now checks the microphone first, fires the real permission prompt, and names the actual problem when something's wrong — permission off, no microphone, mic busy, or recognition unavailable — instead of one vague message. If you're on an older app build, Settings → Chat now explains exactly that, and dictation works in Safari meanwhile.",
    },
    {
      title: "Chat Lock actually locks — everywhere 🔒",
      body: "A privacy audit of Chat Lock found the desktop chat list was the only place locked chats were truly hidden. They could still surface — with their last message — in phone folders, the mobile chat list, the quick switcher, the mail view, and even the home-screen widget. All of those now respect the lock: locked chats hide everywhere except the Locked filter behind your PIN, the mobile list gains the Locked filter and PIN pad, and the mobile chat menu gains Lock/Unlock. The catch-up card no longer names locked chats either.",
    },
    {
      title: "Genius sync editor: typing is smooth now 🎯",
      body: "Editing one line in a long sync list used to re-render every row on each keystroke, which made typing in a 100+ line list sluggish on phones. Rows are now memoized with stable handlers, so only the row you're editing redraws. The seek bar on profile songs is also keyboard-operable now (arrow keys seek ±5 seconds), and the panel's small icon buttons got proper touch targets and labels.",
    },
    {
      title: "Games & polish pass 🧹",
      body: "Lights Out, Peg Solitaire and Color Lines had a quiet bug: win once, hit New game, and the second game could never be scored — the finish guard never re-armed. Fixed in all three. The Savings Goal Planner no longer claims a 100-year saving horizon for goals that can never grow. Radio sleep-timer chips are easier to tap, and Genius VFX now renders at a slightly lower resolution on phones (the soft scenes hide it; your frame rate won't).",
    },
    {
      title: "Nexus Radio accepts your files again 📻",
      body: "Radio uploads were quietly broken two ways, and both are fixed. On iPhone, the file picker threw your selection away before the upload even started (a WebKit quirk the other uploaders already guarded against) — picking an mp3 looked like nothing happened. And Radio was still sending files over an old transport that can hang on phones and dies on big tracks; uploads now ride the same proven path as chat and Drive — small files direct, big files resumable — up to the full 1 GB the station allows. If a file genuinely can't go up, you now get the real reason (wrong type, empty file, too large, permission) instead of silence.",
    },
    {
      title: "Four new Genius lyric styles 🌊",
      body: "The Genius lyric-style picker grows four new looks, all living happily alongside your saved pages: Wave rolls a per-word wave through the active line; Neon Flicker signs in with a buzzing neon hum; Pop bounces each word in on the karaoke sweep; and Gradient Flow runs a warm gradient through the line being sung. They sanitize, preview and save exactly like the existing styles, and reduced-motion / Data Saver still calm them down to Minimal. (Typewriter fans: that one's been in the picker all along — it now has company.)",
    },
    {
      title: "Four new VFX scenes — and lyrics that pulse on the beat ⚡",
      body: "The Genius VFX shelf gains Neon Rain (streaks that thicken on the hits), Glyph Rain (a cascade of original glyphs — no real alphabet, drawn from scratch), Fireflies (a calm drift of warm sparks for quiet songs) and Lightning Storm (forked bolts that strike on the strongest beats). Auto choreography weaves them in by temperament. And new in the engine room: when a VFX scene is running, the active lyric line itself now glows and swells subtly on detected beats, and the highlight bar breathes with it — with VFX off, everything is exactly as still as before.",
    },
    {
      title: "Sync editor: undo, insert lines, honest paused stamping 🎯",
      body: "The Genius sync list learns the edits it was missing. Undo (button or Ctrl/⌘+Z) steps back through this session's sync edits; a + on any row inserts a fresh line below it, ready to stamp; and tap-to-sync while the song is PAUSED now stamps the exact paused time instead of wherever the playhead last reported. The per-line ±0.10s nudge buttons, the global shift-all offset, delete and resync-from-here were already there — they now have the full set around them.",
    },
    {
      title: "Four new games: Lights Out, Peg Solitaire, Color Lines, Dice Poker 🎲",
      body: "Lights Out: flip a light and its neighbours flip too — clear the 5×5 grid in as few moves as you can (every board is generated solvable). Peg Solitaire: the classic English board — jump pegs until one remains, ideally in the centre. Color Lines: slide balls along open paths, line up five of a colour, and don't let the three incoming balls fill the board. Dice Poker: a 13-box scorecard — roll, hold, re-roll, commit — with the 63-point upper bonus and the 50-point Nexus roll. All four keep local bests; online leaderboards follow once the scores list update is applied on the server.",
    },
    {
      title: "Ten new Power Desk tools 🧰",
      body: "Money & focus gains a Savings Goal Planner (the month you hit your goal, and what interest contributed), Unit-Price Compare (which pack is really cheaper, per 100 g/ml), a stacked Discount Calculator (10% then 20% is 28%, not 30%), a VAT Calculator (net ↔ gross at EU rates or your own) and a Meeting Cost Calculator with a live burn meter. Chat & people gains a balanced Team Picker (snake draft by skill). Everyday gains Number Lab (words, Roman numerals, the three percent questions), Base Lab (binary/octal/hex + text↔binary) and a Time & Date Calculator (days between, business days, exact age, durations). Create gains Aspect Ratio Studio for resizing frames without distortion.",
    },
    {
      title: "Chat Lock: hide chats behind a PIN 🔒",
      body: "Any chat can now be locked from its menu: it leaves your chat list and waits under the new Locked filter, behind a 4–6 digit PIN you set once. Honest scope, stated in the app too: the PIN lives only on this device (salted hash, never sent anywhere), it only hides chats from this device's list, and messages still arrive — it's privacy from prying eyes, not account security. Unlocking lasts for the session; a reload locks the list again. Forgot the PIN? Settings → Chat can remove it and unlock everything on the device.",
    },
    {
      title: "And the rest of the deep pass ✨",
      body: "Nexus opens where you want it: Settings → Chat gains a Startup page choice — Home, Last place, Music or Games (deep links still win). Gram gains a Hide like counts toggle (this device only; liking still works). The Radio player gains a sleep timer (15/30/60 minutes — it stops playback on your device; the shared station plays on for everyone else). Nexus Write gains a Listen button that reads your draft aloud in English or Hungarian. And the Games hub gains a 🎲 Surprise me button that drops you into a random game.",
    },
    {
      title: "Voice typing: speak, and it types 🎙️",
      body: "The composer gains a SECOND microphone, right beside the voice-message mic (which keeps its job): tap the waveform mic, speak, and your words are typed into the message box at the cursor — live interim words show in the listening popover, final words land in the draft, and nothing is ever sent until you tap Send. English and Hungarian are both supported: pick Auto / English / Hungarian in Settings → Chat, or flip EN/HU mid-flow from the popover. (Honest detail: speech recognition can't detect the language by itself, so it listens in the language you pick — Auto follows your device.) Voice typing is on by default; turn it off in Settings → Chat and the button disappears. Where a browser or app shell provides no speech recognition at all, the button stays hidden and Settings says why, instead of showing a dead mic.",
    },
    {
      title: "Genius showcase, Musixmatch-style 🎤",
      body: "The profile Genius section is revamped into a proper synced-lyrics player card: bigger title and play button, a progress bar you can tap to seek, and a lyrics stage with larger lines that fade the further they sit from the line being sung — the active line stands full-weight and bright, and on word-timed songs it fills word by word, with the word being sung lit in your highlight colour. Your saved songs, lyrics, sync times, styles, frames and VFX are all untouched — this is a new stage for the same page, and the Settings Preview shows it exactly as visitors see it.",
    },
    {
      title: "Your own highlight bar ✨",
      body: "The line being sung now sits on a custom highlight bar. In Settings → Genius, pick the bar style — Pill, Bar, Glow or None — and its colour: a palette of seven, or Match frame to borrow your Genius frame's accent (gold trim, blood red, Genius yellow…). Pages saved before this update get the default look automatically (a pill in your frame's colour), and the choice saves with everything else in the one Save — and previews live before you commit.",
    },
    {
      title: "Pentagram VFX: a red sigil that turns with your song 🔥",
      body: "The Genius VFX shelf goes dark. Pentagram draws a great red pentagram inside a double rune ring — original procedural art, glyphs and all — slowly rotating the whole time, swelling in scale and glow on every detected beat, turning a little faster as the song's energy climbs, with embers drifting up around it. Three more scenes join it: Hellgate, a spiral of fire winding into a burning portal that flares on the hits; Blood Moon, a huge pulsing red moon over a silhouette horizon with shadow-bats crossing on the heavy beats; and Ritual Circle, two rune rings — outer violet, inner gold — turning against each other around a soft sigil glow, for the calmer dark songs. Pick them in Settings → Genius next to the other scenes, and Preview them with your sync before saving.",
    },
    {
      title: "Lyrics that spin in 🌀",
      body: "A new lyric style, Spin: each line spins in as it lands — rotating and scaling up into place in a quick ease-out — then settles level and readable (the words never keep rotating). Behind the active line a halo ring turns slowly, and between lines the whole block sways almost imperceptibly. It runs on the same active-line logic as every other style, so karaoke word highlighting, auto-scroll and tap-to-seek all work exactly as before, on profiles and in the editor Preview. Reduced motion turns the spin-in into a plain fade.",
    },
    {
      title: "Auto directs the dark show too 🎛️",
      body: "Choose Auto and the song's own analysis — bass, mid and treble energy plus beat detection, the same signal as before — now rotates the new scenes in by temperament: Ritual Circle in the calm sections, Blood Moon as things rise, and Pentagram and Hellgate when the energy peaks, alongside the original scenes. Nothing about the deal changed: effects are drawn live behind the lyrics, they only run while the song plays and the page is on screen, reduced motion and Data Saver turn them off, and pages that never picked a VFX are still Off by default. No canned loops, no fake AI — the caption still says it plainly: “reacts to the beat & energy”.",
    },
    {
      title: "Song VFX that move with your music 🔥",
      body: "Your Genius page can now perform. Pick a VFX scene in Settings → Genius — Inferno (molten wisps, lava waves and rising embers, with glitch bursts on the heavy beats), Ember Drift, Neon Pulse, Aurora, Starfall or Glitch Storm — and the effects are drawn live behind your lyrics, driven by real analysis of your song as it plays: bass, mids and treble energy plus beat detection, so bursts land on the hits and the show swells with the chorus. Choose Auto and the song directs the show itself, rotating calm scenes in quiet parts and heavy ones when the energy peaks. No canned loops and no fake AI — the player caption says it plainly: “reacts to the beat & energy”. Preview shows the effects with your unsaved draft before you save, exactly like the profile.",
    },
    {
      title: "VFX that respect your visitors 🎛️",
      body: "Effects only run while the song is actually playing and the profile is on screen, particle counts scale down on phones, and reduced motion or Data Saver turns them off completely — the same rule the lyric styles already follow. If a browser can't tap the audio, the scenes fall back to pulses driven by your lyric timestamps, so the show still follows the song. Pages that never pick a VFX stay exactly as they were: Off is the default, Auto is only the suggested starting point for new pages.",
    },
    {
      title: "Preview your Genius page before you save 👁️",
      body: "The Genius tab in Settings gains a Preview button right next to Save in the sticky bar. It opens your profile's Genius section exactly as visitors will see it — the real profile panel, not a mock-up — fed with everything you have edited but NOT saved yet: the attached song, title, artist, lyrics and sync times (including whatever is still sitting in the paste box), lyric style and frame. Press play and the synced lyrics animate and auto-scroll with tap-a-line seek, so you can check your sync timing before publishing. It is labelled “Preview — not saved yet”, records no plays or views, and closing it changes nothing — your draft and dirty state are exactly as you left them. Happy with it? Save straight from the preview.",
    },
    {
      title: "Genius lyrics sync, fixed end to end 🎤",
      body: "The Settings → My Account Genius tab's sync flow was rebuilt where it actually broke. The tap-to-sync list no longer re-renders several times a second while the song plays (that churn made taps and typing janky on phones and could drop focus mid-edit) — the list now only updates when the lines themselves change, and the stamp buttons read the live playback time directly. A line's time can finally be CLEARED: empty the time field and tap away. Manual time edits re-sort the list the way playback expects, and the “N lines · M synced” counter is exact.",
    },
    {
      title: "LRC is a first-class format 📄",
      body: "Pasting or importing a full LRC file now works the way it should: the [ti:] / [ar:] / [length:] header tags are read as metadata — they prefill the song title and artist (never overwriting ones you typed) and never show up as junk lyric lines — and every timestamped line arrives already synced with its time kept. Copying lyrics from a profile now exports a complete LRC with headers included, and the export re-imports identically, headers and sync times intact. A real 56-line LRC loads as exactly 56 synced lines.",
    },
    {
      title: "One Save button for the whole Genius tab 💾",
      body: "There is now a single Save Genius page button that sticks to the bottom of the tab — reachable on mobile and desktop without scrolling to the end of Settings — and it saves EVERYTHING in one write: the attached song, title, artist, lyrics and sync times, lyric style, frame, showcase, credits and claim. Lyrics still sitting in the paste box are folded in on Save even if you never pressed “Load into sync list”. A status line shows “Unsaved changes” vs “All changes saved”, errors are reported honestly, and unsaved edits are backed up on your device — switching Settings sections or closing Settings no longer silently throws them away.",
    },
    {
      title: "Profile lyrics animate without moving your page 🎶",
      body: "On profiles, the Genius section still plays the attached song with karaoke-animated synced lyrics in your chosen style — active line highlighted (word-by-word when word timings exist) — but the auto-scroll now moves only the lyrics box instead of yanking the whole profile page around on phones. The player shows the real playback position and total length, tapping a line still seeks the song to that line, and pages whose lyrics aren't synced yet say so plainly instead of pretending.",
    },
    {
      title: "Nexus Write: a professional writing assistant ✍️",
      body: "Apps gains Nexus Write — a Grammarly-style writing workspace. Type or paste any text and it checks grammar, spelling, punctuation, capitalization and clarity as you type, with every issue explained and a one-tap fix (or Apply all). Issues are marked right in the text. The insights panel reads the text honestly: word/sentence counts, reading time, a Flesch readability score, a clarity estimate and a tone readout with the signals behind it.",
    },
    {
      title: "Tone rewrites & AI deep review 🤖",
      body: "Nexus Write can rewrite your text as Professional, Formal, Friendly, Casual, Concise, Confident or Simplified — plus a meaning-preserving Fix grammar only — and shows the result as a diff you can replace or copy. An AI deep review adds quote-exact suggestions for subtler problems. Honest limits, in the open: rewrites and the deep review run on the same Nexus AI plumbing as translation, so they work when the server has it configured; the on-device checker (spelling, double words, a/an, punctuation spacing, capitalization and more) always works, and the app says plainly which mode you're in.",
    },
    {
      title: "Polish, right in the chat composer 🪄",
      body: "The composer's Format bar gains a Polish wand: it runs the Nexus Write checker over your current draft, shows the corrected text, and — when Nexus AI is available — offers a Make it professional pass. Accept and the polished text lands back in your draft; nothing is sent until you hit send. Accepted polishes are kept in Nexus Write's history.",
    },
    {
      title: "Professional templates & on-device history 📧",
      body: "Nexus Write ships ten professional starters — meeting requests, follow-ups, thank-you notes, delay apologies, status updates, polite declines, introductions, feedback requests, out-of-office and rescheduling — each with a subject line and fill-in brackets, ready to polish. Your recent polished texts are kept in a history stored on this device only, so you can re-copy a good one any time.",
    },
    {
      title: "Four new games: Sokoban, Slide Puzzle, Code Breaker & Hanoi 📦",
      body: "The Games tab grows four classics, all with real scoring on the shared leaderboards. Nexus Sokoban: push every crate onto a target across three warehouses, with free undo, push/move counts and a warning when a crate is wedged in a corner. Slide Puzzle: the fifteen puzzle with shuffles that are guaranteed solvable. Code Breaker: Mastermind rules — crack the secret colour code from exact/partial peg feedback across three difficulties, up to 6 pegs. Tower of Hanoi: move the tower in the perfect 2ⁿ−1 moves for a flawless run.",
    },
    {
      title: "Chat tools: Drafts Manager, Pin History & Quick Phrases 💬",
      body: "A new Chat tools card in the home sidebar gathers three device-local helpers. Drafts Manager lists every unsent composer draft across all your chats in one place — tap to jump back into that chat, or delete the draft. Pin History remembers every pin this device has seen, so a pin stays findable (and jumpable) even after it's unpinned. Quick Phrases keeps your reusable lines one tap away: tap to copy, paste into any composer. Nothing here leaves your device.",
    },
    {
      title: "Make your banner a real gradient 🎨",
      body: "Settings → My Account gains a banner gradient editor: pick two colours, drag the angle, preview live, and save it straight to your profile banner. Five presets (Blurple dusk, Sunset drive, Mint studio, Cherry cola, Golden hour) are one tap each. The same visit gets avatar frame shapes — circle, squircle or hexagon for your own avatar everywhere on this device — and a Profile share card you can download as a PNG.",
    },
    {
      title: "Power Desk: Split Calculator, Freelance Rates & Subscriptions 🧾",
      body: "Three new money tools in Power Desk → Money & focus, all on-device. Split Calculator takes group expenses (who paid, split between everyone) and works out the settle-up list that clears everyone with the fewest transfers. The Freelance Rate Calculator starts from the take-home pay you want and grosses up for tax, monthly costs, weeks off and unbillable hours into an hourly/day rate. Subscription Tracker lists every recurring payment with its real monthly/yearly cost and a countdown to the next charge.",
    },
    {
      title: "Chat search gets a calendar 📅",
      body: "Find-in-chat already understood after: and before: — now it has a proper date picker (On a day / From / Before) and a new on: filter for one exact day, with removable chips like the other filters. No more typing dates by hand.",
    },
    {
      title: "Three new music tools 🎛️",
      body: "Music Tools grows a Polyrhythm Explorer (3 over 4, 5 over 4 and your own ratios on one shared grid — visual pulse, with an optional click that's off until you switch it on), a Lyric Sheet Transposer (paste chords-over-lyrics, shift semitones, every chord moves and every word stays), and a Vinyl Side Planner that packs your tracklist onto LP sides of at most 22 minutes without ever changing the running order.",
    },
    {
      title: "Apps Dock: pin your favourites 📌",
      body: "Every Apps tile now has a 📌 — pin up to six favourites and they live in a dock above the grid, one tap away, remembered on this device.",
    },
    {
      title: "Readable Font pack & settings backup ♿",
      body: "Settings → Accessibility adds a Readable Font pack — a dyslexia-friendly typeface plus wider letter/word spacing across the app — alongside the existing tap-target, focus-outline and link-underline options. The same section can now export this device's settings to a JSON backup and restore them on another device; backups carry device prefs only, never account data.",
    },
    {
      title: "Music Bot: paste a link, hear it together 🎵",
      body: "In any server channel, type /play with a YouTube or SoundCloud link — or long-press a message containing one and tap “Play in Listen Together”, or paste the link into the Listen Together panel. Music Bot resolves the audio and queues it in the shared Listen Together player so everyone tuned in hears it in sync. /np shows what's playing, /queue lists the queue, and /skip / /stop are there for whoever queued the track (and server admins). Honest limits, in the open: playback runs through Listen Together, not inside voice channels (calls are peer-to-peer, so there's nowhere for a bot to plug in); YouTube needs the server's extractor switched on; SoundCloud uses your own connected account and only plays tracks the artist enabled downloads for — the bot never rips streams.",
    },
    {
      title: "One-letter usernames are here 🔤",
      body: "Usernames can now be a single character — @a is a valid Nexus name. Every place that checks a name (sign-up, renaming, claiming an extra username, the founder rename tools) now agrees on 1–24 characters, with all the old protections untouched: a taken name is still taken, reserved names stay reserved, and the character rules are unchanged. One honest footnote: the very first 1-letter sign-up or rename also needs a small database update that's written and ready — until it's applied, the app shows the database's real answer instead of pretending it worked.",
    },
    {
      title: "Sharper icons across the app ✨",
      body: "The last emoji doing duty as interface icons have been replaced with the app's proper icon set: the music note in Listen Together, the people icon on the admin user directory, real check/cross marks in the admin checklists, the microphone placeholder on artist claims, paperclips on admin message attachments, headphones on the Drive player's empty cover art, and a proper map pin (with your ETA bubble) on Wump. The Listen Together transport buttons also got slightly larger touch targets. Your chat layout is exactly as it was — this pass only swapped the glyphs.",
    },
    {
      title: "Listen Together shows where tracks came from 🏷️",
      body: "Tracks the Music Bot queued now carry a small YouTube / SoundCloud badge in the queue, and the now-playing line says “via Music Bot” with the source — so it's always clear what a person added themselves and what the bot fetched.",
    },
    {
      title: "Share & Link is rebuilt around your devices 📱",
      body: "The hub now opens with a live status strip — linked devices, how many are online right now, and how many drops are waiting — followed by a Your devices card with real battery readings (age-labelled when they're old, “—” when a device never reported) and one-tap Control. Fewer taps, no hunting: Drop, Phone Link and your AirPods all live on the one screen.",
    },
    {
      title: "Wump: the People tab works again 👥",
      body: "Opening a Wump profile could fail with a database error about choosing between two functions — the profile call is now unambiguous, and profile errors show a plain human message instead of the raw database text. A cleanup migration for the stale server-side function is written and waiting for a separate OK; the tab works fully without it.",
    },
    {
      title: "Wump: Coffee, ATMs & co. now search around YOU ☕",
      body: "The category chips used to search around wherever the map happened to be centred, inside a hard 1.2 km circle — and a failed search looked exactly like “nothing nearby”. They now search around your actual position, widening 1.2 → 5 → 15 km until something turns up, list the places with real distances (tap one to open it), and say honestly when the search itself couldn't be reached.",
    },
    {
      title: "Wump: Start Trip flies you into a navigation POV 🧭",
      body: "Starting a trip now flies the map to you, centres your arrow and tilts into a following, road-ahead-up view like Google/Apple navigation — the camera turns with the route as you drive. Prefer the old feel? The route card has a View switcher: POV, North-up follow, or Overview (whole route, camera yours). Your pick is remembered, you can change it mid-trip, and ending the trip restores the normal flat map.",
    },
    {
      title: "Nexus Drop: pin drops, keep a history 📌",
      body: "Drops in the Inbox and Sent lists can be pinned to the top (with a Pinned marker) so the one you need doesn't sink while it's live — a pin never extends the 24-hour life. A new History tab remembers what moved through Drop on this device — name, size, direction and outcome (saved, opened, or honestly “expired before it was saved”) — kept on this device only, clearable any time.",
    },
    {
      title: "AirPods, with honest readings 🎧",
      body: "The hub has a proper AirPods card: left, right and case battery rings fed by the same readings as the device sheet, labelled with when they were reported and flagged when they're stale. It also says plainly what Nexus can't do — no direct AirPods battery reads, no ringing the buds, no Apple Find My; “Play sound” plays on the linked phone. Details & controls opens the full device sheet.",
    },
    {
      title: "What's New is now just the highlights ✨",
      body: "Opening the app on a new version no longer drops the whole change log on you: this sheet now shows only the top few highlights of the release. The full log — every item, in full — lives in the Updates tab (the rocket icon), and “See all changes” below takes you straight there.",
    },
    {
      title: "NexusGram: Creator Studio 📈",
      body: "Stats gains a Creator Studio: a 14-day engagement sparkline, your best-performing hashtags with average likes and views, your best posting day, and a weekly posting goal with a progress bar you set yourself. Explore grows two rails — Trending now and Rising creators — and tapping a hashtag offers Follow tag, which floats that tag's posts up in your For You feed.",
    },
    {
      title: "NexusGram: your feed, your rules 🎛️",
      body: "Mute words or hashtags (Stats → Gram Trio) and posts carrying them never reach your feed. Every post menu now answers “Why am I seeing this?” with the real scoring factors. The feed ends with an honest “You're all caught up” digest, stories get quick emoji reactions and segmented rings that show how many are unseen, and Shorts get a playback-speed button plus Watch Later, which waits for you in the Saved tab.",
    },
    {
      title: "NexusGram: calmer and clearer 🌙",
      body: "Quiet hours put a calm banner over Gram and stop autoplay, notifications group into Today / Yesterday / Earlier under a summary strip, profiles show full grid totals, and the composer gains a caption assistant — live character/word/hashtag counts, suggested hashtags, and saveable caption templates. Accessibility options (high contrast, larger text, reduce motion) live in Stats → Gram Trio.",
    },
    {
      title: "Nexus Snap: the Lab 🧪",
      body: "A new flask button opens the Snap Lab: hands-free video (tap the shutter in photo mode to start a video, tap again to stop), a horizon level guide that turns green when you're straight, a custom self-timer up to 60 seconds, a daily photo challenge with its own streak, and streak freezes — earned every 7-day best streak, spent to bridge one missed day. Effects gain six Midnight looks (Noir, Ultraviolet, VHS, Ember, Ghost, Acid), two pixel effects (Glitch, Duotone) and a Nexus sticker pack.",
    },
    {
      title: "Nexus Snap: Memories, organised 🗂️",
      body: "Memories gain favourites (star any snap, filter by them), name search, four sort orders, month albums, a duplicates finder that reclaims wasted space, bulk select with delete/collage, and a slideshow mode in the viewer. The editor learns Neon and Marker brushes and 90° rotation, message threads get one-tap quick replies, and your profile shows Snap Wrapped plus best friends and per-friend streak flames (counted on your device).",
    },
    {
      title: "Nexus Drive: real ZIP downloads 📦",
      body: "“Download folder” is now “Download folder as ZIP” — one proper archive with the folder structure inside, built in your browser from the original bytes — and bulk download zips your selection the same way. Files gain tags (in the file menu) with one-tap tag filters, and search learns smart operators: type:audio, >100mb, after:2026-01-01, “last week”. Batch share links can be copied as plain text, Markdown or HTML.",
    },
    {
      title: "Nexus Drive: the Lab tab 🔬",
      body: "A new Lab tab holds a storage forecast from your daily usage snapshots, a per-folder breakdown, your transfer history, pinned searches, an offline space planner that trims oldest-first to a size budget, and a Wrapped share card you can save as a PNG. The vault can re-lock itself when Drive is hidden (Lab toggle) and rates your new passphrase as you type it; CSV files get sortable columns with totals, Markdown files get a formatting toolbar, recently opened files wait on a Jump-back-in shelf, folders badge what's new inside, and player speed now remembers itself.",
    },
    {
      title: "Thread exit, hardened for every screen 🚪",
      body: "The thread header is now pinned outside the scrolling messages, with a guaranteed clear space above it even if a phone shell reports the notch inset incorrectly. Dynamic viewport sizing keeps the Back button, close button and reply box visible when the keyboard opens, and a very long opening message is capped so it cannot push the rest of the thread off the screen.",
    },
    {
      title: "You can always leave a thread now 🚪",
      body: "The thread view's only way out on a phone was a small ✕ tucked under the status bar — easy to miss, hard to tap. The thread header now clears the notch, carries a big round Back button on the left and an equally big close button on the right, so getting back to the conversation is one obvious tap.",
    },
    {
      title: "Put the message menu in your order 🎛️",
      body: "Long-press a message and the action menu now follows YOUR order: open Settings → Chat → Customize message actions and move Reply, Reply in thread, Translate, Forward, Save, the reminders, Pin, Copy and the rest up or down. The order is saved on your device, and Reset brings back the default. Report and Delete stay pinned at the bottom, as they should.",
    },
    {
      title: "The download page wears the real Nexus icon 💠",
      body: "The big app icon on the “Get Nexus everywhere” page was a stray game-controller glyph. It now shows the actual Nexus “N” — the same artwork as the app on your home screen.",
    },
    {
      title: "Threads, fixed 🧵",
      body: "Opening a message thread on mobile could smear the thread across the chat — the conversation showed through and the reply box floated mid-list. The thread view now opens as a proper full-screen panel on phones (a tidy centered dialog on desktop): the original message at the top, its replies in their own list, and the reply box pinned at the bottom where it belongs.",
    },
    {
      title: "No slowmode cooldown for VIPs and staff 🐢",
      body: "In channels with slow mode on, VIP members and the staff team (moderators, admins, owners, founder) no longer wait between messages — the cooldown is for regular members, as it should be. If you're neither, nothing changes: your timer works exactly as before.",
    },
    {
      title: "Founder powers in the Admin Panel 🛡️",
      body: "The Admin Panel gains a Founder tab (founder accounts only): search any member and manage their profile in one place — grant or revoke the blue verified checkmark, set their username or display name, and suspend an account for an hour, a day, a week or a month, or ban it outright. Timed suspensions lift themselves when they expire. The checkmark is the same blue badge everywhere — profiles, chat and NexusGram — and it is a badge granted by the Nexus founder, not an outside platform's verification.",
    },
    {
      title: "Rich text in chat ✍️",
      body: "Messages now speak markdown: **bold**, *italic*, __underline__, ~~strike~~, `code`, code blocks in triple backticks, > quotes and [links with labels](https://nexusproject.cc). The composer’s Format bar has buttons for all of it (plus Ctrl/Cmd+B and Ctrl/Cmd+I), and spoilers still hide until tapped. Everything renders safely in the app — formatting never carries raw HTML.",
    },
    {
      title: "A real editor for edited messages 📝",
      body: "Editing a message no longer opens a cramped one-line box: the editor grows with your text and carries the same formatting toolbar as the composer, a live character count, and a Preview toggle so you can see the formatted result before saving. Enter still saves, Shift+Enter still makes a new line, Esc still cancels.",
    },
    {
      title: "A Christmas present is waiting in your lobby 🎁",
      body: "Every signed-in user now finds a wrapped present at the top of the Home lobby: “You've got a Christmas present — surprise!” Tap Open and it unwraps a song — “Main” by Martin — with a small player (play/pause and a seek bar) so you can listen right there and replay it whenever you like. Nothing plays before you open it. Close the player and it stays closed; leave it wrapped and it waits for you.",
    },
    {
      title: "NexusGram after dark: midnight purple 🌌",
      body: "Gram keeps the classic timeline layout from the last update — same rows, tabs, composer and profiles — but the light skin is replaced, as requested, by a dark purple midnight one: deep purple-black background, purple-tinted panels and dividers, light lavender text, and the classic blue kept for links, buttons and accents. Photos, Shorts and story viewers stay near-black, as media viewers should.",
    },
    {
      title: "New theme: Ksubi Pulse 💜",
      body: "A new entry in the Ksubi pack in Settings → Appearance: deep purple-black colours with a violet accent, a raw plus-cross pattern woven into the chat wallpaper, and the theme's signature — a slow purple glow that pulses behind the whole app. Don't want the movement? The same Appearance page has a “Background pulse” switch that turns the pulsing off and keeps the colours. Picking the theme is, as always, a choice that sticks — it never overrides a theme you picked yourself.",
    },
    {
      title: "Low Season — a story game, playable with your Party 🌙",
      body: "A brand-new original Nexus game: an episodic choice-and-consequence adventure. You're Noor, 17, in the off-season lake town of Alder Cove — your best friend Cass, two months of silence, and one last night in the Gull Pavilion before it's demolished at dawn. Choices are remembered, your hand-written journal fills as you play, hidden snapshots wait in the scenery, and once per episode you can take a Second Thought: glimpse where a hinge choice leads, then choose again. Two endings. Play it solo — or open it with your Nexus Party and the whole party votes on every choice (20 seconds, majority wins, the party leader breaks ties and drives). Sound is off by default; Episode 2, “Thaw”, is in the works.",
    },
    {
      title: "NexusGram goes classic ✨",
      body: "NexusGram has a whole new look: the classic social timeline — clean white background, signature blue accents, hairline dividers and dark text. It's scoped to Gram only; chat and the rest of Nexus keep their own themes exactly as they were.",
    },
    {
      title: "A timeline that reads like the originals 📰",
      body: "Posts are now classic timeline rows: avatar on the left, name and @handle with the time, your text, media in a rounded frame, and an action row underneath — replies, likes (pink when liked), real view counts and share. Tap a photo to open the new full-screen viewer; double-tap still likes. No fake buttons: every count shown is real Gram data.",
    },
    {
      title: "Profiles & notifications, classic style 👤",
      body: "Gram profiles now open with a banner and overlapping avatar, bold name, bio, and Following / Followers counts, with Posts, Shorts and Media tabs. The bell is now Notifications with All and Mentions tabs — Mentions collects the comments that @mention you. Follow is a black pill, just like the classics.",
    },
    {
      title: "Explore: What's happening 🔥",
      body: "Explore leads with a proper search pill and a What's happening panel ranking the hashtags from recent Gram posts, above the people, genres and moods you already know.",
    },
    {
      title: "Smoother Gram 📱",
      body: "Pull down on the feed to refresh it, the composer now asks “What's happening?” with your avatar beside it (drafts still autosave as you type), the big blue Post button and the round blue compose button on mobile match the classic layout, and loading feeds show skeleton rows instead of a spinner.",
    },
    {
      title: "Showcase your songs on your profile 🎵",
      body: "Your profile now has a Showcase: pin up to six songs — pulled straight from your Studio releases or added by hand — with cover art, playable audio and a store link, in the order you choose. Visitors see and play them right on your profile, above your Genius page. Set it up in Settings → Genius page → Profile showcase.",
    },
    {
      title: "Claim your artist profile on Genius 🏷️",
      body: "If a Studio release carries your artist name, you can now claim that artist on Nexus: your Genius page gets a 'Claimed artist' badge and displays that artist's releases with artwork and store links, refreshed whenever you ask. The claim is backed by the release on your own account — the badge says exactly that, nothing more.",
    },
    {
      title: "More Genius tools ✍️",
      body: "The Genius page grows up: an About-this-song story and a credits list (importable from your Shield works) under the lyrics, a one-tap lyrics share card that downloads a styled PNG of your opening lines, a Writer's pad in the editor that estimates syllables per line and maps your rhyme scheme while you draft, and Genius search — global search now finds profile songs, showcase entries and individual lyric lines across the people you know.",
    },
    {
      title: "A longer welcome back 🖤",
      body: "The black 'welcome back' screen used to flash past in about a second. It now stays for a full three seconds — fade in, a proper hold, fade out — so the greeting actually lands. Still once per page load, still skippable with a tap, and still off if you've turned it off.",
    },
    {
      title: "Security hardening, behind the scenes 🔒",
      body: "A full audit of the backend: the scheduled-task endpoints no longer trust a spoofable cron header or accept the secret in the URL (constant-time bearer check only), the release-announcement webhook now prefers the server-only key over the public one, and the open proxy/search endpoints gained per-IP rate limits. One database permission (announcing releases) is tightened by a migration that ships with this update and applies with the owner's approval.",
    },
    {
      title: "Nexus Drop, at full quality 📡",
      body: "Drop used to quietly shrink your videos: every MOV or HEVC clip sent through the cloud inbox was re-encoded for chat playback before it uploaded. No more — drops now travel byte-for-byte, exactly the file you picked. Local Drop (the direct device-to-device page) got faster too: bigger chunks, a live speed and time-left readout while a transfer runs, and an interrupted download now resumes where it stopped when you send the same files again, instead of starting over.",
    },
    {
      title: "SHA-256 checked on arrival 🔐",
      body: "Senders now stamp each cloud drop with the file's SHA-256, and the inbox verifies the download against it before saving — a corrupted or swapped file is refused, never saved, and the row says 'SHA-256 verified' when the check passes. Local Drop verifies the same way and only confirms delivery after every hashed file checks out. (Cloud verification switches on fully once the small database update for the hash column is applied; until then drops still send exactly as before.)",
    },
    {
      title: "Honest limits, resumable uploads ☁️",
      body: "The cloud inbox said '100 MB' but the storage plan actually stops uploads at 50 MB — big drops used to die halfway with nothing to show. The cap is now 50 MB and enforced before a byte is sent, with the reason stated up front. Files over 6 MB upload resumably, so a flaky connection picks up at the last whole chunk instead of restarting, and every queued file shows its live speed and time remaining. For bigger files, local Drop now carries up to 250 MB per transfer (100 MB per file) on the same Wi-Fi.",
    },
    {
      title: "Share & Link, Phone Link and iPhone tools in Vibely 🟣",
      body: "The Devices surfaces now wear the Nexus Drive Vibely language, like Studio did: pure-black canvas, #1C1C1E panels, one violet accent, pill actions and proper vector icons on the hub cards (the emoji are gone). One shared button system drives the main actions. Pairing, ringing, text & link sending, cloud drops and all 100 iPhone tools work exactly as before — this is the same tools in Drive's clothes.",
    },
    {
      title: "Claim defense now syncs to your account ⚖️",
      body: "Shield 360's Claim Defense (Studio → Takedowns) no longer keeps claims on one device: they live in your Nexus account now, so a claim you log on your phone is on your desktop too, deadlines and all. Claims you logged in 1.74.0 are imported automatically the first time you open the panel — nothing is lost, and if the server can't be reached the panel honestly falls back to the on-device copy until it can sync.",
    },
    {
      title: "A more professional Nexus ✨",
      body: "The whole app gets a design pass: one button system everywhere (same heights, states and focus rings), proper vector icons replacing the emoji ones on feature cards and menus — the Wump card, Phone Link & Drop, plan badges, Shield switches and more — and cleaner cards, spacing and section headers across Home, You, Music, Gram, Videos, Servers and Settings. The Music tools grid no longer chops labels mid-word, and the Studio dashboard hero lays out properly on phones. Chat keeps the look you approved — this is polish, not a redesign.",
    },
    {
      title: "Studio, in Drive's Vibely black & violet 🎛️",
      body: "Studio now wears the Nexus Drive Vibely language: pure-black canvas, #1C1C1E panels, one violet accent, pill actions and card grids — the same tokens Drive uses, applied across the dashboard, distribution, tools and protection sections. The mobile Studio drawer is fully opaque now, so the page never bleeds through it. Everything works exactly as before: uploads, releases, ISRC codes, royalties, claims, licenses, TikTok sounds, Instagram links and analytics.",
    },
    {
      title: "Shield 360: Claim defense ⚖️",
      body: "New in Studio → Takedowns: log claims filed against YOUR songs — Content ID matches, strikes, wrongful takedowns — and Nexus tracks the response deadline for you (your notice's own date wins if you enter it). One tap writes a DMCA counter-notice (§512(g)) pre-filled from the song's Shield record: fingerprint registration date, metadata seal, ISRC/UPC and your contact details. You review, sign and send it to the platform yourself — Nexus prepares the document, it never files in your name. (Claims synced to your account in 1.74.1.)",
    },
    {
      title: "Shield 360: proof-of-ownership pack + pre-release check 📦",
      body: "Every protected song (and the whole catalog from the Protection score card) now exports a Proof-of-ownership pack: one PDF bundling the registration record, file SHA-256, fingerprint, credits, the full metadata-seal history and blocked-upload counts — built to attach to a dispute or counter-notice. And each song's panel gains a Pre-release check: fingerprint registered, locked, sealed, ISRC/UPC and credits verified against what Nexus actually holds, with the exact gaps to fix before you submit to a distributor. The DMCA toolkit also covers Instagram now (Meta's copyright form or its DMCA agent at ip@instagram.com).",
    },
    {
      title: "Wump ×30: transit layer, cycling & terrain maps, 3D buildings 🗺️",
      body: "Thirty Wump upgrades in one drop. A new Transit stops layer (Layers menu) plots the stops around you and refreshes as you pan — tap one for directions. Two new basemaps join the style menu: Cycling (CyclOSM, with cycle routes) and Terrain (Esri relief + labels). The 3D buildings toggle now raises real extruded buildings on the vector maps, not just a tilt. A scale bar and a tap-to-copy map-centre chip keep you oriented, and the compass can finally be calibrated (Wump settings → Compass calibration) when it drifts near metal.",
    },
    {
      title: "Wump journeys: journal, GPX in & out, parked-here pin 🚗",
      body: "Recorded trips are now a journey journal: name each trip, keep a note with it, export it as a standard GPX file any map app can open — and import GPX tracks from other apps straight into the journal, ready to replay. Long-press the map and you'll also find Share this point and Parked here: the parked pin stays on your map with its distance and a Directions button until you clear it. Photo pins grew up too — attach the actual photo you took at a spot (it stays on your device).",
    },
    {
      title: "Wump days: sun chip, check-in calendar, My Wump card ☀️",
      body: "The HUD widgets row gains a Sun chip with today's sunrise and sunset, computed on your device from your own position — no weather service involved. The Check-ins panel grows a month calendar with your check-in days lit up pink. Place cards now say 'Open now · closes 22:00' instead of dumping a raw hours string (when the hours can't be read confidently, the raw text still shows). And your You tab gets a My Wump card: check-ins, streak, trips, distance travelled, saved places and photo pins at a glance.",
    },
    {
      title: "Wump on the move: big speed, walking banner, smarter shares 🏃",
      body: "Car mode gets a proper dashboard speed disc (full-screen mode shows it once you're moving fast). Walking navigation floats a turn banner over the map when the sheet is collapsed, the in-sheet guide gains turn arrows, and the route summary now shows your arrival clock time, mode and step count. Heading links let you pick how long they live (1 h / 2 h / 8 h / 24 h) and the trip card lists each friend's distance, ETA and arrival time. Battery-saver Live (Wump settings) stretches refresh and gentles the GPS while you share. Eight new nearby categories land too: pharmacy, health, ATM & banks, parking, stay, gym, cinema and sights.",
    },
    {
      title: "Hotfix: app crash on load fixed 🛠️",
      body: "Some users hit a full-screen “Something went wrong” error (React error #185) the moment Nexus opened. The Home sidebar's “From announcements you follow” card read its follow list in a way that made React re-render forever. The list is now cached properly, so the app loads cleanly again — no features removed, your follows are untouched.",
    },
    {
      title: "Drive ×50: folders, styled your way 🗂️",
      body: "Fifty Drive updates in one release. Folders get custom covers (pick any image inside the folder), colours and icons, and a proper folder-tree sidebar on wide screens. Smart collections surface Added this week, Big files, Audio projects and Unsorted with one tap. New folders can start from a template (Music project, Photo set, Docs pack), and your own auto-organize rules — extension or keyword → folder — file loose uploads before the built-in auto-sort. Folder styles and rules live on this device, and the sheets say so.",
    },
    {
      title: "Rename anything, in bulk ✏️",
      body: "Bulk rename (any file's ⋯ menu, or a whole folder's) does prefix/suffix, find-and-replace and sequence numbering with a live preview before anything changes. Audio files can also be renamed straight from their ID3 tags as “Artist - Title”.",
    },
    {
      title: "The player grows up: waveform, EQ, sleep timer 🎧",
      body: "Audio now seeks on a real waveform (peaks computed on your device and cached), with EQ presets (Flat / Bass / Vocal / Treble), a sleep timer (15–60 minutes), an optional 1.2-second crossfade between tracks, and playback speed for audio and video. Where you stopped is remembered per track, and Drive Home gains a Continue listening shelf plus Pinned files (up to 6) and a Recent carousel.",
    },
    {
      title: "A media studio inside Drive 🎛️",
      body: "Edit a track's lyrics and save them as the .lrc sidecar the lyrics engine reads; edit title/artist/album/year (written into MP3 tags for real; other formats keep their file tags and the editor says so); set cover art from any Drive image; edit images (rotate, flip, brightness, saturation, resize) and convert PNG ↔ JPG ↔ WebP, always saved as a copy; pull the audio out of a video as a WAV; peek inside a .zip without downloading it; edit .txt/.md with a Markdown preview; and view .csv files as a table. PDFs render with a page-thumbnails rail and jump-to-page, and images/PDFs print with a clean layout.",
    },
    {
      title: "Version history: replace no longer destroys 🕘",
      body: "Replacing a file now archives the old copy first. Every file's Details shows its versions (up to 3 kept) with restore and delete — restoring archives the current file first, so nothing is ever lost by going back. Versions live in a hidden area and count toward your storage, and the panel says so.",
    },
    {
      title: "Sharing, levelled up 🔗",
      body: "Share a whole folder (one 7-day link per file inside it, listed for copying — links stay per-file underneath, and the sheet is honest about that). One-time links that die after the first download are a preset in the share dialog. Images can be shared as a watermarked copy — “Shared via Nexus Drive” burned in, original untouched. Request files gives you a ready-to-send message (there's no public upload page, so it asks people to send files the normal way), and the new More tab totals up your links' views and downloads — totals and last access only, because that's what the share system records.",
    },
    {
      title: "More tab: Wrapped, timeline, backup 🎁",
      body: "The new More tab holds your Drive Wrapped card (files added this year, GB stored, top artists from your tags, most-shared file — copy it and share it), a storage timeline chart built from snapshots taken when you visit (no invented history), a one-tap backup that saves your Nexus data export into Drive (plus a weekly reminder), and a duplicate finder that now resolves each group with one tap: keep newest or keep oldest.",
    },
    {
      title: "Vault care + admin tools 🛡️",
      body: "The Private Vault now reminds you monthly that the passphrase is unrecoverable, can export its index (names and sizes only, from the decrypted view), and can share a file as a clearly-warned decrypted copy — the copy leaves the vault unencrypted, the original never does. Drive settings list your account's devices and offer Download all my data. Admins get storage alerts (set a GB threshold; who's over it is listed in the Storage manager), per-user suspend/unsuspend uploads via the quota system, and a file-type watchlist drawn from the platform's largest files. The standalone Drive app adds pull-to-refresh, a Vibely loading skeleton, and an update banner that only ever prompts — Gentle Updates still means nothing reloads until you tap.",
    },
    {
      title: "Message threads are here 🧵",
      body: "Long-press or right-click any message → Reply in thread to start a side-conversation that stays attached to the original message. The parent shows a thread chip with the reply count — tap it to open the thread panel and reply there without spamming the main chat. Works in channels, servers and DMs, using the same reply system Nexus already had.",
    },
    {
      title: "Servers get an identity: role icons, banner & About ⭐",
      body: "Staff can now give each custom role a small icon (⭐ 🛡️ 🔥 🎧 …) in Server → Roles — it appears beside members' names in chat and the members list. The server header also shows its banner and About text (set them in the server's Look panel). Role icons switch on with a small database update; until it's applied, the Roles panel says so and everything else keeps working.",
    },
    {
      title: "Events: Going / Maybe / Can't go 🎟️",
      body: "Server events now have a third RSVP: Can't go, next to Going and Maybe, with live counts for all three. (Can't-go also rides the same small database update — until then Nexus tells you plainly instead of failing silently.)",
    },
    {
      title: "Groups get a name & photo 👥",
      body: "Group chats can be renamed and given a photo from the header menu → Group info & photo (or tap the group avatar). Renaming works right away; the photo needs the same database update and the sheet says so until it's live.",
    },
    {
      title: "Follow announcements + a getting-started checklist 🏠",
      body: "Open any announcement channel → ⋯ → Follow announcements, and its newest posts land in the new Following card on Home. New accounts also get a Getting started checklist on Home — avatar, first server, first message, first friend, a game, a Gram post — with a progress bar and a little celebration when it's done. Both cards can be dismissed.",
    },
    {
      title: "Achievements on your profile 🏆",
      body: "Your profile now shows milestone badges: First steps, Chatterbox (100 messages), Voice on (first call), 7-day streak, Player one, Archivist (10 Drive uploads), Connector (5 friends) and Server explorer (3 servers) — each with live progress. Two of them (first call, streak) are tracked on this device and are labelled that way; the rest come from your account.",
    },
    {
      title: "Call upgrades: low-bandwidth mode 📶",
      body: "Settings → Voice & Video gains Low-bandwidth mode: one toggle that prioritises audio — incoming video tiles pause and show LOW DATA while your own camera and screen share keep working. Handy on hotel Wi-Fi and mobile data.",
    },
    {
      title: "Privacy, per chat 👁️",
      body: "Two new controls: hide your seen status in a single chat (chat ⋯ menu → Hide my seen here — your app simply stops sending the seen mark there), and a global typing-indicator toggle in Settings → Privacy (stop broadcasting 'typing…' everywhere). Both join the existing per-chat wallpapers, snooze timers, message Translate action and poll closing times — all in this release's round of polish.",
    },
    {
      title: "Private Vault: files only you can open 🔐",
      body: "Drive now has a Private Vault (card on the Drive home). Set a passphrase and files are encrypted on your device with AES-256 before they upload — names included — and decrypted only on your device while the vault is unlocked. The passphrase never leaves your device and is never stored; the key lives in memory only and the vault locks itself after 10 quiet minutes. Nexus cannot read these files, and a forgotten passphrase means the files are unrecoverable — the setup screen says so plainly before you start.",
    },
    {
      title: "Search everything, select everything 🔎",
      body: "Drive search now narrows by type, size and date with filter chips, remembers your recent searches on this device, and groups results by folder. A new Select mode (Select button) lets you tick many files and download, move, share (one 7-day link per file), star or delete them together. Files also move with a folder-tree picker (⋯ → Move to…), folders can move too, and on desktop you can drag a file onto a folder card. Keyboard shortcuts: / search, u upload, n new folder, ? for the full list.",
    },
    {
      title: "Trash, Activity, Shared by me, Insights 🗑️",
      body: "Four new Drive tabs. Trash keeps deleted files for 30 days with a days-left label, Restore all, and an Empty trash that makes you type DELETE (it turns on with a small database update — until Martin applies it, the tab says so and deletes stay permanent). Activity is your Drive timeline — uploads, downloads, shares, restores — with device-only entries labelled. Shared by me lists every live share link with views/downloads, copy and revoke (including revoke-all). Insights shows your usage by type, your 20 largest files, and a duplicate finder (same name + size) with a review-and-delete flow.",
    },
    {
      title: "Playlists and a photo gallery in the player 🎵",
      body: "Playing a folder is now a real playlist: shuffle, repeat (off / all / one) and a playlist panel showing the queue in play order — tap any track to jump. Opening a photo shows the whole folder as a gallery with arrows and a filmstrip, with the filename, Download and Share right there. Uploads got tougher too: a dropped connection retries once on its own (resuming where it left off), and every upload's SHA-256 fingerprint is recorded on your device and shown in the file's details.",
    },
    {
      title: "Security pass: warnings where they matter ⚠️",
      body: "Downloading a program or script file (.exe, .apk, .sh, …) now asks once per session whether you really want it. File details flag a stored-type vs extension mismatch and show the upload fingerprint. Creating a share link warns plainly that anyone with the link can open the file, and shows the full new link once with a copy button. Admin storage changes (default quota, per-user sizes, orphan purge) now name their consequences before they apply. And the standalone Drive app locks itself after 5 quiet minutes — your account password opens it again (turn it off in Drive settings if you prefer).",
    },
    {
      title: "Drive goes Vibely: black, violet, big covers 🎧",
      body: "Nexus Drive has a new default look, modelled on the Vibely music app: pure black, violet accents, pill filters (All / Folders / Audio / Images / Videos / Documents / Shared / Starred), two-column cards with big rounded covers, and folders that open like projects — big cover, track count + total duration, a white Play pill. The now-playing screen is the same style: huge cover, thin progress bar, big white play button. A floating violet + opens the create sheet (New Folder, Upload Files, Upload Folder, Auto-sort) and a dark circle bottom-right tracks live transfers. Every existing Drive power is still there — auto-sort, share links + expiry, email-a-copy, realtime sync, covers, ⋯ menus — and the other themes (Cyberpunk Vice and friends) stay selectable in Drive Settings.",
    },
    {
      title: "Drive photos fixed: real downloads, no more bare white image page 🖼️",
      body: "Downloading a photo from Drive used to open the raw file link in the browser — on iPhone that meant a bare white page with just the picture on it: no filename, no buttons, and nothing actually saved. Every Drive download (file menu, details sheet, player, Studio Vault) now goes through the proper save path: on iPhone you get the share sheet with Save Image / Save to Files, on desktop a real download with the file's real name. Photos in Drive always show as normal file items — thumbnail, filename, size, date and the full ⋯ menu — and the large viewer keeps the filename with Download and Close on the dark background.",
    },
    {
      title: "Lyrics in Drive, powered by the Genius engine 🎤",
      body: "Audio tracks in Drive now get a Lyrics section in the player. Nexus finds the words from a .lrc file sitting next to the track, from lyrics embedded in the file itself, from your own Genius profile songs when artist + title match, or from lyrics you paste once (kept on your device). Synced lyrics highlight line by line while the song plays, karaoke-style, and tapping a line jumps to it. No new external service was added — this runs on the same lyrics engine as the Genius pages and karaoke rooms, and playback never waits on a lookup.",
    },
    {
      title: "Unlimited Drive storage + an admin storage manager 🗄️",
      body: "Drive storage is becoming unlimited: the app now shows your real usage ('X GB used · Unlimited') with a segmented by-kind bar, and per-user limits remain available to founders/admins as overrides. The server-side flip (default quota → unlimited) ships as a database migration that is applied with Martin's approval — until then the old default still applies server-side and the Admin → Storage manager says so plainly. That manager is new and complete: platform totals, files by kind, per-user quotas with last-activity, the 50 largest files, and an orphan scan with guarded, audit-logged cleanup.",
    },
    {
      title: "Wump directions fixed: Drive means drive 🚗",
      body: "The route card's travel mode was silently stuck on Walk — a 20 km trip to Ráckeve came back as a 4½-hour hike. The mode is now a big labelled Drive / Walk / Bike control on the route card, Drive is the default, your choice is remembered, and switching re-plans instantly with the right times. The sheet also behaves now: it collapses to the next turn + ETA while you navigate (drag the handle or tap Steps to expand), and the map's side buttons and radar step aside while it's open instead of painting over your steps.",
    },
    {
      title: "Live navigation: follow, reroute, arrival 🧭",
      body: "Guidance is live: remaining time and distance tick down with every GPS fix, the current step highlights as you pass it, and the camera follows you (pan to pause it, tap the target button to follow again). Stray off the route for real — more than a few seconds, not one noisy GPS fix — and Wump reroutes from where you are; there's a manual reroute button too. Tap any step to preview that turn on the map, tap the expand icon for the whole-route overview, and when you arrive you get a proper arrival card with your trip summary and Save place / Check in / Done. Recent routes (your last five) sit in search — one tap re-plans. While you navigate, the map declutters: photo spots, find-my pins and check-in dots hide until the trip ends.",
    },
    {
      title: "Wump navigation levels up: voice prompts, alternatives, multi-stop 🧭",
      body: "Directions in Wump grew up. Turn on voice prompts (speaker button on the route card, off by default) and your phone speaks the turns out loud as you drive. Car routes now offer up to 3 alternatives with time/distance comparison — tap one to swap. Avoid tolls / avoid highways toggles are on the route card (where the routing engine can't exclude roads, Wump says so honestly instead of pretending). Build trips with up to 4 stops — reorder them with the arrows, remove them, and the totals update. Share ETA sends your arrival time and destination into any chat, and Group destination drops a shared meetup pin for a whole Wump group at once.",
    },
    {
      title: "Home, Work, commute chips and place smarts 🏠",
      body: "Set any saved place as Home, Work or School right from its place card (it was already in Saved Places — now it's one tap where you're looking). Home and Work become one-tap directions chips above the map with a '~min est.' commute readout from where you stand, next to a row of your recent places. Places also remember you: a private note per place (gate codes, parking tips — stored only on your device, shown in the details sheet), and a busy hint from YOUR OWN check-in history ('you usually go around 10:00') — no crowd data, no made-up busy meters.",
    },
    {
      title: "Your Wump story: timeline, Wrapped, badges 🏆",
      body: "The HUD gains a Location timeline — your trips, check-ins and saved visits in one day-by-day feed (all local data). Wump Wrapped builds your month in review — explored %, trips, check-ins, active days, top place — as a shareable neon card. Explorer badges unlock at 1/5/10/25/50% explored with a toast. And the HUD widget row now shows your nearest live friend with their distance.",
    },
    {
      title: "Arrival alerts, share cards and snapshot exports 📍",
      body: "When a friend who is ALREADY sharing live with you walks into one of your saved places, you get an in-app ping (toggle in Wump settings — no new data is collected; it reads the live pins you already see). In Meetup mode you're alerted when a participant reaches the midpoint. Share-my-view now renders a real image card (place, style, live friends) via the share sheet, snapshots export as image cards with their places list, and long-pressing the map can copy the coordinates. New settings: km/mi units across Wump, Neon/Vice sound packs, larger pins and high-contrast labels for accessibility.",
    },
    {
      title: "Chat: recurring schedules, smart Mentions, media gallery 💬",
      body: "Scheduled messages can now repeat daily or weekly — sending a due one rolls it to the next occurrence. The chat list gains a smart Mentions filter (unread chats whose latest message @-mentions you or @everyone) next to Unread/Muted. Every conversation gets a Media, files & links gallery (in the chat ⋯ menu) with Photos / Files / Links tabs — tap anything to jump to the message. The composer shows a live character count (your per-chat drafts already restored on switch — now you can see them counted too), and photos in chat blur-up softly as they load.",
    },
    {
      title: "Calls: live captions (beta) + noise strength 🎙️",
      body: "A new Live captions toggle in the call More menu captions YOUR voice on your own device with the browser's speech recognition — labelled beta, off by default, and honest about scope: it can't caption other people, nothing is recorded or sent anywhere. Nexus Clear noise suppression gets a strength slider in Settings → Voice & Video, so you can trade noise rejection against catching soft speech. Quick status presets (In a call · 30m, Listening · 1h, Do not disturb · 4h, Focus · 2h) sit under the custom status box and set + auto-expire in one tap.",
    },
    {
      title: "Servers get quiet hours 🌙",
      body: "Right-click a server → Quiet hours: pick a window (22:00–07:00, say) and that server counts as muted inside it — rail dims, unread stays quiet — then unmutes itself in the morning. It's a per-device schedule on top of the normal mute, and it wraps past midnight properly. Also in this batch: per-chat pin notes, in-chat search and voice-note speeds were already yours (checked and confirmed working), and the Drive/Gram/Games corners below.",
    },
    {
      title: "Photo markup, Drive duplicates, Gram + Games 🎨",
      body: "The photo editor gains a Draw & text tab — sketch freehand in seven colours or tap to stamp text on a photo before sending; marks are baked into the image when you attach. Drive now warns when an upload matches an existing file's name AND size, with Replace / Keep both / Skip instead of silently renaming. Gram's composer autosaves your caption as you type and offers it back next time (media needs re-picking — files can't be autosaved), and highlights can be renamed and reordered. Games leaderboards gain a Friends · this week view next to the global board. Settings → My data exports your profile, settings, folders, scheduled queue, saved messages and Wump places as one JSON file, and lists the devices Nexus has seen signed in as you (with an honest note: it's a device list, not a session list — Forget removes the record, it doesn't sign the device out).",
    },
    {
      title: "Wump: white map is back + a tidy full-screen HUD 🗺️",
      body: "Martin's verdict on the Cyberpunk overhaul: good — but the map was nearly black and the controls were doubled up. Fixed: (1) The map opens on the clean white Daylight streets again by default; Neon Night, Vice Sunset and Satellite Neon are still one tap away in the Wump settings sheet, and if you picked a neon look yourself it stays picked. (2) No more duplicated buttons — in full screen the legacy side rail keeps only your avatar, styles/settings live in the HUD sheet, measure lives in the long-press menu, search is the search bar, and recenter moved to the right-hand stack where it can't sit on the radar. (3) The top of the screen is one clean stack now: EXIT + live/explored/GPS status on row one, search and category chips on row two — the compass is a compact dial, the phone-battery and style chips moved into the settings sheet, the radar has its own clear corner, the left buttons stack above it with even spacing, and the map credit line sits above the tab bar instead of behind it.",
    },
    {
      title: "GIF picker fixed on iPhone 📱",
      body: "The GIF picker panel slid off the left edge of the screen on iPhones — the search field, the first column of GIFs and the paste-a-link row were clipped, because the panel hung off the GIF button while that button sits in from the screen's edge. On phones the picker now opens as a full-width bottom sheet (the same pattern as the emoji picker): it always fits the screen, respects the safe area, uses 2 columns on the narrowest phones and 3 on wider ones, and the category tabs scroll inside the panel instead of pushing it wider. Desktop keeps the popover exactly as before.",
    },
    {
      title: "Wump goes FULL SCREEN — Cyberpunk × Vice overhaul 🗺️🌆",
      body: "Wump no longer sits in a little rounded card inside Nexus — it takes the whole screen, edge to edge, with the Nexus bars hidden until you tap EXIT. The map opens on a dark neon night-city style, with three looks (Neon Night, Vice Sunset, Satellite Neon) plus an automatic day/night switch, glowing friend pins, glass HUD panels with neon edges, an optional scanline overlay, and designed SVG markers for coffee, food, bars, parks and more instead of emoji. The Nearby / Friends / Groups / Music / Profile tabs now float over the map in a neon glass bar — everything still works exactly as before, just bigger and louder.",
    },
    {
      title: "30 new things inside Wump 🎛️",
      body: "A floating HUD adds: a live radar minimap with sweeping contacts, a compass strip, speed readout, and widgets for live friends, explored %, GPS accuracy and phone battery. Record trips and replay your route trace on the map; see your explored heatmap and a fog-of-war toggle; check in with a neon stamp and keep day streaks; drop a 30-minute beacon friends can see; Meetup mode finds the midpoint between you and picked friends with honest straight-line ETA estimates; long-press the map for quick actions (place info, check-in, beacon, measure, photo pin, save place); the measure tool now estimates area for closed shapes; save places into your own neon collections, snapshot areas for offline, mark photo spots, share your current view as a link, and tune it all in the new Wump settings sheet (styles, overlays, sounds, haptics, auto-hide HUD). Your location sharing rules did not change — everything new reads only what Wump already shows you.",
    },
    {
      title: "Hear your call in the background 🔊",
      body: "Martin asked why a voice call goes quiet when Nexus isn't the open app. Nothing in Nexus was tearing calls down — but playback leaned on the browser keeping our audio alive, and browsers suspend it when a page is backgrounded, while iOS interrupts it for Siri, other calls and route changes. Now: a silent keep-alive loop holds the audio session open during calls, the call registers with your OS media controls (with your partner's name, and headset/lock-screen mute & hang-up where the browser supports it), iPhone treats Nexus audio as call audio for the whole call, and when the system does suspend or interrupt the sound, Nexus recovers it by itself instead of waiting for a tap. Honest limit, also in the Guide: a fully closed iPhone Safari page can still be paused by iOS — no website can override that; the installed app keeps background calls audible best. Toggle it in Settings → Voice & Video → Background call audio.",
    },
    {
      title: "Two crash-loop bugs fixed 🪲",
      body: "A sweep for the React #185 crash family (a store selector that invents a new list on every read makes React re-render forever) found two live ones: the member-search dialog in group and server chats, and the team detail view in Teams. Both now read stable data and compute their lists the safe way, with regression tests. The rest of the audit came back clean: no leftover TODO/FIXME markers, notification and JSON storage reads are all guarded, and every major surface already sits behind an error boundary.",
    },
    {
      title: "Notifications fixed: chats that went silent on iPhone notify again 🔔",
      body: "A notification hunt found why some chats never buzzed your phone. (1) iPhone silently kills Home-Screen-app push subscriptions, and Nexus believed its own cached 'notifications on' state — so the server push went to a dead address AND the on-device fallback was suppressed. Nexus now verifies the subscription is actually alive, re-creates it by itself when it has died, and falls back to a local banner whenever push can't prove it's live. (2) A chat you had open could stay 'on screen' in the app's mind after the phone was locked (iOS doesn't always tell the page it was backgrounded), muting that chat's counters and banners — suppression now needs a fresh 5-second heartbeat, so it expires on its own. (3) In the iPhone app, local banners were skipped in favour of server push the moment the phone registered — even if that registration never actually saved; now APNs is only trusted once the token is safely stored server-side.",
    },
    {
      title: "Notification health + test banner in Settings 🩺",
      body: "Settings → Notifications now shows this device's real status — supported here, permission, and whether a live subscription exists — with a plain-English note about the weakest link, and a 'Send test notification' button that proves banners can display on this device. If notifications ever go quiet again, that panel tells you which link in the chain broke.",
    },
    {
      title: "Community: request features & propose bug fixes — open to everyone 💡",
      body: "Apps → Community is a public board where any signed-in member can request a feature, vote on other people's requests, and propose bug fixes for the team to review. Staff set the status on each item — New, Planned, In progress, Shipped, Declined — and bug-fix proposals are only visible to you and staff. Nexus AI's Updates & issues tab has the same board built in. Nothing auto-ships: people propose, the team reviews, then it gets built. Five submissions a day for regular accounts (staff are exempt).",
    },
    {
      title: "Nexus AI, fixed up 🤖",
      body: "A bug hunt through Nexus AI and the Bot Builder: bot reply templates can no longer be corrupted by $ patterns or re-expand placeholders inside your own text, empty keywords can't make a bot answer everything, {time} and {date} use the real message time, script error messages point at the right line, and the script safety scan no longer rejects ordinary words like 'fetch' inside a quoted reply (while still blocking disguised code). The 'Check issues' button now actually opens Check issues, tab switches can't send the wrong ticket type, curly apostrophes from phone keyboards are understood, and 'search messages for…' no longer searches for the word 'for'.",
    },
    {
      title: "Creator analysers: BPM + key, loudness, cover safe-zones 🎚️",
      body: "Three new on-device analysers in Apps. BPM + Key Detector estimates a track's tempo (with tap-tempo correction) and musical key from the audio itself. Loudness Checker measures LUFS-style loudness and true peak and compares them with the Spotify, Apple, YouTube and podcast targets, with the exact gain change each wants. Cover-Art Safe Zones previews your artwork against Spotify, Instagram and YouTube crops with the text-safe area marked. Plus a Metadata / ISRC Sheet with validated ISRC + UPC codes and distributor-ready CSV export, and a Collab Brief Board for collecting verses against one brief.",
    },
    {
      title: "Christmas Day & New Year rooms 🎄🎆",
      body: "A Christmas Day family photo wall (frames, captions, one PNG export), a Secret Santa reveal room — draw on-device so nobody draws themselves, hand out reveal codes, unlock at the time you pick — a New Year countdown party room with a confetti moment at midnight, a 2027 vision board (goals as a board, no streaks), and a winter sticker pack maker that turns photos into framed sticker PNGs.",
    },
    {
      title: "Scheduled messages, bookmarks, ranked polls 💬",
      body: "Scheduled Messages: queue a message and send it when it's due, through the real send path (synced to your account once the server table lands; on-device until then, and labelled so). Message Bookmarks: save messages into named collections from their message links. Voice Note Bookmarks: drop named markers on a voice note's waveform and tap to jump back. Ranked Polls: voters rank the options and the winner is decided by instant runoff, rounds shown. Channel Q&A + Slow-mode gives hosts a question queue and per-channel slow-mode settings.",
    },
    {
      title: "Per-chat notification modes 🔔",
      body: "Every chat now has a Notify me mode — All messages, Mentions only, or Muted — in the chat's sound menu, next to the per-chat sound. Mentions only means the chat still counts unread, it just stays quiet unless someone @-mentions you. The quick switcher (Ctrl/⌘ K) also grew places and actions: jump to Drive, Nexus AI, Community or Settings, or run Mark all chats as read — which also has its own button above the chat list now.",
    },
    {
      title: "Staff panels: sync, SLA, cohorts, storage forecast 🛠️",
      body: "Drive Sync Status shows whether Drive realtime is actually live (subscription state + last event). Report SLA reads the real moderation queue — open count, oldest waiting, % resolved within 24 hours. New-user Cohorts charts weekly signups from admin activity data (first-message conversion isn't attributable from the aggregates, so it shows as unavailable rather than a made-up number). Version Adoption shows the live build and release timeline and says plainly that per-user adoption isn't tracked. Storage Forecast projects growth toward the January 8 quota deadline from real totals — you enter the plan quota; it's never guessed.",
    },
    {
      title: "Small things that add up ✨",
      body: "Your emoji frequents and recents now sync across your devices through your profile. Statuses can run for 1 hour, 8 hours, 24 hours or a week — no longer always 24. Voice-note transcripts get Copy and Share buttons. A Games widget joins the home sidebar with your daily-challenge streak and today's challenge status. And Apps → Downloads keeps a history of everything you saved through Nexus on this device, with totals and re-downloads.",
    },
    {
      title: "Voice hotfix: calls and iPhone microphones fixed 🎙️",
      body: "Voice calls had a real mic bug: Nexus demanded the saved microphone with an exact device id and studio-exact capture settings (48 kHz, 16-bit, 10 ms). iPhone Safari rotates its hashed device ids and the built-in mic can't promise those exact numbers, so a working microphone was refused or thrown away — it looked like your mic 'wasn't picked up'. Now the saved mic is a strong preference instead of a hard demand, capture settings are ideals the browser can bend, a mic that reports back under a different id is accepted instead of killed, and if your selected mic is genuinely gone Nexus falls back to your default input and tells you (and remembers the working route). The silent-mic watchdog also acts now: 15 seconds of silence from a live mic re-acquires it on the default input once, instead of only showing a chip. And if the mic fails outright you still join the call, with a clear banner and a Retry microphone button.",
    },
    {
      title: "Mute is absolute again — founder listen-in removed 🔇",
      body: "At the founder's own request, the founder listen-in feature (1.43.0) is gone completely. While muted, your microphone track is now disabled and the call gate hard-closes: your audio is not sent to anyone, whatever their rank, and a muted participant is silent for every listener with no speaking ring. The 'Founder listen-in active' badge is removed too. Muted means muted.",
    },
    {
      title: "Staff notices: warnings actually reach you now 📬",
      body: "Until now, when staff warned a member it only went into a private log — the member never saw it. There's now a Staff Notices inbox (your avatar menu, with an unread badge): official warnings and staff messages arrive there, marked by kind, and staff warnings from the admin desk are delivered straight into it. Only real staff can send them, and the inbox itself reminds you staff will never ask for your password.",
    },
    {
      title: "Voice notes get transcripts 🎙️→📝",
      body: "Record a voice note in a browser with speech recognition and Nexus transcribes it live, on your device, while you talk (watch for the CC chip). The text is attached to the message: anyone can tap “Transcript” under the note to read instead of listen, and in-chat search now finds voice notes by what was said in them. No audio ever leaves your device for this — it's your browser's own speech recognition.",
    },
    {
      title: "Chat folders sync across your devices 🗂️",
      body: "Your Telegram-style chat folders (the tabs above the chat list) used to live on one device only. They now sync to your account: create or edit a folder on your phone and it's there on desktop, deletes included. Offline or signed out, folders keep working locally exactly as before.",
    },
    {
      title: "Translate this chat 🌍",
      body: "Chat header → ⋯ → “Translate this chat” turns on per-chat translation: messages in another language are translated on-device into yours (Chrome's built-in translator), each with a “show original” tap. It's per chat and per device — turn it on for the group that speaks Hungarian, leave it off everywhere else. Browsers without an on-device translator simply keep messages as written, and the toggle tells you so.",
    },
    {
      title: "Thread summaries, pinned to the chat 📌",
      body: "“Summarize thread” in the chat menu builds a digest from the loaded messages — who talked most, the most-reacted messages, key points, decisions and plans, questions that look still open, and links shared. It's extractive and runs entirely on your device (no AI service, nothing uploaded), and the card says exactly that. Pin it and it lives at the top of the chat as a catch-up card.",
    },
    {
      title: "Creator tools, levelled up 🎚️",
      body: "Five full builders join the Apps hub. Split Sheet Pro: a real split-sheet document — collaborators, roles, shares that must total 100%, legal names, PRO + IPI numbers, payout previews and print-ready text/CSV exports. Sample Pack Builder: tag sounds with key + BPM, get clean numbered file names and a zip-ready manifest. Pre-save Page Builder: a standalone countdown + smart-links page you download as one HTML file. Setlist Flow: every transition scored for Camelot key + tempo, an energy arc, and one-tap sort-by-flow. Beat Tag Placer: schedule your producer tag over a beat (with a dip under the tag) and render the tagged WAV on-device.",
    },
    {
      title: "Christmas Eve set 🎄",
      body: "Thank-You Cards (Apps): turn an advent gift into a designed 1080×1080 card — six festive designs, templates, your words — and download the real PNG. The Advent Finale: doors 24–25 glow gold while they're live (Dec 24–25), with a season keepsake card (doors opened, Premium earned, rarest token) you can copy and share. Holiday call themes dress your video-call stage — Christmas Eve, Winter Wonderland, Golden Finale, Candy Cane, Aurora Night — plus a group-photo button that snaps the stage into a framed PNG. The Snow Globe profile effect settles snow into a drift at the bottom of your profile card — click the card to shake the globe. And Nexus Radio gets a Holiday Room: live Christmas stations plus the community's holiday picks in the shared queue.",
    },
    {
      title: "Report public shares without an account 🚩",
      body: "The Report button on public share pages (Acetate listens, Drive shares) no longer turns signed-out visitors away: there's a real form — reason, details, optional email — that files straight into the safety team's queue with the share reference attached. Signed-in reporting works exactly as before.",
    },
    {
      title: "Admin: quota cleanup, orphan reaper, audit viewer, feature flags 🛠️",
      body: "Staff get four new power tools. The quota cleanup assistant reads live storage numbers and returns a ranked plan (orphans first, then over-limit users, then the dominant file kind) aimed at the Supabase quota warning. The orphan reaper lists storage objects no Drive row points at — report-only, with a copyable report; nothing is ever auto-deleted. The audit log is now a viewer: filter by action, staff member, target and date, expand raw details, export CSV. And the feature-flag panel puts kill switches for Phone Link, Locator, Live stage, Drive uploads, converters, imports and the distribution panel behind rank-checked toggles, each change audit-logged.",
    },
    {
      title: "Build your own bots in Nexus AI 🤖",
      body: "Apps → Nexus AI → Bots is a Bot Builder: name a bot, pick an emoji, and give it rules made of blocks — a trigger (a keyword, a !command, an every-N-minutes schedule, or a member joining) plus an action (a template reply using {user}, {message}, {time} and {random:a|b}, a poll, a reminder, a dice roll, a coin flip, or app info). A Script mode shows the exact same rules as editable text with a strict validator and line-by-line errors. Bots are declarative automations, NOT executable code — there is no JavaScript, no eval and no network access for bots, ever, which is what makes them safe to share. Test everything in the built-in playground (with the real 3-second rate limit and loop guard: bots never answer other bots or themselves), let enabled bots answer in your Nexus AI chat with the BOT badge, and share bots with a [bot:…] code — imports arrive switched off in the sandbox and are re-validated from scratch. Bots are kept on your device; server scope can be configured for servers you admin, and the builder says plainly that automatic in-channel replies aren't live yet.",
    },
    {
      title: "Report bugs & send updates through Nexus AI 🐛💡",
      body: "Nexus AI grew an “Updates & issues” tab. “Report an issue” files a real bug ticket — what happened, what you expected, which surface — straight into the team's support queue; “Send an update” sends feature ideas and suggestions the same way, tagged as Nexus AI updates. “Check issues” shows the live app status read from the health check at that moment, the latest release notes, and your own submissions with their ticket numbers, kept on your device. Asking Nexus AI (or the Guide) “how do I report a bug?” now routes straight here.",
    },
    {
      title: "Crash-proofing: one broken panel can't take Nexus down 🛡️",
      body: "A bug sweep found the real structural weakness behind full-screen crashes: dialogs like Settings rendered with no error boundary above them, so a single throw inside a panel unmounted the entire app into the “Something went wrong” screen. Modals now sit behind a boundary (closing the dialog clears the crash), every Settings section has its own boundary that revives when you switch section, and the sidebar widgets are isolated too. The sweep also audited Settings, the profile card, Drive menus and sheets, the Genius editor and viewer, call UI and widgets for the React #185 loop family (set-state-in-render, unstable effect dependencies, fresh-object store selectors) — no other live instances were found — and fixed a stale hard-coded version string in Settings that still said 1.51.0.",
    },
    {
      title: "Hotfix: Account Settings crash on new accounts fixed 🛠️",
      body: "Opening Settings → My Account on a brand-new account could crash the app with a React error (#185). The Genius editor read your badge list through a store selector that invented a brand-new empty list on every check for anyone who hasn't earned a badge yet — the app read that as “something changed” over and over and spun until it gave up. The selector now returns one shared, stable empty list (the same fix was applied to three other spots with the same pattern: Wump profile links, server templates and the Who-reacted panel). Every Settings tab was also audited end to end: the Welcome screen hints no longer claim it's off by default (it's on), the version shown under About & legal is the real one again, and the Genius lyric editor's buttons wrap properly on small phones. If you hit the “Something went wrong” screen, this update is the cure — no action needed on your side.",
    },
    {
      title: "Nexus Drive is now its own app ☁️",
      body: "Drive has a standalone home: nexusproject.cc/drive/app boots straight into your files — no chat chrome — and installs on its own as “Nexus Drive” with its own icon. Same account, same files, and changes made anywhere in Nexus show up live. Studio Drive has an “Open Drive app” button, and a mobile-drive shell is ready for the App Store family.",
    },
    {
      title: "The Drive ⋯ menu can't trap your scroll any more",
      body: "The file menu used to be a see-through strip floating over the list, and while it was open the page behind it stopped scrolling. It is rebuilt: on phones it is a solid bottom sheet you can scroll inside, on desktop a solid popover that stays on screen — and closing it always gives your scroll back.",
    },
    {
      title: "Drive themes: Cyberpunk Vice, Midnight Neon, Proton Clean 🌆",
      body: "Drive Settings (the gear in Drive) restyles Drive only: Proton Clean (the calm default), Cyberpunk Vice — futuristic neon pink and cyan glow over deep violet glass, GTA-Vice attitude with cyberpunk chrome, file names still perfectly readable — Midnight Neon, or Follow app theme. Data Saver and reduced-motion calm the glow.",
    },
    {
      title: "Drive Settings: view, auto-sort, upload folder, delete confirm ⚙️",
      body: "One settings panel on every Drive surface: the view Drive opens in (list or grid), the auto-sort toggle, a default upload folder for when you are not browsing one, and confirm-before-delete — turn it off if the prompt slows you down.",
    },
    {
      title: "Founder storage quotas 👑",
      body: "Founders set Drive storage for everyone in Drive Settings → Storage: a default quota (Unlimited, 5/25/100/500 GB or any custom size) plus per-user overrides — search a member, give them Unlimited or a size, or reset them to the default. Finite quotas show “X of Y used” in Drive, and the upload queue now refuses files that cannot fit (counting what is already queued) with a clear message instead of failing at the end.",
    },
    {
      title: "Nexus Drive, redesigned — Proton Drive style 🗄️",
      body: "Drive gets a whole new panel, modelled on Proton Drive: calm, spacious, and your FULL file names are always visible — names wrap over two lines instead of being cut down to “D…”. A breadcrumb top bar carries search, a List/Grid view switch and sorting; on desktop a sidebar holds My files, Recent, Shared and Starred plus the folder tree and a slim storage meter. Every row action — preview, play, details, download, share, email, rename, move, star, delete — now lives in one tidy ⋯ menu, checkboxes only appear when you hit Select, and tapping Details opens a side sheet with everything about the file. Grid view shows big thumbnails and posters. Everything you rely on is still there: the multi-file upload queue, auto-sort into Music/Stems/Photos/Media/Docs, sort-existing with undo, share links with password/background/expiry/download caps, previews, offline copies, folder sync and email-a-copy.",
    },
    {
      title: "Cover art for your MP3s 🎨",
      body: "Audio files in Drive can carry a cover: open a track's ⋯ menu → Cover art (or its Details sheet), pick an image or choose one from your Drive Photos, and it becomes the track's thumbnail in Drive lists and grids — and the artwork in the player. Covers are stored as small sidecar files in a hidden “.covers” folder, linked to the track by id, so renaming or moving the track never loses its art; deleting the track removes its cover too. For MP3s there's also “Embed into MP3 copy”: it writes the cover into the file itself (a proper ID3 APIC frame, other tags preserved) and saves it as a new “name (cover).mp3” — the original is never touched.",
    },
    {
      title: "Drive auto-sort: files file themselves 🗂️",
      body: "With Auto-detect uploads, loose files added at the Drive root now land where they belong — audio in Music, stems in Stems, images in Photos, video in Media, documents and archives in Docs — in both the Drive app and Studio Drive. The upload queue shows each file's destination before it lands and the finished toast groups by folder. Already have a messy root? “Sort root files” files everything loose in one go (folder labels only, nothing re-uploads) with an Undo. Browsing inside a folder — or dropping a whole folder tree — always keeps your structure, and the Auto-sort switch lives in Upload options (Drive app toolbar too).",
    },
    {
      title: "Studio home: activity, pins, notes & sound 🎛️",
      body: "The Studio dashboard grows a creator home block: quick actions (upload video, new release, Drive, Acetate, export), a recent-activity feed merging your newest videos, releases and Drive files, Drive storage-by-kind bars, Acetate projects you can pin to the top (kept on your device), session notes that save as you type, and an EQ preset + headphone-profile quick switch wired to the same player settings Acetate uses. Export studio data downloads it all as JSON.",
    },
    {
      title: "Admin: a whole Manage tab 🛡️",
      body: "Staff get a new Manage tab in the Admin Panel: a searchable user directory (role, status and joined filters) with a detail drawer — profile, stats, devices, reports — rank changes that can never exceed your own rank (the founder is untouchable), timed or permanent suspensions with reasons, unsuspend, forced username resets, profile resets, staff notes, audit-log warnings, a recent-messages quick view, and per-user data exports that are themselves audit-logged. Plus a live online list, signup and message charts, the oldest-open reports, a broadcast announcement composer, a word-filter chip editor, the registrations open/closed switch, a release publisher helper, and a server list manager.",
    },
    {
      title: "Nexus Snap Pro: 20 camera upgrades 📸",
      body: "The Snap camera gains a Pro toolbox (the wand button): a live RGB histogram with exposure hints, Beauty skin-smoothing and Night boost baked into the photo, a simulated Portrait blur (centre sharp, edges soft), burst mode (3/5/10 frames — the rest save themselves), a photobooth that stitches 4 counted-down frames into one classic strip, and draggable emoji stickers that are burned into the shot exactly where you place them. Selfies get true view — the preview now matches the Natural/Mirrored setting — plus a 5-second timer and the Gram-ready 4:5 ratio.",
    },
    {
      title: "Snap: scan, speak, draw ✍️",
      body: "Point the camera at a QR code to open or copy what it holds (Chrome/Edge), or turn on the voice shutter and say “cheese”. After the shot you can Draw & text on the photo before sending, check its capture details, post it straight to your Gram story or feed, or save an extra copy into Drive → Photos. The camera keeps a filmstrip of this session's captures for quick re-opening, a Silent shutter switch kills sound, vibration and screen flash in one tap, and the Snap gallery grows an On this day memories row plus a collage maker that stitches 2–4 photos into one square.",
    },
    {
      title: "The blue sparkle button is gone ✨🚫",
      body: "The floating Nexus Guide button that hovered over Gram, Drive and Settings is removed. The Guide still lives in the sidebar card, in Apps, and on Ctrl/⌘ J — it just doesn't float over your content anymore.",
    },
    {
      title: "NexusGram Plus: 50 updates 📸",
      body: "A whole Gram toolkit under Gram → Stats: save collections (and filter Saved by them), caption drafts, a scheduled-post reminder queue, Shorts watch history with seek bar and remembered volume, Explore search history and real trending tags, feed training (see less from an author or hashtag), comment pinning and likes, feed density + autoplay rules, story sticker presets, quick-link bookmarks, and creator extras — engagement rates, best posting hour and like milestones. Local tools are stored on your device and labelled as such.",
    },
    {
      title: "Wump: 30 trip upgrades 🚌",
      body: "Bus & rail grows up: sort journeys by fastest, cheapest, fewest changes, least walking or earliest arrival, with ⚡/💰 badges on the winners; CO₂ estimates, walk-vs-ride distances and fare per km from the real timetable data; calendar (.ics) export, live-ETA copy and voice announcements per journey; trip settings for walk speed, units, max walking, alert radius, voice and vibration departure alerts; a live next-departure countdown with big-text Board mode; long-gap service notices; and a weekday commute planner. Boards now age honestly while open and can auto-refresh.",
    },
    {
      title: "Chat: 20 fresh updates 💬",
      body: "Message edit history with a version diff, a Who-reacted panel, copy-as-quote-card, jump-to-date, per-chat quiet hours, more reminder snoozes (2 days, Monday 9:00), bookmark folders + export for Saved messages, poll results export (CSV), typing names, group member search, scheduled statuses, emoji frequents in reaction bars, pin notes, game play-streaks, unit-converter history, a Pomodoro session log, call speaking stats, and screen-share zoom (Fit / 1.5× / 2×).",
    },
    {
      title: "Servers: deeper settings 🛠️",
      body: "Slowmode countdown in the composer, server templates you can share as text codes, an invite-links stats strip, role colour swatches with a readability preview, a live Discover-card preview while you write your blurb, member filters by role, an onboarding-questions builder, and emoji search + sorting.",
    },
    {
      title: "Music tools polished 🎵",
      body: "MP3 downloader history gets search and tidy-up controls; EQ presets can be shared and imported as text codes; the tuner keeps a session history with in-tune stats; a batch stem-rename tool plans collision-safe names from a token pattern; and promo caption packs + beat lease contracts keep a re-copyable history on your device.",
    },
    {
      title: "Beat lease contracts, generated in seconds 📄",
      body: "Creator Studio in Apps: pick a tier — Basic (MP3, 50k streams), Premium (MP3+WAV, 250k), Unlimited (stems, no caps) or Exclusive (the beat leaves the shop) — set the price, term and publishing split, and Nexus writes the full plain-language agreement with your names in it. Copy it or download the .txt. It's a template, not legal advice, and it says so on the contract.",
    },
    {
      title: "Caption + hashtag pack for your release 📣",
      body: "Tell it the track, artist, genre, mood and whether it's out now or coming soon, and get three caption options plus a right-sized hashtag set for Instagram, TikTok, X or YouTube — the same track always gets the same pack, so your whole team posts consistently.",
    },
    {
      title: "Waveform posters + fan links 🌊🔗",
      body: "Waveform poster maker turns any audio file into a 1080×1080 poster with its real waveform (decoded on your device, nothing uploads) in five themes. The fan-link builder collects your Spotify, Apple, YouTube, SoundCloud, Bandcamp, TIDAL, Deezer and Amazon links, checks each one actually points at the right service, and formats the share text for your nexusproject.cc/l/ page.",
    },
    {
      title: "Ear training drills 👂",
      body: "A companion to the Instrument tuner: hear two notes, name the interval. Streaks, accuracy, levels from “Warming up” to “Golden ears”, and a cheat sheet — all-time stats are saved on your device.",
    },
    {
      title: "Christmas Eve gift room 🎄",
      body: "A festive room with the live countdown to the Dec 24 18:00 gift-door opening, how many doors you've already opened, and a wish wall. When the doors open it points you straight at Christmas Gifts.",
    },
    {
      title: "Holiday photo frames + New Year fireworks 🖼️🎆",
      body: "Frame a photo in Christmas lights, snowfall, New Year gold or candy cane, add a caption and download the PNG. And the fireworks app counts down to midnight Jan 1 with a launch-your-own show — the gold New Year theme notes are in Appearance.",
    },
    {
      title: "2026 Nexus Wrapped 🎁",
      body: "Your year on Nexus as a shareable card: days here, messages sent, your top game and best score, Christmas gifts opened and your longest activity streak. Built only from your real data — anything Nexus can't count is left off, never invented.",
    },
    {
      title: "Resolutions board with streaks ✅",
      body: "Pin your 2027 resolutions and check in daily: progress bars, day streaks and best streaks per resolution, saved on your device. Small and daily beats big and never.",
    },
    {
      title: "Karaoke room 🎤",
      body: "Paste LRC lyrics (export them from your Genius page editor), add the song file, and sing: lines light up in time, the big 🎤 button scores your timing, and duet mode splits lines between singers A and B. Open a Nexus Party and start together on the count of three.",
    },
    {
      title: "Watch-party queue 🍿",
      body: "Queue YouTube, Vimeo or direct video files, vote the running order, and the top pick plays in the built-in player. The host drives Next; the queue order is the same for the whole party.",
    },
    {
      title: "Story highlights archive ✨",
      body: "NexusGram stories no longer have to die at 24/48 hours: file them into named highlights on your profile (they keep a copy of the photo/video and caption), and visitors can watch them any time from the bubbles under your bio.",
    },
    {
      title: "Close-friends lists 💚",
      body: "Curate a close-friends list in NexusGram and in chat statuses, then post stories only they can see — they wear the green ring. Nobody is told when you add or remove them. On NexusGram, manage the list from your profile; in chat, from the 💚 button in the status tray.",
    },
    {
      title: "Snooze & reminders centre 🔔",
      body: "Snoozing grows up: chat headers now offer 1 hour, until tomorrow morning, 1 week, and end-snooze; message reminders add 3 hours and next week. The new Apps → Snooze & reminders page lists everything currently snoozed and every pending reminder, with wake/cancel and tap-to-open.",
    },
    {
      title: "Admin Power: storage, backups, incidents, release day 🛠️",
      body: "Admin Ops gains a Power section: a storage quota dashboard (vault totals, per-user bars, who's near their limit), a backup/export checker that grades your last export's freshness, coverage and checksum, an incident banner control (rank 3+; shows a status line at the top of Nexus for everyone, with tone and optional auto-expiry), and a release-day checklist whose health items check themselves against the live site.",
    },
    {
      title: "Getting started checklist 🧭",
      body: "New members get an eight-step onboarding checklist in Apps — display name, avatar, first friend, first message, join a space, post a story, play a game, notifications on — with a live progress ring computed from their real account.",
    },
    {
      title: "Safety, reporting & blocking — the full set 🛡️",
      body: "Nexus now has the complete store-grade safety kit. Report anything — every message, profile, NexusGram post and shared item — with a reason (spam, harassment, hate, sexual content, violence, self-harm, impersonation, other) and it lands in the staff moderation queue, which now shows its oldest unresolved report against a 24-hour target, flags accounts with 3+ open reports, and gives staff one-tap Warn, Suspend 24h and Ban next to Delete message. Blocking is complete too: blocked people's posts are hidden in NexusGram (their chat messages were already placeholdered), and their calls are now declined automatically instead of ringing you. The staff word filter demonstrably covers messages, usernames, display names, statuses and bios — same list, same rules, checked before you hit send or save.",
    },
    {
      title: "Terms, guidelines & real account deletion 📜",
      body: "Sign-up now asks you to accept the Terms & Community Guidelines (zero tolerance for abusive content, in the app at /guidelines) and the Privacy Policy, and the acceptance is stamped on your account; existing accounts get a one-time prompt on their next sign-in. The Privacy Policy (/privacy) now also covers Nexus Drive files. And deleting your account in Settings → My Account is the real thing: type your username and DELETE, re-enter your password if you have one, and Nexus removes your uploaded files, your profile and your sign-in, then signs you out everywhere. Support is published on the guidelines page and in Settings → My Account → About & legal: owner@qyopy.hu.",
    },
    {
      title: "Photo zoom + Save to Drive 🔍",
      body: "The photo viewer finally zooms: pinch on touch, double-tap or double-click to jump between 1× and 2.5×, mouse wheel and +/− buttons (with a reset) on desktop, and drag to pan while zoomed. Closing gestures — backdrop tap and swipe-down — only work at 1×, so they never fight the zoom, and everything is smooth transform-only motion that respects Reduce motion. The viewer and photo messages (long-press menu) also gain “Save to Drive”: pick a folder (Photos by default — it's created for you), and the photo is fetched on tap only, uploaded with progress, and duplicates are saved as “name (1)”. NexusGram photos have it in their ⋯ menu too.",
    },
    {
      title: "Nexus Drive, decluttered + a real upload queue ⬆️",
      body: "The Drive page in Studio lost the giant blue hero and the huge dashed box: a one-line header with your storage, a compact Upload button with the kind/artist options in a small popover, and one sticky toolbar (search, folder, sort, filters) — your files start immediately. Dropping files anywhere on the page shows a drop overlay. Uploads now run as a queue, up to 3 at a time: per-file progress and cancel, retry for failures, one automatic retry when the network drops, duplicate names saved as “name (1)” instead of another copy, one refresh and one summary toast at the end — and the whole queue holds off app updates until it finishes. The Apps → Nexus Drive queue holds updates the same way and dedupes names too.",
    },
    {
      title: "The chat look is back 🎨",
      body: "You told us the chat list had started blending into everything else — so the 1.46 layout change is reverted: the sidebar and chat header are back to the previous look (original header height and buttons, no extra surface layer over your theme). Everything else from those releases stays: GIFs, badge icons, Nexus AI, Community Creations, the profile-card fit fix. The home widgets didn't disappear either — New Chats and the Founder widget now live in a collapsible “Widgets” section inside the chat list, so they scroll with it and can never overlap your profile bar at the bottom. The Founder widget is tidier too: every label fits, and the fine print is now one line — “Live · refreshes every minute”.",
    },
    {
      title: "New: the Updates tab 🚀",
      body: "A public page for live progress — find it in the left rail (the rocket), separate from Apps, and everyone can open it. It shows whether the live site is healthy, the current version and build, the release timeline, and the latest commits from the public Nexus GitHub repo as they land. It refreshes itself every minute while you keep it open (every 5 minutes on Data Saver). If GitHub is ever unreachable it honestly shows the release timeline only.",
    },
    {
      title: "Battery click freeze — fixed 🔋",
      body: "Tapping the battery bar could freeze the whole page. The cause: the map inside Devices & items rebuilt itself from scratch every time your phone's GPS wobbled by a few metres — which, live, is every few seconds — and its scroll-zoom trapped the sheet's scrolling. The map is now built once and its pins glide in place (the view only recentres when a device really moved), sheet maps no longer trap scrolling, and maps only load when they're actually on screen. The battery charts and the 35 checks are also memoized and capped now, so the sheet stays light no matter how long it's open.",
    },
    {
      title: "Mobile panels, cleaned up 📱",
      body: "On phones, the Chats / My Servers / You headers are solid once they stick — list content no longer scrolls visibly underneath them. The Christmas countdown pill sits inside the page flow on mobile instead of floating over the headers (desktop keeps the floating pill). The return-to-call pill no longer covers the bottom rows of your lists, and NexusGram's profile header and story rings now use Gram's own colours instead of borrowing the chat theme, so no foreign colour band bleeds into the panel.",
    },
    {
      title: "Genius profile page — your song, synced lyrics 🎤",
      body: "Your profile has a Genius page now: attach your own song (mp3/wav/m4a, up to 12 MB) in Settings → My Account, paste your lyrics (or import LRC), then play the song in the editor and tap “Sync next line” to stamp each line as it plays — manual mm:ss editing works too. On your profile the lyrics light up line by line with the music, auto-scroll, and tapping a line jumps the song there. Pick a lyric style: Luci4 (dark sigilkore glitch, red on black), Neon Karaoke, Typewriter Terminal, VHS Wave, Clean Minimal or Christmas Lights — plus a frame for the whole panel. Reduced motion and Data Saver calm it to a static highlight. Only add lyrics you wrote or have the rights to.",
    },
    {
      title: "More for your profile ✨",
      body: "A “status song” line under your name (🎧 + a short line), up to 3 about cards (DAW, city, label — label + value), and a Featured badges showcase that pins up to 3 of your badges large above Roles & badges. Your own card also shows your newest Community Creations; your Teams were already there. All of it is edited in Settings → My Account, right under the Spotify section.",
    },
    {
      title: "GIFs that respect the quota 🎞️",
      body: "Live GIF search runs on GIPHY now, and the plan only allows 100 searches an hour for everyone combined — so Nexus treats them like gold: trending results are cached for an hour, every search for 30 minutes, shared by all users and the CDN edge, and your picker remembers this session's results instead of asking again. Past 80% of the hourly budget the picker quietly serves cached results (“Saving GIF quota”) instead of erroring, and the grid ships lighter previews. Search away — repeats are free.",
    },
    {
      title: "Notifications: the chat you're reading stays quiet 🔕",
      body: "Fixed: messages landing in the conversation you are actively looking at no longer bump the new-notification counter, the sidebar/title badges or the app icon — and they no longer play the incoming-message sound. The notification inbox follows the same rule. Background the app, blur the window or open another chat and counting works exactly as before.",
    },
    {
      title: "Install Nexus by its real name 📲",
      body: "The Chrome “Install app” prompt showed a stale name (PlayGTA) and a game-controller icon left over from an old bundled page. It now installs as “Nexus - Chat” with the Nexus logo — including a proper maskable icon for Android. If you installed it before, remove the old shortcut and install again to get the new name and icon.",
    },
    {
      title: "Phone battery you can trust 🔋",
      body: "The phone battery in Devices & Items is fixed: every reading now carries its own time and source (“88% · updated 12s ago · via Nexus app”), readings from an old phone record are never merged into your current phone, and anything older than 10 minutes is labelled Stale instead of posing as current. While Nexus is open on the phone — even with the screen off in the installed app — battery and location refresh about every minute (every 5 minutes on Data Saver); a fully closed app is suspended by iOS/Android, and the age label always tells the truth. There's a “Request fresh reading” button on the phone card.",
    },
    {
      title: "AirPods Left / Right / Case + Nexus Link 🎧",
      body: "AirPods in Devices & Items now track Left, Right and Case separately, each with its source and age: a Nexus Link report from your phone, a Bluetooth read on desktop Chrome, or typed in — never a made-up number. “Add AirPods Pro with Nexus Link” sends a one-time code to your Nexus phone; confirm it there and that phone becomes the reporter (you enter L/R/Case there, and the item's place follows the phone; links expire in 1–72 h and can be revoked). AirPods also get Locate (last place from the linked phone, with its age) and “Play sound via phone” — the loud find-me sound plays on the linked phone, through the AirPods if they're its output. Nexus still doesn't use Find My or the AirTag network.",
    },
    {
      title: "More device Tools 🛠️",
      body: "Tools grew up: a 24 h / 7-day battery history chart from your real readings with CSV export, drain rate (%/hour) and charge ETA, a battery health snapshot (observed cycles and range — a Nexus-side estimate from your readings, not an Apple diagnostic), your phone's location history with a clear button, an alert-test button that fires each switched-on alert once, and a separate AirPods case low-battery reminder. The 35 checks now describe only the phone you're actually looking at.",
    },
    {
      title: "Home widgets — New Chats + Founder 🧩",
      body: "The chat home has a widgets strip: New Chats (your newest conversations with unread counts — tap to open) and, for the Founder seat only, a Founder widget with users, online now, messages today/total, signups and server uptime from Nexus Health, refreshed every minute (requests today has no client-reachable source, so it honestly shows “—”). The phone home-screen widget (Nexus Chats, newest chats + unreads) is built into the next phone-app build (shell 1.47.0) — it arrives with that update, not this web one.",
    },
    {
      title: "GIF library 🎞️",
      body: "The composer has a GIF button now: trending GIFs, search, categories, ★ favorites and recents — Discord-style. Sending drops the GIF right into the chat, playing; tap it to pause. On Data Saver or Reduce motion it starts as a still poster with a play button. Live search runs through GIPHY or Google when a provider is connected on the server (family-friendly results only); until then you get a built-in starter pack plus paste-any-GIF-link.",
    },
    {
      title: "GIF library 🎞️",
      body: "The composer has a GIF button now: trending GIFs, search, categories, ★ favorites and recents — Discord-style. Sending drops the GIF right into the chat, playing; tap it to pause. On Data Saver or Reduce motion it starts as a still poster with a play button. Live search runs through GIPHY or Google when a provider is connected on the server (family-friendly results only); until then you get a built-in starter pack plus paste-any-GIF-link.",
    },
    {
      title: "Nexus AI is here 🤖",
      body: "A built-in assistant in Apps (and the sidebar): ask where anything lives and get an answer with a button that opens it, or give commands — “open games”, “start focus timer”, “create a poll”, “search messages for …”, “what's new?”. Nexus AI runs on your device using Nexus's own guide knowledge — no external AI service is connected, and nothing leaves your device to answer.",
    },
    {
      title: "Community Creations 🧩",
      body: "Make your own little add-ons from safe templates: custom themes, sound packs, playable quiz mini-games, poll packs and sticker packs. Use them instantly, share them into any chat, and import other people's (there's a report button on imports). Regular accounts create up to 3 a day — founders & moderators are exempt, and their creations wear an Official badge. There's also a Suggest an update form for feature ideas and bug reports.",
    },
    {
      title: "Sharper badges, calmer layout ✨",
      body: "Profile badges (Founder crown, Moderator shield, Verified seal, Premium gem…) are now crisp drawn icons everywhere they appear. The chat list sits on its own solid surface so it never blends into your wallpaper, the chat header is taller with bigger buttons, and the profile card always fits on screen — no more cut-off edges at any window size.",
    },
    {
      title: "High-Ping Tester — Founder only 🧪",
      body: "A QA tool for the Founder seat (rank 5 only — not owners or admins): simulate a bad connection on your OWN client to check that Nexus spots it. Add 0–2000 ms of latency plus up to ±250 ms jitter (presets 150/300/600/1000/1500) from Admin → Ops or the call More menu, and your health/version pings and your call quality readout behave exactly like a real bad connection — the header chip flips to Poor, and everyone else in the call sees a small “ping test” chip on your tile so the test is never a mystery. It is a local simulation only: no extra traffic is sent, nobody else's connection is touched, and every run auto-stops after 2 minutes. The one-tap detection check measures /api/health once and grades the result in a pass/fail list, entirely on your device.",
    },
    {
      title: "Screen-share volume — its own slider 🔊",
      body: "Watching someone's screen share? The share tile now has a dedicated Stream volume slider (0–200%) with its own mute, and the same control sits in the right-click / volume menu while they share. It drives only the shared audio (game or tab sound) through its own gain — the person's voice volume is completely separate, so a loud game no longer means turning your friend down. Set per call, exactly where you need it.",
    },
    {
      title: "Screen-share volume — its own slider 🔊",
      body: "Watching someone's screen share? The share tile now has a dedicated Stream volume slider (0–200%) with its own mute, and the same control sits in the right-click / volume menu while they share. It drives only the shared audio (game or tab sound) through its own gain — the person's voice volume is completely separate, so a loud game no longer means turning your friend down. Set per call, exactly where you need it.",
    },
    {
      title: "Screen-share overlay fixed 🛠️",
      body: "The stray red fragment that could appear at the top-left of a screen-share tile is gone: the tile's LIVE / hand / connecting badges now live in one tidy stack instead of three overlapping pins, and every slider in the call UI renders inside its tile or popover — no orphaned fragments floating over the stage.",
    },
    {
      title: "Pro call controls 🎚️",
      body: "The call bar is decluttered: secondary actions moved into a tidy More menu — raise hand, push-to-talk (hold Space), noise suppression, echo cancellation, auto-gain, whisper, camera flip/mirror, call recording — plus a live mic check (your device, what Nexus detected, and a level meter) and the full keyboard-shortcut list. You also get per-person connection quality (ms, jitter, packet loss on tiles and in the volume menu), picture-in-picture for any video or share, and a fullscreen-stage button. The status chips up top now scroll sideways instead of crowding the header.",
    },
    {
      title: "Smarter microphone detection 🎙️",
      body: "Input detection now recognises audio interfaces (Focusrite Scarlett, GoXLR, Apollo, PreSonus…) and brands/models — Shure SM7B/SM58, Blue Yeti, AirPods, Rode, Elgato Wave and more — and shows the live track format (e.g. 48 kHz · stereo) in Settings → Voice & Video and the in-call device menu, with a level meter right in the device picker. If your mic goes silent or is unplugged mid-call, Nexus warns you and automatically falls back to your default input; the last microphone that worked is remembered on this browser.",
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
