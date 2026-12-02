import { NextResponse } from "next/server";
import { PROJECT_NOTES } from "@/lib/projectNotes";
import { PROJECT_VERSION } from "@/lib/projectCatalog";

export function GET() {
  return NextResponse.json({ version: PROJECT_VERSION, notes: PROJECT_NOTES });
}
