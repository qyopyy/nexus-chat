# Nexus home-screen widget (shell 1.48.0)

What ships in this folder tree:

- **Web side (live with the 1.47.0 web deploy):** `src/lib/homeWidgets.ts` builds the
  snapshot (newest 5 chats + unread counts), `src/lib/widgetBridge.ts` stores it in
  localStorage and calls `Capacitor.Plugins.NexusWidget.setSnapshot({ json })` when the
  native plugin exists (no-op everywhere else). The in-app New Chats widget in the chat
  sidebar renders the same data.
- **Native side (phone-app builds from shell 1.48.0):** `native/apple/NexusWidgetPlugin.swift` (App
  target plugin: writes the snapshot into the App Group `group.hu.qyopy.nexus` and calls
  `WidgetCenter.reloadAllTimelines()`), `native/apple/NexusWidget/` (WidgetKit extension:
  renders the snapshot, placeholder otherwise — no network, no sign-in, no invented
  data), entitlements for both targets, and `scripts/enable-widget.py`. Wiring:
  `ipa.yml` runs it as a fail-safe step after `cap sync ios` on every build
  (exit 1 → build without widget); `ipa-appstore.yml` runs it only when the
  widget's own App Store provisioning profile secret
  (`APPLE_PROVISION_PROFILE_BASE64_WIDGET`) is set, because manual signing needs
  one profile per bundle id. Both targets also carry a `PrivacyInfo.xcprivacy`
  (the widget's ships in `native/apple/NexusWidget/`, the app's in
  `native/apple/`, installed by `scripts/patch-ios-privacy.py`) declaring the
  App Group UserDefaults access (reason CA92.1).

Assumptions / risks (this cannot be compiled in the dev environment):

1. The iOS project is generated in CI (`cap add ios`); the patch script depends on the
   `xcodeproj` Ruby gem (bundled with CocoaPods on macOS runners) and on the generated
   target being named `App`. Any mismatch → script exits 1 → IPA builds without widget.
2. App Groups need the group entitlement to survive signing. The sideload/unsigned IPA
   flow may strip or reject it; then the plugin's UserDefaults write silently no-ops
   and the widget keeps showing its placeholder. App Store builds need the App Group
   registered for both bundle ids (`hu.qyopy.nexus.B44X8B76QR` and
   `…B44X8B76QR.NexusWidget`) in the developer account.
3. Capacitor discovers app-target `CAPBridgedPlugin` classes automatically; if a future
   Capacitor version requires explicit registration, the plugin call from the web layer
   simply never lands (the web side treats it as optional).
4. Widget refresh: the app reloads timelines on every snapshot publish; iOS still
   budgets widget refreshes, so the home-screen widget can lag the in-app one.
5. **Android is a follow-up:** the snapshot + bridge are platform-agnostic, but an
   `AppWidgetProvider` (Kotlin + widget XML + a Capacitor plugin writing
   SharedPreferences) still needs the same generated-project patch treatment in
   `android.yml`. Not included in 1.48.0.
6. The extension target is created by the `xcodeproj` gem, not Xcode's templates,
   so two template behaviours must be pinned by hand (both were archive failures
   before they were set): `PRODUCT_NAME = NexusWidget` + `SKIP_INSTALL = YES` in
   `scripts/enable-widget.py`, and the full template key set in
   `native/apple/NexusWidget/Info.plist` — `CFBundleIdentifier`
   (`$(PRODUCT_BUNDLE_IDENTIFIER)`), `CFBundleExecutable`, `CFBundleName`,
   `CFBundlePackageType` (`XPC!`), `CFBundleShortVersionString`
   (`$(MARKETING_VERSION)`) and `CFBundleVersion` (`$(CURRENT_PROJECT_VERSION)`).
   The target uses `GENERATE_INFOPLIST_FILE = NO`, so Xcode substitutes variables
   in that plist but never injects missing keys; a minimal plist archives an
   `.appex` with no bundle identifier and no versions, which Xcode's
   ValidateEmbeddedBinary rejects against the app.
