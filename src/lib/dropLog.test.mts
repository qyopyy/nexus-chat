import assert from "node:assert/strict";
import test from "node:test";
import { DROP_LOG_CAP, clearDropLog, loadDropLog, loadDropPins, sortPinnedFirst, syncDropLog, toggleDropPin, type DropLogRow, type KeyValueStore } from "./dropLog.ts";

function memStore(): KeyValueStore {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
}

const NOW = Date.parse("2026-12-24T12:00:00Z");
const LIVE = "2026-12-25T12:00:00Z";
const GONE = "2026-12-23T12:00:00Z";

function row(id: string, over: Partial<DropLogRow> = {}): DropLogRow {
  return { id, name: `${id}.zip`, bytes: 1024, created_at: "2026-12-24T10:00:00Z", expires_at: LIVE, claimed_at: null, ...over };
}

test("pins toggle on and off and persist", () => {
  const s = memStore();
  assert.deepEqual(loadDropPins(s), []);
  assert.deepEqual(toggleDropPin("a", s), ["a"]);
  assert.deepEqual(toggleDropPin("b", s), ["b", "a"]);
  assert.deepEqual(toggleDropPin("a", s), ["b"]);
  assert.deepEqual(loadDropPins(s), ["b"]);
});

test("sortPinnedFirst floats pinned rows without disturbing the rest", () => {
  const rows = [{ id: "1" }, { id: "2" }, { id: "3" }, { id: "4" }];
  assert.deepEqual(
    sortPinnedFirst(rows, ["3", "1"]).map((r) => r.id),
    ["3", "1", "2", "4"]
  );
  assert.deepEqual(
    sortPinnedFirst(rows, []).map((r) => r.id),
    ["1", "2", "3", "4"]
  );
});

test("sync folds the three hub lists into one history with honest statuses", () => {
  const s = memStore();
  const log = syncDropLog(
    {
      incoming: [row("in1")],
      received: [row("in2")],
      sent: [row("out1"), row("out2", { claimed_at: "2026-12-24T11:00:00Z" })],
    },
    NOW,
    s,
  );
  const byId = Object.fromEntries(log.map((e) => [e.id, e]));
  assert.equal(byId["in1"].status, "waiting");
  assert.equal(byId["in1"].dir, "in");
  assert.equal(byId["in2"].status, "saved");
  assert.equal(byId["out1"].status, "sent");
  assert.equal(byId["out2"].status, "opened");
  assert.equal(log.length, 4);
});

test("a drop that expires unsaved becomes 'expired'; a saved one keeps its outcome", () => {
  const s = memStore();
  syncDropLog({ incoming: [row("gone", { expires_at: GONE })], received: [row("kept", { expires_at: GONE })], sent: [] }, NOW, s);
  const byId = Object.fromEntries(loadDropLog(s).map((e) => [e.id, e]));
  assert.equal(byId["gone"].status, "expired");
  assert.equal(byId["kept"].status, "saved");
});

test("statuses never regress across syncs (saved stays saved when the row leaves the lists)", () => {
  const s = memStore();
  syncDropLog({ incoming: [], received: [row("x")], sent: [] }, NOW, s);
  const log = syncDropLog({ incoming: [], received: [], sent: [] }, NOW, s);
  assert.equal(log.find((e) => e.id === "x")?.status, "saved");
});

test("history is capped and clearable", () => {
  const s = memStore();
  const many = Array.from({ length: DROP_LOG_CAP + 15 }, (_, i) => row(`r${i}`, { created_at: new Date(NOW - i * 1000).toISOString() }));
  const log = syncDropLog({ incoming: many, received: [], sent: [] }, NOW, s);
  assert.equal(log.length, DROP_LOG_CAP);
  clearDropLog(s);
  assert.deepEqual(loadDropLog(s), []);
});
