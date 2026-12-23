import { test } from "node:test";
import assert from "node:assert/strict";
import {
  botMessageContent,
  botToScript,
  decodeBot,
  evaluateBot,
  evaluateEvent,
  makeBot,
  matchTrigger,
  parseBotToken,
  renderTemplate,
  scriptToBot,
  BOT_LIMITS,
  type BotDef,
} from "./aiBots.ts";

const bot = (rules: { trigger: unknown; action: unknown }[], extra: Partial<BotDef> = {}): BotDef => {
  const b = makeBot({ name: "Testy", authorName: "Martin", rules });
  assert.ok(b);
  return { ...b, ...extra };
};

test("template renderer: variables, random, unknown tokens untouched", () => {
  const out = renderTemplate("Hi {user}, you said “{message}” at {time}", { user: "Martin", message: "hello", now: new Date(2026, 11, 22, 21, 5) });
  assert.ok(out.startsWith("Hi Martin, you said “hello” at "));
  assert.equal(renderTemplate("{random:a|b|c}", { user: "", message: "", pick: () => 2 }), "c");
  assert.equal(renderTemplate("{random:only}", { user: "", message: "", pick: () => 0 }), "only");
  assert.equal(renderTemplate("keep {unknown} as-is", { user: "", message: "" }), "keep {unknown} as-is");
  assert.equal(renderTemplate("{date}", { user: "", message: "", now: new Date(2026, 0, 3) }), new Date(2026, 0, 3).toLocaleDateString());
});

test("trigger matching: keyword modes + commands", () => {
  assert.equal(matchTrigger({ kind: "keyword", text: "hello", match: "contains" }, "say Hello there"), true);
  assert.equal(matchTrigger({ kind: "keyword", text: "hello", match: "exact" }, "say hello"), false);
  assert.equal(matchTrigger({ kind: "keyword", text: "hello", match: "exact" }, "HELLO"), true);
  assert.equal(matchTrigger({ kind: "keyword", text: "gm", match: "starts" }, "gm everyone"), true);
  assert.equal(matchTrigger({ kind: "keyword", text: "gm", match: "starts" }, "a gm"), false);
  assert.equal(matchTrigger({ kind: "command", name: "dice" }, "!dice 20"), true);
  assert.equal(matchTrigger({ kind: "command", name: "dice" }, "dice"), false);
  assert.equal(matchTrigger({ kind: "command", name: "dice" }, "!dicey"), false);
  assert.equal(matchTrigger({ kind: "schedule", minutes: 30 }, "!dice"), false);
  assert.equal(matchTrigger({ kind: "join" }, "anything"), false);
});

test("engine: reply flow + first match wins", () => {
  const b = bot([
    { trigger: { kind: "keyword", text: "hi", match: "contains" }, action: { kind: "reply", template: "Hi {user}!" } },
    { trigger: { kind: "keyword", text: "hi", match: "contains" }, action: { kind: "coin" } },
  ]);
  const state = { lastAt: 0 };
  const out = evaluateBot(b, { text: "hi there", authorName: "Zoe", authorIsBot: false, fromSelf: false, now: 10_000 }, state);
  assert.deepEqual(out, { kind: "say", text: "Hi Zoe!" });
  assert.equal(state.lastAt, 10_000);
});

test("engine: loop guard — never answers bots or itself", () => {
  const b = bot([{ trigger: { kind: "keyword", text: "hi", match: "contains" }, action: { kind: "reply", template: "yo" } }]);
  const state = { lastAt: 0 };
  assert.equal(evaluateBot(b, { text: "hi", authorName: "OtherBot", authorIsBot: true, fromSelf: false, now: 10_000 }, state), null);
  assert.equal(evaluateBot(b, { text: "hi", authorName: "Testy", authorIsBot: true, fromSelf: true, now: 20_000 }, state), null);
  assert.equal(state.lastAt, 0); // guard rejections never consume the rate-limit slot
});

test("engine: rate limit — one response per 3s per bot", () => {
  const b = bot([{ trigger: { kind: "keyword", text: "hi", match: "contains" }, action: { kind: "reply", template: "yo" } }]);
  const state = { lastAt: 0 };
  assert.ok(evaluateBot(b, { text: "hi", authorName: "Zoe", authorIsBot: false, fromSelf: false, now: 10_000 }, state));
  assert.equal(evaluateBot(b, { text: "hi", authorName: "Zoe", authorIsBot: false, fromSelf: false, now: 10_000 + BOT_LIMITS.rateLimitMs - 1 }, state), null);
  assert.ok(evaluateBot(b, { text: "hi", authorName: "Zoe", authorIsBot: false, fromSelf: false, now: 10_000 + BOT_LIMITS.rateLimitMs }, state));
  const off = bot([{ trigger: { kind: "keyword", text: "hi", match: "contains" }, action: { kind: "reply", template: "yo" } }], { enabled: false });
  assert.equal(evaluateBot(off, { text: "hi", authorName: "Zoe", authorIsBot: false, fromSelf: false, now: 99_000 }, { lastAt: 0 }), null);
});

test("engine: event triggers fire via evaluateEvent only", () => {
  const b = bot([
    { trigger: { kind: "join" }, action: { kind: "reply", template: "Welcome {user}!" } },
    { trigger: { kind: "schedule", minutes: 30 }, action: { kind: "reply", template: "Half-hour check-in" } },
  ]);
  const state = { lastAt: 0 };
  assert.deepEqual(evaluateEvent(b, "join", state, { user: "Zoe", now: 10_000 }), { kind: "say", text: "Welcome Zoe!" });
  assert.deepEqual(evaluateEvent(b, "schedule", { lastAt: 0 }, { now: 10_000 }), { kind: "say", text: "Half-hour check-in" });
});

test("script: round-trip blocks ⇄ text", () => {
  const b = bot([
    { trigger: { kind: "keyword", text: "hello", match: "contains" }, action: { kind: "reply", template: "Hi {user}!" } },
    { trigger: { kind: "command", name: "dice" }, action: { kind: "dice", sides: 20 } },
    { trigger: { kind: "schedule", minutes: 30 }, action: { kind: "reply", template: "Check-in" } },
    { trigger: { kind: "join" }, action: { kind: "poll", question: "New here?", options: ["Yes", "No"] } },
  ]);
  const script = botToScript(b);
  const parsed = scriptToBot(script, { name: "Testy", authorName: "Martin" });
  assert.deepEqual(parsed.errors, []);
  assert.ok(parsed.bot);
  assert.equal(parsed.bot.rules.length, 4);
  assert.deepEqual(parsed.bot.rules[0].trigger, { kind: "keyword", text: "hello", match: "contains" });
  assert.deepEqual(parsed.bot.rules[1].action, { kind: "dice", sides: 20 });
  assert.equal(botToScript(parsed.bot), script);
});

test("script validator: rejects code, network and unknown verbs with line errors", () => {
  const bad = [
    'when keyword "x" contains\neval("alert(1)")',
    'when keyword "x" contains\nfetch("https://example.com")',
    'when keyword "x" contains\nreply "${7*7}"',
    "when keyword \"x\" contains\nwhile (true) reply \"x\"",
    'dance "now"',
    'reply "orphan action"',
    'when keyword "x" contains',
    'when teleport "mars"\nreply "hi"',
  ];
  for (const src of bad) {
    const r = scriptToBot(src, { name: "T", authorName: "M" });
    assert.equal(r.bot, null, src);
    assert.ok(r.errors.length > 0, src);
  }
  const good = scriptToBot('when command !coin\ncoin\n\nwhen every 15m\nappinfo version', { name: "T", authorName: "M" });
  assert.deepEqual(good.errors, []);
  assert.equal(good.bot?.rules.length, 2);
});

test("sharing: token round-trip revalidates and imports disabled + sandboxed", () => {
  const b = bot([{ trigger: { kind: "keyword", text: "hi", match: "contains" }, action: { kind: "reply", template: "yo" } }], { scope: "server", spaceId: "sp1", enabled: true });
  const content = botMessageContent(b);
  assert.ok(content);
  const token = parseBotToken(`check this ${content}`);
  assert.ok(token);
  const back = decodeBot(token);
  assert.ok(back);
  assert.equal(back.enabled, false);
  assert.equal(back.scope, "sandbox");
  assert.equal(back.spaceId, undefined);
  assert.equal(decodeBot("not-a-token"), null);
  assert.equal(decodeBot(""), null);
});

test("template renderer: inserted values are never re-expanded or $-corrupted (regression)", () => {
  // $& / $' in a replacement STRING used to be interpreted as patterns.
  assert.equal(renderTemplate("{user}", { user: "$&", message: "" }), "$&");
  assert.equal(renderTemplate("cost: {message}", { user: "", message: "$5 and $'" }), "cost: $5 and $'");
  // A message echoing {time}/{user} via {message} must stay literal —
  // chained replaces used to expand tokens inside inserted values.
  const out = renderTemplate("{message}", { user: "Zoe", message: "it is {time} and I am {user}" });
  assert.equal(out, "it is {time} and I am {user}");
  assert.equal(renderTemplate("{user}", { user: "{message}", message: "secret" }), "{message}");
});

test("trigger matching: empty keyword never fires, whitespace is normalised (regression)", () => {
  assert.equal(matchTrigger({ kind: "keyword", text: "", match: "contains" }, "anything at all"), false);
  assert.equal(matchTrigger({ kind: "keyword", text: "", match: "starts" }, "anything"), false);
  assert.equal(matchTrigger({ kind: "keyword", text: "", match: "exact" }, ""), false);
  assert.equal(matchTrigger({ kind: "keyword", text: "good morning", match: "contains" }, "say  good\t morning  all"), true);
  assert.equal(matchTrigger({ kind: "keyword", text: "good morning", match: "exact" }, "good   morning"), true);
});

test("engine: templates render the message time, and empty replies stay silent (regression)", () => {
  const b = bot([{ trigger: { kind: "keyword", text: "time", match: "exact" }, action: { kind: "reply", template: "at {time}" } }]);
  const at = new Date(2026, 5, 15, 9, 30).getTime();
  const out = evaluateBot(b, { text: "time", authorName: "Zoe", authorIsBot: false, fromSelf: false, now: at }, { lastAt: 0 });
  assert.equal(out?.kind, "say");
  if (out?.kind === "say") assert.equal(out.text, `at ${new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`);
  // A builder DRAFT (unsanitised, held in component state) can hold a
  // whitespace template even though makeBot would drop it — build one raw.
  const base = bot([{ trigger: { kind: "keyword", text: "hi", match: "contains" }, action: { kind: "reply", template: "x" } }]);
  const draft: BotDef = { ...base, rules: [{ id: "r-0", trigger: { kind: "keyword", text: "hi", match: "contains" }, action: { kind: "reply", template: "   " } }] };
  assert.equal(evaluateBot(draft, { text: "hi", authorName: "Zoe", authorIsBot: false, fromSelf: false, now: 50_000 }, { lastAt: 0 }), null);
});

test("script validator: real line numbers, quoted words allowed, disguised code rejected (regression)", () => {
  // Line numbers used to be bi*3+li+1 approximations — with several blank
  // lines the reported line pointed at the wrong place.
  const src = ['when keyword "a" contains', 'reply "ok"', "", "", "", 'when keyword "b" contains', 'dance "now"'].join("\n");
  const r = scriptToBot(src, { name: "T", authorName: "M" });
  assert.equal(r.bot, null);
  assert.ok(r.errors.some((e) => e.startsWith("Line 7:")), r.errors.join(" | "));
  // Ordinary words inside quoted literals are NOT code.
  const legit = scriptToBot('when keyword "http" contains\nreply "fetch it while you can"', { name: "T", authorName: "M" });
  assert.deepEqual(legit.errors, []);
  assert.equal(legit.bot?.rules.length, 1);
  // …but ${…} is rejected even inside quotes, and zero-width-disguised
  // code outside quotes is still caught after invisible chars are stripped.
  assert.equal(scriptToBot('when keyword "x" contains\nreply "${7*7}"', { name: "T", authorName: "M" }).bot, null);
  assert.equal(scriptToBot('when keyword "x" contains\nev​al("hi")', { name: "T", authorName: "M" }).bot, null);
  // A lone-\r separated second statement can't hide on one line.
  assert.equal(scriptToBot('when keyword "x" contains\rreply "hi"; coin', { name: "T", authorName: "M" }).bot, null);
});

test("sanitiser: limits enforced, junk dropped", () => {
  const b = makeBot({
    name: "X".repeat(100),
    authorName: "M",
    rules: [
      { trigger: { kind: "command", name: "BAD NAME!" }, action: { kind: "reply", template: "x" } }, // invalid command → rule dropped
      { trigger: { kind: "schedule", minutes: 1 }, action: { kind: "reply", template: "x" } }, // below min interval → dropped
      { trigger: { kind: "keyword", text: "ok", match: "contains" }, action: { kind: "dice", sides: 99999 } }, // sides clamped
    ],
  });
  assert.ok(b);
  assert.equal(b.name.length, 40);
  assert.equal(b.rules.length, 1);
  assert.deepEqual(b.rules[0].action, { kind: "dice", sides: 1000 });
  assert.equal(makeBot({ name: "Empty", authorName: "M", rules: [] }), null);
});
