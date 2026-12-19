# Nexus in a Tesla

Tesla cars have no third-party app store. Nexus runs in the built-in browser, which is Chromium and identifies itself with `Tesla` or `QtCarBrowser` in the user agent. Model 3 and Model Y screens are about 1920×1200. Model S and Model X are about 2200×1300. The browser is touch-only: there is no hover and no keyboard shortcuts.

## Open it

1. In the car browser, go to `https://nexusproject.cc/car` and bookmark that page.
2. Car layout turns on by itself when the user agent looks like a Tesla. The `/car` bookmark and `?car=1` force it on, including on a computer. `?car=0` forces the normal layout.
3. Settings → Accessibility → Car layout is Auto, On, or Off. Off ignores the car browser until you choose Auto again. The `/car` bookmark still opens the car layout.

Chat uses a landscape split: the conversation list stays beside the thread, with larger type, higher contrast, and touch targets about 56px. Games, converters, and the member column are tucked away so the thread stays readable. Four replies — OK, On my way, Parked, Call me — send with one tap and do not open the keyboard.

Wump opens on the map. Map, Friends, and Chat are the large tabs; More reveals the rest. Place categories are taps. Search stays behind a Search button so the keyboard is not required to use the map. Zoom and recenter buttons are 64px, and one-finger pan works.

## Full screen

The Tesla browser does not install a normal PWA or honor the usual Fullscreen API. A redirect through YouTube is allow-listed for theater mode:

`https://www.youtube.com/redirect?q=https%3A%2F%2Fnexusproject.cc%2Fcar`

In the car, the passenger notice includes a Full screen button that opens that redirect. YouTube may ask you to continue before the page returns in theater mode. Use that only while parked.

## Location

Geolocation is requested only when someone taps Go Live or Try again, not when the map opens. If the car browser has no location API, has already blocked permission, or cannot get a fix, a banner says so and the map stays usable: pan, zoom, and open saved places. The pin is simply absent. The passenger notice sits above the app instead of covering the header.

## Your Tesla

`/tesla` shows battery, range, temperature, climate, and lock state for a linked account. It is a reading screen: no commands, and no field that has to be typed. Each car is named as Model S, 3, X, or Y, Cybertruck, Roadster, or Semi, with the year from the VIN, the paint, and the trim when Tesla sends them. When Tesla reports it, the screen also names Full Self-Driving, Enhanced Autopilot, or Autopilot, and the computer (AI4, HW3, or older), plus the software version. Assist answers Autopilot, charge, range, and software from that reading. It cannot turn Autopilot on. When the account has more than one type, chips filter the list. The chosen car and type stay on this browser, so the map card, the pin letter, and this screen show the same car. While that screen is open it keeps a drive log for this visit: distance, time, energy, and Wh/km. A gap longer than 45 seconds is skipped, and it is not the car's own trip meter.

The same reading sits on the Wump map as a card, a range ring, and a pin you can tap to open this screen. Show car recenters the map on the car, which matters when the car browser has no phone location. Charging and fuel search from the car, out to 8 km. Directions can start at the car, and a drive route says how much rated range would remain on arrival. A saved path says whether the rated range covers it. Copy status copies one line of battery, range, and motion. Settings → Connections → Open car screen goes there. The Wump iPhone app allows Tesla sign-in inside the app. See [Tesla Fleet API](tesla-fleet.md) for the one-time developer setup.

## Safety

Car layout shows a short notice: chat is for passengers, or while parked. It does not add a control that has to be typed while driving.
