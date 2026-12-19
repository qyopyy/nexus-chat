import { NextResponse } from "next/server";
import { legacyWumpHtml } from "@/lib/legacyPages";

export const dynamic = "force-dynamic";

/** iOS 12 WKWebView entry. A route handler skips the modern app shell. */
export function GET() {
  return new NextResponse(legacyWumpHtml(), {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
