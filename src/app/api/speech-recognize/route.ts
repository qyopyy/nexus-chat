import { NextRequest } from "next/server";
import { rateLimit } from "@/lib/apiGuard";
import { authenticatedRequest } from "@/lib/soundcloudServer";
import { looksLikeWav } from "@/lib/speechCapture";
import { SERVER_AUDIO_MAX_BYTES, SERVER_AUDIO_MIN_BYTES, SERVER_SPEECH_MODEL, cleanTranscript, languageOptions, serverLanguageCode } from "@/lib/speechServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * The server recognizer for voice typing (1.102.0).
 *
 * GET  /api/speech-recognize            → { ready }
 * POST /api/speech-recognize?lang=hu-HU → { text }     body: one phrase, 16-bit mono 16 kHz WAV
 *
 * Used for the dictation languages a device's own recognizer does not have
 * (see lib/speechServer.ts). A phrase goes to a speech-to-text model through
 * Vercel AI Gateway and its words come back; nothing is translated.
 *
 * Off by default. It is on when SPEECH_SERVER is "gateway" (or "on") and a
 * Gateway credential exists: AI_GATEWAY_API_KEY, or else the project's own
 * OIDC token, which Vercel hands to every function call in the
 * x-vercel-oidc-token header, so no key has to be stored. SPEECH_MODEL
 * names another model than the default. The Gateway bills the Vercel team
 * for every second of audio, so the route only takes signed-in people, is
 * rate limited, and refuses anything that is not one short phrase.
 * Nothing is stored or logged here apart from a failed call's status.
 */

const GATEWAY_URL = "https://ai-gateway.vercel.sh/v4/ai/transcription-model";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

function gatewayToken(req: Request): string | null {
  if (!/^(gateway|on|1|true)$/i.test((process.env.SPEECH_SERVER ?? "").trim())) return null;
  const key = process.env.AI_GATEWAY_API_KEY?.trim();
  if (key) return key;
  return req.headers.get("x-vercel-oidc-token")?.trim() || process.env.VERCEL_OIDC_TOKEN?.trim() || null;
}

export async function GET(req: NextRequest) {
  return json({ ready: gatewayToken(req) !== null });
}

async function transcribe(token: string, model: string, audio: string, options: Record<string, unknown> | undefined) {
  return fetch(GATEWAY_URL, {
    method: "POST",
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${token}`,
      "ai-gateway-protocol-version": "0.0.1",
      "ai-transcription-model-specification-version": "4",
      "ai-model-id": model,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(options ? { audio, mediaType: "audio/wav", providerOptions: options } : { audio, mediaType: "audio/wav" }),
    signal: AbortSignal.timeout(22_000),
  });
}

export async function POST(req: NextRequest) {
  // Someone talking sends a phrase every few seconds; this leaves room for that and little else.
  const limited = rateLimit(req, "speech-recognize", 60, 60_000) ?? rateLimit(req, "speech-recognize-hour", 1500, 3_600_000);
  if (limited) return limited;
  const token = gatewayToken(req);
  if (!token) return json({ error: "Speech recognition isn't set up on this Nexus server." }, 503);
  const session = await authenticatedRequest(req);
  if (!session) return json({ error: "Sign in to Nexus to dictate." }, 401);

  const lang = req.nextUrl.searchParams.get("lang");
  const code = serverLanguageCode(lang);
  if (!code) return json({ error: "Unknown dictation language." }, 400);

  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > SERVER_AUDIO_MAX_BYTES) return json({ error: "That phrase is too long." }, 413);
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await req.arrayBuffer());
  } catch {
    return json({ error: "The audio didn't arrive." }, 400);
  }
  if (bytes.length > SERVER_AUDIO_MAX_BYTES) return json({ error: "That phrase is too long." }, 413);
  if (bytes.length < SERVER_AUDIO_MIN_BYTES || !looksLikeWav(bytes)) return json({ error: "That isn't a phrase of audio." }, 400);

  const model = process.env.SPEECH_MODEL?.trim() || SERVER_SPEECH_MODEL;
  const audio = Buffer.from(bytes).toString("base64");
  const options = languageOptions(model, code);
  try {
    let res = await transcribe(token, model, audio, options);
    // A model that will not take the language hint still gets the phrase: it works the language out itself.
    if (res.status === 400 && options) res = await transcribe(token, model, audio, undefined);
    if (!res.ok) {
      console.warn(`speech-recognize: gateway answered ${res.status} for ${model}`);
      if (res.status === 401 || res.status === 402 || res.status === 403) return json({ error: "Speech recognition isn't set up on this Nexus server." }, 503);
      if (res.status === 429) return json({ error: "Too much dictation at once." }, 429);
      return json({ error: "The speech service couldn't take that." }, 502);
    }
    const result = (await res.json().catch(() => null)) as { text?: unknown } | null;
    return json({ text: cleanTranscript(result?.text) });
  } catch {
    return json({ error: "The speech service didn't answer." }, 502);
  }
}
