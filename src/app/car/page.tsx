import type { Metadata } from "next";
import Root from "@/components/Root";

export const metadata: Metadata = {
  title: "Nexus in the car",
  description: "Landscape chat and Wump for the Tesla browser. For passengers, or while parked.",
  robots: { index: false, follow: false },
};

/** Bookmark in the Tesla browser. Car layout stays on for this path even if the user agent changes. */
export default function CarPage() {
  return <Root />;
}
