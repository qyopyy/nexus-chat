# South Park: The Fractured Stick — Open-World Edition 3.0

A personal fan RPG. Version 3.0 keeps the Open-World Edition's seven districts, six-chapter campaign, nine original side quests, nine heroes, three summons, six shops, crafting, and perk tree, and plays them in a real-time 3D scene. Fifty-five more side quests and eight more recruitable buddies are in the town as well.

The pictures and the music are drawn and synthesized in code. Nothing here is ripped from the show or the commercial games.

## Play

```bash
cd src/components/games/southpark
npm install
npm run dev
```

`npm run build` writes a static site in `dist/`. Open `dist/index.html` from any static host. Paths are relative.

## Controls

- WASD or arrows, Shift to sprint. Touch stick and gamepad stick do the same.
- Space dashes. E talks, shops, loots, or ambushes. Q is the stun fart. R shifts era.
- M is the town map and fast travel. J or Tab opens the book (party, quests, gear, crafting, perks). Esc pauses.
- In combat, click a blue tile to move and a highlighted tile to use the selected ability. Space hits the timing ring.

## Live updates

The iPhone and Android apps open `https://nexusproject.cc/southpark/`. The live site serves the committed files in `public/southpark`. GitHub Actions rebuilds that folder when `src/components/games/southpark` changes, so ordinary site deploys do not rebuild the game. After a game update lands, the phone loads the new page on launch, so quests, characters, and the rest of the game update without a new IPA or APK. Install the shell once. A new install is only needed when the native shell itself changes (icon, permissions, bundle id). The phone needs a connection to pick up a deploy.

To publish a local web build into the site folder:

```bash
npm run build:southpark
```

## Shells

- iOS: unsigned IPA, bundle `hu.qyopy.southpark`, for Sideloadly or AltStore.
- Android: debug-signed APK.
- macOS: unsigned universal DMG and zip.
- Windows: portable EXE and NSIS installer.

GitHub Actions builds those from `src/components/games/southpark/**`. Pull requests upload artifacts. A push to `main` also publishes `southpark-ios-N`, `southpark-android-N`, `southpark-mac-N`, and `southpark-win-N`.
