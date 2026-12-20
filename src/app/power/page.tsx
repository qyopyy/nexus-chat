import type { Metadata } from "next";
import PowerDesk from "@/components/power/PowerDesk";

export const metadata: Metadata = {
  title: "Power Desk",
  description: "Kanban, meetings, events, packing and flashcards — major Nexus tools that stay on your device.",
  alternates: { canonical: "/power" },
};

export default function Page() {
  return <PowerDesk />;
}
