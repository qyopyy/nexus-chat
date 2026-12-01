import assert from "node:assert/strict";
import test from "node:test";
import { mapPanelStatus, matchPanelRelease, panelBotMessage, parsePanelCatalog, parseStoreLinks } from "./panelRelease.ts";

test("panel statuses follow pending, QC review, approved, then live", () => {
  assert.equal(mapPanelStatus("pending"), "pending");
  assert.equal(mapPanelStatus("pending_review"), "qc");
  assert.equal(mapPanelStatus("QC review"), "qc");
  assert.equal(mapPanelStatus("approved"), "approved");
  assert.equal(mapPanelStatus("sent_for_delivery"), "approved");
  assert.equal(mapPanelStatus("live"), "live");
  assert.equal(mapPanelStatus("draft"), null);
});

test("the bot message names the step and lists live store links", () => {
  const text = panelBotMessage({
    title: "Night Drive",
    stage: "live",
    stores: [{ name: "Spotify", url: "https://open.spotify.com/album/abc" }, { name: "Nope", url: "http://nope.example" }],
    presave: "https://nexusproject.cc/l/night-drive",
  });
  assert.match(text, /Night Drive is live/);
  assert.match(text, /Spotify: https:\/\/open\.spotify\.com\/album\/abc/);
  assert.match(text, /Pre-save: https:\/\/nexusproject\.cc\/l\/night-drive/);
  assert.doesNotMatch(text, /Nope/);
  assert.match(panelBotMessage({ title: "Night Drive", stage: "qc" }), /QC review/);
});

test("a panel catalog payload keeps titled releases that have a known status", () => {
  const rows = parsePanelCatalog({
    ok: true,
    data: { releases: [{ id: 4, title: "Night Drive", grid_status: "pending_review" }, { id: 5, title: "Sketch", grid_status: "draft" }] },
  });
  assert.deepEqual(rows, [{ id: "4", title: "Night Drive", stage: "qc" }]);
  assert.equal(matchPanelRelease(rows, "night drive")?.stage, "qc");
  assert.deepEqual(parseStoreLinks({ data: { records: [{ name: "Apple Music", live_url: "https://music.apple.com/album/1", status: "live" }, { name: "Deezer", live_url: "https://deezer.com/x", status: "processing" }] } }), [
    { name: "Apple Music", url: "https://music.apple.com/album/1" },
  ]);
});
