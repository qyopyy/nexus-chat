import test from "node:test";
import assert from "node:assert/strict";
import { PROJECT_LINKS, PROJECT_VERSION, linksFor } from "./projectCatalog.ts";

test("the project update has a version and one row per tool", () => {
  assert.equal(PROJECT_VERSION, "1.19.0");
  assert.equal(new Set(PROJECT_LINKS.map((item) => item.href)).size, PROJECT_LINKS.length);
  assert.ok(linksFor("Supabase").length >= 8);
  assert.ok(linksFor("Vercel").some((item) => item.href === "/project/digest"));
});
