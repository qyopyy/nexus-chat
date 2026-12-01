import type { Metadata } from "next";
import MuseBooth from "@/components/muse/MuseBooth";

export const metadata: Metadata = {
  title: "Nexus Booth",
  description: "Record a 15-second vertical clip with a sound you already own, an effect, a caption, and a side-by-side duet.",
};

export default function MusePage() {
  return (
    <div className="h-dvh bg-black">
      <MuseBooth />
    </div>
  );
}
