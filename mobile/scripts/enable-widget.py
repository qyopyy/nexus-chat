#!/usr/bin/env python3
"""Wire the NexusWidget home-screen widget into a freshly generated iOS project.

Usage:
  python3 scripts/enable-widget.py ios      # after `npx cap add ios` + `cap sync ios`

Exit code 0 = widget target + NexusWidget plugin wired in; 1 = anything unexpected,
so the caller must build WITHOUT the widget (same fail-safe rule as
enable-background-runner.py: a half-patched project is worse than no widget).

What it does:
  1. Copies the checked-in Swift sources from mobile/native/apple/ into the generated
     project (plugin into App/, extension into NexusWidget/).
  2. Uses the `xcodeproj` Ruby gem (bundled with CocoaPods on macOS runners) to add
     the plugin file to the App target, create the NexusWidget app-extension target,
     embed it in the app, and point both targets at their App Group entitlements.
     The widget's PrivacyInfo.xcprivacy is copied with the sources and added to
     the extension's resources (it reads the App Group UserDefaults suite).
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "native" / "apple"
APP_GROUP = "group.hu.qyopy.nexus"
WIDGET_BUNDLE = "hu.qyopy.nexus.B44X8B76QR.NexusWidget"

RUBY = r"""
require 'xcodeproj'
proj_path, version = ARGV
project = Xcodeproj::Project.open(proj_path)
app = project.targets.find { |t| t.name == 'App' }
raise 'App target not found' unless app

# Plugin source into the App target
app_group = project.main_group.find_subpath('App', true)
plugin_ref = app_group.new_reference('NexusWidgetPlugin.swift')
app.add_file_references([plugin_ref])
app.build_configurations.each do |cfg|
  cfg.build_settings['CODE_SIGN_ENTITLEMENTS'] = 'App/App.entitlements'
end

# Widget extension target
widget = project.new_target(:app_extension, 'NexusWidget', :ios, '15.0', nil, :swift)
wgroup = project.main_group.new_group('NexusWidget', 'NexusWidget')
%w[NexusWidget.swift Info.plist NexusWidget.entitlements PrivacyInfo.xcprivacy].each do |name|
  wgroup.new_reference(name)
end
widget.add_file_references([wgroup.files.find { |f| f.path.to_s.end_with?('.swift') }].compact)
# The widget reads the App Group UserDefaults suite (required-reason API), so its
# privacy manifest must land in the extension bundle (ITMS-91053).
privacy_ref = wgroup.files.find { |f| f.path.to_s.end_with?('PrivacyInfo.xcprivacy') }
widget.resources_build_phase.add_file_reference(privacy_ref) if privacy_ref
widget.build_configurations.each do |cfg|
  cfg.build_settings['PRODUCT_BUNDLE_IDENTIFIER'] = 'WIDGET_BUNDLE_ID'
  # xcodeproj's new_target does NOT write PRODUCT_NAME (Xcode's GUI templates
  # always set it explicitly). Without it the build system resolves the
  # extension product to a bare ".appex" and aborts with
  # "Multiple commands produce '.../UninstalledProducts/iphoneos/.appex'"
  # (create-directory + link tasks claiming the same nameless output).
  # Pin it to the product reference's name (NexusWidget.appex).
  cfg.build_settings['PRODUCT_NAME'] = 'NexusWidget'
  # Extension products are embedded in the app, never installed standalone;
  # Xcode's extension templates set this too. Without it the archive build
  # also tries to install the .appex on its own.
  cfg.build_settings['SKIP_INSTALL'] = 'YES'
  # Match the rest of an Xcode-template extension target, which new_target
  # also leaves unset: manual signing (the workflows pin profiles/teams
  # themselves; an Automatic extension target demands a development team
  # even in unsigned archives), the standard extension runpath (the widget
  # would fail to launch without it), extension-API-only, and an explicit
  # no-generated-Info.plist (INFOPLIST_FILE below is authoritative).
  cfg.build_settings['CODE_SIGN_STYLE'] = 'Manual'
  cfg.build_settings['LD_RUNPATH_SEARCH_PATHS'] = '$(inherited) @executable_path/Frameworks @executable_path/../../Frameworks'
  cfg.build_settings['APPLICATION_EXTENSION_API_ONLY'] = 'YES'
  cfg.build_settings['GENERATE_INFOPLIST_FILE'] = 'NO'
  cfg.build_settings['CODE_SIGN_ENTITLEMENTS'] = 'NexusWidget/NexusWidget.entitlements'
  cfg.build_settings['INFOPLIST_FILE'] = 'NexusWidget/Info.plist'
  cfg.build_settings['MARKETING_VERSION'] = version
  cfg.build_settings['CURRENT_PROJECT_VERSION'] = '1'
  cfg.build_settings['SWIFT_VERSION'] = '5.0'
  cfg.build_settings['TARGETED_DEVICE_FAMILY'] = '1,2'
end

# Embed the extension in the app + depend on it
app.add_dependency(widget)
embed = app.copy_files_build_phases.find { |p| p.symbol_dst_subfolder_spec == :plug_ins } ||
        app.new_copy_files_build_phase('Embed App Extensions')
embed.symbol_dst_subfolder_spec = :plug_ins
build_file = embed.add_file_reference(widget.product_reference)
build_file.settings = { 'ATTRIBUTES' => %w[RemoveHeadersOnCopy] }
project.save
puts 'widget wired'
""".replace("WIDGET_BUNDLE_ID", WIDGET_BUNDLE)


def _package_version() -> str:
    try:
        return str(json.loads((ROOT / "package.json").read_text())["version"])
    except Exception:  # noqa: BLE001 — fall back to the current shell version
        return "1.48.0"


def ios() -> bool:
    app_dir = ROOT / "ios" / "App"
    proj = app_dir / "App.xcodeproj"
    if not proj.is_dir() or not (app_dir / "App" / "AppDelegate.swift").is_file():
        print("iOS project files not found")
        return False
    version = os.environ.get("APP_VERSION") or _package_version()
    try:
        # 1) copy sources in
        shutil.copy2(SRC / "NexusWidgetPlugin.swift", app_dir / "App" / "NexusWidgetPlugin.swift")
        shutil.copy2(SRC / "App.entitlements", app_dir / "App" / "App.entitlements")
        wdir = app_dir / "NexusWidget"
        wdir.mkdir(exist_ok=True)
        for name in ("NexusWidget.swift", "Info.plist", "NexusWidget.entitlements", "PrivacyInfo.xcprivacy"):
            shutil.copy2(SRC / "NexusWidget" / name, wdir / name)
        # 2) patch the project with the xcodeproj gem
        rb = ROOT / "scripts" / ".enable-widget.rb"
        rb.write_text(RUBY)
        try:
            out = subprocess.run(
                ["ruby", str(rb), str(proj), version],
                capture_output=True, text=True, timeout=120,
            )
        finally:
            rb.unlink(missing_ok=True)
        if out.returncode != 0:
            print("xcodeproj patch failed:", out.stdout.strip(), out.stderr.strip())
            return False
        print("iOS: NexusWidget target + plugin wired")
        return True
    except Exception as e:  # noqa: BLE001 — fail-safe: any surprise means "build without"
        print("widget patch error:", e)
        return False


if __name__ == "__main__":
    platform = sys.argv[1] if len(sys.argv) > 1 else ""
    ok = ios() if platform == "ios" else False
    sys.exit(0 if ok else 1)
