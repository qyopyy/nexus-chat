import assert from "node:assert/strict";
import test from "node:test";
import {
  BUBBLE_COLS, bubbleBoard, bubbleCluster, bubbleFloating, bubbleResolve, bubbleShotColor,
  tdCanPlace, tdEnemyHp, tdIsPath, tdPathLength, tdPathPos, tdWaveReward, tdWaveSize,
} from "./powerGames2.ts";

test("tower defense placement, scaling and path", () => {
  assert.equal(tdIsPath(0, 1), true);
  assert.equal(tdCanPlace([], 0, 1, 500, "blaster"), false); // on path
  assert.equal(tdCanPlace([], 0, 0, 500, "blaster"), true);
  assert.equal(tdCanPlace([{ col: 0, row: 0 }], 0, 0, 500, "blaster"), false); // occupied
  assert.equal(tdCanPlace([], 0, 0, 10, "cannon"), false); // can't afford
  assert.ok(tdEnemyHp(5, 0) > tdEnemyHp(1, 0));
  assert.ok(tdWaveSize(3) > tdWaveSize(1));
  assert.ok(tdWaveReward(3) > tdWaveReward(1));
  assert.equal(tdPathPos(0).done, false);
  assert.equal(tdPathPos(tdPathLength() + 1).done, true);
  assert.ok(tdPathLength() > 20);
});

test("bubble pop clusters, floaters and scoring", () => {
  const grid = bubbleBoard(3, 5);
  assert.equal(grid.length, BUBBLE_COLS * 12);
  assert.ok(bubbleShotColor(grid, 1) >= 0);
  // hand-built: three reds (0) touching at the top, one blue hanging off them
  const custom: (number | null)[] = Array(BUBBLE_COLS * 12).fill(null);
  custom[0] = 0; custom[1] = 0; custom[BUBBLE_COLS] = 0; custom[BUBBLE_COLS + 1] = 1;
  assert.equal(bubbleCluster(custom, 0).length, 3);
  const resolved = bubbleResolve(custom, 0);
  assert.equal(resolved.popped, 3);
  assert.equal(resolved.dropped, 1);
  assert.equal(resolved.score, 50);
  assert.ok(resolved.grid.every((v) => v === null));
  // a pair does not pop
  const pair: (number | null)[] = Array(BUBBLE_COLS * 12).fill(null);
  pair[0] = 2; pair[1] = 2;
  assert.equal(bubbleResolve(pair, 0).popped, 0);
  assert.equal(bubbleFloating(pair).length, 0);
});
