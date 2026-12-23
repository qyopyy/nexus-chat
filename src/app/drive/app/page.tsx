import DriveAppRoot from "@/components/drive/DriveAppRoot";

// /drive/app — the standalone Nexus Drive app (1.58.0). Installable on its
// own (see public/drive.webmanifest) and the start URL of the mobile-drive
// native shell.
export default function DriveAppPage() {
  return <DriveAppRoot />;
}
