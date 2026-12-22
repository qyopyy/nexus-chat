import assert from "node:assert/strict";
import test from "node:test";
import { escapeHtml, exportFileName, formatChatHtml, formatChatTxt, type ExportMessage } from "./chatExport.ts";

const nameOf = (id: string) => ({ u1: "Martin", u2: "Bob <b>" })[id] ?? "Someone";
const msgs: ExportMessage[] = [
  { author_id: "u1", content: "hi & bye", created_at: "2026-01-01T10:00:00", reply_to_id: null, attachment_name: null, attachment_url: null },
  { author_id: "u2", content: "<script>alert(1)</script>", created_at: "2026-01-01T10:01:00", reply_to_id: "m1", attachment_name: "a&b.png", attachment_url: "https://x.co/a?x=1&y=2" },
];

test("exportFileName sanitizes and appends the extension", () => {
  assert.equal(exportFileName("My / Chat: stuff", "txt"), "My Chat stuff chat export.txt");
  assert.equal(exportFileName("", ".html"), "chat chat export.html");
  assert.equal(exportFileName("Team", "HTML"), "Team chat export.html");
});

test("formatChatTxt includes title, timestamps, authors, replies and attachments", () => {
  const txt = formatChatTxt(msgs, nameOf, "My Chat");
  assert.ok(txt.startsWith("Chat export: My Chat"));
  assert.ok(txt.includes("[2026-01-01 10:00:00] Martin:"));
  assert.ok(txt.includes("hi & bye"));
  assert.ok(txt.includes("(in reply to an earlier message)"));
  assert.ok(txt.includes("[Attachment: a&b.png — https://x.co/a?x=1&y=2]"));
});

test("formatChatHtml escapes content, names and URLs", () => {
  const html = formatChatHtml(msgs, nameOf, "My <Chat>");
  assert.ok(html.includes("<title>My &lt;Chat&gt; — chat export</title>"));
  assert.ok(!html.includes("<script>alert(1)</script>"));
  assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.ok(html.includes("Bob &lt;b&gt;"));
  assert.ok(html.includes('href="https://x.co/a?x=1&amp;y=2"'));
  assert.ok(html.includes("↩ in reply to an earlier message"));
  assert.equal(escapeHtml(`a&<>"'`), "a&amp;&lt;&gt;&quot;&#39;");
});
