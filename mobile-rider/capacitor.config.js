const serverUrl = process.env.RIDER_URL || process.env.NEXUS_URL || "https://nexusproject.cc/rider/app";

/** Plain JS so the iOS build does not need a TypeScript install. */
module.exports = {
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
