import type { Metadata } from "next";
import DawAppRoot from "@/components/daw/DawAppRoot";

// /daw/app — 999 Studio (1.97.0), the standalone DAW. The start URL of the
// mobile-daw native shell; Root.tsx keeps the NexusDaw user agent here.
export const metadata: Metadata = {
  title: "999 Studio",
  description: "999 Studio — the Nexus Project Team's dark-red pocket DAW. Drums, keys, piano roll, mixer, effects and vocal takes, signed in with your Nexus account.",
};

export default function DawAppPage() {
  return <DawAppRoot />;
}
