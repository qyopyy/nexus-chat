// Shell 1.18.0 — unsigned IPA identity stays on this bundle id so the apps install side by side.
import type { CapacitorConfig } from "@capacitor/cli";

// The iOS/Android apps are native shells around the live site, so every web deploy
// updates the apps automatically — no rebuild needed for UI / bots / server features.
// Wump (MapLibre map, directions, place alerts) ships in that web bundle at /wump/app.
// Shell 1.18.0 — distribution panel opens via @capacitor/browser; the host below is explicit.
// Prefer the production domain; NEXUS_URL overrides for staging builds.
const url = process.env.NEXUS_URL || "https://nexusproject.cc";

// CI sets NEXUS_BGRUNNER=1 only when the background-runner plugin was installed and patched in,
// so a build without it never references the plugin.
const bgRunner = process.env.NEXUS_BGRUNNER === "1";

const config: CapacitorConfig = {
  // Must match App Store Connect Bundle ID (Nexus - hu.qyopy.nexus.B44X8B76QR)
  appId: "hu.qyopy.nexus.B44X8B76QR",
  appName: "Nexus",
  webDir: "www",
  backgroundColor: "#1e1f22",
  // "NexusFCM" tells the web app this build has Firebase (google-services.json) → real push when closed
  appendUserAgent: process.env.NEXUS_FCM === "1" ? "NexusApp NexusFCM" : "NexusApp",
  server: {
    url,
    cleartext: false,
    // Spotify login happens inside the app, then returns to the site
    allowNavigation: [
      "nexusproject.cc",
      "*.nexusproject.cc",
      "panel.nexusproject.cc",
      "*.supabase.co",
      "*.vercel.app",
      "fonts.googleapis.com",
      "fonts.gstatic.com",
      "tiles.openfreemap.org",
      "*.openfreemap.org",
      "server.arcgisonline.com",
      "*.basemaps.cartocdn.com",
      "tile.openstreetmap.org",
      "*.tile.opentopomap.org",
      "api.maptiler.com",
      "tiles.stadiamaps.com",
      "accounts.spotify.com",
      "accounts.google.com",
      "*.google.com",
      "*.youtube.com",
      "www.youtube.com",
      "youtube.com",
    ],
  },
  ios: {
    contentInset: "never",
    backgroundColor: "#1e1f22",
    allowsLinkPreview: false,
    scrollEnabled: true,
    limitsNavigationsToAppBoundDomains: false,
  },
  android: {
    backgroundColor: "#1e1f22",
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    ...(bgRunner
      ? {
          // Reports battery every ~15 min while Nexus is closed (www/runners/battery.js)
          BackgroundRunner: {
            label: "hu.qyopy.nexus.battery",
            src: "runners/battery.js",
            event: "battery",
            repeat: true,
            interval: 15,
            autoStart: true,
          },
        }
      : {}),
    Haptics: {},
    Geolocation: {},
    PushNotifications: { presentationOptions: ["badge", "sound", "alert"] },
    LocalNotifications: { iconColor: "#5865F2", sound: "default" },
    Badge: {
      // Keep the home-screen unread count across launches
      persist: true,
      autoClear: false,
    },
    // Capgo cloud OTA for the offline shell (live UI still comes from server.url / Vercel)
    CapacitorUpdater: {
      autoUpdate: true,
      keepUrlPathAfterReload: true,
      statsUrl: "https://stats.capgo.app/stats",
      updateUrl: "https://plugin.capgo.app/updates",
      appReadyTimeout: 20000,
    },
  },
};

export default config;
