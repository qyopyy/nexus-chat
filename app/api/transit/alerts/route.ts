import { NextRequest } from "next/server";
import { rateLimit } from "@/lib/apiGuard";
import { wumpJson } from "@/lib/wumpApi";
import { cleanFavs, upcomingAlerts } from "@/lib/transit/favs";
import { getTimetable } from "@/lib/transit/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST { favs } → the alerts for the next 12 hours, each with the time to show it. Favourites are public line numbers, nothing personal. */
export async function POST(req: NextRequest) {
  const limited = rateLimit(req, "transit-alerts", 20, 60_000);
  if (limited) return limited;
  let body: { favs?: unknown };
  try {
    body = await req.json();
  } catch {
    return wumpJson({ error: "Invalid request" }, 400);
  }
  const favs = cleanFavs(body.favs);
  const { tt, error } = await getTimetable();
  if (!tt) return wumpJson({ alerts: [], timetable: false, error: error ?? "No timetable yet" }, 200, 5);
  const alerts = upcomingAlerts(favs, tt, Date.now(), 12).slice(0, 40);
  return wumpJson({ alerts, timetable: true }, 200, 5);
}
