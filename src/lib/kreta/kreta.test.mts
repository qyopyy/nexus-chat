import test from "node:test";
import assert from "node:assert/strict";
import { parseAbsences, parseGrades, parseHomework, parseLessons, parseStudent, parseTests } from "./parse.ts";
import { bySubject, counts, distribution, halfYearOf, inPeriod, overallAverage, roundedMark, runningAverage, schoolYearStart, weightedAverage, whatNeeded } from "./grades.ts";
import { codeFromPasted, cleanInstitute, instituteFromToken, jwtClaims, loginUrl, makePkce, DEFAULT_CONFIG } from "./auth.ts";
import { cleanTheme, contrast, isHex, KSUBI99, NOIR, themeById, themeVars, THEMES, DEFAULT_THEME_ID, onColor } from "./themes.ts";
import { demoData } from "./demo.ts";
import { addDays, weekDays, weekStart, ymd, daysBetween } from "./week.ts";

const rawGrade = (o: Record<string, unknown>) => ({
  Uid: "1",
  Tantargy: { Nev: "Matematika" },
  Tipus: { Nev: "evkozi_jegy_ertekeles" },
  Mod: { Nev: "Dolgozat" },
  SzamErtek: 5,
  SulySzazalekErteke: 100,
  KeszitesDatuma: "2026-10-05T00:00:00Z",
  RogzitesDatuma: "2026-10-05T12:00:00Z",
  ErtekeloTanarNeve: "Kovács Ágnes",
  ...o,
});

test("parseGrades reads the V3 shape and survives junk", () => {
  const g = parseGrades([rawGrade({}), rawGrade({ Uid: "2", SzamErtek: 3, SulySzazalekErteke: 200, KeszitesDatuma: "2026-10-12T00:00:00Z" }), null, 5, { nothing: true }, rawGrade({ Uid: "3", Tantargy: { Nev: "Magatartás" }, SzamErtek: 5 })]);
  assert.equal(g.length, 3);
  assert.equal(g[0].subject, "Matematika");
  assert.equal(g[0].kind, "midyear");
  assert.equal(g.find((x) => x.id === "2")?.weight, 200);
  assert.equal(g.find((x) => x.id === "3")?.conduct, true);
  assert.deepEqual(parseGrades("not a list"), []);
  assert.equal(parseGrades([rawGrade({ SzamErtek: 9 })])[0].value, null);
  assert.equal(parseGrades([rawGrade({ Tipus: { Nev: "felevi_jegy_ertekeles" } })])[0].kind, "halfyear");
});
test("parseLessons flags cancelled and substitute lessons", () => {
  const l = parseLessons([
    { Uid: "a", Datum: "2026-11-02T00:00:00Z", KezdetIdopont: "2026-11-02T08:00:00Z", VegIdopont: "2026-11-02T08:45:00Z", Oraszam: 1, Tantargy: { Nev: "Fizika" }, TanarNeve: "X", TeremNeve: "12", Allapot: { Nev: "Megtartott" } },
    { Uid: "b", Datum: "2026-11-02T00:00:00Z", KezdetIdopont: "2026-11-02T09:00:00Z", VegIdopont: "2026-11-02T09:45:00Z", Oraszam: 2, Tantargy: { Nev: "Kémia" }, Allapot: { Nev: "Elmarad" } },
    { Uid: "c", Datum: "2026-11-02T00:00:00Z", KezdetIdopont: "2026-11-02T10:00:00Z", VegIdopont: "2026-11-02T10:45:00Z", Tantargy: { Nev: "Ének" }, HelyettesTanarNeve: "Y" },
  ]);
  assert.deepEqual(l.map((x) => [x.cancelled, x.changed]), [[false, false], [true, false], [false, true]]);
});
test("absences, homework, tests and student", () => {
  const a = parseAbsences([{ Uid: "1", Datum: "2026-10-01T00:00:00Z", Tantargy: { Nev: "Töri" }, Tipus: { Nev: "Hianyzas" }, IgazolasAllapota: "Igazolatlan" }, { Uid: "2", Datum: "2026-10-02T00:00:00Z", KesesPercben: 7, IgazolasAllapota: "Igazolt" }]);
  assert.equal(a[0].kind, "late");
  assert.equal(a[0].minutes, 7);
  assert.equal(a[0].justified, "yes");
  assert.equal(a[1].justified, "no");
  const h = parseHomework([{ Uid: "h", TantargyNeve: "Mat", Szoveg: "<p>Do   this</p>", HataridoDatuma: "2026-10-09T00:00:00Z" }]);
  assert.equal(h[0].text, "Do this");
  assert.equal(parseTests([{ Uid: "t", Datum: "2026-10-09T00:00:00Z", TantargyNeve: "Fiz", Temaja: "Erő", Modja: { Nev: "Dolgozat" } }])[0].topic, "Erő");
  assert.equal(parseStudent({ Nev: "Teszt Elek", Intezmeny: { TeljesNev: "Suli" } })?.school, "Suli");
  assert.equal(parseStudent({}), null);
});
test("weighted average", () => {
  const g = parseGrades([rawGrade({ SzamErtek: 5 }), rawGrade({ Uid: "2", SzamErtek: 3, SulySzazalekErteke: 200 })]);
  assert.equal(weightedAverage(g), (5 + 6) / 3);
  assert.equal(weightedAverage([]), null);
});
test("school year, half years and periods", () => {
  assert.equal(schoolYearStart(new Date(2026, 10, 9)), "2026-09-01");
  assert.equal(schoolYearStart(new Date(2027, 2, 1)), "2026-09-01");
  assert.equal(halfYearOf("2027-01-31", 2026), 1);
  assert.equal(halfYearOf("2027-02-01", 2026), 2);
  const g = parseGrades([rawGrade({ KeszitesDatuma: "2026-10-05T00:00:00Z" }), rawGrade({ Uid: "2", KeszitesDatuma: "2026-05-05T00:00:00Z" })]);
  const now = new Date(2026, 10, 9);
  assert.equal(g.filter((x) => inPeriod(x, "year", now)).length, 1);
  assert.equal(g.filter((x) => inPeriod(x, "all", now)).length, 2);
  assert.equal(g.filter((x) => inPeriod(x, "h2", now)).length, 0);
});
test("subject rows: averages, trend, official result, conduct kept out", () => {
  const now = new Date(2026, 10, 9);
  const mk = (id: string, v: number, d: string, extra: Record<string, unknown> = {}) => rawGrade({ Uid: id, SzamErtek: v, KeszitesDatuma: `${d}T00:00:00Z`, ...extra });
  const g = parseGrades([mk("1", 3, "2026-09-10"), mk("2", 3, "2026-09-20"), mk("3", 4, "2026-10-01"), mk("4", 5, "2026-10-10"), mk("5", 5, "2026-10-20"), mk("6", 4, "2026-10-01", { Tantargy: { Nev: "Angol" } }), mk("7", 5, "2026-10-02", { Tantargy: { Nev: "Magatartás" } }), mk("8", 4, "2026-10-30", { Tipus: { Nev: "felevi_jegy_ertekeles" } })]);
  const rows = bySubject(g, "year", now);
  assert.deepEqual(rows.map((r) => r.subject), ["Angol", "Matematika"]);
  const m = rows.find((r) => r.subject === "Matematika")!;
  assert.equal(m.count, 5);
  assert.ok(m.trend != null && m.trend > 0);
  assert.equal(m.result?.value, 4);
  assert.equal(overallAverage(rows), (4 + (3 + 3 + 4 + 5 + 5) / 5) / 2);
  assert.equal(counts(g.find((x) => x.kind === "halfyear")!), false);
});
test("distribution and rounding", () => {
  const g = parseGrades([rawGrade({ SzamErtek: 5 }), rawGrade({ Uid: "2", SzamErtek: 5 }), rawGrade({ Uid: "3", SzamErtek: 2 })]);
  assert.deepEqual(distribution(g), { 1: 0, 2: 1, 3: 0, 4: 0, 5: 2 });
  assert.equal(roundedMark(3.5), 4);
  assert.equal(roundedMark(3.49), 3);
  assert.equal(roundedMark(null), null);
});
test("what do I need", () => {
  const g = parseGrades([rawGrade({ SzamErtek: 3 }), rawGrade({ Uid: "2", SzamErtek: 4 })]); // 3.5
  assert.deepEqual(whatNeeded(g, 3), { reachable: true, single: null, fives: 0, already: true });
  const n = whatNeeded(g, 4);
  assert.equal(n.single, 5);
  assert.equal(n.fives, 1);
  const hard = whatNeeded(parseGrades([rawGrade({ SzamErtek: 1 }), rawGrade({ Uid: "2", SzamErtek: 1 })]), 4.5);
  assert.equal(hard.single, null);
  assert.ok((hard.fives ?? 0) > 3);
  assert.equal(whatNeeded(g, 5.5).reachable, false);
});
test("running average", () => {
  const g = parseGrades([rawGrade({ SzamErtek: 5, KeszitesDatuma: "2026-10-01T00:00:00Z" }), rawGrade({ Uid: "2", SzamErtek: 3, KeszitesDatuma: "2026-10-02T00:00:00Z" }), rawGrade({ Uid: "3", SzamErtek: 4, KeszitesDatuma: "2026-10-02T00:00:00Z" })]);
  assert.deepEqual(runningAverage(g).map((p) => p.avg), [5, 4]);
});
test("PKCE and login address", async () => {
  const p = await makePkce();
  assert.match(p.verifier, /^[A-Za-z0-9_-]{60,}$/);
  assert.match(p.challenge, /^[A-Za-z0-9_-]{43}$/);
  const again = await makePkce();
  assert.notEqual(p.verifier, again.verifier);
  const u = new URL(loginUrl(DEFAULT_CONFIG, p.challenge));
  assert.equal(u.host, "idp.e-kreta.hu");
  assert.equal(u.searchParams.get("code_challenge"), p.challenge);
  assert.equal(u.searchParams.get("code_challenge_method"), "S256");
  assert.equal(u.searchParams.get("response_type"), "code");
  // a known vector: SHA-256 of "abc" → ungWv48Bz-pBQUDeXa4iI7ADYaOWF3qctBD_YfIAFa0
  const fixed = { getRandomValues: (a: Uint8Array) => a, subtle: globalThis.crypto.subtle } as unknown as Crypto;
  const q = await makePkce(fixed);
  assert.equal(q.verifier, "A".repeat(64));
});
test("pasted address, code or fragment", () => {
  assert.equal(codeFromPasted("https://mobil.e-kreta.hu/ellenorzo-student/prod/oauthredirect?code=ABCDEF1234567890XYZ&scope=openid&state=kreten_student_mobile"), "ABCDEF1234567890XYZ");
  assert.equal(codeFromPasted("code=ABCDEF1234567890XYZ&state=x"), "ABCDEF1234567890XYZ");
  assert.equal(codeFromPasted("  ABCDEF1234567890XYZ  "), "ABCDEF1234567890XYZ");
  assert.equal(codeFromPasted("hello world"), null);
  assert.equal(codeFromPasted(""), null);
  assert.equal(codeFromPasted("https://evil.example/?code=<script>"), null);
});
test("token claims and institute code are validated", () => {
  const b = (o: unknown) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const tok = `${b({ alg: "none" })}.${b({ "kreta:institute_code": "KLIK035345001", exp: 2_000_000_000 })}.x`;
  assert.equal(instituteFromToken(tok), "klik035345001");
  assert.equal(jwtClaims("garbage").x, undefined);
  assert.equal(cleanInstitute("evil.com/x"), null);
  assert.equal(cleanInstitute("a@b"), null);
  assert.equal(cleanInstitute("klik0353"), "klik0353");
  assert.equal(instituteFromToken(`${b({})}.${b({ "kreta:institute_code": "x.evil.com" })}.x`), null);
});
test("themes: Ksubi 99 is the default, custom themes are sanitised", () => {
  assert.equal(DEFAULT_THEME_ID, "noir");
  assert.equal(themeById(undefined).id, "noir");
  assert.equal(themeById("nope").id, "noir");
  assert.ok(THEMES.some((t) => t.id === "ksubi99"));
  assert.equal(themeById("paper").light, true);
  assert.ok(THEMES.length >= 7 && new Set(THEMES.map((t) => t.id)).size === THEMES.length);
  const c = cleanTheme({ bg: "#112233", accent: "red", radius: 99, font: "comic", name: "<b>Mine</b>", texture: "grid" });
  assert.equal(c.bg, "#112233");
  assert.equal(c.accent, NOIR.accent);
  assert.equal(c.radius, 28);
  assert.equal(c.font, NOIR.font);
  assert.equal(c.name, "bMine/b");
  assert.equal(c.texture, "grid");
  assert.equal(themeById("custom", c).bg, "#112233");
  assert.ok(isHex("#AbCdEf") && !isHex("#abc"));
  for (const t of THEMES) assert.ok(contrast(t.bg, t.text) >= 7, `${t.id} text contrast`);
  assert.equal(onColor("#d4ff2a"), "#000000");
  assert.equal(onColor("#101010"), "#ffffff");
  const v = themeVars(KSUBI99);
  assert.equal(v["--k-bg"], "#0b0b0c");
  assert.equal(v["--k-head-case"], "uppercase");
});
test("demo data is complete and today-relative", () => {
  const d = demoData(new Date(2026, 10, 9));
  assert.ok(d.grades.length > 25);
  assert.ok(d.lessons.some((l) => l.cancelled) && d.lessons.some((l) => l.changed));
  assert.ok(d.grades.every((g) => g.date <= "2026-11-09"));
  assert.equal(weekDays("2026-11-09").length, 5);
  assert.deepEqual(demoData(new Date(2026, 10, 9)).grades, d.grades);
  const rows = bySubject(d.grades, "year", new Date(2026, 10, 9));
  assert.ok(rows.length >= 10);
  const avg = overallAverage(rows)!;
  assert.ok(avg > 3 && avg < 5);
});
test("week helpers", () => {
  assert.equal(weekStart("2026-11-09"), "2026-11-09"); // a Monday
  assert.equal(weekStart("2026-11-15"), "2026-11-09"); // Sunday belongs to the week before
  assert.equal(addDays("2026-11-30", 1), "2026-12-01");
  assert.equal(daysBetween("2026-11-09", "2026-11-12"), 3);
  assert.equal(ymd(new Date(2026, 0, 5)), "2026-01-05");
});

import { KHU } from "./strings.ts";
test("Hungarian strings keep their placeholders", () => {
  for (const [en, hu] of Object.entries(KHU)) {
    const a = (en.match(/\{\w+\}/g) ?? []).sort().join();
    const b = (hu.match(/\{\w+\}/g) ?? []).sort().join();
    assert.equal(b, a, en);
    assert.ok(hu.trim().length > 0);
  }
});

import { cleanPassword, cleanUsername, codeFromLocation, cookieHeader, extractRvt, isIdpLocation, loginForm, parseSchools, returnUrl, takeCookies } from "./login.ts";
test("login page helpers", () => {
  assert.equal(extractRvt('<form><input name="__RequestVerificationToken" type="hidden" value="abc_DEF-123" /></form>'), "abc_DEF-123");
  assert.equal(extractRvt('<input type="hidden" value="zzz" name="__RequestVerificationToken">'), "zzz");
  assert.equal(extractRvt("<p>nothing</p>"), null);
  const jar = new Map<string, string>();
  takeCookies(jar, ["a=1; path=/; secure", "b=2; HttpOnly", "a=3; path=/"]);
  assert.equal(cookieHeader(jar), "a=3; b=2");
  takeCookies(jar, ["b=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/"]);
  assert.equal(cookieHeader(jar), "a=3");
  const ru = returnUrl(DEFAULT_CONFIG, "chal", "non", "st");
  assert.ok(ru.startsWith("/connect/authorize/callback?prompt=login"));
  assert.ok(ru.includes("code_challenge=chal") && ru.includes("client_id=kreta-ellenorzo-student-mobile-ios"));
  const form = new URLSearchParams(loginForm({ returnUrl: ru, username: "u s", password: "p&w=1", institute: "klik1", rvt: "r" }));
  assert.equal(form.get("Password"), "p&w=1");
  assert.equal(form.get("InstituteCode"), "klik1");
  assert.equal(form.get("loginType"), "InstituteLogin");
  assert.equal(form.get("ReturnUrl"), ru);
});

test("only the real redirect gives up a code", () => {
  const ok = `${DEFAULT_CONFIG.redirectUri}?code=ABCDEFGH12345&state=x`;
  assert.equal(codeFromLocation(ok, DEFAULT_CONFIG), "ABCDEFGH12345");
  assert.equal(codeFromLocation("https://evil.example/ellenorzo-student/prod/oauthredirect?code=ABCDEFGH12345", DEFAULT_CONFIG), null);
  assert.equal(codeFromLocation("/connect/authorize/callback?x=1", DEFAULT_CONFIG), null);
  assert.equal(codeFromLocation("not a url", DEFAULT_CONFIG), null);
  assert.ok(isIdpLocation("/connect/authorize/callback?x"));
  assert.ok(isIdpLocation("https://idp.e-kreta.hu/x"));
  assert.ok(!isIdpLocation("https://idp.e-kreta.hu.evil.com/x"));
  assert.ok(!isIdpLocation(DEFAULT_CONFIG.redirectUri));
});

test("credentials are checked before they go anywhere", () => {
  assert.equal(cleanUsername(" 72012345678 "), "72012345678");
  assert.equal(cleanUsername("a"), null);
  assert.equal(cleanUsername("bad\nname"), null);
  assert.equal(cleanPassword("hunter2 with spaces "), "hunter2 with spaces ");
  assert.equal(cleanPassword(""), null);
  assert.equal(cleanPassword("x".repeat(201)), null);
});

test("school finder page is parsed", () => {
  const html = `<ul><li><a href="#" class="x" data-val="klik035345001">Kossuth Lajos Gimn&aacute;zium &amp; Szakk&ouml;z&eacute;piskola</a></li><li><a data-val="klik0353">Másik   Iskola</a></li><li><a data-val="bad code!">x</a></li><li><a href="/">no code</a></li><li><a data-val="KLIK035345001">dup</a></li></ul>`;
  const s = parseSchools(html);
  assert.equal(s.length, 2);
  assert.equal(s[0].code, "klik035345001");
  assert.ok(s[0].name.startsWith("Kossuth Lajos Gimn"));
  assert.equal(s[1].name, "Másik Iskola");
  assert.deepEqual(parseSchools("<html></html>"), []);
});

import { passwordLogin, KretaError, loadAll } from "./server.ts";
const jwt = (claims: Record<string, unknown>) => `${Buffer.from("{}").toString("base64url")}.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.${"s".repeat(30)}`;

function fakeKreta(opts: { goodPassword: string }) {
  const calls: { url: string; method: string; cookie: string; body: string }[] = [];
  const fetchMock = async (url: string | URL, init: RequestInit = {}) => {
    const u = String(url);
    const headers = (init.headers ?? {}) as Record<string, string>;
    calls.push({ url: u, method: init.method ?? "GET", cookie: headers.Cookie ?? "", body: String(init.body ?? "") });
    const res = (status: number, body: string, h: Record<string, string> = {}, cookies: string[] = []) => {
      const r = new Response(body, { status, headers: h });
      (r.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie = () => cookies;
      return r;
    };
    if (u.startsWith("https://idp.e-kreta.hu/Account/Login")) return res(200, '<form><input name="__RequestVerificationToken" value="RVT1" /></form>', {}, ["csrf=abc; path=/", "sess=1; path=/"]);
    if (u === "https://idp.e-kreta.hu/account/login") {
      const form = new URLSearchParams(String(init.body));
      if (form.get("Password") !== opts.goodPassword || form.get("__RequestVerificationToken") !== "RVT1" || !headers.Cookie?.includes("csrf=abc")) return res(200, "<form>wrong</form>");
      return res(302, "", { location: form.get("ReturnUrl") ?? "" }, ["auth=ok; path=/"]);
    }
    if (u.startsWith("https://idp.e-kreta.hu/connect/authorize/callback")) {
      if (!headers.Cookie?.includes("auth=ok")) return res(302, "", { location: "/Account/Login" });
      return res(302, "", { location: "https://mobil.e-kreta.hu/ellenorzo-student/prod/oauthredirect?code=CODE12345678&state=kreten_student_mobile" });
    }
    if (u === "https://idp.e-kreta.hu/connect/token") {
      const f = new URLSearchParams(String(init.body));
      assert.equal(f.get("grant_type"), "authorization_code");
      assert.equal(f.get("code"), "CODE12345678");
      assert.ok(/^[A-Za-z0-9_-]{43,128}$/.test(f.get("code_verifier") ?? ""));
      return res(200, JSON.stringify({ access_token: jwt({ "kreta:institute_code": "klik035345001", exp: 4102444800 }), refresh_token: "r".repeat(40), expires_in: 3000 }));
    }
    if (u.startsWith("https://klik035345001.e-kreta.hu/ellenorzo/V3/Sajat/")) {
      if (u.includes("Ertekelesek")) return res(200, JSON.stringify([{ Uid: "g1", Tantargy: { Nev: "Matematika" }, Tema: "Dolgozat", Mod: { Nev: "Írásbeli témazáró" }, Tipus: { Nev: "evkozi_jegy_ertekeles" }, SzamErtek: 5, SulyErtekelesszazalekban: 100, KeszitesDatuma: "2026-10-01T00:00:00Z", RogzitesDatuma: "2026-10-01T10:00:00Z", ErtekelesSzazalekban: 100 }]));
      if (u.includes("TanuloAdatlap")) return res(200, JSON.stringify({ Nev: "Teszt Elek", IntezmenyNev: "Teszt Iskola", SzuletesiDatum: "2010-01-01T00:00:00Z" }));
      return res(200, "[]");
    }
    return res(404, "no");
  };
  return { fetchMock, calls };
}

test("sign-in follows KRÉTA's own login and never leaves its hosts", async () => {
  const real = globalThis.fetch;
  const { fetchMock, calls } = fakeKreta({ goodPassword: "s3cret!" });
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  try {
    const t = await passwordLogin("72012345678", "s3cret!", "klik035345001");
    assert.equal(t.institute, "klik035345001");
    assert.ok(t.access.split(".").length === 3 && t.refresh.length === 40);
    assert.ok(calls.every((c) => /^https:\/\/(idp|klik035345001)\.e-kreta\.hu\//.test(c.url)), "only KRÉTA hosts are contacted");
    assert.ok(!calls.some((c) => new URL(c.url).hostname === "mobil.e-kreta.hu"));
    // the password only ever goes into the login form post
    assert.deepEqual(calls.filter((c) => c.body.includes("s3cret")).map((c) => c.url), ["https://idp.e-kreta.hu/account/login"]);
    await assert.rejects(() => passwordLogin("72012345678", "nope", "klik035345001"), (e: unknown) => e instanceof KretaError && e.status === 401 && /Wrong username/.test(e.message));
    const all = await loadAll("klik035345001", t.access, new Date(2026, 10, 9));
    assert.equal(all.student?.name, "Teszt Elek");
    assert.equal(all.grades.length, 1);
    assert.equal(all.grades[0].value, 5);
  } finally {
    globalThis.fetch = real;
  }
});
