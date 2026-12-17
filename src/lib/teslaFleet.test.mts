import test from "node:test";
import assert from "node:assert/strict";
import {
  explainTesla,
  fallbackRegions,
  fleetBase,
  parseTokenSet,
  parseVehicleData,
  parseVehicleList,
  publicKeyPem,
  regionFromAccessToken,
  regionFromAuthCode,
  scopeAllowsLocation,
} from "./teslaFleet.ts";

test("authorization code prefix picks the fleet region", () => {
  assert.equal(regionFromAuthCode("EU_abc"), "eu");
  assert.equal(regionFromAuthCode("NA123"), "na");
  assert.equal(regionFromAuthCode("CN-1"), "cn");
  assert.equal(regionFromAuthCode("mystery"), "eu");
  assert.equal(fleetBase("eu"), "https://fleet-api.prd.eu.vn.cloud.tesla.com");
  assert.deepEqual(fallbackRegions("eu").slice(0, 2), ["eu", "na"]);
});

test("access token ou_code overrides a guessed region", () => {
  const payload = Buffer.from(JSON.stringify({ ou_code: "NA" })).toString("base64url");
  assert.equal(regionFromAccessToken(`h.${payload}.s`), "na");
  assert.equal(regionFromAccessToken("not-a-jwt"), null);
});

test("public key pem is normalized and a private key is refused", () => {
  const pem = "-----BEGIN PUBLIC KEY-----\\nABC\\n-----END PUBLIC KEY-----";
  const parsed = publicKeyPem(pem);
  assert.equal("pem" in parsed, true);
  if ("pem" in parsed) assert.match(parsed.pem, /BEGIN PUBLIC KEY/);
  assert.deepEqual(publicKeyPem("-----BEGIN PRIVATE KEY-----\nabc"), { error: "private" });
  assert.deepEqual(publicKeyPem(""), { error: "missing" });
  assert.deepEqual(publicKeyPem("hello"), { error: "format" });
});

test("token set and vehicle payloads", () => {
  assert.equal(parseTokenSet({ access_token: "a" }), null);
  const tokens = parseTokenSet({ access_token: "a", refresh_token: "r", expires_in: 10, scope: "openid vehicle_location" });
  assert.equal(tokens?.refresh_token, "r");
  assert.equal(scopeAllowsLocation("openid vehicle_location"), true);
  assert.equal(scopeAllowsLocation("openid vehicle_device_data"), false);
  const list = parseVehicleList({
    response: [
      { id_s: "99", display_name: "Martin", state: "asleep" },
      { id: 5, display_name: "", state: "online" },
    ],
  });
  assert.deepEqual(list[0], { id: "99", name: "Martin", state: "asleep" });
  assert.equal(list[1]?.name, "Tesla");
  const awake = parseVehicleData({
    response: {
      charge_state: { battery_level: 72.2, charging_state: "Charging" },
      drive_state: { latitude: 47.5, longitude: 19.04, heading: 90 },
    },
  }, true);
  assert.equal(awake.battery, 72);
  assert.equal(awake.charging, "Charging");
  assert.equal(awake.lat, 47.5);
  const hidden = parseVehicleData({ response: { drive_state: { latitude: 1, longitude: 2 } } }, false);
  assert.equal(hidden.lat, null);
  assert.equal(hidden.lng, null);
});

test("tesla errors stay free of the raw body", () => {
  assert.equal(explainTesla(408, "{\"access_token\":\"secret\"}").code, "asleep");
  assert.equal(explainTesla(401, "{\"error\":\"invalid_grant\",\"error_description\":\"secret\"}").message.includes("secret"), false);
  assert.equal(explainTesla(401, "nope").code, "revoked");
  assert.equal(explainTesla(500, "boom").code, "upstream");
});
