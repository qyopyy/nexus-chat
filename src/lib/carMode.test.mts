import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {
  CAR_BOOT_SOURCE,
  CAR_SAFETY_NOTICE,
  carLocationKindFromMessage,
  carLocationNotice,
  carQueryOverride,
  isCarPath,
  isTeslaUserAgent,
  readCarPreference,
  resolveCarMode,
  teslaTheaterUrl,
} from "./carMode.ts";

const TESLA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) QtCarBrowser Tesla/2024.44.3 Safari/537.36";
const DESKTOP = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

test("tesla user agent", () => {
  assert.equal(isTeslaUserAgent(TESLA), true);
  assert.equal(isTeslaUserAgent("Mozilla/5.0 Tesla/2024.26.3"), true);
  assert.equal(isTeslaUserAgent("QtCarBrowser/1.0"), true);
  assert.equal(isTeslaUserAgent(DESKTOP), false);
  assert.equal(isTeslaUserAgent(""), false);
});

test("query and path", () => {
  assert.equal(carQueryOverride(""), null);
  assert.equal(carQueryOverride("?car=1"), "on");
  assert.equal(carQueryOverride("?car="), "on");
  assert.equal(carQueryOverride("?car=on"), "on");
  assert.equal(carQueryOverride("?car=0"), "off");
  assert.equal(carQueryOverride("?car=off"), "off");
  assert.equal(carQueryOverride("?car=maybe"), null);
  assert.equal(isCarPath("/car"), true);
  assert.equal(isCarPath("/car/"), true);
  assert.equal(isCarPath("/cartoon"), false);
  assert.equal(isCarPath("/"), false);
});

test("resolve: query, bookmark, preference, then user agent", () => {
  const base = { ua: DESKTOP, search: "", pathname: "/", preference: "auto" as const };
  assert.equal(resolveCarMode(base), false);
  assert.equal(resolveCarMode({ ...base, ua: TESLA }), true);
  assert.equal(resolveCarMode({ ...base, search: "?car=1" }), true);
  assert.equal(resolveCarMode({ ...base, pathname: "/car" }), true);
  assert.equal(resolveCarMode({ ...base, preference: "on" }), true);
  assert.equal(resolveCarMode({ ...base, ua: TESLA, preference: "off" }), false);
  assert.equal(resolveCarMode({ ...base, ua: TESLA, preference: "off", pathname: "/car" }), true);
  assert.equal(resolveCarMode({ ...base, ua: TESLA, search: "?car=0" }), false);
  assert.equal(resolveCarMode({ ...base, pathname: "/car", search: "?car=0" }), false);
  assert.equal(resolveCarMode({ ...base, preference: "on", search: "?car=0" }), false);
});

test("preference storage", () => {
  const bag = new Map<string, string>();
  const storage = { getItem: (k: string) => bag.get(k) ?? null };
  assert.equal(readCarPreference(storage), "auto");
  bag.set("nexus.carMode", "on");
  assert.equal(readCarPreference(storage), "on");
  bag.set("nexus.carMode", "nope");
  assert.equal(readCarPreference(storage), "auto");
  assert.equal(readCarPreference(null), "auto");
});

test("location copy stays usable without a pin", () => {
  for (const kind of ["missing", "insecure", "denied", "timeout", "unavailable"] as const) {
    assert.match(carLocationNotice(kind), /map still works/i);
  }
  assert.equal(carLocationKindFromMessage("Location isn’t available in this browser"), "missing");
  assert.equal(carLocationKindFromMessage("Location needs a secure page (https)."), "insecure");
  assert.equal(carLocationKindFromMessage("Location permission denied"), "denied");
  assert.equal(carLocationKindFromMessage("Location timed out"), "timeout");
  assert.equal(carLocationKindFromMessage("something else"), "unavailable");
});

test("theater url and safety line", () => {
  assert.equal(teslaTheaterUrl("https://nexusproject.cc/car"), "https://www.youtube.com/redirect?q=https%3A%2F%2Fnexusproject.cc%2Fcar");
  assert.match(CAR_SAFETY_NOTICE, /parked/i);
});

test("boot script matches resolveCarMode", () => {
  const cases = [
    { ua: DESKTOP, search: "", pathname: "/", pref: null, preference: "auto" as const },
    { ua: TESLA, search: "", pathname: "/", pref: null, preference: "auto" as const },
    { ua: DESKTOP, search: "?car=1", pathname: "/", pref: null, preference: "auto" as const },
    { ua: TESLA, search: "?car=0", pathname: "/", pref: null, preference: "auto" as const },
    { ua: DESKTOP, search: "", pathname: "/car", pref: null, preference: "auto" as const },
    { ua: DESKTOP, search: "", pathname: "/cartoon", pref: null, preference: "auto" as const },
    { ua: TESLA, search: "", pathname: "/", pref: "off", preference: "off" as const },
    { ua: DESKTOP, search: "", pathname: "/", pref: "on", preference: "on" as const },
    { ua: TESLA, search: "?car=0", pathname: "/car", pref: "on", preference: "on" as const },
    { ua: DESKTOP, search: "?foo=1", pathname: "/", pref: "auto", preference: "auto" as const },
  ];
  for (const sample of cases) {
    const classes = new Set<string>();
    let dataCar: string | null = null;
    const context = vm.createContext({
      URLSearchParams,
      navigator: { userAgent: sample.ua },
      location: { search: sample.search, pathname: sample.pathname },
      localStorage: { getItem: () => sample.pref },
      document: {
        documentElement: {
          classList: {
            toggle(name: string, on: boolean) {
              if (on) classes.add(name);
              else classes.delete(name);
            },
          },
          setAttribute(_key: string, value: string) {
            dataCar = value;
          },
          removeAttribute() {
            dataCar = null;
          },
        },
      },
    });
    vm.runInContext(CAR_BOOT_SOURCE, context);
    const expected = resolveCarMode({
      ua: sample.ua,
      search: sample.search,
      pathname: sample.pathname,
      preference: sample.preference,
    });
    assert.equal(classes.has("car-mode"), expected, JSON.stringify(sample));
    assert.equal(dataCar, expected ? "1" : null);
  }
});
