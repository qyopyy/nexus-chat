// Shell 1.0.0 — unsigned IPA identity stays on this bundle id so the apps install side by side.
import type { CapacitorConfig } from "@capacitor/cli";

// Standalone 999 Studio shell: the pocket DAW — drums, keys, piano roll,
// mixer, effects and vocal takes. Loads /daw/app live, so web deploys
// update the app with no rebuild. The background is the studio's own
// night-sky colour, so the app does not flash another colour as it opens.
const url = process.env.DAW_URL || process.env.NEXUS_URL || "https://nexusproject.cc/daw/app";

const config: CapacitorConfig = {
  // Bundle id follows the hu.qyopy.<app>.B44X8B76QR pattern of the other
  // multi-app shells. It is registered with Apple and has its app record in
  // App Store Connect since 2026-12-27 (see APP_STORE_NOTE.txt).
  appId: "hu.qyopy.daw.B44X8B76QR",
  appName: "999 Studio",
  webDir: "www",
  backgroundColor: "#07040F",
  appendUserAgent: "NexusDaw NexusApp",
  server: {
    url,
    cleartext: false,
    allowNavigation: [
      "nexusproject.cc",
      "*.nexusproject.cc",
      "*.supabase.co",
      "*.vercel.app",
      "fonts.googleapis.com",
      "fonts.gstatic.com",
      "accounts.google.com",
      "accounts.spotify.com",
      "accounts.apple.com",
      "appleid.apple.com",
    ],
  },
  ios: {
    contentInset: "never",
    backgroundColor: "#07040F",
    allowsLinkPreview: false,
    scrollEnabled: false,
    limitsNavigationsToAppBoundDomains: false,
  },
  android: {
    backgroundColor: "#07040F",
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    Haptics: {},
  },
};

export default config;
