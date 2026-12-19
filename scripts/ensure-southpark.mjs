// Keep /southpark/ playable without rebuilding the Vite game on every Vercel deploy.
// public/southpark is committed. Rebuild only when that bundle is missing or stale.
import { execSync } from 'node:child_process';
import { publishedSouthparkIsCurrent } from './southpark-bundle.mjs';

if (publishedSouthparkIsCurrent()) {
  console.log('Fractured Stick web bundle is current; skipping rebuild');
  process.exit(0);
}

console.log('Fractured Stick web bundle is missing or stale; rebuilding');
execSync('node scripts/build-southpark.mjs', { stdio: 'inherit' });
