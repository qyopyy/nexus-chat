/**
 * Register nexusproject.cc with Tesla Fleet API (EU and North America).
 * Run after the public key is live at
 * https://nexusproject.cc/.well-known/appspecific/com.tesla.3p.public-key.pem
 *
 *   TESLA_CLIENT_ID=... TESLA_CLIENT_SECRET=... node scripts/tesla-partner.mts
 *
 * Prints status only. Never prints the client secret or the partner token.
 */
import { fleetBase, publicKeyPem, TESLA_TOKEN, type TeslaRegion } from "../src/lib/teslaFleet.ts";

const domain = (process.env.TESLA_DOMAIN || "nexusproject.cc").replace(/^https?:\/\//, "").replace(/\/.*$/, "");
const id = process.env.TESLA_CLIENT_ID?.trim() || "";
const secret = process.env.TESLA_CLIENT_SECRET?.trim() || "";
const regions: TeslaRegion[] = process.argv.includes("--na-only") ? ["na"] : process.argv.includes("--eu-only") ? ["eu"] : ["eu", "na"];

if (!id || !secret) {
  console.error("Set TESLA_CLIENT_ID and TESLA_CLIENT_SECRET in the environment. Do not pass them as arguments.");
  process.exit(1);
}

const keyUrl = `https://${domain}/.well-known/appspecific/com.tesla.3p.public-key.pem`;
const keyRes = await fetch(keyUrl);
const keyText = await keyRes.text();
const key = publicKeyPem(keyText);
if (!keyRes.ok || "error" in key) {
  console.error(`Public key is not ready at ${keyUrl} (${keyRes.status}). Deploy TESLA_PUBLIC_KEY first.`);
  process.exit(1);
}
console.log(`Public key is live at ${keyUrl}`);

for (const region of regions) {
  const audience = fleetBase(region);
  const tokenRes = await fetch(TESLA_TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: id,
      client_secret: secret,
      audience,
      scope: "openid vehicle_device_data vehicle_cmds vehicle_charging_cmds",
    }),
  });
  const tokenBody = (await tokenRes.json().catch(() => ({}))) as { access_token?: string; error?: string };
  if (!tokenRes.ok || !tokenBody.access_token) {
    console.error(`${region}: partner token failed (${tokenRes.status}${tokenBody.error ? ` ${tokenBody.error}` : ""})`);
    continue;
  }
  const reg = await fetch(`${audience}/api/1/partner_accounts`, {
    method: "POST",
    headers: { Authorization: `Bearer ${tokenBody.access_token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ domain }),
  });
  const regText = await reg.text();
  let regError = "";
  try {
    regError = String((JSON.parse(regText) as { error?: string }).error || "");
  } catch {
    regError = "";
  }
  if (!reg.ok) {
    console.error(`${region}: register failed (${reg.status}${regError ? ` ${regError}` : ""})`);
    continue;
  }
  const check = await fetch(`${audience}/api/1/partner_accounts/public_key?domain=${encodeURIComponent(domain)}`, {
    headers: { Authorization: `Bearer ${tokenBody.access_token}` },
  });
  console.log(`${region}: registered ${domain} (public key check ${check.status})`);
}
