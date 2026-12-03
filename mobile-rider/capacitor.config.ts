import type { CapacitorConfig } from "@capacitor/cli";

const serverUrl = process.env.RIDER_URL || process.env.NEXUS_URL || "https://nexusproject.cc/rider/app";

const config: CapacitorConfig = {
  appId: "hu.qyopy.rider",
  appName: "Synth Rider",
  webDir: "www",
  server: {
    url: serverUrl,
    cleartext: serverUrl.startsWith("http://"),
    androidScheme: "https",
    allowNavigation: ["nexusproject.cc", "*.nexusproject.cc", "*.vercel.app"],
  },
  ios: {
    contentInset: "never",
  },
};

export default config;
