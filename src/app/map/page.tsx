import type { Metadata, Viewport } from "next";
import MapAppRoot from "@/components/nexusmap/MapAppRoot";

export const metadata: Metadata = { title: "Nexus Map", description: "Search places, drive with live turn-by-turn, see friends on the map, play Spotify and find your way home. Built on OpenStreetMap." };

export const viewport: Viewport = { themeColor: "#0a1530" };

/** Nexus Map — full-screen OpenStreetMap map (search, nearby, directions, saved places, share links). */
export default function MapPage() {
  return (
    <div className="fixed inset-0">
      <MapAppRoot />
    </div>
  );
}
