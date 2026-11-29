import { NextResponse } from "next/server";
import { kretaConfig } from "@/lib/kreta/server";

export const runtime = "nodejs";

/** The public sign-in settings the KRÉTA student app uses. No secrets. */
export async function GET() {
  return NextResponse.json({ config: kretaConfig() }, { headers: { "Cache-Control": "public, max-age=3600" } });
}
