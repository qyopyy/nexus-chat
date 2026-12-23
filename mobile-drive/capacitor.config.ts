// Shell 1.0.0 — unsigned IPA identity stays on this bundle id so the apps install side by side.
import type { CapacitorConfig } from "@capacitor/cli";

// Standalone Nexus Drive shell: your private cloud drive — files, music,
// stems, offline copies and share links. Loads /drive/app live, so web
// deploys update the app with no rebuild.
const url = process.env.DRIVE_URL || process.env.NEXUS_URL || "https://nexusproject.cc/drive/app";

const config: CapacitorConfig = {
  // Bundle id follows the hu.qyopy.<app>.B44X8B76QR pattern of the other
  // multi-app shells; confirm it in App Store Connect before the first
  // signed upload (see APP_STORE_NOTE.txt).
  appId: "hu.qyopy.drive.B44X8B76QR",
  appName: "Nexus Drive",
  webDir: "www",
  backgroundColor: "#1e1f22",
  appendUserAgent: "NexusDrive NexusApp",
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
    backgroundColor: "#1e1f22",
    allowsLinkPreview: false,
    scrollEnabled: false,
    limitsNavigationsToAppBoundDomains: false,
  },
  android: {
    backgroundColor: "#1e1f22",
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    Haptics: {},
  },
};

export default config;
