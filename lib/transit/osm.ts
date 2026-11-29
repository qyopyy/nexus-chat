// What an OpenStreetMap stop is, in our modes. Pure, so it is tested without the network.
import type { Mode } from "./types";

export type StopDTO = { id: string; name: string; mode: Mode; lat: number; lng: number; refs: string[]; operator: string | null };
export type TrainDTO = {
  id: string;
  ref: string;
  kind: string;
  mode: Mode;
  headsign: string | null;
  lat: number;
  lng: number;
  heading: number;
  phase: "moving" | "stopped" | "before";
  /** delay in minutes (live feeds only) */
  delay: number | null;
  live: boolean;
  from: string | null;
  to: string | null;
  next: { name: string; at: string } | null;
  color: string;
};

export function stopMode(t: Record<string, string>): Mode | null {
  const net = `${t.network ?? ""} ${t.operator ?? ""}`;
  if (t.amenity === "ferry_terminal") return "ferry";
  if (t.amenity === "bus_station" || t.highway === "bus_stop") return t.trolleybus === "yes" ? "trolley" : "bus";
  if (t.railway === "tram_stop") return "tram";
  if (t.railway === "station" || t.railway === "halt") {
    if (t.station === "subway" || t.subway === "yes") return "metro";
    if (t.station === "light_rail" || t.light_rail === "yes" || /H[ÉE]V/i.test(net)) return "hev";
    if (t.station === "tram") return "tram";
    return "train";
  }
  return null;
}
