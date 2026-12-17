import test from "node:test";
import assert from "node:assert/strict";
import {
  explainTesla,
  fallbackRegions,
  fleetBase,
  formatChargeMinutes,
  parseTokenSet,
  parseVehicleData,
  parseVehicleList,
  percentUntilLimit,
  performanceLabel,
  publicKeyPem,
  regionFromAccessToken,
  regionFromAuthCode,
  scopeAllowsLocation,
  teslaReturnPath,
  vehicleDataPath,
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
  assert.deepEqual(list[0], { id: "99", name: "Martin", state: "asleep", performance: null });
  assert.equal(list[1]?.name, "Tesla");
  const boosted = parseVehicleList({ response: [{ id_s: "7", display_name: "Long Range", state: "online", option_codes: "MDL3,FM3U" }] });
  assert.equal(boosted[0]?.performance, "Acceleration Boost");
  const awake = parseVehicleData({
    response: {
      charge_state: {
        battery_level: 72.2,
        charging_state: "Charging",
        battery_range: 200,
        charge_limit_soc: 80,
        time_to_full_charge: 0.5,
        charger_power: 11.2,
        usable_battery_level: 70.4,
        est_battery_range: 180,
        ideal_battery_range: 210,
        charge_energy_added: 4.24,
        charge_miles_added_rated: 12,
        charge_rate: 20,
        battery_heater_on: true,
        charger_voltage: 230.2,
        charger_actual_current: 16,
      },
      climate_state: { inside_temp: 21.24, outside_temp: -3, is_climate_on: true },
      vehicle_state: { locked: true, odometer: 10000, sentry_mode: false },
      vehicle_config: { has_ludicrous_mode: false, performance_package: "Base" },
      drive_state: { latitude: 47.5, longitude: 19.04, heading: 90, speed: 10, shift_state: "D", power: 42 },
      option_codes: "FM3U",
    },
  }, true);
  assert.equal(awake.battery, 72);
  assert.equal(awake.charging, "Charging");
  assert.equal(awake.rangeKm, 322);
  assert.equal(awake.chargeLimit, 80);
  assert.equal(awake.minutesToFull, 30);
  assert.equal(awake.chargerKw, 11);
  assert.equal(awake.insideC, 21.2);
  assert.equal(awake.outsideC, -3);
  assert.equal(awake.climateOn, true);
  assert.equal(awake.locked, true);
  assert.equal(awake.odometerKm, 16093);
  assert.equal(awake.sentry, false);
  assert.equal(awake.gear, "Driving");
  assert.equal(awake.speedKmh, 16);
  assert.equal(awake.powerKw, 42);
  assert.equal(awake.usableBattery, 70);
  assert.equal(percentUntilLimit(awake.battery, awake.chargeLimit), 8);
  assert.equal(awake.estimatedKm, 290);
  assert.equal(awake.idealKm, 338);
  assert.equal(awake.energyAddedKwh, 4.2);
  assert.equal(awake.addedKm, 19);
  assert.equal(awake.chargeRateKmh, 32);
  assert.equal(awake.batteryHeater, true);
  assert.equal(awake.chargerVolts, 230);
  assert.equal(awake.chargerAmps, 16);
  assert.equal(awake.performance, "Acceleration Boost");
  assert.equal(awake.lat, 47.5);
  const hidden = parseVehicleData({
    response: {
      drive_state: { latitude: 1, longitude: 2, speed: 30, shift_state: "P" },
      location_data: { latitude: 3, longitude: 4 },
    },
  }, false);
  assert.equal(hidden.lat, null);
  assert.equal(hidden.lng, null);
  assert.equal(hidden.speedKmh, null);
  assert.equal(hidden.gear, "Parked");
  assert.equal(parseVehicleData({ response: { drive_state: { power: -18 }, vehicle_config: { has_ludicrous_mode: true } } }, false).powerKw, -18);
  assert.equal(parseVehicleData({ response: { vehicle_config: { has_ludicrous_mode: true } } }, true).performance, "Ludicrous");
  assert.equal(performanceLabel({ performancePackage: "Plaid" }), "Plaid");
  const fromLocation = parseVehicleData({
    response: { location_data: { latitude: 47.1, longitude: 19.1, heading: 12 } },
  }, true);
  assert.equal(fromLocation.lat, 47.1);
  assert.equal(fromLocation.heading, 12);
  const origin = parseVehicleData({ response: { drive_state: { latitude: 0, longitude: 0 } } }, true);
  assert.equal(origin.lat, null);
  assert.equal(formatChargeMinutes(30), "30 min");
  assert.equal(formatChargeMinutes(90), "1 h 30 min");
  assert.equal(formatChargeMinutes(120), "2 h");
  assert.equal(formatChargeMinutes(0), null);
  assert.equal(teslaReturnPath("/tesla"), "/tesla");
  assert.equal(teslaReturnPath("https://evil.example"), "/");
  assert.match(vehicleDataPath("car/1"), /vehicle_config/);
  assert.match(vehicleDataPath("car/1"), /car%2F1/);
});

test("tesla errors stay free of the raw body", () => {
  assert.equal(explainTesla(408, "{\"access_token\":\"secret\"}").code, "asleep");
  assert.equal(explainTesla(401, "{\"error\":\"invalid_grant\",\"error_description\":\"secret\"}").message.includes("secret"), false);
  assert.equal(explainTesla(401, "nope").code, "revoked");
  assert.equal(explainTesla(500, "boom").code, "upstream");
});
