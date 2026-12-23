import { test } from "node:test";
import assert from "node:assert/strict";
import { buildTicketPayload, loadSubmissions, makeSubmission, submissionStatusLabel, validateSubmission } from "./aiSubmissions.ts";

const who = { name: "Martin", email: "martin@example.com" };

test("bug report payload: real bug category, tagged subject, structured body", () => {
  const p = buildTicketPayload({ kind: "bug", title: "Calls drop", body: "Call ended when I switched tabs", surface: "Calls", expected: "Call keeps going" }, who);
  assert.equal(p.category, "bug");
  assert.equal(p.subject, "[Nexus AI · Bug] Calls drop");
  assert.ok(p.message.includes("What happened:\nCall ended when I switched tabs"));
  assert.ok(p.message.includes("Expected:\nCall keeps going"));
  assert.ok(p.message.includes("Surface: Calls"));
  assert.equal(p.website, "");
});

test("update payload: general category with Nexus AI update tag", () => {
  const p = buildTicketPayload({ kind: "update", title: "Dark mode for Drive", body: "Please add a dark theme to Drive" }, who);
  assert.equal(p.category, "general");
  assert.equal(p.subject, "[Nexus AI · Update] Dark mode for Drive");
  assert.ok(p.message.includes("Please add a dark theme to Drive"));
});

test("bug payload: whitespace-only expected/surface sections are omitted (regression)", () => {
  const p = buildTicketPayload({ kind: "bug", title: "Calls drop", body: "Call ended when I switched tabs", surface: "  ", expected: "   " }, who);
  assert.ok(!p.message.includes("Expected:"), p.message);
  assert.ok(!p.message.includes("Surface:"), p.message);
});

test("loadSubmissions hardens stored entries: unique ids, valid status/ticket/date (regression)", () => {
  const store = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  };
  try {
    store.set(
      "nexus.ai.submissions",
      JSON.stringify([
        { id: "dup", kind: "bug", title: "One", body: "first body", status: "sent", ticketNo: 7, createdAt: 1000 },
        { id: "dup", kind: "update", title: "Two", body: "second body", status: "weird", ticketNo: "9", createdAt: "soon" },
        { kind: "bug", title: "Three", body: "third body", status: "device" },
        { kind: "spam", title: "Dropped", body: "not a real kind" },
      ]),
    );
    const list = loadSubmissions();
    assert.equal(list.length, 3);
    assert.equal(new Set(list.map((s) => s.id)).size, 3, "ids must be unique for React keys");
    assert.equal(list[0].status, "sent");
    assert.equal(list[0].ticketNo, 7);
    assert.equal(list[1].status, "device", "unknown status falls back to the honest device label");
    assert.equal(list[1].ticketNo, undefined);
    assert.equal(list[1].createdAt, 0);
  } finally {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  }
});

test("validation + status labels are honest", () => {
  assert.ok(validateSubmission({ kind: "bug", title: "ab", body: "long enough body" }));
  assert.ok(validateSubmission({ kind: "update", title: "Fine title", body: "short" }));
  assert.equal(validateSubmission({ kind: "update", title: "Fine title", body: "long enough body" }), null);
  const sent = makeSubmission({ kind: "bug", title: "T", body: "B" }, "sent", 42, 1000);
  assert.equal(submissionStatusLabel(sent), "Sent to the team · ticket #42");
  const local = makeSubmission({ kind: "update", title: "T", body: "B" }, "device", undefined, 1000);
  assert.ok(submissionStatusLabel(local).startsWith("Saved on this device"));
});
