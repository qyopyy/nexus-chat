import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./daw.css";

// 999 Studio (2.0) installs as its own home-screen app with its own
// manifest (start_url /daw/app) and theme colour, separate from the main
// Nexus install — the same pattern as Nexus Drive. The studio's styles
// load only on /daw/* so the Nexus Chat look is untouched.
export const metadata: Metadata = {
  title: "999 Studio",
  description: "999 Studio — record, make beats and mix in the browser or on your iPhone, signed in with your Nexus account.",
  manifest: "/daw.webmanifest",
  appleWebApp: { capable: true, title: "999 Studio", statusBarStyle: "black-translucent" },
  // The studio's own icon (1.109.0): the tab, and the Home Screen when it is added from Safari.
  icons: { icon: "/daw-icon-192.png", apple: "/daw-apple-touch-icon.png" },
};

export const viewport: Viewport = { themeColor: "#07040f" };

export default function DawLayout({ children }: { children: ReactNode }) {
  return children;
}
