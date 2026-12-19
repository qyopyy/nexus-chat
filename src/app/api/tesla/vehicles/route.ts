import { NextResponse } from "next/server";
import { bearerJwt, listTeslaVehicles } from "@/lib/teslaServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const jwt = bearerJwt(req);
  if (!jwt) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  try {
    const result = await listTeslaVehicles(jwt);
    return NextResponse.json(result);
  } catch (error) {
    const status = (error as { status?: number }).status || 502;
    const code = (error as { code?: string }).code || "tesla";
    const message = error instanceof Error ? error.message : "Tesla couldn't complete that request.";
    return NextResponse.json({ error: message, code }, { status: code === "config" ? 503 : status });
  }
}
