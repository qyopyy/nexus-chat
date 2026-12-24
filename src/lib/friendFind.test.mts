import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeHandle, isValidUsernameShape, validateNewUsername, rankFriendMatches, resolveExactName, type FriendCandidate } from "./friendFind.ts";

const PEOPLE: FriendCandidate[] = [
  { userId: "u1", username: "qyopy", displayName: "Martin", aliases: ["qyopyprod", "cigo"] },
  { userId: "u2", username: "beatmaker99", displayName: "Beat Maker", aliases: ["bm99"] },
  { userId: "u3", username: "qyopyfan", displayName: "Fan Account", aliases: [] },
];

test("normalizeHandle strips @, spaces, case and pasted profile links", () => {
  assert.equal(normalizeHandle("  @QyopyProd "), "qyopyprod");
  assert.equal(normalizeHandle("https://nexusproject.cc/u/Qyopy"), "qyopy");
  assert.equal(normalizeHandle("/u/cigo"), "cigo");
  assert.equal(normalizeHandle(""), "");
  assert.equal(normalizeHandle("@@beatmaker99"), "beatmaker99");
});

test("username shape + claim validation", () => {
  assert.equal(isValidUsernameShape("abc"), true);
  assert.equal(isValidUsernameShape("a_b.c9"), true);
  assert.equal(isValidUsernameShape("ab"), true); // two-letter names allowed since 2026-12-24
  assert.equal(isValidUsernameShape("a"), true); // one-letter names allowed too
  assert.equal(isValidUsernameShape(""), false);
  assert.equal(isValidUsernameShape("bad name"), false);
  assert.equal(isValidUsernameShape("trailing."), false);
  assert.equal(isValidUsernameShape("double..dot"), false);
  assert.equal(validateNewUsername("good_name1").ok, true);
  assert.equal(validateNewUsername("ab").ok, true); // 1–2 letter usernames are allowed now
  assert.equal(validateNewUsername("a").ok, true);
  assert.equal(validateNewUsername("").ok, false);
  assert.equal(validateNewUsername("admin").ok, false); // reserved
  assert.equal(validateNewUsername("support").ok, false); // reserved
  assert.match(validateNewUsername("x".repeat(25)).ok ? "" : validateNewUsername("x".repeat(25)).reason, /24/);
});

test("exact alias resolves to the real account, flagged viaAlias", () => {
  const m = resolveExactName(PEOPLE, "@qyopyprod");
  assert.equal(m?.userId, "u1");
  assert.equal(m?.username, "qyopy"); // request goes to the main account
  assert.equal(m?.matchedName, "qyopyprod");
  assert.equal(m?.viaAlias, true);
  const main = resolveExactName(PEOPLE, "qyopy");
  assert.equal(main?.viaAlias, false);
  assert.equal(resolveExactName(PEOPLE, "nobody"), null);
});

test("search ranking: exact main > exact alias > prefix main > prefix alias > display name", () => {
  const all = rankFriendMatches(PEOPLE, "qyopy");
  assert.equal(all[0].userId, "u1"); // exact main
  assert.equal(all[0].rank, 0);
  assert.ok(all.some((m) => m.userId === "u3" && m.rank === 2)); // prefix main

  const alias = rankFriendMatches(PEOPLE, "qyopyprod");
  assert.equal(alias.length, 1);
  assert.equal(alias[0].userId, "u1");
  assert.equal(alias[0].viaAlias, true);
  assert.equal(alias[0].rank, 1);

  const prefixAlias = rankFriendMatches(PEOPLE, "bm9");
  assert.equal(prefixAlias[0].userId, "u2");
  assert.equal(prefixAlias[0].viaAlias, true);
  assert.equal(prefixAlias[0].rank, 3);

  const byDisplay = rankFriendMatches(PEOPLE, "fan");
  assert.equal(byDisplay.length, 1);
  assert.equal(byDisplay[0].userId, "u3"); // display-name match
  assert.equal(byDisplay[0].rank, 4);
  const byDisplay2 = rankFriendMatches(PEOPLE, "beat");
  assert.equal(byDisplay2[0].userId, "u2"); // prefix on main username wins over display
  assert.equal(rankFriendMatches(PEOPLE, "").length, 0);
  assert.equal(rankFriendMatches(PEOPLE, "zzz").length, 0);
});
