import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const manifest = JSON.parse(readFileSync(join(root, "public", "manifest.webmanifest"), "utf8")) as {
  name: string;
  short_name: string;
  display: string;
  icons: { src: string; sizes: string; purpose?: string }[];
};

test("PWA manifest installs as Nexus - Chat, not the stale PlayGTA name", () => {
  assert.equal(manifest.name, "Nexus - Chat");
  assert.equal(manifest.short_name, "Nexus");
  assert.doesNotMatch(JSON.stringify(manifest), /playgta/i);
  assert.equal(manifest.display, "standalone");
});

test("manifest icons are the Nexus set (192/512 + maskable) and exist on disk", () => {
  const bySize = new Map(manifest.icons.map((i) => [i.sizes, i]));
  assert.ok(bySize.has("192x192"), "192 icon present");
  assert.ok(bySize.has("512x512"), "512 icon present");
  assert.ok(manifest.icons.some((i) => i.purpose === "maskable"), "maskable icon present");
  for (const icon of manifest.icons) {
    assert.ok(existsSync(join(root, "public", icon.src.replace(/^\//, ""))), `${icon.src} exists`);
  }
  const svg = readFileSync(join(root, "public", "icon.svg"), "utf8");
  assert.match(svg, /Nexus/);
  assert.doesNotMatch(svg, /Gamepad/i);
});
