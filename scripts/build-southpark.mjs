// Builds the Vite game into public/southpark so the live site (and the IPA shell) serve it.
import { execSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const game = join(root, 'src/components/games/southpark');
const out = join(root, 'public/southpark');

execSync('npm install --no-audit --no-fund', { cwd: game, stdio: 'inherit' });
execSync('npm run build', { cwd: game, stdio: 'inherit' });
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(game, 'dist'), out, { recursive: true });
console.log('Fractured Stick published to public/southpark');
