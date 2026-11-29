import { NextResponse } from "next/server";
import { kretaConfig } from "@/lib/kreta/server";

export const runtime = "nodejs";

/** The public sign-in settings (the same ones the official student app uses). No secrets. */
export async function GET() {
  return NextResponse.json({ config: kretaConfig() }, { headers: { "Cache-Control": "public, max-age=3600" } });
}
