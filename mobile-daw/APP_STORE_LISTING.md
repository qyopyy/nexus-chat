# 999 Studio: App Store listing (draft)

A draft for App Store Connect. The version 1.0 text of 1.109.0 was entered there; the lines marked
new below belong to 1.111.0, so enter them once that version is live. Every line is true of the app
as it is in Nexus 1.111.0; change the wording freely, but keep it to what the app does.

## App Information

| Field | Text |
| --- | --- |
| Name | 999 Studio |
| Subtitle (30 max) | Record, make beats and mix |
| Primary category | Music |
| Secondary category | none |

## Version 1.0

**Promotional text** (170 max)

Start a song in seconds: pick a style sketch, record your voice, tune it with AutoPitch and mix it, on your own or live with a friend in the same song.

**Description** (4,000 max)

999 Studio is a song studio for your iPhone. Lay out a beat, record your voice, tune it, mix it and export it, on your own or together with friends in the same song.

MAKE THE BEAT
• Arrange parts on a timeline, with sections for intro, verse and hook
• 25 instruments and six drum kits, a piano roll and drum pads
• Loops that follow your song's key and tempo
• Chord, bass and rhythm tools, and note tools such as swing, accent and mirror
• Chop a sample across 8 pads, and slide 808 notes with Glide
• Start from a 16-bar sketch: Trap, Drill, Boom Bap, Lo-Fi, House, R&B, Afro, Synthwave or Reggaeton

RECORD AND TUNE
• Record vocals or an instrument onto audio tracks
• Go round a loop and keep every round as a take, then pick the best one (new)
• Read your lyrics in large type while you record; they follow the song (new)
• AutoPitch tunes a take to the key of the song
• Doubles and harmonies from a single take (new)
• Take the background noise out of a recording; noise remover and de-esser for the mix
• Bring in a beat and the song sets itself to its tempo and key, or stretch the beat to your song (new)

MIX
• An effect chain on every track: an EQ curve you drag, compressor, drive, filter, chorus, delay and reverb
• Cassette, Toy, Half Speed, Chop, Lo-fi, Phaser, Tremolo and Width
• Automation for volume, pan, filter, reverb and delay
• Save a whole effect chain as a preset and share it
• Mastering presets

WORK TOGETHER
• Invite a friend with a six-digit code, a link, or from your Nexus friends
• Everyone works in the same song at the same time

KEEP AND SHARE
• Export WAV, FLAC, MP3, stems or MIDI, at the loudness streaming services play (new: FLAC, 24-bit, 48 kHz, loudness)
• Make a video with your song, your cover and your lyrics (new)
• Save a song as one project file with every recording inside, or back up all your songs in one file
• Save to and open from Nexus Drive (new)
• Every song keeps its last 10 saves

YOURS ALONE
• Lock the app or a single song with Face ID, a PIN or a password. A locked song is encrypted on your iPhone (new)
• See what is stored and delete it, or your whole account, inside the app (new)

MAKE IT YOURS
• 26 themes, and five animation styles to pick from

999 Studio works without an account. A free Nexus account adds your songs on every device, working together and Nexus Drive. The app needs an internet connection to start.

**Keywords** (100 max)

beat maker,daw,recording,vocals,pitch,music studio,mixer,piano roll,drum pads,808,loops,songwriter

**URLs**

- Support URL: https://nexusproject.cc
- Marketing URL: optional. Leave it empty, or use https://nexusproject.cc
- Privacy Policy URL: https://nexusproject.cc/privacy

**Copyright**: © 2026 qyopy (the same line as the Nexus listing; yours to change)

## TestFlight: Test Information (needed for external testers only)

**Beta App Description**

999 Studio is a song studio: make a beat, record and tune a vocal, mix, and work on a song together with friends.

**What to Test**

Put headphones on and switch on Hear myself: sing with the beat stopped and playing, and change presets while you do. Make a song from a style sketch, record a vocal and tune it with AutoPitch, add an effect, and export it. Save the song as a project file and open that file again. Turn the phone on its side and check that nothing is cut off. Invite a second tester with a six-digit code and edit the same song together.

**Feedback email**: yours to choose.

## Yours to answer in App Store Connect

These are declarations by the account holder, so they are not filled in for you. What the app does, as far as the code shows:

- **Age rating.** People can share with other people: songs worked on together, a preset library that everyone can read, invite links, and publishing a song to Cutroom. There are no ads, no purchases and no gambling in the studio.
- **App Privacy.** Suggested answers, the same as in the build's privacy manifest (`mobile-daw/native/PrivacyInfo.xcprivacy`):
  - Used to track you: nothing.
  - Collected and linked to the person, for app functionality, and only with an account: email address, name (the display name others see), user ID, audio data (recordings of songs kept in the account, in Nexus Drive or worked on together), other user content (songs, lyrics, presets, reports).
  - Collected and not linked: product interaction (page views, counted by Vercel's analytics without cookies), for analytics.
  - Without an account, songs and recordings stay on the device. The microphone is used only while recording and while Hear myself is on; what is heard in Hear myself isn't kept.
- **Content rights, price and availability.**
- **App Review sign-in.** The studio opens without an account since 1.111.0 ("Continue without an account"), so App Review can use most of it at once. For syncing, working together and Nexus Drive, a demo account that you create and enter under App Review Information still helps.
- **Encryption.** See "Encryption" in `APP_STORE_NOTE.txt`.

## Before a public release

- Screenshots: at least one set for a 6.9-inch iPhone, and a 13-inch iPad set, because the build runs on iPad too.
- A build: the signed workflow uploads one (see APP_STORE_NOTE.txt).
- Reporting and blocking people, a contact address, terms and deleting the account are in the app since 1.111.0 (guidelines 1.2 and 5.1.1).
- App Review often turns down apps that are a website in a shell (guideline 4.2). What speaks for this one: Face ID, the keychain, project files opened from Files, and working without an account. 999 Studio loads the studio from nexusproject.cc. TestFlight for your own team needs no review.
