// Shell 1.2.0 — unsigned IPA identity stays on this bundle id so the apps install side by side.
import type { CapacitorConfig } from "@capacitor/cli";

// Standalone Nexus KRÉTA shell (iOS .ipa and Android .apk). Loads /kreta live, so web deploys update the app.
const url = process.env.KRETA_URL || process.env.NEXUS_URL || "https://nexusproject.cc/kreta";

const config: CapacitorConfig = {
  appId: "hu.qyopy.kreta",
  appName: "Nexus KRÉTA",
  webDir: "www",
  backgroundColor: "#050506",
  appendUserAgent: "NexusKreta NexusApp",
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
    backgroundColor: "#050506",
    allowsLinkPreview: false,
    scrollEnabled: false,
    limitsNavigationsToAppBoundDomains: false,
  },
  android: {
    backgroundColor: "#050506",
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    Haptics: {},
  },
};

export default config;
