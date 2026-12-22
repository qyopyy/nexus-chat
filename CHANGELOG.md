# Changelog

## December 22, 2026 — Screen-share volume, call pro controls, per-person connection quality, smarter input detection (1.44.0)

- **Screen-share volume slider (new).** Until now a screen share's audio (system/tab sound) ran through the *same* per-user gain as the sharer's voice — the only volume on a share tile was the person's voice volume. Each peer now has a second, independent gain node (`screenGain`) in `call.ts`: incoming audio tracks are routed by stream id (`sinkRoute`/`routePeerSinks` — the screen stream's audio goes to the screen gain, everything else to the voice gain; meta arrives via state messages, so sinks re-route when the screen stream id lands). Share audio no longer feeds the speaking analyser, so a loud game can't light the sharer's speaking ring. Pure mapping in `src/lib/screenVolume.ts` (tested): `screenShareGain` (0–200%, own mute, deafen silences it) and `peerAudioGains`, which composes it with `listenIn.audibleVolume` and pins the independence both ways — screen settings never move the voice gain, voice settings (user volume, local mute, self-mute) never move the screen gain; founder listen-in stays voice-only. UI: `ScreenVolumeControl` on remote screen tiles (slider 0–200% + % + quick mute; appears on hover/focus, stays visible once adjusted or on the focused tile) and a Stream Volume section in the per-user `VolumeMenu` while that user shares. Kept per call session in the call store only — reset on leave, never persisted.
- **Screen-share overlay bug fixed.** Root cause of the stray red fragment in Martin's screenshot: `VideoTile` rendered its three top-left badges (LIVE, raised hand, "connecting…") as three *separate* absolutely-positioned spans all pinned to `top-2 left-2`. On a screen tile whose video is black/not yet rendered they stacked into one detached-looking red sliver at the tile's top-left, with nothing around it to read as a badge. The badges now live in a single flex stack in one positioned container. Audit of the rest of the call UI: every other slider (per-user volume, soundboard, watch seek/volume) renders inside its own popover/tile; the new stream slider follows the same rule (inside the screen tile / the tile menu).
- **Pro call controls + polish.** The desktop control row wrapped into two rows of mixed-size buttons; it is now one tidy line — camera, screen share (+quality), V-Avatar, soundboard, reactions, watch, play, per-person volume, layout, Voice FX, pinned sounds, mute, deafen, settings, leave — with secondary actions grouped into a **More menu** (`CallMoreMenu` in `CallExtras.tsx`): raise/lower hand, **push-to-talk toggle** (switches mode to PTT with Space as the key; the key handler now preventDefaults Space so holding it can't scroll or re-click the focused button), noise-suppression cycle with the current mode shown, **echo cancellation** and **auto-gain** toggles (both live-apply through the existing `updateSettings` mic rebuild), whisper, mirror/flip camera, call recording, ring-again, a **live mic check** (device label, detected model/kind/track format, level meter, silent warning) and an expandable **keyboard-shortcuts list** (M/D/V/H/G/F/W/R/Shift+R/Space, matching `initCallEngine`). The status-chips row no longer wraps over the header: chips are single-line/no-shrink and the stage header (and the mobile call header) scrolls them horizontally with the scrollbar hidden. Stage top bar gains a **fullscreen-stage** button; tiles gain **picture-in-picture** for any video/share; `CallStatusChips` also shows a "✋ Name raised a hand" chip and a "Mic silent?" chip.
- **Per-participant connection quality.** The existing 2.5 s stats sampler (`sampleCallQuality`) now also records per-peer stats in the call store (`peerStats`: round-trip ms from the succeeded candidate pair, audio packet-loss %, jitter ms — written only when a value actually moves). Shown as a compact ms readout in each remote tile's name tag (amber past 180 ms or 4% loss, full jitter/loss in the tooltip) and as a Connection line in the per-user volume menu.
- **Better input detection.** New pure lib `src/lib/inputDetect.ts` (tested), building on the 1.35.0 classifier in `microphone.ts`: audio interfaces (Scarlett/Focusrite, GoXLR, Apollo, PreSonus, MOTU, Audient…) get their own kind ahead of plain USB; brand+model detection (Shure SM7B/SM58, Blue Yeti, AirPods/Pro/Max, Focusrite Scarlett, GoXLR, Rode, Elgato Wave, HyperX, Galaxy/Pixel Buds…); `formatTrackInfo` ("48 kHz · stereo") from the live track's `getSettings()`; a pure silence tracker (`nextSilenceState`); fallback picking (`pickFallbackInput`); and a per-browser last-good-device memory (`nexus.lastGoodMic`). Wiring: `call.ts` stores `micTrackInfo` on mic build, remembers the last good device whenever a mic goes live, runs the silence tracker in `tick()` (unmuted + should-be-live + ~no signal for 15 s → `micSilent`, surfaced as the call chip, in the More menu's mic check and in Voice settings), and a mic track that *ends* mid-call with an explicit device selected now **auto-falls back to the default input with a notice** instead of leaving the call mic-less. Settings → Voice & Video: picker rows are tagged with the detected kind (… · Audio interface / Bluetooth / USB…), the Detected input line shows model + kind + live track format, a compact level meter sits in the device picker, and a missing saved mic explains the fallback (and names the last good mic when it's plugged in). The in-call More menu mic check shows the same detected info.
- Tests: new suites screenVolume (5) and inputDetect (7). Web/What's New version 1.44.0; mobile shell stays 1.30.0 (shells load the live site). No migration, no new secrets/env. Gentle Updates, founder listen-in and Voice FX behaviour unchanged.

## December 22, 2026 — Voice FX models, Grammy Award Master (SM7B), calls survive browsing, ping & speed pass, founder listen-in, desktop icon (1.43.0)

- **Voice FX models in voice calls.** The call chrome's AudioLines (voice-memo style) button now opens a model picker (`VoiceFxPicker` in `CallExtras.tsx`) instead of cycling the legacy changer. Ten models — Studio Clean, Radio / Broadcast, Deep / Bass Boost, Bright Pop, Lo-Fi Phone, Echo Room, Robot, Chipmunk Lite, Arena / Reverb, Podcast Warm — plus Natural (off, the default). Pure specs in `src/lib/voiceFxModels.ts` (tested): band-limit filters, colour EQ bands, dynamics, de-ess, pitch/robot (rendered by the existing `nexus-voice-fx` worklet), echo and generated-impulse reverb. `src/lib/voiceChain.ts` renders a spec into AudioNodes; `call.ts` inserts the tail into the live mic chain (chain → tail → inputGain → gate → micDest), so peers *and* the call recorder hear it, switching is live with no renegotiation or rejoin, and the choice is remembered per input device (`nexus.voiceFxByDevice`, applied when the mic changes). Settings → Voice & Video gets the same model list plus a headphone FX preview (mic → chain → speakers monitor). The F key now cycles models; the legacy voice-changer presets and zip packs are untouched (Voice Changer app).
- **Vocal presets + mic profiles; Grammy Award Master is SM7B-only.** New pure lib `src/lib/vocalPresets.ts` (tested), extending the 1.37.0 audioEq preset/profile idea to the outgoing chain. Mic profiles (SM7B, SM58, Blue Yeti, AirPods, iPhone, USB condenser, headset) are auto-detected from the device label (`detectMicProfile`, SM7B checked before generic Shure/USB) or picked manually — a manual choice wins. Vocal presets are 10-band EQ curves on audioEq's `EQ_FREQS` plus dynamics/gate/de-ess: Natural, **Grammy Award Master** (`requiresMic: "sm7b"` — `canUseVocalPreset` locks it with a "Shure SM7B only" note until the active profile is the SM7B; a locked request resolves to Natural in the chain, never silently applied), SM7B Broadcast, SM58 Live, Blue Yeti Warm, AirPods Call Clear, iPhone Voice Memo, USB Condenser Bright, Headset Game Chat. `resolveVocalChain` merges model + preset (preset dynamics/de-ess win) into the spec `voiceChain.ts` renders; routing order is pinned by `describeVocalGraph` tests.
- **Calls survive view switching.** Audit result: the engine was already a module-level singleton (`initCallEngine` in AppShell; peers/channel/audio graph live outside React), and nothing tore a call down on view change or `visibilitychange` — the missing piece was desktop chrome: the stage unmounted with ChatView and desktop had no stand-in bar (mobile already had `MobileCallBar` via MobileShell). New `PersistentCallBar` (AppShell desktop tree + the Studio hub's own early return) floats the same bar on desktop whenever you're away from the call's conversation, per the pure rules in `src/lib/callPersistence.ts` (tested: view switches and tab visibility *never* tear down; returning to a hidden tab only resumes the AudioContext — now wired in `initCallEngine`). Returning to the call's chat restores the full stage from the same live engine state.
- **Ping & speed pass.** `vercel.json` pins functions to `regions: ["fra1"]` (Frankfurt — closest to EU users and the EU Supabase project). Root layout emits `preconnect` + `dns-prefetch` for the Supabase origin (from `NEXT_PUBLIC_SUPABASE_URL`, no new env) so the first query and the realtime socket skip DNS+TLS. The Supabase client gets a keep-alive fetch wrapper for bodyless requests (`src/lib/supabase.ts`). `prefetchPrimaryHubs` also warms Games and Studio on idle (still never under Data Saver). The version poll now uses `versionPollMs` (dataSaver.ts, tested): under Data Saver it backs off to ≥15 min instead of 5 — realtime `app_releases` announces still deliver updates instantly, and Gentle Updates behaviour is unchanged. No secrets/env changes; the same build serves browser, desktop and phone shells.
- **Founder listen-in.** Pure gating in `src/lib/listenIn.ts` (tested): founder = site rank 5 only (owner 4 does *not* qualify). Each client broadcasts its rank in the existing call `state` payload; `RemoteParticipant.rank` stores it. Sender side: with a founder among the remote participants, a muted (not deafened) client keeps its mic track enabled and its VAD gate follows voice instead of hard-zeroing (`applyMuteState`/`tick` in call.ts). Receiver side: `applyPeerVolume` routes through `audibleVolume` — a muted participant is gain 0 for every viewer except a founder, who hears them at his normal per-user volume; a local per-user mute still wins even for the founder, and the founder's own mute never affects his listen-in (it only gates his outgoing audio). Speaking rings for muted participants likewise only light for founder viewers (`remoteSpeakingVisible`). Never covert: `CallStatusChips` shows a gold "Founder listen-in active" badge to everyone while a founder is in the call. Mesh caveat, stated plainly: listen-in is client-cooperative — pre-1.43.0 clients still hard-stop a muted track, so the founder hears silence from those.
- **Desktop icon.** The Electron config never referenced any icon, so built EXEs/DMGs silently used the stock Electron icon. Generated `desktop/icon.ico` (7 sizes, 16–256) and `desktop/icon.icns` (icp4–ic10, 16–1024) from the Nexus default logo (`public/icon-1024.png`, the same artwork as the web app icon and the existing `desktop/icon.png`), wired `win.icon`/`mac.icon` in `desktop/package.json`, added both files to the bundle `files`, and set the BrowserWindow `icon` in `main.js`. A desktop workflow run is still needed to produce new EXE/DMG binaries with the icon.
- Tests: new suites voiceFxModels (4), vocalPresets (6), listenIn (5), callPersistence (3), plus a versionPollMs case in dataSaver. Web/What's New version 1.43.0; mobile shell stays 1.30.0 (shells load the live site). No migration, no new secrets/env.

## December 22, 2026 — Gentle updates (no forced refresh), 4 games + Daily Challenge, 5 Power tools, 4 Apps, message links, wallpaper presets, 2 Admin tools, Accessibility pack (1.42.0)

- **Gentle updates — no more forced refresh.** Root problem: `src/lib/liveUpdate.ts` reloaded the page on its own in several paths — native builds reloaded on any newer build, a `nexus.forceLiveReload` flag let other code force a reload, and a pending reload fired on tab focus/visibility — any of which could drop a live voice call. All automatic `location.reload()` paths are removed (both legacy sessionStorage keys are retired at startup). Detection is unchanged (version polling — native 45 s / web 90 s, Data-Saver aware — plus the Supabase Realtime `app_releases` announce and the manual check), but a detected update now only raises a non-intrusive pill: **"Update available — refresh when ready"** (`UpdateReadyPill`). New pure lib `src/lib/updateGate.ts` (tested, 7 tests) decides `none | show-notice | defer` from a busy snapshot — active/ringing call, screen share, recording, in-flight upload, queued outbox message — and deliberately has **no reload outcome**. `liveUpdate` merges the call store, the outbox store and a busy registry (storage uploads now register via `beginUploadBusy()` in `storageUpload.ts`); while busy the update defers silently and surfaces as the pill when the busy state clears. Chunk-load recovery still reloads a stale bundle, but only while idle — while busy it defers to the pill instead. Manual "Check for updates" reports a new `deferred` state. The user-initiated "Reset device settings" reload is untouched.
- **Four new games** (pure logic `src/lib/powerGames5.ts`, tested; components `PowerGames5.tsx`): **Word Grid** (daily 5-letter word, seeded by date, duplicate-aware marking, 6 tries), **Pixel Logic** (nonograms — 5 hand-made pictures, row/column clues, fill/mark modes, 3 mistakes ends), **Color Flood** (10×10 flood in ≤22 moves), **Type Rush** (passages, live WPM/accuracy). All registered in the Games hub + `SOLO_SCORE_GAMES`/`SOLO_GAME_META`; **Daily Challenge** card (`src/lib/dailyChallenge.ts`, tested) rotates a featured game daily with an on-device streak. SQL file `supabase/migrations/20261222140000_game_scores_batch_142.sql` (NOT applied) extends the `game_scores` check with the 4 new ids; until applied the games keep local bests. The winter migration test now points at this newest file, per its own "newest wins" rule.
- **Five new Power Desk tools** (pure logic `src/lib/powerTools2.ts`, tested; components `PowerTools2.tsx`, all localStorage-backed): **Countdowns** (Plan — days-until + milestones), **Song structure planner** (Create — sections, energy curve, runtime at BPM, verdict), **Practice journal** (Create — minutes/focus log, week chart, streak), **Debt payoff planner** (Money — avalanche vs snowball simulation with feasibility check), **Decision maker** (Everyday — pros/cons + gut score weighted ranking, deterministic spin).
- **Four new Apps** (pure logic `src/lib/appTools2.ts`, tested; components `AppsWave2.tsx`): **Stopwatch & laps** (splits + fastest/slowest), **Sound meter** (mic RMS → dBFS → estimated dB SPL with peak-hold decay and plain-English labels; estimate labelled in UI, audio never leaves the device), **Focus sounds** (generated noise/tone layer mixer with presets and soft-clamped master gain), **Interval timer** (warmup/work/rest phase machine with beeps only after user Start).
- **Message links:** long-press/actions on any message → **Copy link to message** (`src/lib/messageLink.ts`, tested): `nexusproject.cc/?msg=<conversationId>:<messageId>`; AppShell resolves the conversation (DM list or space channels), opens it and jumps to the message with the existing highlight pipeline. Links carry ids only — opening one still requires normal chat access.
- **Wallpaper presets:** Chat wallpaper menu gains a **Presets** grid (6 scenes in `src/lib/wallpaperPresets.ts`, tested): the preset renders to a 900×1600 PNG on-device (gradient + glows + deterministic star field) and uploads through the existing shared-wallpaper path, so it syncs to everyone in the chat like a photo.
- **Admin Ops grows to twelve tools:** **Dormant members watch** (`src/lib/dormantWatch.ts`, tested) — established accounts (30d+) classified quiet (7d+) / dormant (14d+) / ghost (no presence record) from the member directory + `user_presence` heartbeats, read-only; **Shift notes** (`src/lib/shiftNotes.ts`, tested) — on-device timestamped handover notes folded into the shift-briefing copy automatically.
- **Accessibility pack** (Settings → Appearance): three new appearance fields — **Underline links** (`[data-mid] a` underline), **Strong focus ring** (3 px `:focus-visible` outline), **Reduce transparency** (kills the glass effect in `paint()` + dims the wallpaper layer). Appearance-synced like all other fields; combines with Reduce motion.
- Tests: new suites updateGate (7), powerGames5 (6), dailyChallenge (3), powerTools2 (5), appTools2 (4), messageLink (2), wallpaperPresets (2), dormantWatch (2), shiftNotes (2). Web/What's New version 1.42.0; mobile shell stays 1.30.0 (shells load the live site).

## December 22, 2026 — Wump: one-finger map, bus & rail checks, recent routes + favourite stops (1.41.0)

- **One-finger map:** Wump's map used MapLibre's `cooperativeGestures` outside car mode, which is the "hold two fingers to move the map" gate. The option is gone — removed from the `newWumpGlMap` factory in `src/lib/wumpGl.ts` (so no caller can re-enable it by accident) and from the one call site that passed it (`src/components/bump/WumpMap.tsx`). Both Wump maps (top-level and bump) now pan with one finger and pinch-zoom like a normal map; the top-level map already defaulted to one finger, so the two are aligned.
- **Better bus & rail checks:** departure boards (`src/components/nexusmap/StopBoard.tsx`) now group departures into Rail / Bus & road / Ferry sections with the single next departure highlighted and badged, skeleton rows while loading, and an error state with a working Try again button instead of text only. The journey planner (`JourneyPanel.tsx`) records every successful search as a recent route, gains All / Rail / Bus / Direct filter chips with Rail/Bus badges on each result, and renders legs with colour-coded line chips (kind label + distance). Leg kinds come from a new company-aware classifier (MÁV/GYSEV → rail, Volán → bus, line patterns like M2/H5/S40/IC recognised either way).
- **New Wump "Bus & rail" panel** (`src/components/bump/WumpTransitPanel.tsx`, mounted in BumpHub under Saved paths): full route check inside Wump reusing the existing `/api/transit/places` + `/api/transit/journey` endpoints — autocomplete From/To, swap, date/time, loading skeletons, error + retry, empty state, the same Rail/Bus/Direct filters and leg chips. Below it: **Recent routes** (tap to re-run, × to remove) and **Favourite stops** — stops saved from a Nexus Map board via the new 📌 Save stop button expand in place to grouped next departures (next ride highlighted) with refresh and remove.
- **Shared pure lib** `src/lib/wumpTransit.ts` (tested, 4 tests): board grouping/sorting + next-departure pick, journey mode detection + filters, favourite-stop cleaning/toggle (cap 24), recent-route cleaning/add (cap 8, dedupe floats to top), and guarded localStorage wrappers (`wump.transit.favstops.v1` / `wump.transit.recents.v1`) with change events, following the transit/favs.ts pattern. No new data sources, keys, or migrations.
- **UI polish:** Saved paths panel gets loading skeletons, a friendly empty state, and hover states on path rows; the Explore card gets a softer shadow/ring and ✓ marks on reached milestones.
## December 22, 2026 — Teams, friend-add by any username, profile upgrades + Server Settings (1.40.0)

- **Friend add by ANY username.** Root cause found in the migration chain: the original `send_friend_request` looked up `profiles.username` only; the aliases migration (nexus_34) redefined it to resolve via `user_by_username` (main + `username_aliases`), but the app never surfaced alias matches and blind-submitted whatever was typed. New pure lib `src/lib/friendFind.ts` (tested): `normalizeHandle` (strips @, case, whitespace and pasted `nexusproject.cc/u/name` links), username shape + claim validation with a reserved-names list, and `rankFriendMatches`/`resolveExactName` (exact main > exact alias > prefix main > prefix alias > display name; an alias hit resolves to the same account, never a duplicate). In `data.ts`, `sendFriendRequest` now resolves the typed name to the account first (`resolvePersonByName` via the existing `user_by_username` RPC + profile load) and calls the RPC with the account's **main** username — so it works against every build of the RPC — and the confirmation names the real account with "(via @alias)" when an alias matched. New `searchPeopleByName` powers live Add Friend suggestions: profiles matched on username/display name, `username_aliases` matched on alias, merged and ranked by friendFind. `FriendsView` Add Friend tab: debounced suggestions with avatar, @main, a "via @alias" chip, relationship state (Friends / Request sent / Request received) or an Add button; copy updated to say any of their names works.
- **Profile upgrades.** Settings → Account → Usernames (`UsernamesField`) gains a **live availability check**: local shape/reserved validation (friendFind) + the existing server `handle_taken` RPC (new `usernameTaken` helper in usernames.ts, covers main names, aliases and artist pages), debounced, with available / taken / already-yours / invalid states and the Save button disabled for taken/invalid names. Profile cards gain **Nexus Team badges** (up to 3 chips: team colour, emoji, name; tap opens Apps → Teams) via the new `TeamBadges` component in ProfileCard, fed by `loadTeamsForUser`.
- **Server Settings.** New staff-only **Settings** tab in Server Hub (`ServerSettingsPanel`), also linked from the space menu ("Server Settings"): basics (name/description/accent via the existing `space_set_appearance` RPC), the Listen Together toggle (existing `setSpaceMusicEnabled`), join & member-permission prefs, and the owner danger zone (existing `deleteSpace`). New prefs live in `src/lib/spaceSettings.ts` backed by the new `space_settings` table (migration below) with an on-device fallback: **members can create invites** (default on — when off, the space menu hides "Invite People" for non-staff; enforced in the app UI, the invite RPCs predate the pref) and **join mode** (link / approval — a stored staff policy surfaced in the hub; the join RPC still completes link joins instantly). Existing Look/Invites/Roles/AutoMod/Onboarding/Verify tabs unchanged.
- **TEAMS (new).** Apps → **Teams** (`TeamsApp`, tool id `teams`): create a team (name, colour, emoji), get a **4-digit vanity code** + link `nexusproject.cc/team/<code>`, join by code with live preview, team page with announcement (staff-pinned), member list, roles (**owner/admin/member** with a pure capability matrix), promote/demote/kick, leave/delete, code regeneration, and rename/colour/emoji settings. **User invite button:** staff pick friends (or "Select all friends") and send invite DMs — scope is friends only, max 25 per send, max 4 sends/hour (client guard), and `planInviteBatch` (pure, tested) skips members, already-invited, blocked (either direction) and DM-closed recipients with a per-reason summary. The DM carries a team card: new `TeamInviteCard` in chat renders `/team/<code>` links and `[[team:<id>:<code>]]` markers with preview + Join button (LinkEmbed suppressed for those links). Public landing `src/app/team/[code]/route.ts` + `src/lib/teamPage.ts` (OG embeds, Join → `/?teamjoin=<code>`; AppShell stashes the code and opens Apps → Teams with it prefilled). Pure logic in `src/lib/teams.ts` (tested): code generation/parsing, invite planning, DM text + marker parse, local fallback state + server merge. Data layer `src/lib/teamsClient.ts`: zustand store, RPC-first with graceful on-device fallback (local teams, fallback invite DMs via `get_or_create_dm` + message insert) until the migration lands, with a "setup pending" banner like Christmas Gifts.
- **SQL file** `supabase/migrations/20261222003000_teams.sql` (NOT applied): `teams` (unique 4-digit code check), `team_members` (role check, PK team+user), `team_invites` (unique team+recipient, pending/accepted/declined), `space_settings`; RLS (teams readable by members/owner, membership rows readable by signed-in users like `space_members` — that powers profile badges, invites readable by sender/recipient/team staff, space_settings readable by space members and writable by owner/admins); security-definer RPCs `team_preview_by_code` (anon-safe minimal preview), `create_team` (unique-code loop, 10-owned-teams cap), `join_team_by_code` (owner-block check), `regenerate_team_code`, `set_team_role` / `kick_team_member` (admins can't touch other admins; owner protected), `leave_team`, `delete_team`, `set_team_announcement`, `set_team_details`, and `send_team_invites` (staff-only; per-recipient member/invite/block checks both directions, `user_privacy.dm_from` honoured — 'nobody' never, 'friends' only for real friends via `are_friends`; DM via `get_or_create_dm`, invite row upsert, message with the card marker; 25-recipient cap; returns per-reason counts).
- Tests: new `friendFind.test.mts` (4 tests) and `teams.test.mts` (7 tests); full suite green. Web/What's New version 1.40.0; mobile shell stays 1.30.0 (shells load the live site).

## December 22, 2026 — Username glow fix, new name animations/colours + Pentagon & Obsidian themes (1.39.0)

- **Glow pulse white-bar fix.** Root cause: `.namefx-glow` animated `text-shadow` between a 1-shadow list (`from`) and a 2-shadow list (`to`). iOS Safari cannot interpolate mismatched shadow lists, so it repainted the whole layer of the (overflow-clipped via Tailwind `truncate`) inline-block name span every frame and filled the layer tile with a pale backing — the white bar seen under @qyopy's glowing name on the Me tab in Martin's video. The pulse is now a `drop-shadow()` filter in `src/app/globals.css`: drop-shadow follows the glyph alpha so no box can ever be painted, both keyframes use the same two-filter list (smooth interpolation), and `.namefx` pins `background-color: transparent`. A regression test in `profileStyle.test.mts` asserts the glow keyframes contain drop-shadow only, never text-shadow.
- **More username animations** (`src/lib/profileStyle.ts`, CSS in globals.css): Wave (per-letter spans via the new pure `nameLetters()` split, 90 ms stagger via `--i`, rendered by `FxLetters` in NameTag + the settings preview), Neon flicker (drop-shadow + irregular opacity flicker, constant filter list), Shimmer sweep (white band over the chosen colour/gradient start), Aurora flow (slow 300%-wide multi-colour gradient drift). All respect `prefers-reduced-motion`, the in-app Reduce motion setting and Lite performance mode (namefx added to the lite animation-off list).
- **More username colours + gradients:** palette grows 12 → 20 (crimson `#ff2040`, royal blue `#3b6cff`, ice blue `#a5f3fc`, violet `#a78bfa`, toxic green `#39ff14`, sunset orange `#ff7a18`, rose `#f43f5e`, mint `#00e5c7`). New `NAME_GRADIENTS` presets (Blood Moon, Royal Ice, Sunset Drive, Toxic Violet, Rose Gold, Mint Circuit) stored as a `gradient` preset id on `name_style` — no migration needed (existing jsonb). `nameStyleProps` paints the two-stop fill via background-clip:text, `--name-color` takes the gradient start so Glow/Neon keep a sensible colour, and self-fill effects (Rainbow/Shine/Shimmer/Aurora) keep their own fills. Picker gains a Name gradient row; picking a solid/custom colour clears the gradient.
- **Two new themes** (`src/lib/theme.ts`): **Pentagon Black-Red** and **Obsidian Black-Blue** — near-black surfaces (luminance-tested), deep-red / electric-blue accents, in a new "Glow" theme group. Each ships a matching animated glow wallpaper in `BG_ANIMS` (radial red/blue glow pulsing over black, ksubiPink-style `body::before` layer); picking the theme in Settings → Appearance auto-sets its glow background, and the explicit choice persists via the existing `themeChoicePatch` season stamp. Reduced-motion media query inside each glow CSS freezes it; Lite mode stills it via the global rules; Data Saver pauses it — `ChristmasFx` (the always-mounted FX overlay) now mirrors the effective saver state onto `<html data-saver="on">` and globals.css pauses the two glow animations under it, same as snow/lights.
- Tests: `profileStyle.test.mts` extended (new effects, wave letters, gradients, palette, glow-CSS regression) and new `glowThemes.test.mts` (themes exist/grouped/dark, glow anims carry reduced-motion guards).
- Web/What's New version 1.39.0; mobile shell stays 1.30.0 (shells load the live site). No SQL migration in this batch.

## December 22, 2026 — Nexus Drive "Email a copy" (1.38.0)

- Nexus Drive gains **Email a copy** (a file's ⋯ menu → Email a copy): enter a recipient address and the file is sent from Nexus. New pure lib `src/lib/driveEmail.ts` (tested): pragmatic email validation/normalization, the delivery rule (attachment up to **10 MB**, download link above), subject/size formatting, and the defensive per-file send-history log (parse/add/caps). Client in `src/lib/driveEmailClient.ts` (session-auth fetch + on-device history under `nexus.drive.emailLog.v1.<userId>`, same pattern as Drive stars — no migration needed).
- API route `src/app/api/drive/email-copy` (POST { fileId, email }): session auth via the existing `authenticatedRequest`, rate-limited 10/10 min per IP via `apiGuard`. The `vault_files` lookup runs on the caller's session so RLS scopes it to their own files, with an explicit owner check on top (404 for anything not theirs). Sender name comes from the caller's profile (display name → username → email prefix).
- Delivery reuses the app's existing email path — Resend via `src/lib/supportMail.ts`: `sendMail` gains optional base64 attachments and a `fileCopyMail` builder (minimal Nexus Drive branding, sender name, file name + size in the mail). Small files are downloaded from `user-vault` storage on the caller's session and attached for real; larger files mint a download-allowed share via the existing `vault_share_create` RPC (7-day expiry; tries the current `p_bg` signature, falls back to the original 5-arg one) and the email carries the `/s/<token>` link, which the owner can revoke from the file's share list like any other link.
- Gated like support mail: without `RESEND_API_KEY` in Vercel the route answers 503 `{ error: "setup-pending" }` and the Drive sheet shows a clear "email isn't switched on yet" notice instead of a fake success. A failed provider send answers 502 and records nothing.
- Web/What's New version 1.38.0; mobile shell stays 1.30.0 (shells load the live site). No SQL migration in this batch.

## December 21, 2026 — AirPods/EQ + Acetate folders & 100 MB WAV + Nexus Drive (1.37.0)

- Built-in equalizer for Acetate playback: the player graph is now media → 10-band BiquadFilter chain (31 Hz–16 kHz) → DynamicsCompressor → makeup gain → dry + convolver-wet spatial mix → destination. Pure logic in `src/lib/audioEq.ts` (tested): presets Flat, Bass Boost, Vocal, Treble, Phonk, Hard Techno, Lo-fi and **Grammy Award Master** (gentle mastering curve + glue compression, threshold −18 dB / ratio 3 / makeup +1.8 dB); loudness normalization dynamics as fallback; custom sliders mark the curve "custom", Save my curve / My curve persist it. EQ off fully bypasses (gains 0, compressor 1:1). Old 5-band saved EQs migrate to 10 bands by log-frequency interpolation. Player store (`acetatePlayer.ts`) gains eqPreset/spatialOn/loudnessNorm/headphoneProfile, all persisted in the existing prefs.
- AirPods Pro & headphone settings (in the player's EQ panel): profiles Auto / AirPods Pro / Bluetooth / Wired / Speaker, each with per-band offsets summed over the preset, plus suggested spatial/normalize defaults. Auto follows a suggestion from the existing microphone device classification (`suggestHeadphoneProfile`: AirPods-named Bluetooth inputs → AirPods Pro) — labels only exist after a mic grant, and the UI says so. **Honest limits, stated in the UI:** ANC/transparency cannot be controlled from the web (iOS/earbuds only, with Control Center guidance), spatial is a generated-impulse room effect (not Apple head-tracked spatial), and iOS still picks the output route.
- Acetate folders & projects: new pure `src/lib/acetateFolders.ts` (tested) — Drive-style nested folder strings, folder tree with direct/total counts, rename planning (children rewritten, delete = unfile). AcetateDash gains a Folders row (All + nested chips with counts, New folder via the on-device registry `acetate:folders:v1`, Rename/Delete for the selected folder, tap to filter incl. subfolders) and project card menus gain Rename / change type (project/album/playlist) via the existing `updateProject`. Track folder moves already existed in the track editor; `setTracksFolder`/`renameAcetateFolder` added to `src/lib/acetate.ts`.
- Acetate WAV limit 100 MB: new pure `src/lib/acetateUpload.ts` (tested) — WAV gate at 100 MB with a clear message (client-side in `uploadAudio` before any bytes move; other formats keep the fit-to-storage path). WAVs over the live 50 MB Storage object cap are stored as parts + manifest (Shield's `planVaultUpload` scheme) under the single reservation, committed against the manifest path, reassembled in `acetateSigned`/`downloadAcetateParts`, and fully removed by deleteVersion/deleteTrack/commit-failure cleanup via `acetateStoredPaths`. Server side is the SQL file below.
- Nexus Drive → Proton-style: share links gain owner-chosen page backgrounds — new pure `src/lib/shareBg.ts` (tested: validated hex gradients only, clean https image URLs, CSS built only from validated parts), a picker in ShareDialog (presets, custom two-colour gradient, image URL, live preview), `bg` on `VaultShare`, rendered by the public share page. Existing share options (password hashed server-side via bcrypt in the RPC, expiry, download caps, view-only) unchanged. Drive stability: finished-upload registration now retries 3× with backoff and treats a 23505 with the transfer's own row as success — previously a transient insert failure deleted the fully uploaded object. File lists get lazy thumbnails (images/GIFs animate, videos show first frame, IntersectionObserver + cached signed URLs) and GIFs now play inline in the player instead of opening the photo editor.
- SQL file `supabase/migrations/20261221235930_drive_share_bg_acetate_parts.sql` (NOT applied): `acetate_base_path` helper, `acetate_upload_allowed` + `acetate_storage_guard` extended for part/manifest objects (parts record 0 stored bytes, the manifest records the full reserved size so quota and commit checks are unchanged), `vault_shares.bg` column, `vault_share_create` gains `p_bg` (validated by `acetate_share_bg_ok`, bcrypt password handling unchanged, old 5-arg signature dropped), `vault_share_resolve` returns `bg` in its info branch with the original service-role-only grant preserved. Until applied, big-WAV uploads fail with a clear "needs the database update" message and share creation falls back to no background with a toast.
- Web/What's New version 1.37.0; mobile shell stays 1.30.0 (shells load the live site). Acetate What's New items added under its locked 1.4.0 shell version.

## December 21, 2026 — Christmas Gifts + Nexus Health + Studio dashboard (1.36.0)

- Christmas Gifts calendar in Apps: one door per December day (Dec 1–31), claim once per day, missed days stay claimable. Rewards are Premium days from a fixed table (1–7 days, a full week on Dec 25 and Dec 31) plus a unique emoji token per claim — rarity tiers Common/Rare/Epic/Legendary/Mythic and a unique serial (`NXG-2026-XXXXXX`) — shown in a token inventory with rarity + ID. Pure logic in `src/lib/christmasGifts.ts` (deterministic per-user seeded reward table, seeded serials, door states, local fallback + server merge) with tests; client in `src/lib/giftsClient.ts`; API `src/app/api/gifts` re-derives the reward server-side from the caller's id so clients can't name their own rarity. SQL file `supabase/migrations/20261221235900_christmas_gifts.sql` (gift_claims + gift_tokens, owner-read RLS, atomic `claim_daily_gift` RPC, `admin_gift_present` RPC, premium extension mirroring grant_premium) — NOT applied live; until it is, the API answers 503 setup-pending and claims/tokens live in on-device storage.
- Admin Christmas presents: Admin Panel → Gift links gains a presents section (rank ≥ 3) — search a user, pick Premium days + minimum rarity, send. Admins gift UNLIMITED (no daily cap); the `admin_gift_present` RPC re-checks rank, grants premium, mints the token into the recipient's inventory and audit-logs via `log_admin` (`christmas_gift`). Route: `src/app/api/admin/gifts`.
- Nexus Health panel: Admin Panel → Health (rank ≥ 2) with live cards — overall status, process uptime + build, domain ping measured in-browser, DB status/latency, API latency, online users (presence heartbeat mirror via the new staff-gated `src/app/api/admin/health`, service-role counts only — the daily-stats token is never used or exposed), total users/messages, signups today. Auto-refresh 30s with a manual refresh and pause toggle. Recent-errors note points at the on-device diagnostics from 1.31.0.
- Studio professional dashboard + fixes: dashboard gains a channel header card (avatar, name, Upload/Analytics actions) and a stat strip (subscribers, 28-day views, watch hours, videos, live releases) above the existing cards. Mobile drawer now caps at 85vw with a close button, Escape-to-close and body scroll-lock (it previously covered/clipped the page with no way out but tapping the backdrop); desktop sidebar gets min-h-0 so the nav scrolls instead of overflowing; nav rows tightened (gap/spacing/typography, rounded active indicator, smaller channel avatar); the Create menu now closes on outside click, not just mouse-leave.
- Web/What's New version 1.36.0; mobile shell stays 1.30.0 (shells load the live site).

## December 21, 2026 — Welcome volume + audio input detection (1.35.0)

- Welcome volume halved: new device pref `welcomeVolume` (default 0.5, prefs store v8 migration) and pure `effectiveWelcomeVolume(uiVolume, welcomeVolume)` in `src/lib/soundFx.ts` (tested). SoundBoot now plays the welcome FX and boss TTS at master × welcome volume — the old TTS floor of 0.35 is gone. TTS uses the standard `utterance.volume` in `speakWelcome`/`speakText` (default now 0.5); the Christmas bells path passes the combined volume to `playChristmasSound`, and the pack chime goes through a new `sfx.welcomeSuccess(gain)` (`playPackSound` gained a clamped `gain` opt). Settings → Sound FX & voice gains a Welcome volume slider; all voice previews respect it.
- Better audio input detection in `src/lib/microphone.ts` (pure, tested): `classifyMicKind`/`classifyMicDevices` label inputs as bluetooth / usb / headset / builtin / system default / unknown from deviceId + label, `preferredMicDevice` resolves the system-default route (Bluetooth when connected), and `diffMicDevices` + `micRouteNotice` produce connect/disconnect notices. New hook `src/lib/useAudioInputs.ts` enumerates + listens to `devicechange`. Settings → Voice shows the detected input + kind, picker labels use the classified names, a Bluetooth connect/disconnect notice appears inline, and the mic test refreshes classification after permission. The voice recorder bar shows the live input kind (Bluetooth mic / Built-in mic / …). Honest limit, stated in the UI: on iOS the output route is chosen by iOS and is not enumerable from the web — inputs only. Labels also only appear after mic permission was granted once (browser rule).
- Web/What's New version 1.35.0; mobile shell stays 1.30.0 (shells load the live site).

## December 21, 2026 — Link shortener + microphone fix (1.34.0)

- Link shortener in Apps: paste a long URL, get a nexusproject.cc/s/<code> short link with copy button, on-device + synced history, server click counts and delete. New pure lib `src/lib/shortLinks.ts` (unambiguous base-56 code generation, http(s)-only URL validation with credential/loop rejection, local history, server/local merge) with tests, API routes `src/app/api/short-links` (session-auth, RLS-scoped, creation rate-limited 20/10min per IP, unique-code retry), and the /s/[token] route now resolves short codes via the `resolve_short_link` RPC (302 + click count) before falling through to vault share pages — codes are 5–10 chars, share tokens are hex 16+, so they never collide. SQL file `supabase/migrations/20261221234500_short_links.sql` (table + owner-only RLS + security-definer resolve RPC; no public select) — NOT applied live; until it is, the API answers 503 setup-pending and the app keeps new links in local history with a notice.
- Microphone fix: `VoiceRecorder` leaked the opened stream whenever recorder setup failed after getUserMedia succeeded (session never set, so release() stopped nothing) — the captured mic then made every retry fail with NotReadableError and the generic "Couldn't open the microphone. Check the connection…" toast, twice per screenshot. The stream is now owned from the moment it opens and stopped on every failure/unmount path. `src/lib/microphone.ts` gains `micErrorInfo`/`micBlocker` (tested): per-cause messages for denied / insecure context / no device / busy / constraints / aborted / unsupported instead of one generic line; `openMicrophone` throws a proper NotSupportedError when getUserMedia is missing and, for the default input, retries plain `{ audio: true }` after an OverconstrainedError (explicit device picks keep the old never-fall-back-to-built-in rule). Composer's voice button pre-check uses the same blocker messages. Calls, Snap voice and Voice settings keep using the shared helper and get the clearer messages for free. Permissions-Policy already allowed microphone=(self) — verified, unchanged.
- Web/What's New version 1.34.0; mobile shell stays 1.30.0 (shells load the live site).

## December 21, 2026 — Features + Supabase optimization (1.33.0)

- Global search rebuilt on server-side matching: `searchAllMessages` uses escaped Postgres `ilike` (content + attachment name) with All/Links/Files filters and an author filter, replacing the download-400-rows-and-filter-in-browser approach (fewer bytes, finds older hits). GlobalSearch gains filter chips and a People section (tap opens the DM, or filters to that author). New pure helper `src/lib/searchNeedle.ts` with tests. SQL file `supabase/migrations/20261221233000_message_search_trgm.sql` adds pg_trgm GIN indexes for the search — NOT applied live, apply in the Supabase SQL editor.
- @mention autocomplete in the composer: type @ for a ranked dropdown (keyboard ↑/↓ + Enter/Tab, Esc dismisses, mouse supported). Pure helpers in `src/lib/mentions.ts` with tests.
- Emoji favorites: right-click any emoji in the picker to pin it to a Favorites section (persisted on-device, 24 max).
- First-unread jump button in long chats (uses the existing NEW marker + jump pipeline).
- Keyboard shortcuts hub: press ? outside a text field for the shortcut list (Ctrl/⌘+K, composer formatting, ↑ to edit last message, …). Mounted in desktop and mobile shells.
- Activity streak: pure day-math lib `src/lib/activityStreak.ts` with tests, recorded on app open, shown on the mobile Me tab (current + best).
- Supabase/Postgres load cuts: explicit column lists replace `select("*")` on the hottest queries in `src/lib/data.ts` (profiles — incl. every presence sync, friendships, spaces, space conversations, space members, messages pages, message reactions). `/api/unfurl` link-preview successes are now CDN-cacheable (`public, s-maxage=300, stale-while-revalidate=600`) instead of private-only, so a link shared by many users is fetched upstream once per CDN window on top of the existing in-process cache. `/api/version` keeps its deliberate no-store (deploy detection depends on it).
- Web/What's New version 1.33.0; mobile shell stays 1.30.0 (shells load the live site).

## December 21, 2026 — Link view + message fit fix (1.32.0)

- Long links in messages render as a shortened label (domain + path tail, middle-ellipsized, extension kept — e.g. `drive.google.com/…/view`); the full URL stays as the href and in the tooltip. New pure helper `src/lib/linkDisplay.ts` with tests.
- Message bubbles can no longer be pushed off-screen: bubble column and bubble get `min-w-0`/`max-w-full`, message text uses `overflow-wrap: anywhere`, and globals.css enforces it for all bubble content (text, code, media).
- Attachment cards (file/audio/voice) and link/Acetate embeds are capped at the bubble width with truncating filenames; images render `height: auto` at max-width 100%.
- Quoted/reply previews shorten bare long URLs and truncate inside the bubble.
- Chat list title/preview rows truncate correctly (flex `min-w-0`), same root bug.
- Web/What's New version 1.32.0; mobile shell stays 1.30.0 (shells load the live site).

## December 21, 2026 — Networking features + major stability (1.31.0)

- Connection status center (Settings → Network): live online state, effective network type, downlink/RTT from the browser, measured ping to /api/health with a Test button, realtime channel state, Data Saver state and queued-message count.
- Offline outbox: text messages composed offline stay as queued bubbles (persisted on-device), auto-send on reconnect/foreground with exponential-backoff retries (5 attempts), manual Retry/Discard on the bubble and an outbox bar above the composer. Attachments still need a connection and say so.
- Realtime resilience: main channel state is broadcast to the status center; after a drop it resyncs chat list, unread counts and the open conversation on resubscribe. Presence now signs off on pagehide so closing a tab doesn't leave a ghost online.
- Smart retry: transient chat-attachment upload failures (network/5xx/429) retry twice with backoff; permanent refusals fail immediately. Outbox sends share the same backoff core.
- Network-aware media: one media policy (Data Saver + live connection type) drives profile backgrounds (gradient-only on saver/2g, no video autoplay on 3g) and hub prefetching (off on slow links).
- Diagnostics export: copy-ready support report (version, connection, usage, recent errors) with secrets/PII redaction, plus an on-device error log (ring buffer, 50 entries) fed by a global error/unhandled-rejection handler and crash boundaries.
- Stability: error boundaries now auto-revive when you switch hub/tab/conversation (a crash card no longer follows you), Studio and mobile tabs/chat gained their own boundaries, a pending live-typing flush can no longer fire into the next chat after a switch, and liveUpdate's storage access is fully quota/private-mode guarded.
- Web/What's New version 1.31.0; mobile shell stays 1.30.0 (no new native builds this round).

## December 21, 2026 — Data Saver + data counter (1.30.0)

- Data Saver mode for every platform (web shell): toggle in Settings → Network, desktop user menu and mobile Me tab; explicit choice sticks and syncs via appearance. With no choice, browser Save-Data or a slow (2g/slow-2g) connection turns it on — roaming-friendly.
- In Data Saver: profile GIF/MP4/image backgrounds don't load (gradient instead), snow/lights pause, hubs aren't prefetched, and realtime update polling stretches to 4× (min 5 min) while the realtime announce still applies deploys instantly.
- App data counter: session / today / total MB in Settings → Network (today's MB also on the mobile Me tab), reset button. Browser-measured via PerformanceResourceTiming (transferSize, encodedBodySize fallback); call media + realtime frames aren't counted and cache hits count ~0, so it's a close estimate, not a carrier bill.

## December 21, 2026 — V-Avatar tracking + performance (1.29.0)

- Face tracking (MediaPipe, on-device): neutral-pose calibration (auto + 🎯 Calibrate button), head pose blends facial transformation matrix with landmarks, outlier gate holds one wild detection, blink smoothstep + mouth deadzone mapping, tracking-quality hints (closer/center/light), adaptive detection interval targeting ≤45% analysis duty cycle, no detection in hidden tabs.
- V-Avatar studio cleaner: section cards, horizontally scrolling tab bar, quality hint banner, calibrate action.
- Performance: snow canvas capped ~30fps, DPR 1.25 (1 in lite mode), ~55% fewer flakes in lite mode; avatar engine draws 12fps in background tabs (call stream stays alive) instead of 24/30.

## December 21, 2026 — Cleaner profile, UI polish, FX sounds toggle (1.28.0)

- Profile card: Links heading with collapse past 5, Roles & badges collapse past 8, duplicate badges and the role-label repeat (Founder twice) deduped, alias line compacts to two + "+N more" (full list on hover), tap @username to copy it, follower pills can no longer widen the card.
- New profile completeness meter on your own profile card and the mobile Me tab: percent complete plus the next things to add (photo, background, bio, status, links, song, decoration, username style), tap to edit.
- Dashboard/UI: desktop profile popout is clamped inside the viewport, the user menu scrolls instead of running off small screens, and embedded media (img/video/iframe) can never overflow its card.
- Composer/message bar fixes: quick-phrase bar above the composer now wraps (scrolls vertically when long) instead of clipping items off the side; car-mode phrases wrap too; the emoji button is reachable on phones (it was hidden below `sm` and missing from the + menu) and its picker can't overflow the screen; after sending an attachment/image the composer resets fully (preview cleared, formatting/emoji panels closed, textarea height reset, desktop refocus) so all bar items show again. Draft bug fixed: switching chats could write the previous chat's draft into the new chat's storage. Date dividers now sit above message hover toolbars instead of merging with them.
- Welcome back screen/voice/FX now play once per page load only: a module-level guard is claimed before showing/playing, so AppShell branch remounts (studio/mobile/desktop), navigation, reconnects and tab focus never replay it. A manual refresh is a new page load and may play it once again. Welcome toggle off / master mute still respected.
- FX sounds: one clear master toggle, ON by default for everyone (null choice = on), in Settings → Sound FX & voice, the desktop user menu and the mobile Me tab. It gates UI sound packs, Christmas bells and the welcome jingle; explicit OFF sticks and syncs via appearance. Ringtones, master App sounds, volume, reduced-motion and autoplay rules unchanged.

## December 21, 2026 — MP3 downloader (YouTube + SoundCloud)

- Music tab gains an MP3 downloader tool: paste a YouTube or SoundCloud link, preview title/artist/artwork, pick Original / MP3 128 / 192 / 320 kbps, and save to the device (iOS share sheet → Save to Files). Recent downloads are remembered on-device.
- SoundCloud uses the existing official OAuth download — your own tracks/beats, or tracks where the artist enabled downloads — never the stream. Conversion to MP3 happens in the browser (lamejs) with ID3 title/artist tags; long masters fall back to the original file.
- YouTube metadata comes from oEmbed. Audio extraction needs a cobalt instance Martin runs: set `COBALT_API_URL` (and `COBALT_API_KEY` if needed) in Vercel env; until then YouTube downloads return a clear setup message. Signed-in only, rate-limited, 80 MB cap.

## December 21, 2026 — Nightly: 4 games, 10 Admin Ops tools, Power Desk grows up

- Four new games in the Games tab: Reversi against a positional bot (legal moves highlighted, passes handled), Word Vault hangman with category hints and streaks, Stack Tower timing stacker with perfect-drop bonuses, and Flow Connect — draw paths between matching colours across six levels. Scores, local bests and challenges work like the other solo games. Leaderboards: migration `20261221001000_game_scores_nightly_games.sql` adds reversi, hangman, stacker and flowlink to the `game_scores` check constraint — Martin: apply it in the Supabase SQL editor; local bests work either way.
- The Games hub is easier to browse: search by name or keyword, star favorites, jump back into recently played games, or sort A–Z. Favorites and recents stay on this device.
- Admin Ops grows from six to ten staff tools: queue SLA & reason mix (breaches over 24h/72h and an estimated clear time at the recent action rate), a staff activity board with a concentration warning, stickiness & cohort health from daily activity, and a merged incident timeline with copy-ready export. Still read-only, still staff-only, no migration.
- Power Desk gains a Create & perform studio: tap-tempo & delay calculator (dotted/triplet times in ms), a key & chords explorer with Camelot-compatible keys for DJ mixing, and a release rollout planner that builds your T-28 → T+7 checklist from the release date.
- Power Desk gains Money & focus: a budget planner with savings rate, 50/30/20 check and runway; a habit tracker with streaks; a focus (Pomodoro) timer with a session log; and a gig invoice calculator with tax set-aside, deposit and copy-ready invoice text.
- Power Desk gains an Everyday section: a password lab (strength checks + local generator, nothing stored), a text toolkit (stats, case/slug transforms, dedupe/sort lines), a world clock & meeting planner across timezones, and a contrast & palette studio with WCAG verdicts for profile/theme colours.
- Everything new is local-first: no new secrets, no paid services, no database migration beyond the game-scores constraint above. Sound stays off by default; reduced-motion preferences are respected.

## December 21, 2026 — Protected daily stats endpoint

- New `GET /api/admin/daily-stats?date=YYYY-MM-DD` for the 23:50 server report: active users (distinct message authors ∪ devices seen ∪ new signups that Europe/Budapest day), new signups, messages sent, Spotify takedown notices created/updated by status, plus total users/messages. Aggregates only — no message contents, emails or usernames.
- Bearer-token auth: `Authorization: Bearer <NEXUS_STATS_TOKEN>`, timing-safe compare. The token is set in Vercel env (server only). Until the token is set the endpoint returns 503 — it is never public.

## December 20, 2026 — Sound FX, welcome boss voice & profile backgrounds 🔊

- **Theme settings fixed**: Snow FX and Christmas lights are **enabled by default** (Light snow + garland on) and now show that correctly in Settings. Root cause: the seasonal default forced snow/lights back on at every load, so turning those two options off before picking a theme never stuck and the toggles looked broken. Explicit choices (including OFF) are now stamped and always win, in Settings, on reload, pre-paint, and across server sync (sync no longer stamps a theme choice on the receiving device). Reset all also clears snow/lights properly.
- **Welcome sound FX**: a short jingle on app open (sleigh bells on the Christmas theme, welcome chime otherwise), on by default with a Settings toggle, sequenced before the welcome boss voice so they don't clash.
- The Christmas countdown pill moved from bottom-left (it covered the mobile bottom navigation) to a much smaller pill at the **top center**, below the header and safe-area inset. Dismiss and tap-for-snow-burst unchanged.
- **Downloads fixed on iPhone**: chat photos/files, music exports and share downloads, Snap photos, generated images, CSV/ZIP exports and more now save through one central saver. On iOS it opens the share sheet so photos can go to **Photos** (Save Image) and files to the **Files** app (Save to Files) — previously `<a download>` blob links were silently ignored by iOS/PWA and nothing saved. If iOS wants a fresh tap after fetching, it says "File ready — tap Save once more". Desktop/Android keep normal downloads. Filenames get the correct extension/MIME automatically.
- **Chat background: any image or AI** — the per-chat wallpaper upload no longer rejects normal phone photos (was capped at 2 MB before compression; now any image up to 25 MB, compressed before upload). New **Generate with AI ✨** in the chat header wallpaper menu: style presets (Christmas, Neon city, Nature, Space, Ocean, Abstract, Lo-fi room, Luxury gold) plus your own description, preview, apply as this chat's background for everyone, or save the image to your device. Uses the existing Snap AI image model/key server-side (auth + rate-limited, no new secret). Backgrounds stay dimmed/blurred behind messages for readability.

- Christmas sound FX are now **on by default** for the season: ambient sleigh bells, chime and gentle wind start after your first tap (browser autoplay rules) while the Christmas theme is on. Turning it off in Settings → Appearance → Sound FX & voice sticks forever; your explicit choice is never overridden.
- Welcome boss voice: Nexus greets you out loud when the app opens — "Welcome back, boss" (personalized with your name), once per session. On by default; greeting styles Boss / Classy / Hype / Christmas.
- Voice types: **Female (default)**, Male, Deep boss, Robot AI, Chipmunk and Narrator, with a Play voice preview. Uses your device's built-in speech voices (closest match + pitch/rate shaping) — no downloads, works offline-ish, synced across devices with your appearance.
- Sound types everywhere: UI sound packs — Christmas 🎄 / Classic / Sci-fi / Soft / Off (Auto follows your theme) — for clicks, send/receive, notifications, success/error toasts, toggles, panels opening/closing and game wins/losses, with volume slider and master mute. Throttled so rapid taps never stack into noise.
- Profile background upgrade in Settings → Account → Profile style: color/gradient presets (incl. Christmas, Winter night, Candy cane), animated **GIF upload**, and **MP4/WebM video upload up to 15 seconds** (longer videos are rejected before upload with a clear message; 25 MB cap). Video backgrounds play muted on loop on your profile card, member panel, Gram profile and Me tab, pause for Reduce motion, and lazy-load. Colored/font/animated username and avatar decorations sit in the same Profile style section with the live card preview on top. No migration — video/GIF URLs live in the existing `banner_url`.

## December 20, 2026 — Winter Christmas update 🎄

- Winter Christmas is the default theme for the season — deep pine greens, cranberry red and gold — with falling snow, a twinkling garland of lights, frosted sidebars and a Christmas countdown pill (tap it for a snow burst). It shows for everyone on first load after the update, whatever theme you had stored; your stored settings are not overwritten.
- Change it back any time in Settings → Appearance: "Back to Default", or pick any existing theme, and your choice sticks across reloads. The Winter Christmas section also controls Snow FX (Off / Light / Heavy), the Christmas lights, and optional Christmas sound FX — synthesized sleigh bells, a soft chime and gentle wind, off by default, with a Play preview button. Snow pauses in hidden tabs and respects Reduce motion / prefers-reduced-motion.
- New "Winter night" animated background joins the animated wallpapers.
- Theme is real and realtime on the server: your theme/FX choice syncs to your profile (`profiles.appearance`) and applies live on your other devices via realtime. Migration `20261220234500_profile_appearance_name_style.sql` adds `appearance` + `name_style` columns — Martin: apply it in the Supabase SQL editor; until then everything keeps working from localStorage and sync quietly no-ops.
- Discord-style avatar decorations grow a Christmas set — Wreath, Santa hat, Snow globe, Lights, Candy cane — plus Aurora and Starlight, in Settings → Account → Avatar decoration. They show everywhere avatars render.
- V-Avatar as profile picture: Settings → V-Avatar → "Use as profile picture" snapshots your look to a square PNG with a round preview, then sets it as your pfp through the normal avatar upload.
- Username styling: pick a name color (palette + custom), a name font, and an animated effect (gradient shine, glow pulse, rainbow, bounce) in Settings → Account → Username style, with live preview. Shown in chat, member lists and profiles; respects Reduce motion. A Christmas banner gradient joins the banner presets too.
- Admins can delete a deleted message: long-press (or hover) a "Message deleted" placeholder and choose "Delete deleted message" to permanently remove the tombstone for everyone, with confirmation and an audit-log entry. Admin/owner/founder only (the roles that see tombstones), only for authors ranked below you or your own, and only rows already deleted — live messages can't be purged this way. Migration `20261220235500_purge_deleted_message.sql` adds the server RPC; Martin: apply it in the Supabase SQL editor, until then the button shows a friendly error.
- Leaderboards: migration `20261220233000_game_scores_new_games.sql` adds the 9 newest game ids (sudoku, wordforge, gems, echo, lander, defense, bubbles, checkers, circuit) to the `game_scores` check constraint so their online scores post. Martin: apply it in the Supabase SQL editor — it is idempotent and NOT VALID, so existing rows can't block it. Local bests work either way.

## December 20, 2026 — Batch 5: shift briefing, Checkers, Nexus Circuit, smart menu, setlists

- Admin Ops gains a shift briefing (staff only): an attention score, the next actions that matter, and a copy-ready handover built from pulse, triage, audit and usage data. Still read-only, no migration.
- Two more games: Checkers against a 2-ply bot (forced captures, kings, score for winning with pieces to spare) and Nexus Circuit, a five-level flip-the-nodes puzzle with par scoring.
- The menu got smarter: recently used tools surface in a Recent section (no duplicates in the groups), and a Compact toggle shrinks menu rows. Pins, search and every route stay as they were.
- Power Desk gains a Create & perform section with a gig setlist builder: slot timing with an over-slot warning, energy-arc and tempo-jump warnings, reorderable songs with BPM/key/energy, and a copy-ready setlist with clock times.

## December 20, 2026 — Admin Ops, seven new games, cleaner menu, Power Desk

- Admin Panel gains an Ops tab (staff only): health & growth pulse, moderation queue triage ranked by severity and age, audit explorer with CSV export, member risk lookup, and a usage watch with red flags. Read-only — actions stay in their own tabs, and no database migration is needed.
- Seven new games in the Games tab: Sudoku (unique-solution generator, three difficulties), Word Forge (90-second letter-rack word game), Gem Cascade (match-3 with cascades), Echo Pads (sequence memory, optional sound), Lunar Lander (thrust/tilt/fuel physics), Nexus Defense (tower defense with three tower types and scaling waves), and Bubble Pop (aim-and-pop clusters with dropping floaters). Scores, local bests and challenges work like the other solo games.
- The home menu is cleaner: tools are grouped under People, Create & share, Tools and Play with collapsible sections that remember their state, a "Find a tool" search filters by name or keyword, and any tool can be pinned to the top. Every existing route is still there.
- New Power Desk at /power: a kanban board with priorities and due dates, a meeting agenda builder with action items, an event planner with RSVP and capacity/budget tracking, a packing list with gig/trip templates and bag weight, and flashcards with spaced repetition. Everything is saved on the device; no database migration.

## December 20, 2026 — Upload compression for the 50 MB Storage cap

- Files over the live 50 MB Storage cap are compressed in steps until they fit, then uploaded. Chat, My Vault, Drive, Videos, Cloud, Acetate, and Untitled use the same fitter.
- Shield 360 originals stay uncompressed and are still stored as vault parts.

## December 20, 2026 — NexusGram search, activity, and replies

- Explore can find people by username or display name, and Home suggests accounts to follow.
- Activity lists likes, comments, and new followers. Comments can be replied to, captions can be edited, and a post can be sent into a chat.
- Not interested hides a post from your feed. Mentions in captions open that profile.
- Comment replies and hidden posts need migration `20261219170000_nexusgram_replies_hidden.sql`.

## December 20, 2026 — Chat uploads and Shield 360 size

- Chat attachments over the live 50 MB Storage cap are compressed when possible. A rejected upload now says the allowed size instead of the raw tus error.
- Shield 360 originals can be up to 50 GB. Files over the live object cap are still stored as vault parts, and large WAVs are fingerprinted in chunks. The bucket-limit migration stays unapplied until the owner approves it.

## December 19, 2026 — Deleted messages for admins

- Admins, owners, and founders see the “Message deleted” line again. A partial profile update no longer drops the viewer’s role, and a founder’s deletion is labelled.

## December 19, 2026 — Server bots, music, GIF backgrounds, and themes

- Servers can add Mod, Welcome, Level, Poll, DJ, and Translate bots, plus every official bot in one step. Utility, Game, and Stats bots can be invited again.
- Listen together has shuffle and repeat. Server backgrounds and chat wallpapers keep GIF animation.
- New Sakura, Ice, and Vinyl themes, plus Night rain, Neon grid, and Bloom animated backgrounds.
- New bot commands need migration `20261219160000_server_bot_types.sql` and a bots function deploy.

## December 19, 2026 — Chat jump, Wump milestones, and quieter Vercel use

- Ctrl/⌘ + K opens a quick switcher for chats, channels, friends, Wump, and Music. Home can search messages across chats. Jump-to-message loads older history when the target is not in the latest page.
- Member list Message opens a DM. Remind me tomorrow lands at 9:00 the next morning. The Unread filter shows its count.
- Wump friend pins show a walk-minute estimate. Meetup pins show your shared ETA. Explored-area milestones mark 10/25/50/75/100%. Find refreshes devices while the panel is open.
- Hidden tabs pause Wump nearby polls, Tesla status, homepage stats, and version checks. Public weather, geocode, search, IPA, and marketing pages can sit on the CDN. No database migration.

## December 19, 2026 — Deleted messages

- A deleted chat message disappears for members and moderators. Admins, owners, and founders still see the “Message deleted” line.

## December 19, 2026 — Welcome, Music, sound pad, and admin desk

- The public welcome page, sign-in screen, and launch welcome use a quieter layout, clearer buttons, and a plain Continue action. Music stays in the Music tab after sign-in.
- Music keeps Listen, Radio, and Cutroom, with a simpler header and no Games card on that tab.
- Sound pads can keep a clip of any length, up to 1 GB. Trim stays optional. Spoken lines and a custom Speak field play through the device voice, including in a call.
- Admin gets a Desk tab with a snapshot, CSV export, sound-pad notes, and the latest audit rows. Longer sound uploads need migration `20261219143000_soundboard_unlimited_duration.sql`.

## December 19, 2026 — Wump GPS accuracy and map chrome

- Your own Wump pin follows a fresh high-accuracy GPS sample. The map no longer snaps back to the privacy-rounded server pin, a stale cached coordinate, or a coarse heartbeat.
- Impossible jumps and sudden accuracy downgrades are dropped. The live trail starts a new line instead of drawing a straight slash across the map.
- Street names refresh on a finer grid. The accuracy ring shows the real GPS radius, with a good / fair / weak reading and speed on the map HUD.
- Phone map tools stay inside the map: the right-hand buttons no longer clip at the top or collide with Search, and the explored card under the map stays fully visible.
- Find on the Wump map lists your Nexus devices and AirPods. Devices that share a location get a pin, Ring, a fresh fix, and lost mode. AirPods keep the last place you stamp from this phone, using Nexus Locator and the phone’s location services.

## December 19, 2026 — Wump live map social

- Friend pins show a short live status bubble from the place and motion already on the pin. Hold a pin to wave, poke, or send another reaction without opening the full card.
- When friends are nearby, the map offers a wave, a meet-here invite, a shared ETA when a meetup is already open, and the existing check-in.
- Focusing a friend eases the camera. Follow-me ignores tiny GPS jitter. Clusters show initials, animate in, and list the people when zooming further would not separate them.
- The live friend card and the Places sheet stay shorter on a phone, with a grab handle and larger close targets.
- If a MapTiler or Stadia key is set but the style does not load, the map falls back to the keyless OpenFreeMap / Esri basemap. No new environment variables. No database migration.

## December 17, 2026 — Autopilot and assist

- A linked Tesla shows Full Self-Driving, Enhanced Autopilot, or Autopilot, plus AI4, HW3, or an older computer, when the car reports them. Software version, an update in progress, Autopark ready, and speed limit mode show on the same reading.
- Assist on `/tesla` answers Autopilot, charge, range, and software from that reading. It cannot drive the car or turn Autopilot on.

## December 17, 2026 — Tesla models

- A linked Tesla is named Model S, 3, X, or Y, Cybertruck, Roadster, or Semi. The year comes from the VIN. Paint and trim show when Tesla sends them. Chips on `/tesla`, in Settings, and on the Wump map filter by type and pick a car. The map pin uses that model's letter. The choice stays in this browser. Nexus still does not send commands.

## December 17, 2026 — Drive range on Wump and the car screen

- Directions can start at the car. The route says how many rated kilometres, and about what percent, would remain on arrival. That percent is a share of the current charge, not the car's own energy model.
- Charging and fuel are map categories. With a car on the map they search from the car, wider than coffee, and never past 8 km.
- Show car recenters Wump on the Tesla. That still works when the car browser has no location of its own.
- `/tesla` keeps a drive log for this visit: distance, time, energy, and Wh/km. A gap longer than 45 seconds is skipped. Reset clears it. It is not the car's trip meter.

## December 17, 2026 — Wump 1.5.0 and the Tesla screen

- Wump 1.5.0. A linked Tesla shows on the map as a card with battery, range, motion, and cabin temperature. The pin names speed and, while charging, the percent left until the charge limit. A ring shows rated range. A heading mark turns with the car. Tapping the pin opens the car screen.
- A saved path says whether the car's rated range covers it, and by how many kilometres.
- Usable battery under 20% is called out on the map and on `/tesla`. Copy status copies one line on both.
- The Wump IPA shell allows Tesla sign-in hosts so Connect can finish inside the app. The shell still loads `/wump/app`.

## December 1, 2026 — Distro 1.2.0 and a desk round

- Distro 1.2.0. The release builder walks through metadata, tracks, a cover check (square JPG or PNG, at least 1400px, 3000px preferred, under 10 MB), ISRC and UPC, and credits, then creates a draft. The calendar and countdowns use the release dates already stored. Catalog desk lints a release against store rules, bulk-edits drafts and releases sent back for changes, and exports the catalog as CSV or JSON. Analytics adds cover and UPC coverage from those same rows. Artist rows open a profile of that artist's releases, genres, and next date. Collaborator invites and the Paper theme wait on migration `supabase/migrations/20261201140000_dist_collaborators.sql`, which is not applied to the live database. Smart-link views stay on the existing analytics. No stream numbers are invented. No new environment variables.
- Nexus 1.18.0. Home copies a catch-up of unread chats. Phone Link copies a handoff of battery and last seen, with no coordinates. Cloud totals the files it already lists. Drop groups unclaimed items by the expiry already stored. Admin lists how long releases have been in review. Locator can name this device's shared spot and keep it on the phone.
- Acetate 1.4.0 copies the queue as a set list. Untitled 1.3.0 copies a cue sheet from cut titles and track counts. Snap 1.2.0 keeps a shot list in Settings. Nexus Link 1.3.0 checks buttons for empty URLs, duplicate links, and schedules that end before they start. Browser 1.4.0 keeps a reading shelf and estimates minutes from the article's word count. Wump 1.4.0 saves a halfway point on the device. Nexus Map 1.4.0 saves a journey with the minutes the planner returned. Nexus Call 1.2.0 summarizes recents by day. KRÉTA 1.2.0 shows the lowest and highest subject averages and dated homework from the marks already loaded.

## November 30, 2026 — Mail, Drive, and the pet

- Nexus 1.17.0. Nexus Mail writes a letter to a Nexus username. It lands in their chat. Drafts and sent copies stay on this device, and direct messages show in the inbox.
- Nexus Drive can star a file, filter by audio, video, photo or PDF, and shows how much the open folder holds.
- Nexus Pet shows a condition score, trust, and the next useful care step. Sit, Paw and Spin can be practised up to five times. The pet rests more gently between 23:00 and 06:00.

## November 30, 2026 — live vehicles, and Map for Windows and Android

- Trains, HÉV and buses on the map use live positions from menetrendek.hu (MÁV, Volán and BKK). The timetable still draws a vehicle when the live feed has none nearby. A position that jumps more than about a kilometre snaps instead of sliding across the map.
- Nexus 1.16.0 and Nexus Map 1.3.0. The iOS workflow builds the IPA, `.github/workflows/map-apk.yml` builds the sideload APK, and `.github/workflows/map-exe.yml` builds NexusMap.exe. Downloads lists the Android and Windows map builds once those releases exist. They publish when this lands on main.

## November 30, 2026 — map departure boards

- Nexus 1.15.0 and Nexus Map 1.2.0. Tapping a bus stop or a train station opens a departure board: line, destination, clock time, minutes until it leaves, and the last departure of that ride when the rest of the day is known.
- The board asks menetrendek.hu and refreshes every minute. If that site does not answer, the same list comes from the nightly MÁV and Volán timetable. Walking time shows when the phone already has a location.
- Stop icons refresh every minute while the map is open. Vehicles still update every few seconds.

## November 30, 2026 — MOV and HEVC to MP4

- Chat video attachments that are MOV or HEVC upload as MP4. A larger converted file is kept, because the point is that other phones can play it.
- Drive, Drop, Cloud, and vault uploads use the same conversion. A camera recording that is already a normal MP4 is left as it is.
- Apps and `/convert` open a standalone converter. The file is converted on the device and downloaded from there.

## November 30, 2026 — phone protection

- Nexus Guard explains what an iPhone or Android phone will and will not let the app scan. It is not a Malwarebytes-style system antivirus, Play Protect, or an iOS malware scanner.
- Link Shield stays the link check. A file or APK you choose is scanned on the device and is not uploaded. Privacy settings report missing two-factor sign-in. A profile name and bio can be checked for scam wording.
- Scam reports for a link, username, or file name go through `file_scam_report`. Migration `20261130230000_scam_reports.sql` is not applied to the live database.

## November 30, 2026 — chat, Drive, Untitled

- Chat keeps a row of saved phrases. Tap one to insert it, or save the current draft as a phrase on this device.
- Nexus Drive treats `Music` and `Music/` as the same folder, rejects `..` in a new folder name, and gives each upload its own progress bar when two files share a name. A folder shows breadcrumbs and how much it holds. Uploading a name that is already there says so before the copy goes up.
- Untitled names the next cut "New cut 2" instead of another "New cut", can sort by track count, and copies the cut list.

## November 30, 2026 — 35 checks

- Nexus 1.11.0 adds 35 named checks for Phone Link, battery, AirPods, and tags. Battery Watch sorts the lowest phone first, copies a report, and can ask another phone for a fresh percentage.
- An item can follow a linked Nexus phone. Sharing its place is an invite that expires (1–72 hours) and can be revoked. The viewer only receives the name and the place. Migration `20261130220000_item_place_shares.sql` is not applied to the live database.
- This is not Apple Find My, iCloud, AirTag network, or AirPods battery from Apple. Those readings are not available to Nexus.
- Acetate shows queue minutes. Distro counts live releases with the same helper. Untitled warns on duplicate titles. Link shows how many buttons will be copied. Call names the last call. Browser estimates reading time. KRÉTA shows minutes until the next lesson. Drop counts items expiring within two hours.

## November 30, 2026

- Nexus 1.10.0. The MOV/MKV converter finishes only when a real file exists. Locator can pause this device for an hour. Drop lists can be searched. The six-digit device code can be copied. Map coordinates and a Wump halfway point can be copied. Snap remembers the last camera.
- Acetate 1.3.0. Search sorts by newest, title, or BPM. Queue rows can move to play next. Distribution still opens `panel.nexusproject.cc`.
- Distro 1.1.0. Overview shows catalog health (missing UPC, missing artwork, stale drafts). Export saves the Releases view you are looking at.
- Untitled 1.1.0. Home can show only unheard cuts.
- Nexus Link 1.2.0. The editor can copy every button as plain text.
- Nexus Map 1.1.0, Nexus Call 1.1.0, Nexus Snap 1.1.0, Nexus KRÉTA 1.1.0, Wump 1.3.0, Browser 1.3.0. Map copies coordinates, Call filters recents, KRÉTA shows the lesson happening now or up next, Browser reading mode remembers text size.
- Unsigned IPA workflows: Acetate publishes `acetate-ios-N`. Nexus also publishes `nexus-ios-N` beside `ios-N`. Map, Call, and KRÉTA workflows live in `.github/workflows` and publish `map-ios-N`, `call-ios-N`, and `kreta-ios-N`. Downloads lists every shell.

No new environment variables. No database migration in this release.

## Distro and Untitled releases

- Distro iOS builds publish a GitHub Release tagged `distro-ios-N` with `Distro.ipa`.
- Untitled (Cutroom) has its own shell at `/untitled/app`, bundle `hu.qyopy.untitled`, and a release tagged `untitled-ios-N`.
- Untitled home can search cuts, sort them, and pin one to the top on this device.
- Distro overview counts live, in-review, draft, and needs-you releases, and each count opens that Releases tab.
- Untitled remembers the last cut you opened. Quiet hours no longer offer Go Live, and the banner stays up for the whole window.
- Distro and Untitled release publishes stay on main. Pull requests still upload the IPA artifact without creating a GitHub Release.

## Distro iOS 1.0.0

- Standalone Distro shell, bundle `hu.qyopy.distro`, opens `/distro/app`. Unsigned IPA artifact `Distro-ipa` from the Distro iOS workflow.
- Apple sign-in from the Distro shell returns to the workspace.

## Wump

- Meet in the middle: when a friend's pin is focused, Wump shows the halfway point, drops it on the map, and can invite them to a meetup there.
- Quiet hours hide your Live pin on a local schedule. Going Live stays off until the window ends, then sharing resumes if you were still Live.

## Nexus 1.9.1

- Panel entry in the server rail, the chat sidebar, Apps, You, and Settings. It explains the distribution dashboard and opens it.
- On the web the panel opens in a new tab. In the iOS shell it opens in the in-app browser so the panel sign-in persists.
- Admin desk quick links for the panel, plus a Distribution panel switch (default on).
- Shell 1.9.1 includes `@capacitor/browser` and lists `panel.nexusproject.cc` in allowNavigation.

Migration: `supabase/migrations/20261125114514_distribution_panel.sql`.

Optional env: `NEXT_PUBLIC_DISTRIBUTION_PANEL_URL` (defaults to `https://panel.nexusproject.cc`).

## Acetate 1.2.1

- Distribution in the desktop sidebar, the phone tab bar and menu, and Account.
- Landing page at `/panel` with sign-in, sign-up, releases, and splits. Those paths were checked on the live panel.
- Same in-app browser on the Acetate iOS shell. The entry hides when the admin switch is off.

## Nexus 1.9.0

- Private scratch notes on a chat, visible only to you, synced with your account.
- A drop stays in the inbox until the file actually opens.
- Phone Link keeps a command pending until the phone finishes it, and two tabs won't both run it.
- Poll votes roll back when they don't save. A poll that never posts is deleted.
- Wump: search timers clear when you leave, a renamed pin no longer clears a route, the live count matches pin age, and friend pins keep the right person.
- Locator stops its web location watch if you leave before it starts. Sharing off on another device is picked up within a minute.
- Cloud sync continues after one file fails. Canceling a scheduled message reports a failure.
- Chat place cards open in Wump. The iOS shell allows the map tile hosts used by the MapLibre basemap.
- In-app What's new for 1.9.0.
- Patch and minor dependency updates: Next 16.4.6, lucide-react 1.72, Tailwind 4.3.5, Zustand 5.1, Supabase CLI 3.1. MapLibre stays on 5.x.
- Wump Wilds: catch original creatures on a street block and invite friends with a code.
- Phone voice memos record as M4A when the phone supports it, instead of an empty or unplayable WebM.

Migration: `supabase/migrations/20261125114504_wump_wilds.sql`.

Migration: `supabase/migrations/20261125114238_chat_scratch.sql`.

## Acetate 1.2.0

- Owned Vault tracks can be kept on the device and played from that copy. Account lists them.
- Queue reorder, an empty queue syncs to other devices, and the queue restores after reload.
- The Projects tab opens projects. Project order can move up and down.
- Vault uploads name the current file and keep going when one file fails.
- Bring: SoundCloud import confirms, conversions save with a format label, partial playlists are explained.
- Separate iOS identity: bundle `hu.qyopy.acetate`, display name Acetate, its own icon and launch splash, user agent `AcetateApp`, artifact `Acetate-ipa`.

No new Acetate environment variables. SoundCloud, Spotify, and YouTube keys are unchanged, and audio from Spotify or YouTube is still never downloaded.
