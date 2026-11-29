import type { Metadata } from "next";
import NexusMap from "@/components/nexusmap/NexusMap";

export const metadata: Metadata = { title: "Nexus Map", description: "Search places, find the way on foot, by bike or by car, and share a pin. Built on OpenStreetMap." };

/** Nexus Map — full-screen OpenStreetMap map (search, nearby, directions, saved places, share links). */
export default function MapPage() {
  return (
    <div className="fixed inset-0">
      <NexusMap />
    </div>
  );
}
