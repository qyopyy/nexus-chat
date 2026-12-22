import assert from "node:assert/strict";
import test from "node:test";
import {
  buildStudioExport,
  orderPinned,
  parsePins,
  parseSessionNote,
  recentActivity,
  storageByKind,
  togglePin,
} from "./studioHome.ts";

test("recent activity merges sources newest-first and caps", () => {
  const items = recentActivity({
    videos: [{ title: "Old clip", created_at: "2026-12-01T00:00:00Z" }],
    releases: [{ title: "New drop", created_at: "2026-12-20T00:00:00Z", status: "live" }],
    files: [{ name: "beat.wav", created_at: "2026-12-10T00:00:00Z" }],
  });
  assert.deepEqual(items.map((i) => i.source), ["release", "drive", "video"]);
  assert.ok(items[0]!.text.includes("New drop"));
  assert.ok(items[0]!.text.includes("live"));
  assert.equal(recentActivity({ videos: [], releases: [], files: [] }).length, 0);
});

test("storage by kind groups with the auto-sort classifier", () => {
  const rows = storageByKind([
    { name: "song.mp3", mime: "audio/mpeg", bytes: 100 },
    { name: "vocal stem.wav", mime: "audio/wav", bytes: 300, kind: "stem" },
    { name: "cover.png", mime: "image/png", bytes: 50 },
    { name: "contract.pdf", mime: "application/pdf", bytes: 50 },
    { name: "project.als", mime: "", bytes: 200 },
  ]);
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.equal(byId["Music"]!.bytes, 100);
  assert.equal(byId["Stems"]!.bytes, 300);
  assert.equal(byId["Photos"]!.count, 1);
  assert.equal(byId["Docs"]!.count, 1);
  assert.equal(byId["Other"]!.bytes, 200);
  assert.equal(rows[0]!.id, "Stems"); // largest first
  assert.equal(rows.reduce((a, r) => a + r.pct, 0) >= 99, true);
});

test("pins parse, toggle and order projects", () => {
  assert.deepEqual(parsePins(null), []);
  assert.deepEqual(parsePins('["a", 3, "b"]'), ["a", "b"]);
  assert.deepEqual(togglePin(["a"], "b"), ["b", "a"]);
  assert.deepEqual(togglePin(["b", "a"], "b"), ["a"]);
  const ordered = orderPinned([{ id: "x" }, { id: "y" }, { id: "z" }], ["z", "x"]);
  assert.deepEqual(ordered.map((o) => o.id), ["z", "x", "y"]);
});

test("session note parses defensively", () => {
  assert.deepEqual(parseSessionNote(null), { text: "", at: 0 });
  assert.deepEqual(parseSessionNote("{bad"), { text: "", at: 0 });
  assert.deepEqual(parseSessionNote('{"text":"mix notes","at":5}'), { text: "mix notes", at: 5 });
});

test("studio export payload is versioned and complete", () => {
  const out = buildStudioExport({
    exportedAt: "2026-12-22T00:00:00.000Z",
    pins: ["p1"],
    note: { text: "n", at: 1 },
    eq: { preset: "flat", on: true, gains: [0, 0] },
    headphoneProfile: "airpods-pro",
    activity: [],
    storage: [],
  });
  assert.equal(out.export, "nexus-studio-data");
  assert.deepEqual(out.pinned_acetate_projects, ["p1"]);
});
