import { NextRequest, NextResponse } from "next/server";
import { authorizeCron } from "@/lib/apiGuard";
import { DIGEST_LINES, nextDigest } from "@/lib/projectDigest";

export const dynamic = "force-dynamic";

export function GET(req: NextRequest) {
  if (!authorizeCron(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ ok: true, next: nextDigest(), lines: DIGEST_LINES });
}
