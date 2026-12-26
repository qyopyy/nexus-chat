import { test } from "node:test";
import assert from "node:assert/strict";
import { SPOILER_MARK, hasWords, plainMessage, type PlainMode } from "./messagePlain.ts";
import { parseBlocks, tokenize, type Token } from "./chatMarkup.ts";

const EMOJI = "<:fire:123e4567-e89b-12d3-a456-426614174000>";

test("plainMessage: the words a reader sees, without the markup", () => {
  assert.equal(plainMessage("**Hello** *there* __you__ ~~all~~ `npm test`"), "Hello there you all npm test");
  assert.equal(plainMessage("{c:red}Piros{/c} és {c:#00ff00}zöld{/c}, {rainbow}szivárvány{/rainbow} {ghost}halk{/ghost}"), "Piros és zöld, szivárvány halk");
  assert.equal(plainMessage(`nice ${EMOJI} one`), "nice one");
  assert.equal(plainMessage("> quoted line\n> second\nreply"), "quoted line\nsecond\nreply");
  assert.equal(plainMessage(">>> the rest\nof it"), "the rest\nof it");
  assert.equal(plainMessage("{c:#ff0000}first\nsecond{/c}"), "first\nsecond");
  assert.equal(plainMessage("  spaced   out \n\n\n lines  "), "spaced out\n\n\nlines");
  assert.equal(plainMessage("a\r\nb"), "a\nb");
  assert.equal(plainMessage(""), "");
  assert.equal(plainMessage(null), "");
});

test("plainMessage: links and code depend on what the words are for", () => {
  const s = "see [the studio](https://nexusproject.cc/daw/app) or https://nexusproject.cc now";
  assert.equal(plainMessage(s, "read"), "see the studio or https://nexusproject.cc now");
  assert.equal(plainMessage(s, "speak"), "see the studio or link now");
  assert.equal(plainMessage(s, "detect"), "see the studio or now");
  const code = "run this:\n```js\nconst a = 1;\n```\nthanks `a lot`";
  assert.equal(plainMessage(code, "read"), "run this:\nconst a = 1;\nthanks a lot");
  assert.equal(plainMessage(code, "speak"), "run this:\ncode\nthanks a lot");
  assert.equal(plainMessage(code, "detect"), "run this:\n\nthanks");
});

test("plainMessage: text set to vanish goes nowhere, and a spoiler stays hidden", () => {
  for (const mode of ["read", "speak", "detect"] as PlainMode[]) {
    assert.equal(plainMessage("Meet me at {v:30}the secret place{/v} tonight", mode), "Meet me at tonight", mode);
    assert.equal(plainMessage("{v:5m}all of it\nvanishes{/v}", mode), "", mode);
  }
  assert.equal(plainMessage("the killer is ||the butler||!", "read"), `the killer is ${SPOILER_MARK}!`);
  assert.equal(plainMessage("the killer is ||the butler||!", "speak"), "the killer is !");
  assert.equal(plainMessage("the killer is ||the butler||!", "detect"), "the killer is !");
  // Nested: a spoiler inside bold is still a spoiler; bold inside a vanish span still vanishes.
  assert.equal(plainMessage("**so ||secret|| it is**", "speak"), "so it is");
  assert.equal(plainMessage("{v:10}**gone** too{/v} kept", "read"), "kept");
});

test("hasWords: something to translate or read, not only links, pictures and marks", () => {
  assert.equal(hasWords("ok"), true);
  assert.equal(hasWords("Szia!"), true);
  assert.equal(hasWords("https://example.com/some/words-here"), false);
  assert.equal(hasWords("👍👍"), false);
  assert.equal(hasWords("12:30"), false);
  assert.equal(hasWords(EMOJI), false);
  assert.equal(hasWords("{v:10}secret words{/v}"), false);
  assert.equal(hasWords("||hidden words||"), false);
  assert.equal(hasWords("```\nlet words = 1\n```"), false);
  assert.equal(hasWords(""), false);
  assert.equal(hasWords(null), false);
});

/** The same thing built from the app's own parser: what plainMessage has to agree with. */
function viaParser(source: string, mode: PlainMode): string {
  const flat = (tokens: Token[]): string =>
    tokens
      .map((t) => {
        switch (t.t) {
          case "text":
            return t.v;
          case "link":
            return mode === "read" ? t.href : mode === "speak" ? " link " : " ";
          case "emoji":
            return " ";
          case "vanish":
            return "";
          case "spoiler":
            return mode === "read" ? SPOILER_MARK : " ";
          case "code":
            return mode === "detect" ? " " : flat(t.kids);
          default:
            return flat(t.kids);
        }
      })
      .join("");
  return parseBlocks(source)
    .map((b) => (b.t === "codeblock" ? (mode === "read" ? b.code : mode === "speak" ? "code" : "") : flat(tokenize(b.text))))
    .join("\n")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .trim();
}

test("plainMessage agrees with the message parser the app renders with", () => {
  const samples = [
    "plain words, nothing else",
    "**bold** *italic* __under__ ~~strike~~ ||spoiler|| `code`",
    "**bold with *italic* inside** and __under ~~strike~~__",
    "5 * 3 * 2 = 30 and a_b_c and __init__",
    "{c:red}red{/c} {c:#abcdef}hex{/c} {c:nosuch}grey{/c}",
    "{rainbow}all {c:blue}the{/c} colours{/rainbow} {ghost}quiet{/ghost}",
    "{v:30}gone in thirty{/v} stays {v:5m}gone in five{/v} {v:1h}gone{/v}",
    "{v:30}two\nlines{/v}\nafter",
    "[label](https://example.com/a_(b)) and ![not a link](https://example.com/x.png)",
    "bare https://example.com/path?x=1, then text. And https://second.example/end.",
    "[**bold** label](https://example.com) ||[hidden link](https://example.com)||",
    `emoji ${EMOJI}${EMOJI} twice <a:wave:123e4567-e89b-12d3-a456-426614174000>`,
    "> one quoted line\nreply under it\n> another quote\n> and more",
    ">>> everything\nafter this\nis quoted **too**",
    "```\nplain fence\n```",
    "before\n```ts\nconst x: number = 1; // **not bold**\n```\nafter **bold**",
    "```\nunclosed fence\nstill code",
    "line one\n\n\nline four   with   blanks  ",
    "unbalanced **bold and {c:red}colour and ||spoiler and `code",
    "{c:red}unclosed colour",
    "tabs\tand\u00a0nbsp",
    "",
  ];
  for (const s of samples) {
    for (const mode of ["read", "speak", "detect"] as PlainMode[]) {
      assert.equal(plainMessage(s, mode), viaParser(s, mode), `${mode}: ${JSON.stringify(s)}`);
    }
  }
});
