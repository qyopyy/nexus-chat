// Shell 1.5.0 — full-screen map. Unsigned IPA identity stays on this bundle id so the apps install side by side.
// Tesla sign-in hosts match TESLA_IPA_HOSTS in src/lib/wumpTesla.ts.
import type { CapacitorConfig } from "@capacitor/cli";

// Standalone Wump shell (formerly Bump) — same Supabase backend as Nexus, dedicated bundle id + icon.
// Web deploys to /wump/app update this app without rebuilding (except native permission changes).
// Trails, arrive/leave alerts, meetups, and nudges are web features this shell loads.
const url = process.env.BUMP_URL || process.env.NEXUS_URL || "https://nexusproject.cc/wump/app";

const config: CapacitorConfig = {
  // Must match App Store Connect Bundle ID (Wump - hu.qyopy.bump.B44X8B76QR)
  appId: "hu.qyopy.bump.B44X8B76QR",
  appName: "Wump",
  webDir: "www",
  backgroundColor: "#0b3d24",
  // BumpApp UA kept for existing IPAs; shell brand is Wump + enables background location UX
  appendUserAgent: "BumpApp NexusApp",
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
      "accounts.spotify.com",
      "accounts.google.com",
      "*.google.com",
      "auth.tesla.com",
      "*.tesla.com",
      "*.vn.cloud.tesla.com",
      "maps.apple.com",
      // OpenStreetMap / CARTO / Esri tiles + geocode for the live Wump map
      "*.basemaps.cartocdn.com",
      "tile.openstreetmap.org",
      "*.tile.openstreetmap.org",
      "server.arcgisonline.com",
      "nominatim.openstreetmap.org",
      "api.bigdatacloud.net",
      "unpkg.com",
      "cdn.jsdelivr.net",
    ],
  },
  ios: {
    contentInset: "never",
    backgroundColor: "#0b3d24",
    allowsLinkPreview: false,
    scrollEnabled: true,
    limitsNavigationsToAppBoundDomains: false,
  },
  android: {
    backgroundColor: "#0b3d24",
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    CapacitorUpdater: {
      autoUpdate: true,
      keepUrlPathAfterReload: true,
      statsUrl: "https://stats.capgo.app/stats",
      updateUrl: "https://plugin.capgo.app/updates",
      appReadyTimeout: 20000,
    },
    Haptics: {},
    Geolocation: {},
    SignInWithApple: {},
    PushNotifications: { presentationOptions: ["badge", "sound", "alert"] },
    LocalNotifications: { iconColor: "#22c55a", sound: "default" },
    Badge: { persist: true, autoClear: false },
  },
};

export default config;
