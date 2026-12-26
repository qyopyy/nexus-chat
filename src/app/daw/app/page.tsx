import DawAppRoot from "@/components/daw/DawAppRoot";

// /daw/app — 999 Studio (Studio 2.0, Nexus 1.99.0), the standalone DAW.
// The start URL of the mobile-daw native shell; Root.tsx keeps the
// NexusDaw user agent here. Metadata and styles live in ../layout.tsx.
export default function DawAppPage() {
  return <DawAppRoot />;
}
