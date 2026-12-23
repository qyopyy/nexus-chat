import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

// The standalone Nexus Drive app (1.58.0) installs as its own home-screen
// app — "Nexus Drive" — with its own manifest (start_url /drive/app) and
// theme colour, separate from the main Nexus install.
export const metadata: Metadata = {
  title: "Nexus Drive",
  description: "Your private Nexus Drive — files, music, stems and share links.",
  manifest: "/drive.webmanifest",
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: { capable: true, title: "Nexus Drive", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = { themeColor: "#2b2d31" };

export default function DriveLayout({ children }: { children: ReactNode }) {
  return children;
}
