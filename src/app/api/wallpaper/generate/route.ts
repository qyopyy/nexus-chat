import { rateLimit } from "@/lib/apiGuard";
import { snapProviderRequest } from "@/lib/snapAiProvider";
import { userFromRequest } from "@/lib/soundcloudServer";
import { buildWallpaperPrompt, validWallpaperRequest } from "@/lib/wallpaperAi";

/**
 * AI chat-background generation. Reuses the Snap AI image model/key already
 * configured on the server (OPENAI_API_KEY) — no new paid service or secret.
 */
export const maxDuration = 180;
const fail = (error: string, status: number) => Response.json({ error }, { status });

export async function POST(req: Request) {
  const limited = rateLimit(req, "wallpaper-generate", 5, 60000);
  if (limited) return limited;
  if (!await userFromRequest(req)) return fail("Sign in to generate a background.", 401);
  const body = await req.json().catch(() => null) as { prompt?: unknown; style?: unknown } | null;
  if (!body || !validWallpaperRequest(body.prompt, body.style)) {
    return fail("Describe the background or pick a style first.", 400);
  }
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) return fail("AI backgrounds are not configured on this server.", 503);
  const prompt = buildWallpaperPrompt(
    typeof body.prompt === "string" ? body.prompt : "",
    typeof body.style === "string" ? body.style : null,
  );
  try {
    const signal = AbortSignal.any([req.signal, AbortSignal.timeout(160000)]);
    const response = await snapProviderRequest(() => fetch("https://api.openai.com/v1/images/generations", {
      method: "POST",
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.OPENAI_SNAP_IMAGE_MODEL || "gpt-image-1.5",
        prompt,
        size: "1024x1536",
        output_format: "jpeg",
        n: 1,
      }),
      signal,
    }), signal);
    if (!response.ok) return response;
    const output = (await response.json()).data?.[0]?.b64_json;
    if (typeof output !== "string" || !output.startsWith("/9j/")) return fail("No background was returned. Try again.", 502);
    return new Response(Buffer.from(output, "base64"), {
      headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-store" },
    });
  } catch {
    return fail("The background generation was interrupted. Try again.", 503);
  }
}
