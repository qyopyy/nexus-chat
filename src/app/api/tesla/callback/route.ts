import { NextResponse } from "next/server";
import { teslaReturnPath } from "@/lib/teslaFleet";
import { exchangeAuthCode, openPending, readCookie, storeTeslaAccount, TESLA_COOKIE, teslaConfigured, teslaCookieOptions, teslaRedirectUri } from "@/lib/teslaServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function back(req: Request, tesla: string, reason?: string, next?: string) {
  const url = new URL(teslaReturnPath(next), new URL(req.url).origin);
  url.searchParams.set("tesla", tesla);
  if (reason) url.searchParams.set("reason", reason);
  const res = NextResponse.redirect(url);
  res.cookies.set(TESLA_COOKIE, "", teslaCookieOptions(0));
  return res;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const pending = openPending(readCookie(req, TESLA_COOKIE));
  if (!teslaConfigured()) return back(req, "error", "config", pending?.next);
  if (url.searchParams.get("error")) return back(req, "error", "denied", pending?.next);
  const code = url.searchParams.get("code") || "";
  const state = url.searchParams.get("state") || "";
  if (!pending || pending.state !== state || !code) return back(req, "error", "state", pending?.next);
  try {
    const { tokens, region } = await exchangeAuthCode(code, teslaRedirectUri(url.origin));
    await storeTeslaAccount(pending.jwt, tokens, region);
    return back(req, "connected", undefined, pending.next);
  } catch (error) {
    const codeName = (error as { code?: string }).code;
    const reason = codeName === "revoked" || codeName === "token" || codeName === "upstream" ? codeName : "token";
    return back(req, "error", reason, pending.next);
  }
}
