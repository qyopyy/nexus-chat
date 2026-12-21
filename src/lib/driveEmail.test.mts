import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EMAIL_ATTACH_MAX_BYTES,
  addEmailCopyEntry,
  deliveryModeFor,
  emailCopySubject,
  emailEntriesFor,
  formatFileSize,
  isDriveEmailSetupPending,
  isValidEmail,
  normalizeEmail,
  parseEmailCopyLog,
  validateEmail,
  type EmailCopyEntry,
} from "./driveEmail.ts";

test("email validation accepts real addresses and normalizes them", () => {
  assert.equal(normalizeEmail("  Martin@Example.COM "), "martin@example.com");
  assert.ok(isValidEmail("a.b+tag@sub.domain.co.uk"));
  assert.deepEqual(validateEmail("x@y.io"), { ok: true, email: "x@y.io" });
});

test("email validation rejects junk", () => {
  for (const bad of ["", "   ", "no-at-sign", "a@b", "a@b.c", "a b@c.com", "a@@b.com", "@b.com", "a@", "a@.com", 42, null, undefined]) {
    assert.equal(isValidEmail(bad), false, JSON.stringify(bad));
    assert.equal(validateEmail(bad).ok, false, JSON.stringify(bad));
  }
  assert.equal(normalizeEmail("has space@x.com"), null);
  assert.equal(normalizeEmail(`${"a".repeat(65)}@x.com`) !== null, true); // normalize only trims; validity rejects it
  assert.equal(isValidEmail(`${"a".repeat(65)}@x.com`), false);
});

test("delivery mode: attachment up to 10 MB, link above", () => {
  assert.equal(deliveryModeFor(0), "attachment");
  assert.equal(deliveryModeFor(EMAIL_ATTACH_MAX_BYTES), "attachment");
  assert.equal(deliveryModeFor(EMAIL_ATTACH_MAX_BYTES + 1), "link");
  assert.equal(deliveryModeFor(500 * 1024 * 1024), "link");
});

test("size labels match the Drive UI formatting", () => {
  assert.equal(formatFileSize(0), "1 KB");
  assert.equal(formatFileSize(5 * 1024 * 1024), "5.0 MB");
  assert.equal(formatFileSize(2 * 1073741824), "2.0 GB");
  assert.equal(formatFileSize(-1), "0 KB");
});

test("subject names the sender and the file", () => {
  assert.equal(emailCopySubject("Martin", "master.wav"), "Martin sent you “master.wav” from Nexus Drive");
  assert.equal(emailCopySubject("", ""), "Someone sent you “a file” from Nexus Drive");
});

test("history: parse is defensive, entries are capped and newest-first", () => {
  assert.deepEqual(parseEmailCopyLog(null), {});
  assert.deepEqual(parseEmailCopyLog("junk"), {});
  assert.deepEqual(parseEmailCopyLog({ f1: "nope" }), {});
  const parsed = parseEmailCopyLog({
    f1: [
      { to: "A@B.com", at: "2026-12-21T10:00:00.000Z", mode: "link" },
      { to: "not-an-email", at: "2026-12-21T10:00:00.000Z", mode: "attachment" },
      { to: "c@d.com", at: 42, mode: "attachment" },
      null,
    ],
  });
  assert.deepEqual(parsed, { f1: [{ to: "a@b.com", at: "2026-12-21T10:00:00.000Z", mode: "link" }] });

  let log = parseEmailCopyLog(null);
  const entry = (i: number): EmailCopyEntry => ({ to: `u${i}@x.com`, at: `2026-12-21T10:${String(i).padStart(2, "0")}:00.000Z`, mode: "attachment" });
  for (let i = 0; i < 25; i++) log = addEmailCopyEntry(log, "f1", entry(i));
  const entries = emailEntriesFor(log, "f1");
  assert.equal(entries.length, 20);
  assert.equal(entries[0]!.to, "u24@x.com");
  assert.deepEqual(emailEntriesFor(log, "missing"), []);
});

test("setup-pending detection matches the API contract", () => {
  assert.ok(isDriveEmailSetupPending(503, "setup-pending"));
  assert.equal(isDriveEmailSetupPending(503, "other"), false);
  assert.equal(isDriveEmailSetupPending(500, "setup-pending"), false);
});
