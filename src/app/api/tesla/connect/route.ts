import { NextResponse } from "next/server";
import { authorizeUrl } from "@/lib/teslaFleet";
import { TESLA_COOKIE, bearerJwt, newOauthState, sealPending, teslaConfigured, teslaCookieOptions, teslaRedirectUri, teslaUserId } from "@/lib/teslaServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!teslaConfigured()) return NextResponse.json({ error: "Tesla isn't configured on this server." }, { status: 503 });
  const jwt = bearerJwt(req);
  const userId = jwt ? await teslaUserId(jwt) : null;
  if (!userId) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const state = newOauthState();
  const origin = new URL(req.url).origin;
  const url = authorizeUrl(teslaRedirectUri(origin), state);
  const res = NextResponse.json({ url });
  res.cookies.set(TESLA_COOKIE, sealPending({ state, jwt, exp: Date.now() + 10 * 60 * 1000 }), teslaCookieOptions(600));
  return res;
}
