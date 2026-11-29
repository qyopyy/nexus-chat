#!/usr/bin/env python3
"""Wire @capacitor/background-runner into a freshly generated native project.

Usage:
  python3 scripts/enable-background-runner.py ios      # after `npx cap add ios`
  python3 scripts/enable-background-runner.py android  # after `npx cap add android`

Exit code 0 = patched and safe to install the plugin; 1 = the project layout was not what we
expect, so the caller must build WITHOUT the plugin (a half-patched iOS app would crash).
"""
from __future__ import annotations

import plistlib
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LABEL = "hu.qyopy.nexus.battery"


def ios() -> bool:
    delegate = ROOT / "ios/App/App/AppDelegate.swift"
    plist = ROOT / "ios/App/App/Info.plist"
    if not delegate.is_file() or not plist.is_file():
        print("iOS project files not found")
        return False
    src = delegate.read_text()
    if "BackgroundRunnerPlugin" not in src:
        marker = re.search(r"didFinishLaunchingWithOptions[^\n]*\{\n", src)
        if not marker or "import Capacitor" not in src:
            print("AppDelegate.swift layout not recognised")
            return False
        call = (
            "        BackgroundRunnerPlugin.registerBackgroundTask()\n"
            "        BackgroundRunnerPlugin.handleApplicationDidFinishLaunching(launchOptions: launchOptions)\n"
        )
        src = src[: marker.end()] + call + src[marker.end():]
        src = src.replace("import Capacitor", "import Capacitor\nimport CapacitorBackgroundRunner", 1)
        delegate.write_text(src)
    with plist.open("rb") as f:
        data = plistlib.load(f)
    ids = list(data.get("BGTaskSchedulerPermittedIdentifiers", []))
    if LABEL not in ids:
        ids.append(LABEL)
    data["BGTaskSchedulerPermittedIdentifiers"] = ids
    modes = list(data.get("UIBackgroundModes", []))
    for m in ("fetch", "processing"):
        if m not in modes:
            modes.append(m)
    data["UIBackgroundModes"] = modes
    with plist.open("wb") as f:
        plistlib.dump(data, f)
    print("iOS: AppDelegate + Info.plist patched")
    return True


def android() -> bool:
    gradle = ROOT / "android/app/build.gradle"
    if not gradle.is_file():
        print("android/app/build.gradle not found")
        return False
    src = gradle.read_text()
    libs = "'../../node_modules/@capacitor/background-runner/android/src/main/libs', 'libs'"
    if "background-runner" in src:
        return True
    m = re.search(r"flatDir\s*\{\s*dirs\s+([^\n]+)\n", src)
    if not m:
        print("flatDir block not found")
        return False
    src = src[: m.end(1)] + ", " + libs + src[m.end(1):]
    gradle.write_text(src)
    print("Android: build.gradle patched")
    return True


if __name__ == "__main__":
    target = sys.argv[1] if len(sys.argv) > 1 else ""
    ok = ios() if target == "ios" else android() if target == "android" else False
    sys.exit(0 if ok else 1)
