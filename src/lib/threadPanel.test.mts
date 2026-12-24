import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const source = readFileSync(join(root, "src", "components", "chat", "ThreadPanel.tsx"), "utf8");
const bubble = readFileSync(join(root, "src", "components", "chat", "MessageBubble.tsx"), "utf8");

test("ThreadPanel header and exit controls stay outside message-state rendering", () => {
  const headerStart = source.indexOf("data-thread-panel-header");
  const scrollStart = source.indexOf("data-thread-scroll-region");
  const composerStart = source.indexOf("data-thread-composer");

  assert.ok(headerStart >= 0, "thread header marker exists");
  assert.ok(scrollStart > headerStart, "header is rendered before the scroll region");
  assert.ok(composerStart > scrollStart, "composer stays after the scroll region");

  const beforeHeader = source.slice(0, headerStart);
  assert.ok(!beforeHeader.includes("{!root"), "no missing-root branch can suppress the header");
  assert.ok(!beforeHeader.includes("{root &&"), "no loaded-root branch can suppress the header");

  const header = source.slice(headerStart, scrollStart);
  assert.match(header, /className="flex shrink-0/);
  assert.match(header, /aria-label="Back to conversation"/);
  assert.match(header, /aria-label="Close thread"/);
  assert.equal((header.match(/onClick=\{onClose\}/g) ?? []).length, 2);
});

test("ThreadPanel reserves dynamic viewport and safe space on every screen", () => {
  assert.match(source, /h-dvh max-h-dvh/);
  assert.match(source, /pt-\[max\(3\.5rem,env\(safe-area-inset-top,0px\)\)\]/);
  assert.match(source, /pb-\[max\(0\.75rem,env\(safe-area-inset-bottom,0px\)\)\]/);
  assert.match(source, /sm:max-h-\[min\(86dvh,calc\(100dvh-3rem\)\)\]/);
  assert.match(source, /data-thread-root-card/);
  assert.match(source, /max-h-\[34dvh\][^"]*overflow-y-auto/);
  assert.match(source, /max-lg:landscape:max-h-\[48dvh\]/);
});

test("ThreadPanel keeps every exit path wired to the owner state", () => {
  assert.match(source, /e\.key === "Escape" && onClose\(\)/);
  assert.match(source, /<div[^>]*onClick=\{onClose\}/);
  assert.match(bubble, /onClose=\{\(\) => setThreadOpen\(false\)\}/);
});
