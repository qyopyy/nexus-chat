import type { Metadata } from "next";
import TeslaDash from "@/components/tesla/TeslaDash";

export const metadata: Metadata = {
  title: "Tesla",
  description: "Battery, range, and climate for a linked Tesla. For passengers, or while parked.",
  robots: { index: false, follow: false },
};

export default function TeslaPage() {
  return (
    <div className="min-h-dvh bg-[#07090c]">
      <TeslaDash />
    </div>
  );
}
