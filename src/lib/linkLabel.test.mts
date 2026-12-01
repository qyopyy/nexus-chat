import assert from "node:assert/strict";
import test from "node:test";
import { linkLabel } from "./links.ts";

test("a profile link shows the @handle instead of the raw address", () => {
  assert.equal(linkLabel({ type: "website", url: "https://www.tiktok.com/@kcsiden" }), "@kcsiden");
  assert.equal(linkLabel({ type: "website", url: "https://www.tiktok.com/@kcsiden", label: "My page" }), "My page");
});
