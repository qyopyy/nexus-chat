import { NextResponse } from "next/server";
import { linkSecurityHeaders } from "@/lib/linkProtect";
import { BIO_HTML } from "./html";

/** nexusproject.cc/bio/2txiggerrxvo — static artist bio (wins over the /bio/[username] lookup). */
export const dynamic = "force-static";

export function GET() {
  return new NextResponse(BIO_HTML, {
    headers: linkSecurityHeaders({ "Content-Type": "text/html; charset=utf-8" }),
  });
}
