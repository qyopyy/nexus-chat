import assert from "node:assert/strict";
import test from "node:test";
import { isrcClashes, rightsText, splitProblems, writerGaps } from "./distroRights.ts";

const tracks = [
  { releaseId: "a", releaseTitle: "One", position: 1, title: "Night", isrc: "US-RC1-76-07839", songwriter: "Mira", splits: [{ share: 60 }, { share: 40 }] },
  { releaseId: "b", releaseTitle: "Two", position: 1, title: "Night (radio)", isrc: "usrc17607839", songwriter: "", splits: [{ share: 50 }] },
  { releaseId: "b", releaseTitle: "Two", position: 2, title: "Day", isrc: "bad", songwriter: "Noah", splits: [] },
  { releaseId: "c", releaseTitle: "Three", position: 1, title: "Extra", isrc: "USRC17607840", songwriter: "Ada", splits: [{ share: 110 }] },
];

test("the same ISRC on two releases is a clash, a bad code is not", () => {
  const clashes = isrcClashes(tracks);
  assert.equal(clashes.length, 1);
  assert.equal(clashes[0]?.isrc, "USRC17607839");
  assert.equal(clashes[0]?.uses.length, 2);
});

test("split sheets report short, over, and empty without inventing a remainder", () => {
  const problems = splitProblems(tracks);
  assert.deepEqual(problems.map((row) => row.reason), ["short", "empty", "over"]);
  assert.equal(writerGaps(tracks).length, 1);
  assert.match(rightsText(tracks), /USRC17607839/);
  assert.match(rightsText([]), /0 tracks/);
});
