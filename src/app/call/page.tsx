import type { Metadata } from "next";
import CallAppRoot from "@/components/callapp/CallAppRoot";

export const metadata: Metadata = { title: "Nexus Call", description: "Call people on Nexus, with voice or video." };

export default function CallPage() {
  return <CallAppRoot />;
}
