// Shell 1.0.0 — unsigned IPA identity stays on this bundle id so the apps install side by side.
import type { CapacitorConfig } from "@capacitor/cli";

// Standalone 999 Studio shell: the dark-red pocket DAW — drums, keys,
// piano roll, mixer, effects and vocal takes. Loads /daw/app live, so web
// deploys update the app with no rebuild.
const url = process.env.DAW_URL || process.env.NEXUS_URL || "https://nexusproject.cc/daw/app";

const config: CapacitorConfig = {
  // Bundle id follows the hu.qyopy.<app>.B44X8B76QR pattern of the other
  // multi-app shells; confirm it in App Store Connect before the first
  // signed upload (see APP_STORE_NOTE.txt).
  appId: "hu.qyopy.daw.B44X8B76QR",
  appName: "999 Studio",
  webDir: "www",
  backgroundColor: "#0A0505",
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
    backgroundColor: "#0A0505",
    allowsLinkPreview: false,
    scrollEnabled: false,
    limitsNavigationsToAppBoundDomains: false,
  },
  android: {
    backgroundColor: "#0A0505",
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    Haptics: {},
  },
};

export default config;
