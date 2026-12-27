#!/usr/bin/env python3
"""999 Studio Info.plist: its name, the purpose strings it needs, and nothing it does not use.

Called by both builds of the app (the unsigned daw-ipa.yml and the signed ipa-appstore-apps.yml),
so the two cannot drift apart. Without this file the signed build falls back to
mobile/scripts/patch-ios-info-plist.py, which writes the Nexus purpose strings (location, Bluetooth,
Face ID, speech recognition) and background modes into an app that uses none of them.

Usage:
  python3 scripts/patch-ios-info-plist.py [path/to/Info.plist]
"""

from __future__ import annotations

import plistlib
import sys
from pathlib import Path

STRING_KEYS = {
    "CFBundleDisplayName": "999 Studio",
    "CFBundleName": "999 Studio",
    # The one thing the studio asks for: recording onto an audio track.
    "NSMicrophoneUsageDescription": "999 Studio uses the microphone only when you record vocals onto an audio track.",
    # The studio never opens the camera. iOS's own file menu offers "Take Photo or Video" when you
    # pick a project file, and without this string iOS closes the app if someone taps it.
    "NSCameraUsageDescription": "Used only if you choose Take Photo or Video in the file picker. 999 Studio itself never opens the camera.",
    "UIUserInterfaceStyle": "Dark",
    "UIStatusBarStyle": "UIStatusBarStyleLightContent",
    "NSHumanReadableCopyright": "© 2026 qyopy",
}

# Purpose strings and modes that belong to other Nexus apps. 999 Studio does not use them.
NOT_USED = (
    "NSLocationWhenInUseUsageDescription",
    "NSLocationAlwaysAndWhenInUseUsageDescription",
    "NSLocationAlwaysUsageDescription",
    "NSFaceIDUsageDescription",
    "NSBluetoothAlwaysUsageDescription",
    "NSBluetoothPeripheralUsageDescription",
    "NSSpeechRecognitionUsageDescription",
    "NSContactsUsageDescription",
    "UIBackgroundModes",
)


def patch(path: Path) -> None:
    with path.open("rb") as handle:
        data = plistlib.load(handle)
    data.update(STRING_KEYS)
    # Only the HTTPS that iOS itself provides: no export-compliance question on each TestFlight build.
    data["ITSAppUsesNonExemptEncryption"] = False
    data["UIRequiredDeviceCapabilities"] = ["arm64"]
    for key in NOT_USED:
        data.pop(key, None)
    with path.open("wb") as handle:
        plistlib.dump(data, handle)
    print(f"patched {path}")


if __name__ == "__main__":
    target = Path(sys.argv[1] if len(sys.argv) > 1 else "ios/App/App/Info.plist")
    patch(target)
