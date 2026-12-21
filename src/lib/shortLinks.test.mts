import { test } from "node:test";
import assert from "node:assert/strict";
import {
  generateShortCode,
  isShortCode,
  isShortLinksSetupPending,
  mergeShortLinks,
  shortLinkUrl,
  validateShortUrl,
  type LocalShortLink,
} from "./shortLinks.ts";

test("codes are deterministic with a seeded rand and stay in the alphabet", () => {
  assert.equal(generateShortCode(() => 0), "aaaaaaa");
  assert.equal(generateShortCode(() => 0.999999), "9999999");
  let i = 0;
  const seq = [0.02, 0.2, 0.4, 0.6, 0.8, 0.99, 0.5];
  const code = generateShortCode(() => seq[i++ % seq.length]);
  assert.equal(code.length, 7);
  assert.ok(isShortCode(code));
  assert.ok(!/[01lIO]/.test(code), "codes avoid look-alike characters");
  assert.equal(generateShortCode(() => Number.NaN), "aaaaaaa", "a broken rand still yields a code");
});

test("isShortCode accepts codes and rejects share tokens / junk", () => {
  assert.ok(isShortCode("aB3xY9z"));
  assert.ok(isShortCode("abcde"));
  assert.ok(!isShortCode("abcd"));
  assert.ok(!isShortCode("a".repeat(11)));
  assert.ok(!isShortCode("0123456789abcdef0123"), "long hex vault share tokens are not short codes");
  assert.ok(!isShortCode("has space"));
  assert.ok(!isShortCode("slash/x"));
  assert.ok(!isShortCode(null));
  assert.ok(!isShortCode(42));
});

test("validateShortUrl accepts http(s), adds a scheme, rejects abuse", () => {
  assert.deepEqual(validateShortUrl("https://drive.google.com/file/d/abc/view?usp=sharing"), {
    ok: true,
    url: "https://drive.google.com/file/d/abc/view?usp=sharing",
  });
  assert.deepEqual(validateShortUrl("example.com/some/page"), { ok: true, url: "https://example.com/some/page" });
  assert.deepEqual(validateShortUrl("http://example.com/a"), { ok: true, url: "http://example.com/a" });
  for (const bad of [
    "",
    "   ",
    "javascript:alert(1)",
    "data:text/html;base64,AAAA",
    "file:///etc/passwd",
    "ftp://example.com/x",
    "https://user:pass@example.com/x",
    "not a url at all",
    "https://nexusproject.cc/s/aB3xY9z",
    `https://example.com/${"x".repeat(2100)}`,
  ]) {
    assert.equal(validateShortUrl(bad).ok, false, `should reject: ${bad.slice(0, 40)}`);
  }
});

test("shortLinkUrl joins origin and code without double slashes", () => {
  assert.equal(shortLinkUrl("aB3xY9z", "https://nexusproject.cc"), "https://nexusproject.cc/s/aB3xY9z");
  assert.equal(shortLinkUrl("aB3xY9z", "https://nexusproject.cc/"), "https://nexusproject.cc/s/aB3xY9z");
});

test("setup-pending detection matches a missing table, not other errors", () => {
  assert.ok(isShortLinksSetupPending({ code: "42P01", message: "relation \"public.short_links\" does not exist" }));
  assert.ok(isShortLinksSetupPending({ code: "PGRST205", message: "Could not find the table 'public.short_links' in the schema cache" }));
  assert.ok(!isShortLinksSetupPending({ code: "23505", message: "duplicate key" }));
  assert.ok(!isShortLinksSetupPending(new Error("network down")));
  assert.ok(!isShortLinksSetupPending(null));
});

test("mergeShortLinks lets server rows (with clicks) win and keeps local-only rows", () => {
  const local: LocalShortLink[] = [
    { code: "aB3xY9z", url: "https://old.example", clicks: 0, createdAt: 5, synced: false },
    { code: "zzTop42", url: "https://local.example", clicks: 0, createdAt: 4, synced: false },
  ];
  const merged = mergeShortLinks(local, [
    { id: "1", code: "aB3xY9z", url: "https://new.example", clicks: 12, created_at: "2026-12-21T00:00:00Z" },
  ]);
  assert.equal(merged.length, 2);
  assert.deepEqual(merged[0], { code: "aB3xY9z", url: "https://new.example", clicks: 12, createdAt: Date.parse("2026-12-21T00:00:00Z"), synced: true });
  assert.equal(merged[1].code, "zzTop42");
  assert.equal(merged[1].synced, false);
});
