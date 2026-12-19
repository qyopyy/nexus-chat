import assert from "node:assert/strict";
import test from "node:test";
import { filterSwitchItems, scoreSwitch, type SwitchItem } from "./quickSwitch.ts";

const items: SwitchItem[] = [
  { id: "1", kind: "chat", title: "Maya", subtitle: "see you later" },
  { id: "2", kind: "channel", title: "general", subtitle: "Nexus HQ" },
  { id: "3", kind: "friend", title: "Martin", subtitle: "@martin" },
  { id: "4", kind: "hub", title: "Wump", subtitle: "map" },
];

test("quick switch ranks exact and prefix matches first", () => {
  assert.equal(scoreSwitch("maya", "Maya"), 100);
  assert.ok(scoreSwitch("gen", "general") > scoreSwitch("hq", "general", "Nexus HQ"));
  assert.deepEqual(
    filterSwitchItems(items, "may").map((row) => row.title),
    ["Maya"],
  );
});

test("empty query keeps a short default list", () => {
  assert.equal(filterSwitchItems(items, "", 2).length, 2);
});
