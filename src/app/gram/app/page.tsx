import Root from "@/components/Root";

// /gram/app — the standalone NexusGram app entry (the mobile-gram shell's start
// URL). initialGram "" opens the Gram home feed inside Nexus, not a profile.
export default function GramAppPage() {
  return <Root initialGram="" />;
}
