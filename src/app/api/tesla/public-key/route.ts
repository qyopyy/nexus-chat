import { hostedPublicKey } from "@/lib/teslaServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Tesla fetches this at /.well-known/appspecific/com.tesla.3p.public-key.pem */
export async function GET() {
  const key = hostedPublicKey();
  if ("error" in key) {
    const message = key.error === "private" ? "Refusing to publish a private key.\n" : "Tesla public key is not configured.\n";
    return new Response(message, { status: key.error === "private" ? 500 : 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  }
  return new Response(key.pem, {
    headers: {
      "Content-Type": "application/x-pem-file",
      "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
      "CDN-Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
      "Vercel-CDN-Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
