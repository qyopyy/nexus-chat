import { NextResponse } from "next/server";
import { bearerJwt, disconnectTesla } from "@/lib/teslaServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const jwt = bearerJwt(req);
  if (!jwt) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const ok = await disconnectTesla(jwt);
  if (!ok) return NextResponse.json({ error: "Couldn't disconnect Tesla." }, { status: 500 });
  return NextResponse.json({ ok: true });
}
