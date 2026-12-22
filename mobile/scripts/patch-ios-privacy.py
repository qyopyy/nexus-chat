#!/usr/bin/env python3
"""Install the Nexus App privacy manifest (PrivacyInfo.xcprivacy) into a freshly
generated iOS project and wire it into the App target's resources.

Why: the shell and NexusWidgetPlugin use UserDefaults (incl. the App Group
suite) — a required-reason API. Without a manifest in the .app bundle Apple
rejects uploads with ITMS-91053. The manifest source of truth is checked in at
mobile/native/apple/PrivacyInfo.xcprivacy; this script copies it into
ios/App/App/ (after `npx cap add ios` + `cap sync ios`) and adds it to the App
target via the `xcodeproj` Ruby gem (bundled with CocoaPods on macOS runners),
following the same pattern as scripts/enable-widget.py.

Usage:
  python3 scripts/patch-ios-privacy.py [path/to/ios/App/App]

Exit code 0 = manifest copied + wired (or already wired); 1 = anything failed,
so a strict caller (App Store workflow) fails the build instead of uploading an
IPA Apple would reject.
"""
from __future__ import annotations

import plistlib
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "native" / "apple" / "PrivacyInfo.xcprivacy"

RUBY = r"""
require 'xcodeproj'
proj_path = ARGV[0]
project = Xcodeproj::Project.open(proj_path)
app = project.targets.find { |t| t.name == 'App' }
raise 'App target not found' unless app
group = project.main_group.find_subpath('App', true)
ref = group.files.find { |f| f.path.to_s == 'PrivacyInfo.xcprivacy' } ||
      group.new_reference('PrivacyInfo.xcprivacy')
phase = app.resources_build_phase
phase.add_file_reference(ref) unless phase.files_references.include?(ref)
project.save
puts 'privacy manifest wired into App target'
"""


def main() -> int:
    app_dir = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "ios" / "App" / "App"
    proj = app_dir.parent / "App.xcodeproj"
    if not SRC.is_file():
        print(f"manifest source missing: {SRC}", file=sys.stderr)
        return 1
    # Validate the checked-in manifest parses before shipping it.
    try:
        with SRC.open("rb") as f:
            plistlib.load(f)
    except Exception as e:  # noqa: BLE001
        print(f"manifest source is not a valid plist: {e}", file=sys.stderr)
        return 1
    if not app_dir.is_dir() or not proj.is_dir():
        print(f"iOS project not found under {app_dir.parent} — run `npx cap add ios` first", file=sys.stderr)
        return 1

    dst = app_dir / "PrivacyInfo.xcprivacy"
    shutil.copy2(SRC, dst)
    print(f"copied {SRC.name} -> {dst}")

    rb = ROOT / "scripts" / ".patch-ios-privacy.rb"
    rb.write_text(RUBY)
    try:
        out = subprocess.run(
            ["ruby", str(rb), str(proj)],
            capture_output=True, text=True, timeout=120,
        )
    except OSError as e:
        print(f"could not run ruby/xcodeproj: {e}", file=sys.stderr)
        return 1
    finally:
        rb.unlink(missing_ok=True)
    if out.returncode != 0:
        print("xcodeproj patch failed:", out.stdout.strip(), out.stderr.strip(), file=sys.stderr)
        return 1
    print(out.stdout.strip())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
