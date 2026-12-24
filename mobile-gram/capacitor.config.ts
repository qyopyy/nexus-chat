// Shell 1.0.0 — unsigned IPA identity stays on this bundle id so the apps install side by side.
import type { CapacitorConfig } from "@capacitor/cli";

// Standalone NexusGram shell: the OG light-blue/white Gram feed, Shorts,
// stories and profiles. Loads /gram/app live, so web deploys update the app
// with no rebuild. Root.tsx keeps the NexusGram user agent on /gram/*.
const url = process.env.GRAM_URL || process.env.NEXUS_URL || "https://nexusproject.cc/gram/app";

const config: CapacitorConfig = {
  // Bundle id follows the hu.qyopy.<app>.B44X8B76QR pattern of the other
  // multi-app shells; confirm it in App Store Connect before the first
  // signed upload (see APP_STORE_NOTE.txt).
  appId: "hu.qyopy.gram.B44X8B76QR",
  appName: "NexusGram",
  webDir: "www",
  backgroundColor: "#ffffff",
  appendUserAgent: "NexusGram NexusApp",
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
    backgroundColor: "#ffffff",
    allowsLinkPreview: false,
    scrollEnabled: true,
    limitsNavigationsToAppBoundDomains: false,
  },
  android: {
    backgroundColor: "#ffffff",
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    Haptics: {},
  },
};

export default config;
