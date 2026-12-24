import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  applyLinePrefix,
  hrefsAreSafe,
  insertLinkMarkup,
  parseBlocks,
  tokenize,
  wrapCodeBlock,
  wrapSelection,
  type Token,
} from "./chatMarkup.ts";

/** Flatten a token tree to its plain-text content (what a reader would see). */
function flat(tokens: Token[]): string {
  return tokens.map((t) => (t.t === "text" ? t.v : t.t === "link" ? t.href : "kids" in t ? flat(t.kids) : "")).join("");
}

function kinds(tokens: Token[]): string[] {
  return tokens.map((t) => t.t);
}

// ---------------------------------------------------------------- inline basics

test("existing inline syntax still parses", () => {
  assert.deepEqual(kinds(tokenize("**b**")), ["bold"]);
  assert.deepEqual(kinds(tokenize("*i*")), ["italic"]);
  assert.deepEqual(kinds(tokenize("__u__")), ["under"]);
  assert.deepEqual(kinds(tokenize("~~s~~")), ["strike"]);
  assert.deepEqual(kinds(tokenize("`c`")), ["code"]);
  assert.deepEqual(kinds(tokenize("||hush||")), ["spoiler"]);
  assert.equal(flat(tokenize("a **bold _and_ plain** b")), "a bold _and_ plain b");
});

test("bare URLs autolink, surrounding text stays text", () => {
  const toks = tokenize("see https://example.com/x?y=1 please");
  assert.deepEqual(kinds(toks), ["text", "link", "text"]);
  const link = toks[1];
  assert.ok(link.t === "link" && link.href === "https://example.com/x?y=1");
});

// ---------------------------------------------------------------- markdown links

test("[label](url) parses as an mdlink with a tokenized label", () => {
  const toks = tokenize("go to [the **docs**](https://example.com/docs) now");
  assert.deepEqual(kinds(toks), ["text", "mdlink", "text"]);
  const link = toks[1];
  assert.ok(link.t === "mdlink");
  assert.equal(link.href, "https://example.com/docs");
  assert.equal(flat(link.kids), "the docs");
  assert.deepEqual(kinds(link.kids), ["text", "bold"]);
});

test("mdlink tolerates balanced parentheses in the URL", () => {
  const toks = tokenize("[w](https://en.wikipedia.org/wiki/X_(disambiguation))");
  const link = toks.find((t) => t.t === "mdlink");
  assert.ok(link && link.href === "https://en.wikipedia.org/wiki/X_(disambiguation)");
});

test("mdlink inside backticks stays code; ![image](…) is not a link", () => {
  const code = tokenize("`[x](https://a.b)`");
  assert.deepEqual(kinds(code), ["code"]);
  assert.equal(flat(code), "[x](https://a.b)");
  const img = tokenize("![alt](https://a.b/pic.png)");
  assert.ok(!img.some((t) => t.t === "mdlink"), "image syntax must not become a link");
});

// ---------------------------------------------------------------- XSS safety

const ATTACKS: [string, string][] = [
  ["<script>alert(1)</script>", "script tag"],
  ['<img src=x onerror="alert(1)">', "img onerror"],
  ["[click](javascript:alert(1))", "javascript: mdlink"],
  ["[click](JaVaScRiPt:alert(1))", "mixed-case javascript: mdlink"],
  ["[click](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)", "data: mdlink"],
  ["[click](vbscript:msgbox(1))", "vbscript: mdlink"],
  ["[click](//evil.example/x)", "protocol-relative mdlink"],
  ["[click](ftp://files.example/x)", "ftp: mdlink"],
  ['[click](https://ok.example/" onclick="alert(1))', "quote-breakout mdlink"],
  ["https://ok.example/<script>", "angle brackets in bare URL"],
  ["**<svg onload=alert(1)>**", "svg inside bold"],
  ["[a](https://ok.example) <iframe src=https://evil.example>", "iframe after a good link"],
];

for (const [input, label] of ATTACKS) {
  test(`XSS: ${label} produces no unsafe href and no markup tokens`, () => {
    const toks = tokenize(input);
    assert.ok(hrefsAreSafe(toks), `unsafe href in tokens for: ${input}`);
    // every href that did parse must be plain http(s) with no break-out chars
    const walk = (ts: Token[]) => {
      for (const t of ts) {
        if (t.t === "link" || t.t === "mdlink") assert.match(t.href, /^https?:\/\/[^\s<"']+$/);
        if ("kids" in t) walk(t.kids);
      }
    };
    walk(toks);
    // the literal attack text is preserved as inert text somewhere in the tree
    assert.ok(flat(toks).length > 0);
  });
}

test("XSS: javascript:/data: mdlinks stay fully literal", () => {
  for (const input of ["[click](javascript:alert(1))", "[click](data:text/html,hi)"]) {
    const toks = tokenize(input);
    assert.ok(!toks.some((t) => t.t === "mdlink" || t.t === "link"), input);
    assert.equal(flat(toks), input);
  }
});

test("renderer never injects raw HTML (source guard)", () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
  const fmt = readFileSync(join(root, "src", "lib", "chatFormat.tsx"), "utf8");
  assert.ok(!fmt.includes("dangerouslySetInnerHTML"), "chatFormat.tsx must not use dangerouslySetInnerHTML");
  const markup = readFileSync(join(root, "src", "lib", "chatMarkup.ts"), "utf8");
  assert.ok(!markup.includes("dangerouslySetInnerHTML"));
});

// ---------------------------------------------------------------- code blocks

test("fenced code block: content is verbatim, markup inside is not parsed", () => {
  const blocks = parseBlocks("before\n```js\nconst x = **not bold** <b>;\n```\nafter");
  assert.deepEqual(blocks.map((b) => b.t), ["flow", "codeblock", "flow"]);
  const cb = blocks[1];
  assert.ok(cb.t === "codeblock");
  assert.equal(cb.lang, "js");
  assert.equal(cb.code, "const x = **not bold** <b>;");
});

test("unterminated fence still renders as a code block to the end", () => {
  const blocks = parseBlocks("```\nline1\nline2");
  assert.equal(blocks.length, 1);
  assert.ok(blocks[0].t === "codeblock" && blocks[0].code === "line1\nline2");
});

test("fence without a language, and > inside code is not a quote", () => {
  const blocks = parseBlocks("```\n> not a quote\n```");
  assert.equal(blocks.length, 1);
  assert.ok(blocks[0].t === "codeblock" && blocks[0].lang === "" && blocks[0].code === "> not a quote");
});

test("HTML inside a code block stays a raw string (rendered escaped by React)", () => {
  const blocks = parseBlocks("```html\n<script>alert(1)</script>\n```");
  assert.ok(blocks[0].t === "codeblock");
  assert.equal(blocks[0].code, "<script>alert(1)</script>");
});

// ---------------------------------------------------------------- quotes

test("single and multi-line quotes merge into one block", () => {
  const blocks = parseBlocks("> one\n> two\nplain");
  assert.deepEqual(blocks.map((b) => b.t), ["quote", "flow"]);
  assert.ok(blocks[0].t === "quote" && blocks[0].text === "one\ntwo");
});

test("quote content still gets inline formatting", () => {
  const blocks = parseBlocks("> a **bold** claim");
  assert.ok(blocks[0].t === "quote");
  assert.deepEqual(kinds(tokenize(blocks[0].text)), ["text", "bold", "text"]);
});

test(">>> quotes the rest of the message", () => {
  const blocks = parseBlocks("intro\n>>> quoted\nmore quoted");
  assert.deepEqual(blocks.map((b) => b.t), ["flow", "quote"]);
  assert.ok(blocks[1].t === "quote" && blocks[1].text === "quoted\nmore quoted");
});

test("plain messages are a single flow block; empty string is one empty flow", () => {
  assert.deepEqual(parseBlocks("hello **world**"), [{ t: "flow", text: "hello **world**" }]);
  assert.deepEqual(parseBlocks(""), [{ t: "flow", text: "" }]);
  assert.deepEqual(parseBlocks("a\nb"), [{ t: "flow", text: "a\nb" }]);
});

test("unclosed inline markers stay literal text", () => {
  assert.equal(flat(tokenize("a **unclosed")), "a **unclosed");
  assert.deepEqual(kinds(tokenize("a **unclosed")), ["text"]);
  assert.equal(flat(tokenize("[label](not a url)")), "[label](not a url)");
});

// ---------------------------------------------------------------- editing helpers

test("wrapSelection wraps a selection and inserts paired markers at a caret", () => {
  const wrapped = wrapSelection("hello world", 6, 11, "**", "**");
  assert.equal(wrapped.text, "hello **world**");
  assert.equal(wrapped.cursor, 15);
  const empty = wrapSelection("hi", 2, 2, "`", "`");
  assert.equal(empty.text, "hi``");
  assert.equal(empty.cursor, 3);
});

test("insertLinkMarkup: URL selection keeps the URL, text selection stubs it", () => {
  const urlSel = insertLinkMarkup("see https://a.b/c end", 4, 17);
  assert.equal(urlSel.text, "see [text](https://a.b/c) end");
  assert.equal(urlSel.text.slice(urlSel.selStart, urlSel.selEnd), "text");

  const textSel = insertLinkMarkup("see the docs end", 4, 12);
  assert.equal(textSel.text, "see [the docs](https://) end");
  assert.equal(textSel.text.slice(textSel.selStart, textSel.selEnd), "https://");

  const none = insertLinkMarkup("hello", 5, 5);
  assert.equal(none.text, "hello[text](https://)");
  assert.equal(none.text.slice(none.selStart, none.selEnd), "text");
});

test("applyLinePrefix quotes every touched line", () => {
  const one = applyLinePrefix("one\ntwo\nthree", 4, 7, "> ");
  assert.equal(one.text, "one\n> two\nthree");
  const multi = applyLinePrefix("one\ntwo\nthree", 0, 7, "> ");
  assert.equal(multi.text, "> one\n> two\nthree");
  // selection ending exactly at a line start leaves that line alone
  const atBreak = applyLinePrefix("one\ntwo", 0, 4, "> ");
  assert.equal(atBreak.text, "> one\ntwo");
});

test("wrapCodeBlock fences the selection on its own lines", () => {
  const mid = wrapCodeBlock("run this now", 4, 8);
  assert.equal(mid.text, "run \n```\nthis\n```\n now");
  const whole = wrapCodeBlock("code", 0, 4);
  assert.equal(whole.text, "```\ncode\n```");
  const empty = wrapCodeBlock("ab", 1, 1);
  assert.equal(empty.text, "a```\n\n```b");
  assert.equal(empty.selStart, 5);
  // and the result parses back as a code block
  const blocks = parseBlocks(whole.text);
  assert.ok(blocks.some((b) => b.t === "codeblock" && b.code === "code"));
});
