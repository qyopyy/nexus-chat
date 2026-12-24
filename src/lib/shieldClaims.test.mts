import assert from "node:assert/strict";
import test from "node:test";
import * as C from "./shieldClaims.ts";
import { releaseReadiness } from "./shieldPro.ts";

const claim = (patch: Partial<C.ShieldClaim> = {}): C.ShieldClaim => C.newClaim({ receivedAt: "2026-12-01", platform: "youtube", platformLabel: "YouTube", ...patch });

test("deadline defaults to received + the platform window", () => {
  assert.equal(C.claimDeadline(claim()), "2026-12-31"); // youtube: 30 days
  assert.equal(C.claimDeadline(claim({ platform: "spotify" })), "2026-12-15"); // 14 days
  assert.equal(C.claimDeadline(claim({ platform: "bandcamp" })), "2026-12-15"); // unknown → default 14
});

test("a user-set deadline always wins over the platform window", () => {
  assert.equal(C.claimDeadline(claim({ deadline: "2026-12-10" })), "2026-12-10");
});

test("claim state counts down, flags soon/overdue, and closes out", () => {
  const now = new Date("2026-12-28T12:00:00Z").getTime();
  const s = C.claimState(claim(), now);
  assert.equal(s.daysLeft, 3);
  assert.equal(s.urgency, "soon");
  const late = C.claimState(claim(), new Date("2027-01-05T00:00:00Z").getTime());
  assert.equal(late.urgency, "overdue");
  assert.equal(late.daysLeft, -5);
  assert.equal(C.claimState(claim({ status: "restored" }), now).urgency, "done");
  assert.equal(C.claimState(claim({ status: "counter_sent" }), new Date("2026-12-05T00:00:00Z").getTime()).urgency, "ok");
});

test("summary counts open and urgent claims", () => {
  const now = new Date("2026-12-30T00:00:00Z").getTime();
  const sum = C.summarizeClaims([claim(), claim({ status: "restored" }), claim({ platform: "spotify", receivedAt: "2026-12-29" })], now);
  assert.equal(sum.total, 3);
  assert.equal(sum.open, 2);
  assert.equal(sum.restored, 1);
  assert.equal(sum.urgent, 1); // the youtube claim is 1 day out; the spotify one has 13
});

test("counter-notice carries the §512(g) statements and the Shield evidence", () => {
  const text = C.counterNoticeText(
    claim({ url: "https://youtube.com/watch?v=x", claimant: "Some Label" }),
    { title: "Midnight Run", artist: "qyopy", isrc: "QT6HV2600001", upc: null, registeredAt: "2026-11-02T10:00:00Z", seal: "abc123", sealedAt: "2026-11-03T10:00:00Z" },
    { name: "Martin Csattos", email: "m@example.com", phone: "+36 30 000 0000", address: "Fő utca 1, Budapest", country: "Hungary" },
    "Martin Csattos",
    new Date("2026-12-24T00:00:00Z"),
  );
  assert.match(text, /COUNTER-NOTIFICATION/);
  assert.match(text, /512\(g\)\(3\)/);
  assert.match(text, /under penalty of perjury/);
  assert.match(text, /consent to the jurisdiction/);
  assert.match(text, /Midnight Run/);
  assert.match(text, /QT6HV2600001/);
  assert.match(text, /Registered in Nexus Shield 360 on 2026-11-02/);
  assert.match(text, /Signature: \/Martin Csattos\//);
});

test("counter-notice problems are specific", () => {
  const p = C.counterProblems(claim({ url: "" }), { name: "", email: "nope", phone: "", address: "", country: "" }, "");
  assert.ok(p.some((x) => x.includes("Link to your removed")));
  assert.ok(p.some((x) => x.includes("full name")));
  assert.ok(p.some((x) => x.includes("Signature")));
  assert.deepEqual(C.counterProblems(claim({ url: "https://x" }), { name: "A B", email: "a@b.co", phone: "1", address: "x", country: "HU" }, "A B"), []);
});

test("release readiness: a fully protected song is ready", () => {
  const r = releaseReadiness({
    status: "locked",
    unlock_at: null,
    hash_count: 1200,
    meta_seal: "seal",
    isrc: "QT6HV2600001",
    upc: "197543000001",
    credits: [{ name: "qyopy", role: "Primary artist", split: 100 }],
    file_path: "vault/x.wav",
    acr_status: "ready",
  });
  assert.equal(r.ready, true);
  assert.ok(r.checks.every((c) => c.state === "pass"));
});

test("release readiness: an unprotected song fails the hard checks, honestly", () => {
  const r = releaseReadiness({ status: "unlocked", hash_count: 0, meta_seal: null, isrc: null, upc: null, credits: [], file_path: null, acr_status: null });
  assert.equal(r.ready, false);
  const byId = Object.fromEntries(r.checks.map((c) => [c.id, c.state]));
  assert.equal(byId.fingerprint, "fail");
  assert.equal(byId.locked, "fail");
  assert.equal(byId.sealed, "fail");
  assert.equal(byId.isrc, "fail");
  assert.equal(byId.credits, "fail");
  assert.equal(byId.upc, "warn"); // UPC can live at release level — warn, don't block
  assert.equal(byId.vault, "warn");
  assert.equal(byId.acr, "warn");
});

test("release readiness: bad splits fail the credits check", () => {
  const r = releaseReadiness({
    status: "locked",
    hash_count: 10,
    meta_seal: "s",
    isrc: "QT6HV2600001",
    credits: [
      { name: "A", role: "Primary artist", split: 40 },
      { name: "B", role: "Producer", split: 40 },
    ],
  });
  const credits = r.checks.find((c) => c.id === "credits")!;
  assert.equal(credits.state, "fail");
  assert.match(credits.hint, /80%/);
});
