import type { CapacitorConfig } from "@capacitor/cli";

const url = process.env.WEATHER_URL || process.env.NEXUS_URL || "https://nexusproject.cc/weather/app";

const config: CapacitorConfig = {
  appId: "hu.qyopy.weather",
  appName: "Nexus Weather",
  webDir: "www",
  backgroundColor: "#07111f",
  appendUserAgent: "NexusWeather NexusApp",
  server: {
    url,
    cleartext: false,
    allowNavigation: ["nexusproject.cc", "*.nexusproject.cc", "*.vercel.app"],
  },
  ios: {
    contentInset: "never",
    backgroundColor: "#07111f",
    allowsLinkPreview: false,
    scrollEnabled: true,
    limitsNavigationsToAppBoundDomains: false,
  },
};

export default config;
