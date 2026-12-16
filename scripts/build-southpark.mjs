// Builds the Vite game into public/southpark so the live site (and the IPA shell) serve it.
import { execSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const game = join(root, 'src/components/games/southpark');
const out = join(root, 'public/southpark');

// Vercel sets NODE_ENV=production, which makes npm skip devDependencies.
// The game typecheck and Vite build need typescript, vite, and @types/three.
execSync('npm install --no-audit --no-fund --include=dev', {
  cwd: game,
  stdio: 'inherit',
  env: { ...process.env, NODE_ENV: 'development' },
});
// The installed app opens /southpark/. Next.js redirects that to /southpark,
// so a relative ./assets URL would leave the game folder and 404. Absolute
// /southpark/ paths keep the scripts and styles on the live site. Desktop
// and native builds still use the default relative base.
execSync('npm run build -- --base /southpark/', { cwd: game, stdio: 'inherit' });
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(game, 'dist'), out, { recursive: true });
console.log('Fractured Stick published to public/southpark');
