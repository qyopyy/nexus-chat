import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { legacyNexusHtml, legacyWumpHtml } from "./legacyPages.ts";

const files = ["public/legacy/common.js", "public/legacy/wump.js", "public/legacy/nexus.js"];

test("iOS 12 scripts avoid syntax Safari 12 cannot parse", () => {
  for (const file of files) {
    const text = fs.readFileSync(file, "utf8");
    assert.equal(/\?\./.test(text), false, file);
    assert.equal(/\?\?/.test(text), false, file);
    assert.equal(text.includes("100dvh"), false, file);
    assert.equal(text.includes("replaceAll"), false, file);
  }
  const html = legacyWumpHtml() + legacyNexusHtml();
  assert.equal(html.includes("100dvh"), false);
  assert.match(legacyWumpHtml(), /\/legacy\/wump\.js/);
  assert.match(legacyNexusHtml(), /\/legacy\/nexus\.js/);
  assert.match(legacyWumpHtml(), /iPhone 5s/);
  assert.match(legacyNexusHtml(), /Encrypted messages/);
});
