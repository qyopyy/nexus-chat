import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./skypost.css";

// Skypost (Nexus 1.107.0) installs as its own home-screen app with its own
// manifest (start_url /skypost/app) and theme colour, the same pattern as
// 999 Studio. Its styles load only on /skypost/*.
export const metadata: Metadata = {
  title: "Skypost",
  description: "Skypost — run the sky boardwalk with Pip the puffin courier: hop the parcels, slide under the beams and collect stars between the islands.",
  manifest: "/skypost.webmanifest",
  appleWebApp: { capable: true, title: "Skypost", statusBarStyle: "black-translucent" },
  icons: { icon: "/skypost-icon-192.png", apple: "/skypost-apple-touch-icon.png" },
};

export const viewport: Viewport = { themeColor: "#3d8fe0" };

export default function SkypostLayout({ children }: { children: ReactNode }) {
  return children;
}
