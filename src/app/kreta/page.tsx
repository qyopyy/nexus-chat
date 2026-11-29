import type { Metadata } from "next";
import KretaClient from "./KretaClient";

export const metadata: Metadata = {
  title: "Nexus KRÉTA",
  description: "Your e-KRÉTA marks, timetable, homework and absences in a new look, with custom themes.",
};

export default function Page() {
  return <KretaClient />;
}
