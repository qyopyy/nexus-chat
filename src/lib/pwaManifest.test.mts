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
  icons: { src: string; sizes: string; purpose?: string; type?: string }[];
};

test("PWA manifest installs as Nexus - Chat, not the stale PlayGTA name", () => {
  assert.equal(manifest.name, "Nexus - Chat");
  assert.equal(manifest.short_name, "Nexus");
  assert.doesNotMatch(JSON.stringify(manifest), /playgta/i);
  assert.equal(manifest.display, "standalone");
});

test("manifest icons are the Nexus set (large PNG + maskable) and exist on disk", () => {
  const png = manifest.icons.filter((i) => i.type === "image/png" || i.src.endsWith(".png"));
  assert.ok(png.length >= 1, "PNG icon present");
  assert.ok(png.every((i) => i.src === "/icon-1024.png"), "PNG icons use the Nexus artwork");
  assert.ok(manifest.icons.some((i) => i.purpose === "maskable"), "maskable icon present");
  for (const icon of manifest.icons) {
    assert.ok(existsSync(join(root, "public", icon.src.replace(/^\//, ""))), `${icon.src} exists`);
  }
  const svg = readFileSync(join(root, "public", "icon.svg"), "utf8");
  assert.match(svg, /Nexus/);
  assert.doesNotMatch(svg, /Gamepad/i);
});
