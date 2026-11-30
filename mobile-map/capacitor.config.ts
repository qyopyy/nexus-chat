// Shell 1.3.0 — unsigned IPA identity stays on this bundle id so the apps install side by side.
import type { CapacitorConfig } from "@capacitor/cli";

// Standalone Nexus Map shell (iOS .ipa and Android .apk). Loads /map live, so web deploys update the app.
const url = process.env.MAP_URL || process.env.NEXUS_URL || "https://nexusproject.cc/map";

const config: CapacitorConfig = {
  appId: "hu.qyopy.map",
  appName: "Nexus Map",
  webDir: "www",
  backgroundColor: "#0a1424",
  appendUserAgent: "NexusMap NexusApp",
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
    backgroundColor: "#0a1424",
    allowsLinkPreview: false,
    scrollEnabled: false,
    limitsNavigationsToAppBoundDomains: false,
  },
  android: {
    backgroundColor: "#0a1424",
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    Haptics: {},
  },
};

export default config;
