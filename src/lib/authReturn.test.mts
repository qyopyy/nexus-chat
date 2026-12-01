import assert from "node:assert/strict";
import test from "node:test";
import { authRedirectTo, projectAuthOrigin } from "./authReturn.ts";

test("sign-in returns to the Nexus project domain", () => {
  assert.equal(projectAuthOrigin("nexusproject.cc", "https://nexusproject.cc"), "https://nexusproject.cc");
  assert.equal(projectAuthOrigin("bio.nexusproject.cc", "https://bio.nexusproject.cc"), "https://bio.nexusproject.cc");
  assert.equal(projectAuthOrigin("localhost", "http://localhost:3000"), "http://localhost:3000");
  assert.equal(authRedirectTo({ hostname: "nexusproject.cc", origin: "https://nexusproject.cc", pathname: "/login" }), "https://nexusproject.cc/");
  assert.equal(authRedirectTo({ hostname: "nexusproject.cc", origin: "https://nexusproject.cc", pathname: "/call/app" }), "https://nexusproject.cc/call/app");
});
