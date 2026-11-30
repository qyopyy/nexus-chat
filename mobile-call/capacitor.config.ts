// Shell 1.1.0 — unsigned IPA identity stays on this bundle id so the apps install side by side.
import type { CapacitorConfig } from "@capacitor/cli";

// Standalone Nexus Call shell: call Nexus people (voice or video), dial real numbers when the owner enables it,
// and a built-in map. Loads /call/app live, so web deploys update the app.
const url = process.env.CALL_URL || process.env.NEXUS_URL || "https://nexusproject.cc/call/app";

const config: CapacitorConfig = {
  appId: "hu.qyopy.call",
  appName: "Nexus Call",
  webDir: "www",
  backgroundColor: "#05100c",
  appendUserAgent: "NexusCall NexusApp",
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
    backgroundColor: "#05100c",
    allowsLinkPreview: false,
    scrollEnabled: false,
    limitsNavigationsToAppBoundDomains: false,
  },
  android: {
    backgroundColor: "#05100c",
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    Haptics: {},
  },
};

export default config;
