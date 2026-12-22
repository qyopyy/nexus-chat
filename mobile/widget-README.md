# Nexus home-screen widget (1.47.0)

What ships in this folder tree:

- **Web side (live with the 1.47.0 web deploy):** `src/lib/homeWidgets.ts` builds the
  snapshot (newest 5 chats + unread counts), `src/lib/widgetBridge.ts` stores it in
  localStorage and calls `Capacitor.Plugins.NexusWidget.setSnapshot({ json })` when the
  native plugin exists (no-op everywhere else). The in-app New Chats widget in the chat
  sidebar renders the same data.
- **Native side (next phone-app build):** `native/apple/NexusWidgetPlugin.swift` (App
  target plugin: writes the snapshot into the App Group `group.hu.qyopy.nexus` and calls
  `WidgetCenter.reloadAllTimelines()`), `native/apple/NexusWidget/` (WidgetKit extension:
  renders the snapshot, placeholder otherwise — no network, no sign-in, no invented
  data), entitlements for both targets, and `scripts/enable-widget.py`, wired into
  `ipa.yml` as a fail-safe step after `cap sync ios` (exit 1 → build without widget).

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
   `android.yml`. Not included in 1.47.0.
