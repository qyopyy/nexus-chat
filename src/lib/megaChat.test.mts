import assert from "node:assert/strict";
import test from "node:test";
import {
  diffCounts,
  diffLines,
  dueScheduledStatuses,
  folderNames,
  frequentEmojis,
  isQuietAt,
  jumpTargetForDate,
  memberIdsForConversation,
  messageDays,
  minutesUntilWeekday,
  parseBookmarkFolders,
  parseEditHistory,
  parseEmojiUsage,
  parsePinNotes,
  parseQuietMap,
  parseScheduledStatuses,
  pollResultsCsv,
  quoteCardText,
  recentEmojis,
  recordEditVersion,
  recordEmojiUse,
  savedExportText,
  setBookmarkFolder,
  summariseReactions,
  typingNames,
} from "./megaChat.ts";

test("edit versions append, dedupe identical content and cap", () => {
  let m = recordEditVersion({}, "a", "one", 1);
  m = recordEditVersion(m, "a", "one", 2);
  assert.equal(m.a.length, 1);
  m = recordEditVersion(m, "a", "two", 3);
  assert.deepEqual(m.a.map((v) => v.content), ["one", "two"]);
  for (let i = 0; i < 30; i++) m = recordEditVersion(m, "a", `v${i}`, 10 + i);
  assert.equal(m.a.length, 20);
});

test("parseEditHistory rejects malformed storage", () => {
  assert.deepEqual(parseEditHistory(null), {});
  assert.deepEqual(parseEditHistory("{nope"), {});
  assert.deepEqual(parseEditHistory('{"a":[{"content":1,"at":2}],"b":[{"content":"x","at":3}]}'), { b: [{ content: "x", at: 3 }] });
});

test("diffLines marks adds and deletes around common lines", () => {
  const d = diffLines("keep\nold\nend", "keep\nnew\nend");
  assert.deepEqual(d.map((x) => x.type), ["same", "del", "add", "same"]);
  assert.deepEqual(diffCounts(d), { added: 1, removed: 1 });
  assert.deepEqual(diffLines("same", "same"), [{ type: "same", text: "same" }]);
});

test("summariseReactions groups people per emoji, biggest first", () => {
  const s = summariseReactions([
    { emoji: "🔥", user_id: "u1" },
    { emoji: "🔥", user_id: "u2" },
    { emoji: "🔥", user_id: "u1" },
    { emoji: "❤️", user_id: "u3" },
  ]);
  assert.equal(s[0].emoji, "🔥");
  assert.equal(s[0].count, 2);
  assert.deepEqual(s[0].userIds, ["u1", "u2"]);
  assert.equal(s[1].count, 1);
});

test("quoteCardText formats a paste-ready quote", () => {
  const t = quoteCardText({ author: "Ada", content: "line1\nline2", when: "12:30" });
  assert.ok(t.startsWith("❝ Ada · 12:30"));
  assert.ok(t.includes("│ line1\n│ line2"));
});

test("jumpTargetForDate finds the first message of the day or later", () => {
  const msgs = [
    { id: "1", created_at: "2026-12-20T23:00:00" },
    { id: "2", created_at: "2026-12-21T09:00:00" },
    { id: "3", created_at: "2026-12-22T09:00:00" },
  ];
  assert.equal(jumpTargetForDate(msgs, "2026-12-21"), "2");
  assert.equal(jumpTargetForDate(msgs, "2026-12-25"), null);
  assert.deepEqual(messageDays(msgs), ["2026-12-22", "2026-12-21", "2026-12-20"]);
});

test("pollResultsCsv totals and escapes", () => {
  const csv = pollResultsCsv('Best "track"?', ["A", "B, the sequel"], [3, 1]);
  assert.ok(csv.startsWith('Poll: Best "track"?'));
  assert.ok(csv.includes('"A",3,75%'));
  assert.ok(csv.includes('"B, the sequel",1,25%'));
  assert.ok(csv.endsWith("Total,4,"));
});

test("quiet hours wrap past midnight", () => {
  const q = { enabled: true, startMin: 22 * 60, endMin: 7 * 60 };
  assert.equal(isQuietAt(q, new Date(2026, 11, 21, 23, 30)), true);
  assert.equal(isQuietAt(q, new Date(2026, 11, 22, 3, 0)), true);
  assert.equal(isQuietAt(q, new Date(2026, 11, 22, 12, 0)), false);
  assert.equal(isQuietAt({ ...q, enabled: false }, new Date(2026, 11, 21, 23, 30)), false);
  const day = { enabled: true, startMin: 9 * 60, endMin: 17 * 60 };
  assert.equal(isQuietAt(day, new Date(2026, 11, 21, 10, 0)), true);
  assert.equal(isQuietAt(day, new Date(2026, 11, 21, 18, 0)), false);
});

test("parseQuietMap clamps and validates", () => {
  const m = parseQuietMap('{"c1":{"enabled":true,"startMin":9999,"endMin":-5},"c2":{"startMin":"x"}}');
  assert.equal(m.c1.startMin, 1439);
  assert.equal(m.c1.endMin, 0);
  assert.equal(m.c2, undefined);
});

test("minutesUntilWeekday always lands in the future", () => {
  const mon9 = new Date(2026, 11, 21, 10, 0); // Monday 2026-12-21 10:00
  assert.equal(mon9.getDay(), 1);
  assert.equal(minutesUntilWeekday(mon9, 1, 9), 7 * 24 * 60 - 60);
  assert.equal(minutesUntilWeekday(mon9, 2, 9), 23 * 60);
  assert.equal(minutesUntilWeekday(new Date(2026, 11, 21, 8, 0), 1, 9), 60);
});

test("bookmark folders set, clear, list and round-trip", () => {
  let map = setBookmarkFolder({}, "m1", "Beats");
  map = setBookmarkFolder(map, "m2", "Ideas");
  map = setBookmarkFolder(map, "m3", "Beats");
  assert.deepEqual(folderNames(map), ["Beats", "Ideas"]);
  map = setBookmarkFolder(map, "m1", null);
  assert.equal(map.m1, undefined);
  assert.deepEqual(parseBookmarkFolders(JSON.stringify(map)), map);
  assert.deepEqual(parseBookmarkFolders("junk"), {});
});

test("savedExportText joins entries", () => {
  const t = savedExportText([{ author: "Ada", when: "Mon", content: "hi" }, { author: "Bo", when: "Tue", content: "yo" }]);
  assert.equal(t, "[Mon] Ada: hi\n\n[Tue] Bo: yo");
});

test("emoji usage frequents and recents", () => {
  let u = recordEmojiUse({}, "🔥", 1);
  u = recordEmojiUse(u, "❤️", 2);
  u = recordEmojiUse(u, "🔥", 3);
  assert.deepEqual(frequentEmojis(u, 2), ["🔥", "❤️"]);
  assert.deepEqual(recentEmojis(u, 2), ["🔥", "❤️"]);
  assert.deepEqual(parseEmojiUsage('{"🔥":{"count":2,"last":3},"x":{"count":"no"}}'), { "🔥": { count: 2, last: 3 } });
});

test("scheduled statuses split into due and pending", () => {
  const list = parseScheduledStatuses('[{"id":"1","text":"a","at":100},{"id":"2","text":"b","at":500},{"id":"3"}]');
  assert.equal(list.length, 2);
  const { due, pending } = dueScheduledStatuses(list, 300);
  assert.deepEqual(due.map((s) => s.id), ["1"]);
  assert.deepEqual(pending.map((s) => s.id), ["2"]);
});

test("pin notes parse and trim", () => {
  assert.deepEqual(parsePinNotes('{"a":"  hello  ","b":"","c":5}'), { a: "hello" });
  assert.deepEqual(parsePinNotes(null), {});
});

test("typingNames reads naturally for 0-4+ names", () => {
  assert.equal(typingNames([]), "");
  assert.equal(typingNames(["Ada"]), "Ada is typing");
  assert.equal(typingNames(["Ada", "Bo"]), "Ada and Bo are typing");
  assert.equal(typingNames(["Ada", "Bo", "Cy"]), "Ada, Bo and Cy are typing");
  assert.equal(typingNames(["Ada", "Bo", "Cy", "Di", "Ed"]), "Ada, Bo and 3 others are typing");
});

/* ── memberIdsForConversation (1.64.0 #185 fix) ─────────────────────── */

const memberSrc = {
  channels: {
    space1: [
      { id: "chan-general", space_id: "space1" },
      { id: "chan-dm-like", space_id: null },
    ],
    space2: [{ id: "chan-other", space_id: "space2" }],
  },
  spaceMembers: {
    space1: [{ user_id: "u1" }, { user_id: "u2" }],
    space2: [{ user_id: "u9" }],
  },
  chatList: [
    { id: "dm1", other_user_id: "u7" },
    { id: "chan-dm-like", other_user_id: "u8" },
    { id: "group1", other_user_id: null },
  ],
};

test("memberIdsForConversation: server channel lists its space members", () => {
  assert.deepEqual(memberIdsForConversation(memberSrc, "chan-general", ["u1", "u3"]), ["u1", "u2"]);
  assert.deepEqual(memberIdsForConversation(memberSrc, "chan-other", []), ["u9"]);
});

test("memberIdsForConversation: DM lists the partner plus read-receipt users, deduped", () => {
  assert.deepEqual(memberIdsForConversation(memberSrc, "dm1", ["u7", "u3"]), ["u7", "u3"]);
});

test("memberIdsForConversation: a channel without a space falls back to the chat branch", () => {
  assert.deepEqual(memberIdsForConversation(memberSrc, "chan-dm-like", ["u3"]), ["u8", "u3"]);
});

test("memberIdsForConversation: unknown conversation yields just the read-receipt users", () => {
  assert.deepEqual(memberIdsForConversation(memberSrc, "nope", ["u3"]), ["u3"]);
  assert.deepEqual(memberIdsForConversation(memberSrc, "group1", []), []);
});
