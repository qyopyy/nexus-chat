import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSnapCommand } from "./snapCommands.ts";

test("recognizes weather aliases and preserves multi-word city names", () => {
  for (const token of ["weather", "WHEATHER"]) {
    const cmd = parseSnapCommand(" /" + token + "  New York ");
    assert.equal(cmd?.command?.name, "weather");
    assert.equal(cmd?.args, "New York");
  }
});
test("distinguishes plain questions, incomplete commands and multiline writing prompts", () => {
  assert.equal(parseSnapCommand("a/b"), null);
  assert.equal(parseSnapCommand("/res")?.command, undefined);
  assert.equal(parseSnapCommand("/resize")?.command?.name, "resize");
  assert.equal(parseSnapCommand("/rewrite hello\nworld")?.args, "hello\nworld");
});
