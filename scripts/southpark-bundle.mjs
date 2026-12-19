// Shared helpers for the Fractured Stick web bundle served at /southpark/.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const gameDir = join(root, 'src/components/games/southpark');
export const outDir = join(root, 'public/southpark');
export const stampPath = join(outDir, 'source.sha256');

const SKIP_DIRS = new Set(['node_modules', 'dist', 'release', 'ios', 'android', '.git']);
const SKIP_FILES = new Set(['.DS_Store']);

function walk(dir, files = []) {
  for (const name of readdirSync(dir).sort()) {
    if (SKIP_DIRS.has(name) || SKIP_FILES.has(name)) continue;
    const path = join(dir, name);
    const stat = statSync(path);
    if (stat.isDirectory()) walk(path, files);
    else files.push(path);
  }
  return files;
}

/** Hash of the game sources and the web publish script. Lobby-only files still count so a stamp mismatch rebuilds. */
export function southparkSourceId() {
  const hash = createHash('sha256');
  const inputs = [
    ...walk(gameDir),
    join(root, 'scripts/build-southpark.mjs'),
    join(root, 'scripts/southpark-bundle.mjs'),
    join(root, 'scripts/ensure-southpark.mjs'),
  ];
  for (const file of inputs) {
    hash.update(relative(root, file));
    hash.update('\0');
    hash.update(readFileSync(file));
    hash.update('\0');
  }
  return hash.digest('hex');
}

export function publishedSouthparkIsCurrent() {
  if (!existsSync(join(outDir, 'index.html')) || !existsSync(stampPath)) return false;
  return readFileSync(stampPath, 'utf8').trim() === southparkSourceId();
}
