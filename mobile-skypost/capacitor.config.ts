// Shell 1.0.0 — unsigned IPA identity stays on this bundle id so the apps install side by side.
import type { CapacitorConfig } from "@capacitor/cli";

// Standalone Skypost shell: the three-lane sky runner with Pip the puffin
// courier. Loads /skypost/app live, so web deploys update the game with no
// rebuild. The game needs no account and no permissions.
const url = process.env.SKYPOST_URL || process.env.NEXUS_URL || "https://nexusproject.cc/skypost/app";

const config: CapacitorConfig = {
  // Bundle id follows the hu.qyopy.<app>.B44X8B76QR pattern of the other
  // multi-app shells; confirm it in App Store Connect before the first
  // signed upload (see APP_STORE_NOTE.txt).
  appId: "hu.qyopy.skypost.B44X8B76QR",
  appName: "Skypost",
  webDir: "www",
  backgroundColor: "#3D8FE0",
  appendUserAgent: "NexusSkypost NexusApp",
  server: {
    url,
    cleartext: false,
    allowNavigation: ["nexusproject.cc", "*.nexusproject.cc", "*.vercel.app"],
  },
  ios: {
    contentInset: "never",
    backgroundColor: "#3D8FE0",
    allowsLinkPreview: false,
    scrollEnabled: false,
    limitsNavigationsToAppBoundDomains: false,
  },
  android: {
    backgroundColor: "#3D8FE0",
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    Haptics: {},
  },
};

export default config;
