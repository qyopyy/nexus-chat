import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_FILTER_WORDS,
  STATUS_META,
  WELCOME_TEMPLATES,
  dataExportManifest,
  formatBytes,
  moderationDigest,
  overallStatus,
  renderWelcome,
  statusWidgetText,
  testWordFilter,
  welcomeCheck,
} from "./nightlyAdmin.ts";

const baseDigest = {
  openReports: 0,
  oldestReportHours: 1,
  actionsToday: 0,
  actionsByKind: {},
  topReasons: [],
  slaBreaches: 0,
  activeStaff: 2,
};

test("moderationDigest: calm headline below thresholds", () => {
  const d = moderationDigest({ ...baseDigest, openReports: 2 }, "2026-12-22");
  assert.match(d.headline, /calm/);
  assert.ok(d.text.startsWith(d.headline));
  assert.equal(d.text, d.lines.join("\n"));
});

test("moderationDigest: normal / busy / critical thresholds", () => {
  assert.match(moderationDigest({ ...baseDigest, openReports: 5 }, "d").headline, /normal/);
  assert.match(moderationDigest({ ...baseDigest, openReports: 20 }, "d").headline, /busy/);
  assert.match(moderationDigest({ ...baseDigest, openReports: 4, slaBreaches: 1 }, "d").headline, /busy/);
  assert.match(moderationDigest({ ...baseDigest, openReports: 50 }, "d").headline, /critical/);
  assert.match(moderationDigest({ ...baseDigest, slaBreaches: 3 }, "d").headline, /critical/);
});

test("moderationDigest: text contains top reason, sorted desc, and action kinds", () => {
  const d = moderationDigest(
    {
      ...baseDigest,
      openReports: 7,
      actionsToday: 9,
      actionsByKind: { warn: 3, mute: 6 },
      topReasons: [
        { reason: "spam", count: 2 },
        { reason: "harassment", count: 5 },
      ],
    },
    "2026-12-22",
  );
  assert.ok(d.text.includes("harassment: 5"));
  assert.ok(d.text.indexOf("harassment") < d.text.indexOf("spam: 2"));
  assert.ok(d.text.includes("mute 6"));
  assert.ok(d.text.includes("Actions today: 9"));
});

test("WELCOME_TEMPLATES: at least 4 templates using the documented variables", () => {
  assert.ok(WELCOME_TEMPLATES.length >= 4);
  for (const t of WELCOME_TEMPLATES) {
    assert.ok(t.id && t.name && t.body.includes("{name}") && t.body.includes("{server}"));
  }
});

test("renderWelcome replaces all variables and uses defaults for optional ones", () => {
  const out = renderWelcome(WELCOME_TEMPLATES[0].body, { name: "Alex", server: "Nexus Chat" });
  assert.ok(out.includes("Alex"));
  assert.ok(out.includes("Nexus Chat"));
  assert.ok(!/\{(name|server|rules|channels)\}/.test(out));
  const custom = renderWelcome("Hi {name} on {server}, see {rules}, chat in {channels}", {
    name: "Bo",
    server: "Hub",
    rules: "#conduct",
    channels: "#lobby",
  });
  assert.equal(custom, "Hi Bo on Hub, see #conduct, chat in #lobby");
});

test("welcomeCheck flags leftover variables, empty and over-long bodies", () => {
  assert.equal(welcomeCheck("Hello and welcome!").ok, true);
  const leftover = welcomeCheck("Hi {name}, welcome!");
  assert.equal(leftover.ok, false);
  assert.ok(leftover.warnings.some((w) => w.includes("{name}")));
  assert.equal(welcomeCheck("   ").ok, false);
  assert.equal(welcomeCheck("x".repeat(1001)).ok, false);
  assert.equal(welcomeCheck("x".repeat(1000)).ok, true);
});

test("testWordFilter: high severity blocks and masks the word", () => {
  const r = testWordFilter("click this scamlink now", DEFAULT_FILTER_WORDS);
  assert.equal(r.verdict, "block");
  assert.equal(r.hits.length, 1);
  assert.equal(r.hits[0].word, "scamlink");
  assert.equal(r.hits[0].severity, "high");
  assert.equal(r.hits[0].index, 11);
  assert.equal(r.masked, "click this ******** now");
});

test("testWordFilter: low severity reviews, no hits is clean", () => {
  const low = testWordFilter("that is a SpamWord here", DEFAULT_FILTER_WORDS);
  assert.equal(low.verdict, "review");
  assert.equal(low.masked, "that is a ******** here");
  const clean = testWordFilter("a perfectly fine message", DEFAULT_FILTER_WORDS);
  assert.equal(clean.verdict, "clean");
  assert.deepEqual(clean.hits, []);
  assert.equal(clean.masked, "a perfectly fine message");
});

test("testWordFilter: whole-word only, no substring hits", () => {
  const r = testWordFilter("spamwordy and unscamlink", DEFAULT_FILTER_WORDS);
  assert.equal(r.verdict, "clean");
  assert.deepEqual(r.hits, []);
});

test("overallStatus: worst wins (outage > degraded > maintenance > operational)", () => {
  assert.equal(overallStatus([]), "operational");
  assert.equal(overallStatus([{ name: "API", state: "operational" }]), "operational");
  assert.equal(
    overallStatus([
      { name: "API", state: "operational" },
      { name: "Chat", state: "maintenance" },
    ]),
    "maintenance",
  );
  assert.equal(
    overallStatus([
      { name: "API", state: "maintenance" },
      { name: "Chat", state: "degraded" },
    ]),
    "degraded",
  );
  assert.equal(
    overallStatus([
      { name: "API", state: "degraded" },
      { name: "Chat", state: "outage" },
    ]),
    "outage",
  );
});

test("statusWidgetText includes overall status, services and updated label", () => {
  const text = statusWidgetText(
    [
      { name: "API", state: "operational" },
      { name: "Chat", state: "outage" },
    ],
    "2026-12-22 00:10 CET",
  );
  assert.ok(text.includes(STATUS_META.outage.label));
  assert.ok(text.includes(STATUS_META.outage.emoji));
  assert.ok(text.includes("API: Operational"));
  assert.ok(text.includes("Chat: Outage"));
  assert.ok(text.includes("2026-12-22 00:10 CET"));
  assert.equal(Object.keys(STATUS_META).length, 4);
});

test("formatBytes: documented rounding (one decimal, trailing .0 removed)", () => {
  assert.equal(formatBytes(0), "0 B");
  assert.equal(formatBytes(500), "500 B");
  assert.equal(formatBytes(1024), "1 KB");
  assert.equal(formatBytes(1536), "1.5 KB");
  assert.equal(formatBytes(2_500_000), "2.4 MB");
});

test("dataExportManifest sorts by bytes desc, prettifies labels and totals", () => {
  const m = dataExportManifest([
    { key: "nexus:profile", bytes: 500 },
    { key: "nexus:chat-history", bytes: 2500 },
    { key: "nexus:mediaFiles", bytes: 1500 },
  ]);
  assert.deepEqual(
    m.files.map((f) => f.key),
    ["nexus:chat-history", "nexus:mediaFiles", "nexus:profile"],
  );
  assert.equal(m.files[0].label, "Chat history");
  assert.equal(m.files[1].label, "Media files");
  assert.equal(m.totalBytes, 4500);
  assert.ok(m.text.includes("Chat history"));
  assert.ok(m.text.includes(formatBytes(4500)));
});
