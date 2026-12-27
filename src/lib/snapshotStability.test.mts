import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

/**
 * Source guard for the React error #185 crash family (hotfixes 1.57.1 and
 * 1.72.1, audit 2026-12-24).
 *
 * React's useSyncExternalStore compares snapshots with Object.is. A
 * getSnapshot that fabricates a fresh array/object on every read — e.g.
 * `() => loadList()` where loadList builds a new [] each call, or a
 * `?? []` fallback — reports a "changed" snapshot on every check, so
 * React re-renders forever and throws #185 ("Maximum update depth
 * exceeded"). FollowingCard's loadFollows did exactly that and crashed
 * the app on load for every user until 1.72.1 cached the snapshot.
 *
 * The full-codebase audit of 2026-12-24 found no other unstable site:
 * every remaining snapshot returns a primitive, a module-level cached
 * value, or a shared empty/default constant. This guard pins that
 * reviewed state so the pattern cannot silently return:
 *
 *  1. Every useSyncExternalStore call site in src/ must appear verbatim
 *     (whitespace-normalized) in the allowlist below. Adding, removing
 *     or editing a call site fails here until a human re-reviews the
 *     new snapshot for reference stability and updates the list.
 *  2. No snapshot argument (getSnapshot / getServerSnapshot) may contain
 *     a fresh-construction token (array/object literal, .filter/.map/…,
 *     Object.values/…, ?? [] / ?? {}, spread, new Map/Set/Array).
 *  3. The named getters used as snapshots must keep their caching
 *     shape: module-level cache variable, shared empty constant, or a
 *     primitive return type.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

function* walk(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.(mts|ts|tsx)$/.test(name)) yield p;
  }
}

/** Drop block comments and full-line // or * comments so prose mentions
 *  of useSyncExternalStore are not mistaken for call sites. */
function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((line) => {
      const t = line.trimStart();
      return !t.startsWith("//") && !t.startsWith("*");
    })
    .join("\n");
}

/** Extract every useSyncExternalStore(...) call, whitespace-normalized,
 *  using a string-aware balanced-delimiter scan. */
function extractCalls(src: string): string[] {
  const calls: string[] = [];
  const re = /useSyncExternalStore\s*\(/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    let depth = 0;
    let str: string | null = null;
    let i = m.index + m[0].length - 1;
    for (; i < src.length; i++) {
      const c = src[i];
      if (str) {
        if (c === "\\") i++;
        else if (c === str) str = null;
        continue;
      }
      if (c === "'" || c === '"' || c === "`") {
        str = c;
        continue;
      }
      if (c === "(" || c === "{" || c === "[") depth++;
      else if (c === ")" || c === "}" || c === "]") {
        depth--;
        if (depth === 0) break;
      }
    }
    calls.push(src.slice(m.index, i + 1).replace(/\s+/g, " ").trim());
  }
  return calls;
}

/** Split a call's argument list on top-level commas. */
function splitArgs(call: string): string[] {
  const inner = call.slice(call.indexOf("(") + 1, call.lastIndexOf(")"));
  const args: string[] = [];
  let depth = 0;
  let str: string | null = null;
  let start = 0;
  for (let i = 0; i < inner.length; i++) {
    const c = inner[i];
    if (str) {
      if (c === "\\") i++;
      else if (c === str) str = null;
      continue;
    }
    if (c === "'" || c === '"' || c === "`") {
      str = c;
      continue;
    }
    if (c === "(" || c === "{" || c === "[") depth++;
    else if (c === ")" || c === "}" || c === "]") depth--;
    else if (c === "," && depth === 0) {
      args.push(inner.slice(start, i).trim());
      start = i + 1;
    }
  }
  const tail = inner.slice(start).trim();
  if (tail) args.push(tail);
  return args;
}

function collectCallSites(): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const file of walk(join(root, "src"))) {
    const calls = extractCalls(stripComments(readFileSync(file, "utf8")));
    if (calls.length) out[relative(root, file)] = calls;
  }
  return out;
}

/**
 * The reviewed allowlist — every useSyncExternalStore call site in src/
 * as of the 2026-12-24 audit, in source order per file. Each entry was
 * verified to return a primitive, a module-cached value, or a shared
 * constant. If this test fails because you added or changed a call
 * site, review the new snapshot for Object.is stability first, then
 * update this list.
 */
const ALLOWLIST: Record<string, string[]> = {
  // 1.104.0: pendingSendsSnapshot returns the module queue array, whose
  // identity changes only when the queue mutates (send/undo/flush assign
  // a fresh array); the server snapshot is a module constant.
  "src/components/chat/Composer.tsx": [
    "useSyncExternalStore(subscribePendingSends, pendingSendsSnapshot, pendingSendsServerSnapshot)",
  ],
  "src/components/chat/ChatHeader.tsx": [
    "useSyncExternalStore(subscribeChatPrivacy, () => isSeenHidden(conversationId), () => false)",
    "useSyncExternalStore(subscribeFollows, () => isFollowing(conversationId), () => false)",
    "useSyncExternalStore(subscribeGroupPhotos, () => cachedGroupPhoto(conversationId), () => null)",
    "useSyncExternalStore( subscribeChatWallpapers, () => getChatWallpaper(conversationId), () => null, )",
  ],
  "src/components/chat/GroupInfoSheet.tsx": [
    "useSyncExternalStore(subscribeGroupPhotos, () => cachedGroupPhoto(conversationId), () => null)",
  ],
  "src/components/chat/MessageList.tsx": [
    "useSyncExternalStore( subscribeChatWallpapers, () => getChatWallpaper(conversationId), () => null, )",
  ],
  "src/components/layout/HomeCards.tsx": [
    "useSyncExternalStore(subscribeFollows, loadFollows, () => EMPTY_FOLLOWS)",
  ],
  "src/components/layout/StaffNotices.tsx": [
    "useSyncExternalStore( (cb) => { listeners.add(cb); return () => listeners.delete(cb); }, () => unreadCache, () => 0, )",
  ],
  "src/components/space/ServerHub.tsx": [
    "useSyncExternalStore(subscribeRoleIcons, () => cachedRoleIcon(spaceId, userId), () => null)",
  ],
  "src/components/ui/RoleIconBadge.tsx": [
    "useSyncExternalStore( subscribeRoleIcons, () => cachedRoleIcon(spaceId, userId), () => null, )",
  ],
  "src/lib/driveSettingsStore.ts": [
    "useSyncExternalStore(subscribe, getDriveSettings, () => DEFAULT_DRIVE_SETTINGS)",
  ],
  "src/lib/snapPrefsStore.ts": ["useSyncExternalStore(subscribe, getPrefs, () => DEFAULT_PREFS)"],
  "src/lib/snapSocialNet.ts": ["useSyncExternalStore(subscribe, getSocial, () => DEFAULT_SOCIAL)"],
};

test("every useSyncExternalStore call site matches the reviewed allowlist", () => {
  const found = collectCallSites();
  const total = Object.values(found).reduce((n, calls) => n + calls.length, 0);
  assert.equal(total, 14, `expected 14 reviewed call sites, found ${total} — re-review and update the allowlist`);
  assert.deepEqual(
    found,
    ALLOWLIST,
    "a useSyncExternalStore call site was added, removed or changed — verify its snapshot returns a stable reference (primitive, module cache or shared constant), then update ALLOWLIST",
  );
});

const FABRICATION_TOKENS: [RegExp, string][] = [
  [/=>\s*[[{]/, "arrow returning an array/object literal"],
  [/=>\s*\(\s*\{/, "arrow returning an object literal"],
  [/\.(filter|map|flatMap|slice|reduce)\s*\(/, "array transform that builds a fresh array"],
  [/Object\.(values|keys|entries)\s*\(/, "Object.* that builds a fresh array"],
  [/\?\?\s*[[{]/, "?? [] / ?? {} fresh fallback"],
  [/\{\s*\.\.\./, "object spread building a fresh object"],
  [/\[\s*\.\.\./, "array spread building a fresh array"],
  [/new\s+(Map|Set|Array)\s*\(/, "new Map/Set/Array"],
];

test("no snapshot argument fabricates a fresh array or object", () => {
  for (const [file, calls] of Object.entries(collectCallSites())) {
    for (const call of calls) {
      const args = splitArgs(call);
      // args[0] is subscribe; args[1] is getSnapshot; args[2] is getServerSnapshot.
      for (const snapshotArg of args.slice(1)) {
        for (const [token, label] of FABRICATION_TOKENS) {
          assert.ok(
            !token.test(snapshotArg),
            `${file}: snapshot "${snapshotArg}" in ${call} matches ${label} — a fresh reference per read loops useSyncExternalStore (React #185)`,
          );
        }
      }
    }
  }
});

test("named snapshot getters keep their module-cache shape", () => {
  const read = (rel: string) => readFileSync(join(root, rel), "utf8");

  // loadFollows — the original 1.72.1 crash site: module cache + shared empty constant.
  const announceFollow = read("src/lib/announceFollow.ts");
  assert.match(announceFollow, /let followsCache: string\[\] \| null = null/);
  assert.match(announceFollow, /export const EMPTY_FOLLOWS: string\[\] = \[\]/);
  assert.match(announceFollow, /if \(followsCache\) return followsCache/);
  assert.match(announceFollow, /export function isFollowing\(conversationId: string\): boolean/);

  // Primitive-returning getters behind inline arrow snapshots.
  assert.match(read("src/lib/chatPrivacy.ts"), /export function isSeenHidden\(conversationId: string\): boolean/);
  assert.match(read("src/lib/groupPhoto.ts"), /export function cachedGroupPhoto\(conversationId: string\): string \| null/);
  assert.match(read("src/lib/groupPhoto.ts"), /cache\.get\(conversationId\) \?\? null/);
  assert.match(read("src/lib/chatWallpaper.ts"), /export function getChatWallpaper\(conversationId: string\): string \| null/);
  assert.match(
    read("src/lib/roleIcons.ts"),
    /export function cachedRoleIcon\(spaceId: string \| null \| undefined, userId: string\): string \| null/,
  );

  // Store getters passed by reference: one module-level `cur`, replaced only on commit.
  const drive = read("src/lib/driveSettingsStore.ts");
  assert.match(drive, /let cur: DriveSettings \| null = null/);
  assert.match(drive, /export function getDriveSettings\(\): DriveSettings \{\n  if \(!cur\) cur = /);
  assert.match(drive, /return cur;/);

  const snapPrefs = read("src/lib/snapPrefsStore.ts");
  assert.match(snapPrefs, /let cur: SnapPrefs \| null = null/);
  assert.match(snapPrefs, /export function getPrefs\(\): SnapPrefs \{\n  if \(!cur\) cur = /);
  assert.match(snapPrefs, /return cur;/);

  assert.match(read("src/lib/snapSocialNet.ts"), /export const getSocial = \(\): Social => \(cur \?\?=/);

  // StaffNotices snapshot is a module-level number primitive.
  assert.match(read("src/components/layout/StaffNotices.tsx"), /let unreadCache = 0/);
});
