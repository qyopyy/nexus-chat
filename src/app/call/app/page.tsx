import type { Metadata } from "next";
import CallAppRoot from "@/components/callapp/CallAppRoot";

export const metadata: Metadata = { title: "Nexus Call", description: "Call people on Nexus, with voice or video. The owner can also dial real phone numbers." };

/** Standalone Nexus Call IPA entry. */
export default function CallAppPage() {
  return <CallAppRoot />;
}
