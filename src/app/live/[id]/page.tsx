import type { Metadata } from "next";
import LiveViewerRoot from "@/components/live/LiveViewerRoot";

export const metadata: Metadata = { title: "Nexus Live", robots: { index: false, follow: false } };

export default async function LivePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LiveViewerRoot id={id} />;
}
