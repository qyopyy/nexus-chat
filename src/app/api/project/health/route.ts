import { NextRequest, NextResponse } from "next/server";
import { authorizeCron } from "@/lib/apiGuard";
import { PROJECT_VERSION } from "@/lib/projectCatalog";

export const dynamic = "force-dynamic";

export function GET(req: NextRequest) {
  if (!authorizeCron(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ ok: true, service: "nexus-project", version: PROJECT_VERSION, at: new Date().toISOString() });
}
