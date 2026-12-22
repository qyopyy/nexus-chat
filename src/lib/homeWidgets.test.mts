import { test } from "node:test";
import assert from "node:assert/strict";
import { buildWidgetSnapshot, founderStatRows, snapshotJson, uptimeText, type ChatLite } from "./homeWidgets.ts";

const T = Date.parse("2026-12-22T12:00:00Z");
const chat = (id: string, at: string | null, msg: string | null = "hi"): ChatLite => ({ id, kind: "dm", name: null, other_user_id: "u-" + id, last_message_at: at, last_message: msg });

test("widget snapshot: newest 5 chats, unread totals, no invented rows", () => {
  const chats = [
    chat("a", "2026-12-22T11:00:00Z"),
    chat("b", "2026-12-22T11:30:00Z"),
    chat("c", null), // no activity and no unread → excluded
    chat("d", "2026-12-22T10:00:00Z"),
    chat("e", "2026-12-22T11:45:00Z"),
    chat("f", "2026-12-22T09:00:00Z"),
    chat("g", "2026-12-22T08:00:00Z"),
  ];
  const snap = buildWidgetSnapshot(chats, { a: 2, b: 0, e: 3 }, (c) => "Chat " + c.id, T);
  assert.equal(snap.version, 1);
  assert.equal(snap.totalUnread, 5);
  assert.deepEqual(snap.chats.map((c) => c.id), ["e", "b", "a", "d", "f"]);
  assert.equal(snap.chats[0].unread, 3);
  assert.ok(snapshotJson(snap).includes('"totalUnread":5'));
});

test("founder rows: real numbers formatted, missing sources are —, requests always —", () => {
  const rows = founderStatRows({ totalUsers: 30, onlineUsers: 3, messagesToday: 69, totalMessages: 5182, signupsToday: 0, processUptimeSec: 90061, db: "ok" });
  const byLabel = Object.fromEntries(rows.map((r) => [r.label, r.value]));
  assert.equal(byLabel["Users"], "30");
  assert.equal(byLabel["Messages today"], "69");
  assert.equal(byLabel["Server uptime"], "1 d 1 h");
  assert.equal(byLabel["Requests today"], "—"); // daily-stats is token/server-only; never invented
  assert.equal(byLabel["Database"], "OK");
  const empty = founderStatRows(null);
  assert.ok(empty.every((r) => r.value === "—"));
  assert.equal(uptimeText(null), "—");
  assert.equal(uptimeText(300), "5 min");
});
