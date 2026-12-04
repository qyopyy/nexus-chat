import test from "node:test";
import assert from "node:assert/strict";
import { cases, openCase, act, legalMove } from "./permitPatrol.ts";

test("moves respect walls, row boundaries, charge and action costs", () => {
  const s = openCase(0);
  assert.equal(act(s, 19), s);
  assert.equal(act(s, "appeal"), s);
  assert.equal(legalMove({ ...s, hero: 12 }, 7), false);
  const moved = act(s, 21);
  assert.equal(moved.ap, 1);
  assert.equal(moved.enemy, s.enemy);
  const next = act(moved, "guard");
  assert.equal(next.ap, 2);
  assert.equal(next.turn, 2);
  assert.equal(next.charge, 1);
  assert.notEqual(next.enemy, moved.enemy);
});

test("every case can be cleared and terminal actions leave the board alone", () => {
  for (const [chapter] of cases.entries()) {
    let s = openCase(chapter);
    for (let i = 0; i < 80 && s.enemyHp && s.hp; i++) {
      const move = legalMove(s, "appeal") ? "appeal" : legalMove(s, "stamp") ? "stamp" : "end";
      s = act(s, move);
    }
    assert.equal(s.enemyHp, 0);
    assert.ok(s.hp > 0);
    assert.equal(act(s, "stamp"), s);
  }
});
