import type { Metadata } from "next";
import OriginalsStudio from "@/components/originals/OriginalsStudio";

export const metadata: Metadata = {
  title: "Originals",
  description: "Upload audio and cover art to YouTube or SoundCloud, and listen with Spotify Premium.",
  robots: { index: false, follow: false },
};

export default function OriginalsPage() {
  return <OriginalsStudio />;
}
