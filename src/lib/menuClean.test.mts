import assert from "node:assert/strict";
import test from "node:test";
import { filterMenuItems, groupMenuItems, pinnedFirst, togglePin, type MenuItemDef } from "./menuClean.ts";

const items: MenuItemDef[] = [
  { id: "friends", label: "Friends", group: "people", keywords: "people dm" },
  { id: "share", label: "Share & Drop", group: "create", keywords: "file drop send" },
  { id: "power", label: "Power Desk", group: "tools", keywords: "kanban plan flashcards" },
  { id: "convert", label: "Video converter", group: "tools", keywords: "mov mp4 video" },
  { id: "playgta", label: "PlayGTA", group: "play", keywords: "game city" },
];

test("menu search matches labels and keywords", () => {
  assert.deepEqual(filterMenuItems(items, "mp4").map((i) => i.id), ["convert"]);
  assert.deepEqual(filterMenuItems(items, "kanban").map((i) => i.id), ["power"]);
  assert.equal(filterMenuItems(items, "").length, items.length);
  assert.equal(filterMenuItems(items, "zzz").length, 0);
});

test("menu groups keep a stable order and drop empty groups", () => {
  const groups = groupMenuItems(items);
  assert.deepEqual(groups.map((g) => g.id), ["people", "create", "tools", "play"]);
  assert.equal(groups[2].items.length, 2);
});

test("pinned favourites come first and toggling caps the list", () => {
  const { pinned, rest } = pinnedFirst(items, ["convert", "friends", "missing"]);
  assert.deepEqual(pinned.map((i) => i.id), ["convert", "friends"]);
  assert.equal(rest.length, 3);
  assert.deepEqual(togglePin(["a", "b"], "a"), ["b"]);
  assert.deepEqual(togglePin(["a", "b"], "c", 2), ["b", "c"]);
});
