import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { needsSecondStep } from "./mfaRule.ts";

const root = join(import.meta.dirname, "..", "..");
// The stick-figure game is a bundle of its own with its own builds; everything else is one app per window.
const skip = [join("src", "components", "games", "southpark")];

function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (skip.includes(relative(root, path)) || name === "vendor" || name === "node_modules") continue;
    if (statSync(path).isDirectory()) files(path, out);
    else if (/\.(ts|tsx|mjs)$/.test(name)) out.push(path);
  }
  return out;
}
const sources = [...files(join(root, "src")), ...files(join(root, "public", "presave")), ...files(join(root, "public", "drop"))].map((path) => ({ path: relative(root, path), text: readFileSync(path, "utf8") }));

test("signing out ends this app's session, unless it says it ends more", () => {
  assert.ok(sources.length > 200, "the sources were found");
  // Supabase signs the account out of every app and device when no scope is given.
  const bare = sources.filter((s) => /\bauth\s*\.\s*signOut\(\s*\)/.test(s.text)).map((s) => s.path);
  assert.deepEqual(bare, []);
  const everywhere = sources.filter((s) => /signOut\(\s*\{\s*scope:\s*["'](global|others)["']/.test(s.text)).map((s) => s.path);
  assert.deepEqual(everywhere.sort(), [join("src", "components", "daw", "DawPrivacy.tsx"), join("src", "components", "modals", "MoreSettings.tsx")], "the two buttons that say so");
});

test("a password is only typed into the app's own session on the sign-in screens", () => {
  // signInWithPassword replaces the session with one that hasn't passed the second step: to ask whether a password is
  // right, passwordCheck.ts uses a session of its own.
  const where = sources.filter((s) => /\.auth\.signInWithPassword\(/.test(s.text)).map((s) => s.path.split(/[\\/]/).pop());
  assert.deepEqual(where.sort(), ["AuthScreen.tsx", "DawSignIn.tsx", "LinkBioAuth.tsx", "app.mjs", "passwordCheck.ts"]);
});

test("the second step is asked for whenever the session hasn't passed it", () => {
  assert.equal(needsSecondStep({ currentLevel: "aal1", nextLevel: "aal2" }), true);
  assert.equal(needsSecondStep({ currentLevel: "aal2", nextLevel: "aal2" }), false, "passed");
  assert.equal(needsSecondStep({ currentLevel: "aal1", nextLevel: "aal1" }), false, "an account without a second step");
  assert.equal(needsSecondStep({ currentLevel: null, nextLevel: null }), false, "nobody is signed in");
  assert.equal(needsSecondStep(null), false);
  const asks = readFileSync(join(root, "src", "lib", "mfa.ts"), "utf8");
  assert.match(asks, /return needsSecondStep\(await mfaAssurance\(\)\);/, "nothing on the device can skip it");
});
