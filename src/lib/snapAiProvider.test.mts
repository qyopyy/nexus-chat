import test from "node:test";
import assert from "node:assert/strict";
import { snapProviderRequest } from "./snapAiProvider.ts";

const error = (code: string, retry: string) => Response.json({error: {code, type: "rate_limit_error"}}, {status:429, headers:{"Retry-After":retry}});
test("a quota error keeps its billing diagnosis even with a retry header", async () => {
  let calls = 0;
  const r = await snapProviderRequest(async () => { calls++; return error("insufficient_quota","0"); }, new AbortController().signal);
  assert.equal(calls,1);
  assert.equal(r.status,503);
  assert.match((await r.json()).error,/billing/);
});
test("a brief rate limit is retried and returns the original answer", async () => {
  let calls = 0;
  const r = await snapProviderRequest(async () => ++calls === 1 ? error("slow_down","0.1") : Response.json({answer:"Hi"}), new AbortController().signal);
  assert.equal(calls,2);
  assert.equal((await r.json()).answer,"Hi");
});
test("long waits are passed to the caller without a retry", async () => {
  let calls = 0;
  const r = await snapProviderRequest(async () => { calls++; return error("rate_limit_exceeded","45"); }, new AbortController().signal);
  assert.equal(calls,1);
  assert.equal(r.headers.get("retry-after"),"45");
});
