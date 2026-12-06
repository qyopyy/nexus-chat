import { setTimeout as sleep } from "node:timers/promises";

const quotaCodes = new Set(["insufficient_quota", "billing_hard_limit_reached", "credit_balance_exhausted", "api_key_spend_limit_exceeded", "usage_limit_reached"]);
const temporaryCodes = new Set(["rate_limit_exceeded", "rate_limit_error", "slow_down", "server_is_overloaded"]);

function retryDelay(headers: Headers): number | undefined {
  const ms = headers.get("retry-after-ms");
  if (ms && /^\d+(\.\d+)?$/.test(ms)) return Math.ceil(Number(ms));
  const value = headers.get("retry-after");
  if (!value) return undefined;
  if (/^\d+(\.\d+)?$/.test(value)) return Math.ceil(Number(value) * 1000);
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : undefined;
}

/** Pass successes through. Translate provider errors without exposing prompts or credentials. */
export async function snapProviderRequest(send: () => Promise<Response>, signal: AbortSignal): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted();
    const response = await send();
    if (response.ok) return response;
    const body = await response.json().catch(() => null);
    const codes = [body?.error?.code, body?.error?.type].filter((c): c is string => typeof c === "string");
    const quota = codes.some(c => quotaCodes.has(c));
    const delay = retryDelay(response.headers);
    const transient = !quota && [429,503].includes(response.status) &&
      (codes.some(c => temporaryCodes.has(c)) || delay !== undefined);
    const wait = delay ?? 1000;
    if (transient && attempt === 0 && wait <= 3000) {
      await sleep(Math.max(100, wait), undefined, { signal });
      continue;
    }

    console.warn("Snap AI provider error", { status: response.status, codes: codes.filter(c => /^[a-z0-9_]{1,64}$/.test(c)), requestId: response.headers.get("x-request-id") });
    if (quota) return Response.json({ error: "Snap AI has reached its OpenAI API quota. The Nexus administrator needs to check API billing and spending limits." }, { status: 503 });
    if (transient) {
      const seconds = Math.max(1, Math.ceil(wait / 1000));
      return Response.json({ error: delay === undefined ? "OpenAI is temporarily rate-limiting Snap AI. Try again shortly." : `OpenAI asked Snap AI to wait. Try again in ${seconds} seconds.` }, { status: response.status, headers: delay === undefined ? {} : { "Retry-After": String(seconds) } });
    }
    const error = response.status === 429
      ? "OpenAI limited this request. The Nexus administrator can check the provider error in the server logs."
      : "OpenAI could not answer this request. The Nexus administrator can check the server logs.";
    return Response.json({ error }, { status: response.status === 429 ? 429 : 502 });
  }
}
