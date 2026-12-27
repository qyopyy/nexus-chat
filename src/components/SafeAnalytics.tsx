"use client";

// The page counter (Vercel Web Analytics), told where someone is but never the secret in the address (1.110.0).

import { Analytics } from "@vercel/analytics/next";
import { analyticsUrl } from "@/lib/analyticsUrl";

export default function SafeAnalytics() {
  return <Analytics beforeSend={(event) => ({ ...event, url: analyticsUrl(event.url) })} />;
}
