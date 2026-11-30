import test from "node:test";
import assert from "node:assert/strict";
import { cutListText, uniqueCutTitle } from "./untitledCuts.ts";

test("new cuts get a free title", () => {
  assert.equal(uniqueCutTitle([]), "New cut");
  assert.equal(uniqueCutTitle(["New cut", "new cut 2"]), "New cut 3");
});

test("cut list text", () => {
  assert.equal(cutListText([]), "No cuts");
  assert.match(cutListText([{ title: "Demo", track_count: 2, listen_count: 4 }]), /Demo — 2 tracks, 4 listens/);
});
