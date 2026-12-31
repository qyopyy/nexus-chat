#!/usr/bin/env python3
"""999 Studio's iPhone project: its name, the purpose strings it needs, the files it opens, its
privacy manifest, and nothing it does not use.

Called by both builds of the app (the unsigned daw-ipa.yml and the signed ipa-appstore-apps.yml),
so the two cannot drift apart. Without this file the signed build falls back to
mobile/scripts/patch-ios-info-plist.py, which writes the Nexus purpose strings (location, Bluetooth,
speech recognition) and background modes into an app that uses none of them.

1.111.0: Face ID (the lock of the app and of a song), .999studio and .999backup files open in the
app, the privacy manifest goes into the app, and the Sign in with Apple entitlement is added when,
and only when, the provisioning profile of a signed build allows it.

Usage:
  python3 scripts/patch-ios-info-plist.py [path/to/Info.plist]
"""

from __future__ import annotations

import os
import plistlib
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

STRING_KEYS = {
    "CFBundleDisplayName": "999 Studio",
    "CFBundleName": "999 Studio",
    # Recording onto an audio track, and hearing yourself through its effects (nothing of that is kept).
    "NSMicrophoneUsageDescription": "999 Studio uses the microphone when you record a take, and while Hear myself is on so you can hear your voice through the effects.",
    # Off until someone turns it on under Privacy and security, or for one locked song.
    "NSFaceIDUsageDescription": "Opens 999 Studio or a locked song with your face, if you turn that on.",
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
    "NSBluetoothAlwaysUsageDescription",
    "NSBluetoothPeripheralUsageDescription",
    "NSSpeechRecognitionUsageDescription",
    "NSContactsUsageDescription",
    "UIBackgroundModes",
)

# (extension, name, type id, mime type): what "Open in 999 Studio" is offered for in Files, Mail and AirDrop.
FILES = (
    ("999studio", "999 Studio project", "hu.qyopy.studio999.project", "application/vnd.nexus.999studio+zip"),
    ("999backup", "999 Studio backup", "hu.qyopy.studio999.backup", "application/vnd.nexus.999backup+zip"),
)

# Fixed ids for what this script adds to project.pbxproj (24 hex digits, like Xcode's own).
MANIFEST_REF = "999A00000000000000000001"
MANIFEST_BUILD = "999A00000000000000000002"
ENTITLEMENTS_REF = "999A00000000000000000003"
APPLE_SIGN_IN = "com.apple.developer.applesignin"


def patch(path: Path) -> None:
    with path.open("rb") as handle:
        data = plistlib.load(handle)
    data.update(STRING_KEYS)
    # HTTPS and the AES of iOS itself: no export-compliance question on each TestFlight build.
    data["ITSAppUsesNonExemptEncryption"] = False
    data["UIRequiredDeviceCapabilities"] = ["arm64"]
    for key in NOT_USED:
        data.pop(key, None)
    data["UTExportedTypeDeclarations"] = [
        {
            "UTTypeIdentifier": uti,
            "UTTypeDescription": name,
            "UTTypeConformsTo": ["public.data", "public.content"],
            "UTTypeTagSpecification": {"public.filename-extension": [ext], "public.mime-type": [mime]},
        }
        for ext, name, uti, mime in FILES
    ]
    data["CFBundleDocumentTypes"] = [
        {"CFBundleTypeName": name, "CFBundleTypeRole": "Editor", "LSHandlerRank": "Owner", "LSItemContentTypes": [uti]}
        for _, name, uti, _ in FILES
    ]
    # The app gets a copy. It never writes into someone's file where it lies.
    data["LSSupportsOpeningDocumentsInPlace"] = False
    with path.open("wb") as handle:
        plistlib.dump(data, handle)
    print(f"patched {path}")


def after(text: str, anchor: str, line: str) -> str:
    """Put `line` below the first line that holds `anchor`. Fails when the project looks different than expected."""
    at = text.find(anchor)
    if at < 0:
        raise SystemExit(f"project.pbxproj has no line with: {anchor}")
    end = text.index("\n", at) + 1
    return text[:end] + line + text[end:]


def add_manifest(app: Path, project: Path) -> None:
    """PrivacyInfo.xcprivacy goes into the app itself: App Store Connect turns away an upload without it (ITMS-91053)."""
    source = ROOT / "native" / "PrivacyInfo.xcprivacy"
    with source.open("rb") as handle:
        plistlib.load(handle)  # a broken manifest stops the build here, not at Apple
    shutil.copy2(source, app / source.name)
    text = project.read_text()
    if MANIFEST_REF not in text:
        text = after(text, "/* Begin PBXBuildFile section */", f"\t\t{MANIFEST_BUILD} /* PrivacyInfo.xcprivacy in Resources */ = {{isa = PBXBuildFile; fileRef = {MANIFEST_REF} /* PrivacyInfo.xcprivacy */; }};\n")
        text = after(text, "/* Begin PBXFileReference section */", f"\t\t{MANIFEST_REF} /* PrivacyInfo.xcprivacy */ = {{isa = PBXFileReference; lastKnownFileType = text.xml; path = PrivacyInfo.xcprivacy; sourceTree = \"<group>\"; }};\n")
        listed = re.search(r"\n\t+[0-9A-F]{24} /\* capacitor\.config\.json \*/,\n", text)
        built = re.search(r"\n\t+[0-9A-F]{24} /\* capacitor\.config\.json in Resources \*/,\n", text)
        if not listed or not built:
            raise SystemExit("project.pbxproj doesn't list capacitor.config.json the way it used to")
        # the later one first, so the earlier position stays right
        for match, line in sorted(((listed, f"\t\t\t\t{MANIFEST_REF} /* PrivacyInfo.xcprivacy */,\n"), (built, f"\t\t\t\t{MANIFEST_BUILD} /* PrivacyInfo.xcprivacy in Resources */,\n")), key=lambda m: -m[0].end()):
            text = text[: match.end()] + line + text[match.end():]
        project.write_text(text)
    print("privacy manifest is in the app")


def profile_allows_apple() -> bool:
    """A signed build has decoded its provisioning profile by now (ipa-appstore-apps.yml)."""
    temp = os.environ.get("RUNNER_TEMP")
    profile = Path(temp) / "profile.plist" if temp else None
    if not profile or not profile.is_file():
        return False
    try:
        with profile.open("rb") as handle:
            return APPLE_SIGN_IN in plistlib.load(handle).get("Entitlements", {})
    except Exception:  # noqa: BLE001
        return False


def add_apple_sign_in(app: Path, project: Path) -> None:
    if not profile_allows_apple():
        print("Sign in with Apple: not in the provisioning profile, so not in this build")
        return
    with (app / "App.entitlements").open("wb") as handle:
        plistlib.dump({APPLE_SIGN_IN: ["Default"]}, handle)
    text = project.read_text()
    if ENTITLEMENTS_REF not in text:
        text = after(text, "/* Begin PBXFileReference section */", f"\t\t{ENTITLEMENTS_REF} /* App.entitlements */ = {{isa = PBXFileReference; lastKnownFileType = text.plist.entitlements; path = App.entitlements; sourceTree = \"<group>\"; }};\n")
        text, n = re.subn(r"(\n(\t+)INFOPLIST_FILE = App/Info\.plist;)", r"\n\2CODE_SIGN_ENTITLEMENTS = App/App.entitlements;\1", text)
        if n < 2:
            raise SystemExit("project.pbxproj doesn't name App/Info.plist for Debug and Release")
        project.write_text(text)
    print("Sign in with Apple is in this build")


if __name__ == "__main__":
    target = Path(sys.argv[1] if len(sys.argv) > 1 else "ios/App/App/Info.plist")
    patch(target)
    pbx = target.parent.parent / "App.xcodeproj" / "project.pbxproj"
    add_manifest(target.parent, pbx)
    add_apple_sign_in(target.parent, pbx)
