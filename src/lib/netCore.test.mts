import assert from "node:assert/strict";
import test from "node:test";
import {
  backoffMs,
  buildDiagnosticsReport,
  connectionQuality,
  dueEntries,
  enqueueEntry,
  isRetryableError,
  makeOutboxEntry,
  markAttempt,
  mediaPolicy,
  parseOutbox,
  qualityLabel,
  removeEntry,
  reviveEntry,
  sanitizeDiagText,
  withRetry,
  MAX_OUTBOX_ATTEMPTS,
} from "./netCore.ts";

test("backoff grows exponentially and caps", () => {
  const noJitter = { jitter: 0 };
  assert.equal(backoffMs(0, noJitter), 800);
  assert.equal(backoffMs(1, noJitter), 1600);
  assert.equal(backoffMs(2, noJitter), 3200);
  assert.equal(backoffMs(20, noJitter), 30_000);
  assert.equal(backoffMs(0, { baseMs: 100, capMs: 250, jitter: 0 }), 100);
  assert.equal(backoffMs(5, { baseMs: 100, capMs: 250, jitter: 0 }), 250);
});

test("backoff jitter stays within the spread", () => {
  for (let i = 0; i < 50; i++) {
    const v = backoffMs(1, { jitter: 0.25 });
    assert.ok(v >= 1400 && v <= 1800, `got ${v}`);
  }
});

test("retryable classification: network/5xx/429 yes, 4xx/permanent no", () => {
  assert.equal(isRetryableError(new Error("Failed to fetch")), true);
  assert.equal(isRetryableError({ status: 503 }), true);
  assert.equal(isRetryableError({ status: 429 }), true);
  assert.equal(isRetryableError({ status: 408 }), true);
  assert.equal(isRetryableError({ status: 400 }), false);
  assert.equal(isRetryableError({ status: 403 }), false);
  assert.equal(isRetryableError(new Error("permission denied for table messages")), false);
  assert.equal(isRetryableError(new Error("violates check constraint")), false);
  assert.equal(isRetryableError(new Error("something odd happened")), false);
  assert.equal(isRetryableError(null), true);
});

test("withRetry retries retryable errors then succeeds", async () => {
  let calls = 0;
  const out = await withRetry(
    async () => {
      calls++;
      if (calls < 3) throw new Error("network down");
      return "ok";
    },
    { retries: 3, jitter: 0, sleep: async () => {} },
  );
  assert.equal(out, "ok");
  assert.equal(calls, 3);
});

test("withRetry does not retry permanent errors", async () => {
  let calls = 0;
  await assert.rejects(
    withRetry(
      async () => {
        calls++;
        throw { status: 400 };
      },
      { retries: 3, sleep: async () => {} },
    ),
  );
  assert.equal(calls, 1);
});

test("outbox queue: enqueue dedupes by id, remove works", () => {
  const a = makeOutboxEntry({ id: "t1", convId: "c1", content: "hi", now: 100 });
  const b = makeOutboxEntry({ id: "t2", convId: "c1", content: "yo", now: 200 });
  let list = enqueueEntry([], a);
  list = enqueueEntry(list, b);
  list = enqueueEntry(list, { ...a, content: "hi again" });
  assert.equal(list.length, 2);
  assert.equal(list.find((e) => e.id === "t1")?.content, "hi again");
  list = removeEntry(list, "t1");
  assert.deepEqual(list.map((e) => e.id), ["t2"]);
});

test("outbox attempts: backoff then failed, revive makes it due", () => {
  let e = makeOutboxEntry({ id: "t1", convId: "c1", content: "hi", now: 0 });
  assert.equal(dueEntries([e], 0).length, 1);
  e = markAttempt(e, 1000, () => 0.5);
  assert.equal(e.attempts, 1);
  assert.equal(e.failed, false);
  assert.ok(e.nextTryAt > 1000);
  assert.equal(dueEntries([e], 1000).length, 0);
  assert.equal(dueEntries([e], e.nextTryAt).length, 1);
  for (let i = 1; i < MAX_OUTBOX_ATTEMPTS; i++) e = markAttempt(e, 2000, () => 0.5);
  assert.equal(e.failed, true);
  assert.equal(dueEntries([e], Number.MAX_SAFE_INTEGER).length, 0);
  const revived = reviveEntry(e);
  assert.equal(revived.failed, false);
  assert.equal(revived.attempts, 0);
  assert.equal(dueEntries([revived], 0).length, 1);
});

test("parseOutbox guards malformed data", () => {
  assert.deepEqual(parseOutbox(null), []);
  assert.deepEqual(parseOutbox("not json{"), []);
  assert.deepEqual(parseOutbox('{"a":1}'), []);
  assert.deepEqual(parseOutbox('[{"id":1}]'), []);
  assert.deepEqual(parseOutbox('[{"id":"t","convId":"c","content":"  "}]'), []);
  const ok = parseOutbox('[{"id":"t","convId":"c","content":"hey","mode":"spoiler","attempts":2}]');
  assert.equal(ok.length, 1);
  assert.equal(ok[0].mode, "spoiler");
  assert.equal(ok[0].attempts, 2);
});

test("connection quality + labels", () => {
  const base = { online: true, effectiveType: "4g", downlinkMbps: 10, rttMs: 50, saveData: false, pingMs: 120 };
  assert.equal(connectionQuality({ ...base, online: false }), "offline");
  assert.equal(connectionQuality({ ...base, effectiveType: "2g" }), "slow");
  assert.equal(connectionQuality({ ...base, effectiveType: "3g" }), "ok");
  assert.equal(connectionQuality(base), "great");
  assert.equal(connectionQuality({ ...base, pingMs: 900 }), "ok");
  assert.equal(connectionQuality({ ...base, effectiveType: null, pingMs: null }), "unknown");
  assert.equal(qualityLabel("offline"), "Offline");
});

test("media policy follows saver + connection", () => {
  assert.deepEqual(mediaPolicy({ saver: true, effectiveType: "4g", online: true }), { imageWidth: 480, autoplayVideo: false, prefetch: false });
  assert.deepEqual(mediaPolicy({ saver: false, effectiveType: "2g", online: true }), { imageWidth: 480, autoplayVideo: false, prefetch: false });
  assert.deepEqual(mediaPolicy({ saver: false, effectiveType: "3g", online: true }), { imageWidth: 800, autoplayVideo: false, prefetch: false });
  assert.deepEqual(mediaPolicy({ saver: false, effectiveType: "4g", online: true }), { imageWidth: 1600, autoplayVideo: true, prefetch: true });
  assert.equal(mediaPolicy({ saver: false, effectiveType: "4g", online: false }).prefetch, false);
});

test("sanitizeDiagText redacts secrets and PII", () => {
  const out = sanitizeDiagText("mail me at boss@example.com token=abc123 Authorization: Bearer xyz123 http://x.io/a?key=1 deadbeefdeadbeefdeadbeefdeadbeef");
  assert.ok(!out.includes("boss@example.com"));
  assert.ok(!out.includes("abc123"));
  assert.ok(!out.includes("xyz123"));
  assert.ok(!out.includes("deadbeef"));
  assert.ok(out.includes("[email]"));
  assert.ok(out.includes("[redacted]"));
});

test("diagnostics report contains status, no secrets", () => {
  const report = buildDiagnosticsReport({
    appVersion: "1.31.0",
    build: "0f6828ec18f5",
    userAgent: "Mozilla/5.0 token=shouldnotleak",
    platform: "iPhone",
    language: "en",
    connection: { online: true, effectiveType: "4g", downlinkMbps: 8.5, rttMs: 60, saveData: false, pingMs: 140 },
    quality: "great",
    linkState: "live",
    realtimeState: "SUBSCRIBED",
    outboxCount: 2,
    usageToday: "12 MB",
    usageTotal: "300 MB",
    dataSaver: false,
    recentErrors: [{ at: 0, kind: "error", message: "boom token=leakme" }],
    now: new Date(0),
  });
  assert.ok(report.includes("Nexus 1.31.0"));
  assert.ok(report.includes("Queued messages waiting: 2"));
  assert.ok(!report.includes("shouldnotleak"));
  assert.ok(!report.includes("leakme"));
});
