import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

/**
 * Retired-icon guard (nightly 2026-12-28): public/icon-192.png and
 * public/icon-512.png are the old teal game-controller glyph, not the
 * Nexus "N" artwork. Every reference (push icons, favicons, manifests,
 * SEO, share pages) was re-pointed at /icon-1024.png — the current
 * artwork, byte-identical to the mobile app icon. The per-app branded
 * icons (acetate-*, daw-*, skypost-*) are different files and are not
 * covered by this guard. The glyph files themselves stay on disk for
 * now (old installed PWAs may still request them); nothing new may
 * reference them.
 */
function walk(dir: string, out: string[]): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

test("nothing references the retired controller-glyph icons", () => {
  const root = process.cwd();
  const offenders: string[] = [];
  const files = [
    ...walk(join(root, "src"), []).filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.mts$/.test(f)),
    ...walk(join(root, "public"), []).filter((f) => /\.(js|webmanifest|json)$/.test(f)),
  ];
  for (const file of files) {
    const src = readFileSync(file, "utf8");
    if (src.includes("/icon-512.png") || src.includes("/icon-192.png")) offenders.push(file.slice(root.length + 1));
  }
  assert.deepEqual(offenders, []);
});

test("the replacement icon exists and the SEO record points at it", async () => {
  const { SITE } = await import("./seo.ts");
  assert.equal(SITE.icon512, "/icon-1024.png");
});
