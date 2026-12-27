import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CODE_MINUTES, cleanCode, codeMessage, formatCode, friendIds, invitable, isCode, joinProblem, readCode, readJoinAnswer, timeLeft } from "./dawJoinCode.ts";

test("cleanCode: whatever was typed or pasted comes out as at most six digits", () => {
  assert.equal(cleanCode("482913"), "482913");
  assert.equal(cleanCode("482 913"), "482913");
  assert.equal(cleanCode(" 482-913 "), "482913");
  assert.equal(cleanCode("code: 482913!"), "482913");
  assert.equal(cleanCode("4829"), "4829");
  assert.equal(cleanCode("48291399"), "482913", "a seventh digit is not kept");
  assert.equal(cleanCode("abc"), "");
  assert.equal(cleanCode(""), "");
  assert.equal(cleanCode(undefined as unknown as string), "");
  assert.equal(cleanCode("００７１２３"), "", "only the digits a keypad sends count");
});

test("isCode: exactly six digits", () => {
  assert.ok(isCode("000000"));
  assert.ok(isCode("482913"));
  for (const bad of ["", "48291", "4829133", "48291a", "482 913", " 482913"]) assert.ok(!isCode(bad), bad);
});

test("formatCode: two groups of three, as far as the digits go", () => {
  assert.equal(formatCode("482913"), "482 913");
  assert.equal(formatCode("007120"), "007 120", "leading zeros stay");
  assert.equal(formatCode("4829"), "482 9");
  assert.equal(formatCode("482"), "482");
  assert.equal(formatCode(""), "");
  assert.equal(formatCode("482-913"), "482 913");
});

test("timeLeft: minutes rounded up, seconds for the last minute and a half, and over means over", () => {
  const now = 1_000_000;
  assert.deepEqual(timeLeft(now + 15 * 60_000, now), { ms: 900_000, text: "15 min", over: false });
  assert.equal(timeLeft(now + 14 * 60_000 + 1, now).text, "15 min", "14 minutes and a bit is not yet 14");
  assert.equal(timeLeft(now + 91_000, now).text, "2 min");
  assert.equal(timeLeft(now + 90_000, now).text, "90 s");
  assert.equal(timeLeft(now + 1, now).text, "1 s");
  assert.deepEqual(timeLeft(now, now), { ms: 0, text: "", over: true });
  assert.ok(timeLeft(now - 5000, now).over);
  assert.ok(timeLeft(Number.NaN, now).over);
  assert.ok(timeLeft(now + 1000, Number.NaN).over);
});

test("readCode: a row becomes a code only while it is in force", () => {
  const now = Date.parse("2026-12-26T12:00:00Z");
  assert.deepEqual(readCode({ code: "482913", expires_at: "2026-12-26T12:15:00Z" }, now), { code: "482913", expiresAt: Date.parse("2026-12-26T12:15:00Z") });
  assert.equal(readCode({ code: "482913", expires_at: "2026-12-26T12:00:00Z" }, now), null, "the moment it runs out it is gone");
  assert.equal(readCode({ code: "482913", expires_at: "2026-12-26T11:00:00Z" }, now), null);
  assert.equal(readCode({ code: "48291", expires_at: "2026-12-26T12:15:00Z" }, now), null);
  assert.equal(readCode({ code: 482913, expires_at: "2026-12-26T12:15:00Z" }, now), null);
  assert.equal(readCode({ code: "482913", expires_at: "soon" }, now), null);
  assert.equal(readCode({ code: "482913" }, now), null);
  assert.equal(readCode(null, now), null);
  assert.equal(readCode("482913", now), null);
});

test("readJoinAnswer: only a clear ok with a song lets someone in", () => {
  const A = "aaaaaaaa-1111-4111-8111-111111111111";
  assert.deepEqual(readJoinAnswer([{ status: "ok", owner_id: A, project_id: "prj_1" }]), { status: "ok", ownerId: A, projectId: "prj_1" });
  assert.deepEqual(readJoinAnswer({ status: "ok", owner_id: A, project_id: "prj_1" }), { status: "ok", ownerId: A, projectId: "prj_1" }, "a single row works too");
  assert.equal(readJoinAnswer([{ status: "wrong", owner_id: null, project_id: null }]).status, "wrong");
  assert.equal(readJoinAnswer([{ status: "wait", owner_id: null, project_id: null }]).status, "wait");
  assert.equal(readJoinAnswer([{ status: "gone", owner_id: null, project_id: null }]).status, "gone");
  // an ok that names no song, an unknown word, nothing at all: never "ok"
  assert.equal(readJoinAnswer([{ status: "ok", owner_id: null, project_id: "prj_1" }]).status, "wrong");
  assert.equal(readJoinAnswer([{ status: "ok", owner_id: A, project_id: "" }]).status, "wrong");
  assert.equal(readJoinAnswer([{ status: "sure", owner_id: A, project_id: "prj_1" }]).status, "wrong");
  assert.equal(readJoinAnswer([]).status, "wrong");
  assert.equal(readJoinAnswer(null).status, "wrong");
  assert.equal(readJoinAnswer("ok").status, "wrong");
  assert.deepEqual(readJoinAnswer([{ status: "wait", owner_id: A, project_id: "prj_1" }]), { status: "wait", ownerId: "", projectId: "" }, "a refusal never carries a song");
});

test("joinProblem and codeMessage say what to do, with the real lifetime", () => {
  assert.match(joinProblem("wrong"), /No song has that code right now/);
  assert.match(joinProblem("wrong"), new RegExp(`${CODE_MINUTES} minutes`));
  assert.match(joinProblem("wait"), /Too many wrong codes/);
  assert.match(joinProblem("gone"), /deleted/);
  const msg = codeMessage("Night shift", "007120", "https://nexusproject.cc/daw/app");
  assert.match(msg, /“Night shift”/);
  assert.match(msg, /007 120/);
  assert.match(msg, /https:\/\/nexusproject\.cc\/daw\/app/);
  assert.match(msg, /Join with a code/);
  assert.match(codeMessage("  ", "482913", "x"), /“my song”/);
});

test("friendIds: the other person of each accepted friendship, once", () => {
  const me = "me", a = "a", b = "b", c = "c";
  const rows = [
    { requester_id: me, addressee_id: a, status: "accepted" },
    { requester_id: b, addressee_id: me, status: "accepted" },
    { requester_id: me, addressee_id: c, status: "pending" },
    { requester_id: a, addressee_id: me, status: "accepted" }, // the same person again
    { requester_id: b, addressee_id: c, status: "accepted" }, // not mine at all
    { requester_id: me, addressee_id: me, status: "accepted" },
  ];
  assert.deepEqual(friendIds(rows, me), [a, b]);
  assert.deepEqual(friendIds([], me), []);
});

test("invitable: friends not on the song yet, by name, narrowed by what was typed", () => {
  const friends = [
    { id: "1", name: "Zed", username: "zed" },
    { id: "2", name: "ann", username: "annie" },
    { id: "3", name: "Bob", username: "bobby" },
    { id: "4", name: "Ánna", username: "anna2" },
  ];
  assert.deepEqual(invitable(friends, []).map((f) => f.id), ["2", "4", "3", "1"], "case and accents do not decide the order");
  assert.deepEqual(invitable(friends, ["2", "1"]).map((f) => f.id), ["4", "3"]);
  assert.deepEqual(invitable(friends, [], "bo").map((f) => f.id), ["3"]);
  assert.deepEqual(invitable(friends, [], "@ANN").map((f) => f.id), ["2", "4"], "a username matches too, with or without the @");
  assert.deepEqual(invitable(friends, [], "nobody"), []);
  assert.equal(friends[0].id, "1", "the list handed in is left alone");
});

// The lifetime people are told and the one the database enforces are written in two places; keep them the same.
test("the database gives a code the lifetime the sheets promise, and keeps the rules that make six digits safe", () => {
  const sql = readFileSync(new URL("../../supabase/migrations/20270109000000_daw_join_codes.sql", import.meta.url), "utf8");
  assert.match(sql, new RegExp(`good_until timestamptz := now\\(\\) \\+ interval '${CODE_MINUTES} minutes'`));
  assert.match(sql, /check \(code ~ '\^\[0-9\]\{6\}\$'\)/, "six digits, enforced by the table");
  assert.match(sql, /grant select, delete on public\.daw_join_codes to authenticated/, "nobody inserts or updates a code directly");
  assert.doesNotMatch(sql, /grant[^;]*\binsert\b[^;]*on public\.daw_join_codes/);
  assert.match(sql, /tried_at > now\(\) - interval '15 minutes'\) >= 5/, "five wrong tries, then a wait");
  assert.match(sql, /revoke all on function public\.daw_join_by_code\(text\) from public, anon/);
  assert.match(sql, /revoke all on function public\.daw_create_join_code\(text\) from public, anon/);
});
