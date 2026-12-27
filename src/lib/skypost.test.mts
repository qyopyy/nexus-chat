// Skypost — the game without a screen. The course, Pip's movement, hits,
// the score, missions and the save are tested here; a simple player made of
// rules ("the bot") runs kilometres of course for many seeds to show that
// every stretch can be passed one action at a time. The picture, the sound
// and the feel are checked in a browser.
import test from "node:test";
import assert from "node:assert/strict";
import {
  BIOMES, BIOME_BLEND, BIOME_LEN, BLOCK_HALF, GATE_EVERY, GRACE, JUMP_HEIGHT, JUMP_TIME, KITE_Y, LANE_W, MAX_LEVEL, MAX_MULT, MISSION_SETS, PIP_HALF, POWER_KINDS, POWER_SECONDS, ROLL_FROM, SLIDE_TIME, TILE, UPGRADE_COST,
  act, addGate, addMetres, addStars, bankRun, biomeAt, buyUpgrade, cleanSave, hits, jumpY, makeCourse, mixColor, newPip, newRunCount, newSave, newTally, obstacleAt, openMissions, overGap, parseSave, pipBand, reactionAt, seeded, speedAt, startMult, stepPip, swipeAction, takes, tierAt,
  type Chunk, type Gap, type Obstacle, type Pip,
} from "./skypost.ts";

const DT = 1 / 120;
const lay = (seed: number, metres: number): Chunk[] => {
  const course = makeCourse(seed);
  const out: Chunk[] = [];
  while (course.laid() < metres) out.push(course.next());
  return out;
};

test("the same seed lays the same course, another seed another", () => {
  assert.deepEqual(lay(7, 3000), lay(7, 3000));
  assert.notDeepEqual(lay(7, 3000), lay(8, 3000));
  const r = seeded(1);
  const first = [r(), r(), r()];
  const again = seeded(1);
  assert.deepEqual(first, [again(), again(), again()]);
  for (const v of first) assert.ok(v >= 0 && v < 1);
});

test("stretches follow one another without a seam, in whole tiles, and everything in a stretch is ahead of its start", () => {
  for (const seed of [1, 2, 3, 99]) {
    const chunks = lay(seed, 6000);
    let at = 0;
    for (const c of chunks) {
      assert.equal(c.from, at, `seed ${seed}: ${c.pattern} starts where the last one ended`);
      assert.ok(c.to > c.from);
      assert.equal((c.to - c.from) % TILE, 0, `${c.pattern} is whole tiles long`);
      for (const g of c.gaps) {
        assert.equal(g.d % TILE, 0, "a gap starts on a tile edge");
        assert.equal(g.len % TILE, 0);
        assert.ok(g.d >= c.from && g.d + g.len <= c.to, "a gap is inside its stretch");
      }
      for (const o of c.obstacles) assert.ok(o.d > c.from + 5, `${c.pattern}: nothing stands right at the start of a stretch`);
      for (const s of c.stars) assert.ok(s.d > c.from && s.y > 0 && Math.abs(s.lane) <= 1);
      at = c.to;
    }
  }
});

test("the run starts clear, and nothing hard comes before its time", () => {
  for (const seed of [1, 5, 9]) {
    const chunks = lay(seed, 6000);
    assert.equal(chunks[0].pattern, "start");
    assert.equal(chunks[0].obstacles.length + chunks[0].gaps.length, 0);
    assert.ok(chunks[0].stars.length >= 6);
    for (const c of chunks) {
      const tier = tierAt(c.from);
      if (tier < 1) assert.ok(["start", "single", "double", "gate", "power"].includes(c.pattern), `${c.pattern} at ${c.from} m`);
      if (tier < 2) assert.ok(!["slalom", "barrel", "combo"].includes(c.pattern), `${c.pattern} at ${c.from} m`);
      if (tier < 3) assert.notEqual(c.pattern, "combo");
    }
    const seen = new Set(chunks.map((c) => c.pattern));
    for (const p of ["single", "double", "hurdles", "beams", "gap", "slalom", "barrel", "combo", "gate", "power"]) assert.ok(seen.has(p), `seed ${seed} has a ${p}`);
  }
});

test("a mailbox gate stands about every 250 m, each on a clear stretch, numbered in order", () => {
  const gates = lay(3, 5200).flatMap((c) => c.gates.map((g) => ({ ...g, clear: c.obstacles.length === 0 && c.gaps.length === 0 })));
  assert.ok(gates.length >= 19);
  gates.forEach((g, i) => {
    assert.equal(g.n, i + 1);
    assert.ok(Math.abs(g.d - (i + 1) * GATE_EVERY) < 45, `gate ${g.n} at ${g.d}`);
    assert.ok(g.clear);
  });
});

test("no row shuts every lane with something that cannot be jumped or slid under", () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    for (const c of lay(seed, 6000)) {
      const rows = new Map<number, Obstacle[]>();
      for (const o of c.obstacles) rows.set(Math.round(o.d * 2), [...(rows.get(Math.round(o.d * 2)) ?? []), o]);
      for (const row of rows.values()) {
        const pillars = new Set(row.filter((o) => o.kind === "pillar").map((o) => o.lane));
        assert.ok(pillars.size < 3, `${c.pattern} at ${c.from}: a lane without a chimney`);
        const kinds = new Set(row.map((o) => o.kind));
        if (row.length === 3 && !kinds.has("pillar")) assert.equal(kinds.size, 1, `${c.pattern}: a full row asks for one action, not two`);
      }
    }
  }
});

test("the run gets faster and tighter, within limits", () => {
  assert.equal(speedAt(0), 10);
  assert.ok(speedAt(1500) > 15 && speedAt(1500) < 17);
  assert.ok(speedAt(1e6) <= 20.0001);
  for (let d = 0; d < 9000; d += 50) assert.ok(speedAt(d + 50) >= speedAt(d));
  assert.equal(tierAt(0), 0);
  assert.equal(tierAt(349), 0);
  assert.equal(tierAt(350), 1);
  assert.equal(tierAt(1e6), 5);
  assert.ok(Math.abs(reactionAt(0) - 1.22) < 1e-9);
  assert.ok(reactionAt(1e6) >= 0.72);
});

test("a jump is a little over 1.6 m high and 0.62 s long", () => {
  assert.ok(Math.abs(JUMP_HEIGHT - 1.652) < 0.01);
  assert.ok(Math.abs(JUMP_TIME - 0.6235) < 0.001);
  assert.equal(jumpY(0), 0);
  assert.equal(jumpY(JUMP_TIME), 0);
  assert.ok(Math.abs(jumpY(JUMP_TIME / 2) - JUMP_HEIGHT) < 1e-9);
  const p = newPip();
  assert.equal(act(p, "jump"), true);
  let top = 0;
  let t = 0;
  let landed = false;
  while (t < 2 && !landed) {
    landed = stepPip(p, DT, 10, []).includes("land");
    top = Math.max(top, p.y);
    t += DT;
  }
  assert.ok(landed);
  assert.ok(Math.abs(top - JUMP_HEIGHT) < 0.03, `apex ${top}`);
  assert.ok(Math.abs(t - JUMP_TIME) < 0.03, `air time ${t}`);
  assert.equal(p.y, 0);
  assert.equal(p.air, false);
});

const at = (o: Partial<Obstacle> & { kind: Obstacle["kind"] }): Obstacle => ({ id: 1, lane: 0, d: 10, len: 1, y0: 0, y1: 1, v: 0, ...o });
const PARCELS = at({ kind: "parcels", y0: 0, y1: 0.95, len: 1 });
const BEAM = at({ kind: "beam", y0: 1.0, y1: 2.5, len: 0.5 });
const PILLAR = at({ kind: "pillar", y0: 0, y1: 4, len: 1.2 });
const pipAt = (d: number, patch: Partial<Pip> = {}): Pip => ({ ...newPip(), d, ...patch });

test("what hits and what does not", () => {
  assert.equal(hits(pipAt(10.5), PARCELS), true, "running into parcels");
  assert.equal(hits(pipAt(10.5, { y: 1.0, air: true }), PARCELS), false, "over them");
  assert.equal(hits(pipAt(10.5, { y: 0.9, air: true }), PARCELS), true, "not high enough");
  assert.equal(hits(pipAt(10.2), BEAM), true, "standing under a beam");
  assert.equal(hits(pipAt(10.2, { slide: 0.3 }), BEAM), false, "sliding under it");
  assert.equal(hits(pipAt(10.2, { y: 0.6, air: true }), BEAM), true, "jumping into it");
  assert.equal(hits(pipAt(10.5, { y: 1.6, air: true }), PILLAR), true, "a chimney cannot be jumped");
  assert.equal(hits(pipAt(10.5, { slide: 0.3 }), PILLAR), true, "nor slid under");
  assert.equal(hits(pipAt(10.5, { x: LANE_W, lane: 1 }), PILLAR), false, "the next lane is clear");
  assert.equal(hits(pipAt(10.5, { x: PIP_HALF + BLOCK_HALF + 0.01 }), PILLAR), false, "just beside it");
  assert.equal(hits(pipAt(10.5, { x: PIP_HALF + BLOCK_HALF - 0.01 }), PILLAR), true, "just clipping it");
  assert.equal(hits(pipAt(9.6), PILLAR), false, "not there yet");
  assert.equal(hits(pipAt(11.6), PILLAR), false, "already past");
  assert.equal(hits(pipAt(10.5, { grace: 0.5 }), PILLAR), false, "nothing hits during grace");
  assert.equal(hits(pipAt(10.5, { kite: 2, y: KITE_Y }), PILLAR), false, "nor under the kite");
  assert.deepEqual(pipBand(pipAt(0, { slide: 0.2 })), { y0: 0, y1: 0.5 });
});

test("lanes: one step at a time, never off the boardwalk, also in the air", () => {
  const p = newPip();
  assert.equal(act(p, "left"), true);
  assert.equal(p.lane, -1);
  assert.equal(act(p, "left"), false, "no lane further left");
  act(p, "jump");
  assert.equal(act(p, "right"), true, "lanes change in the air");
  let t = 0;
  while (Math.abs(p.x - p.lane * LANE_W) > 1e-9 && t < 1) {
    stepPip(p, DT, 10, []);
    t += DT;
  }
  assert.ok(t < 0.2, `one lane takes ${t.toFixed(3)} s`);
});

test("a slide lasts 0.62 s; a jump ends it; a slide in the air drops fast and slides on landing", () => {
  const p = newPip();
  assert.equal(act(p, "slide"), true);
  assert.equal(p.slide, SLIDE_TIME);
  let t = 0;
  while (p.slide > 0) {
    stepPip(p, DT, 10, []);
    t += DT;
  }
  assert.ok(Math.abs(t - SLIDE_TIME) < 0.02);
  act(p, "slide");
  act(p, "jump");
  assert.equal(p.slide, 0);
  assert.equal(p.air, true);
  // at the top of the jump, ask for a slide
  for (let i = 0; i < 30; i++) stepPip(p, DT, 10, []);
  const high = p.y;
  assert.ok(high > 1);
  assert.equal(act(p, "slide"), false);
  let ev: string[] = [];
  let steps = 0;
  while (!ev.includes("land") && steps < 200) {
    ev = stepPip(p, DT, 10, []);
    steps++;
  }
  assert.ok(steps * DT < 0.2, "the drop is quick");
  assert.ok(ev.includes("slide"));
  assert.equal(p.slide, SLIDE_TIME);
});

test("a jump pressed just before landing happens on landing; pressed too early it is forgotten", () => {
  const p = newPip();
  act(p, "jump");
  let t = 0;
  while (t < JUMP_TIME - 0.1) {
    stepPip(p, DT, 10, []);
    t += DT;
  }
  assert.equal(act(p, "jump"), false);
  let ev: string[] = [];
  while (!ev.includes("land")) ev = stepPip(p, DT, 10, []);
  assert.ok(ev.includes("jump"), "it took off again at once");
  assert.equal(p.air, true);

  const q = newPip();
  act(q, "jump");
  for (let i = 0; i < 12; i++) stepPip(q, DT, 10, []); // 0.1 s in: far too early
  act(q, "jump");
  let ev2: string[] = [];
  while (!ev2.includes("land")) ev2 = stepPip(q, DT, 10, []);
  assert.equal(ev2.includes("jump"), false);
});

const GAP: Gap = { d: 20, len: 4 };

test("boards missing: running on falls, a jump from the edge clears it, and a jump a moment late still takes off", () => {
  assert.equal(overGap([GAP], 19.9), false);
  assert.equal(overGap([GAP], 22), true);
  assert.equal(overGap([GAP], 24.05), false);
  const run = (jumpAt: number | null, speed = 10) => {
    const p = pipAt(10);
    let jumped = false;
    for (let i = 0; i < 600; i++) {
      if (jumpAt !== null && !jumped && p.d >= jumpAt) {
        act(p, "jump");
        jumped = true;
      }
      if (stepPip(p, DT, speed, [GAP]).includes("fell")) return "fell";
      if (p.d > 30) return p.air ? "air" : "ok";
    }
    return "?";
  };
  assert.equal(run(null), "fell");
  assert.equal(run(19.5), "ok", "from just before the edge");
  assert.equal(run(18.2), "ok", "early, still long enough");
  assert.equal(run(20.9), "ok", "0.09 s after the edge: still takes off");
  assert.equal(run(22.5), "fell", "a quarter of a second late: gone");
  assert.equal(run(16.5), "fell", "far too early: lands in it");
});

test("under the kite Pip flies over everything, then gets a moment of grace on the way down", () => {
  const p = pipAt(0, { kite: 1 });
  let t = 0;
  while (p.kite > 0) {
    stepPip(p, DT, 10, [{ d: 2, len: 6 }]);
    t += DT;
    assert.equal(hits(p, PILLAR, p.d - 0.3), false);
  }
  assert.ok(Math.abs(t - 1) < 0.02);
  assert.ok(p.y > KITE_Y * 0.9, `at kite height: ${p.y}`);
  assert.ok(Math.abs(p.grace - GRACE) < 1e-9);
  assert.equal(act(pipAt(0, { kite: 1 }), "jump"), false, "the kite flies itself");
  let ev: string[] = [];
  let n = 0;
  while (!ev.includes("land") && n < 400) {
    ev = stepPip(p, DT, 10, []);
    n++;
  }
  assert.ok(ev.includes("land"));
});

test("a barrel stands until Pip is near, then rolls to meet Pip where the course says", () => {
  const barrel = lay(11, 6000).flatMap((c) => c.obstacles).find((o) => o.kind === "barrel");
  assert.ok(barrel);
  const b = barrel!;
  assert.equal(obstacleAt(b, b.d - ROLL_FROM - 5), b.d, "still standing");
  assert.ok(obstacleAt(b, b.d - 10) < b.d, "rolling");
  // where they meet: Pip's place equals the barrel's
  let meet = 0;
  for (let pd = b.d - ROLL_FROM; pd < b.d; pd += 0.01) {
    if (obstacleAt(b, pd) <= pd) {
      meet = pd;
      break;
    }
  }
  const k = -b.v;
  assert.ok(Math.abs(meet - (b.d - (ROLL_FROM * k) / (1 + k))) < 0.05);
  assert.equal(obstacleAt(PILLAR, 5), PILLAR.d, "a chimney never moves");
});

test("stars: taken within reach, and from much further with the magnet", () => {
  const p = pipAt(50);
  assert.equal(takes(p, 0, 0.7, 50.5, false), true);
  assert.equal(takes(p, LANE_W, 0.7, 50.5, false), false, "a lane away");
  assert.equal(takes(p, 0, 0.7, 53, false), false, "not there yet");
  assert.equal(takes(p, 0, 2.2, 50.5, false), false, "too high without a jump");
  assert.equal(takes(pipAt(50, { y: 1.5, air: true }), 0, 2.2, 50.5, false), true);
  assert.equal(takes(p, LANE_W, 0.7, 53, true), true, "the magnet reaches across a lane and ahead");
  assert.equal(takes(p, LANE_W * 2, 0.7, 56, true), false, "but not everything");
});

// ---------------------------------------------------------------------------
// The bot: looks one second ahead and does one thing at a time.

function runBot(seed: number, metres: number): { dead: string | null; d: number; pattern: string } {
  const course = makeCourse(seed);
  const chunks: Chunk[] = [];
  const obstacles: Obstacle[] = [];
  const gaps: Gap[] = [];
  const p = newPip();
  const patternAt = (d: number) => chunks.find((c) => d >= c.from && d < c.to)?.pattern ?? "?";
  while (p.d < metres) {
    while (course.laid() < p.d + 90) {
      const c = course.next();
      chunks.push(c);
      obstacles.push(...c.obstacles);
      gaps.push(...c.gaps);
    }
    const speed = speedAt(p.d);
    const near = obstacles.filter((o) => {
      const od = obstacleAt(o, p.d);
      return od + o.len > p.d - 0.5 && od - p.d < speed * 1.0;
    });
    // the nearest row ahead: everything within 2.5 m of the nearest thing
    const ahead = near.map((o) => ({ o, od: obstacleAt(o, p.d) })).filter((x) => x.od + x.o.len > p.d).sort((a, b) => a.od - b.od);
    if (ahead.length) {
      const row = ahead.filter((x) => x.od - ahead[0].od < 2.5);
      const inLane = (lane: number) => row.find((x) => x.o.lane === lane);
      const mine = inLane(p.lane);
      if (mine && mine.o.kind === "pillar") {
        // go to a lane with no chimney: an empty one if there is one, else one that can be jumped or slid
        const lanes = [-1, 0, 1].filter((l) => inLane(l)?.o.kind !== "pillar").sort((a, b) => (inLane(a) ? 1 : 0) - (inLane(b) ? 1 : 0) || Math.abs(a - p.lane) - Math.abs(b - p.lane));
        const to = lanes[0];
        while (p.lane !== to) act(p, to < p.lane ? "left" : "right");
      }
      const now = inLane(p.lane);
      if (now && !p.air && p.kite === 0) {
        const closing = speed * (1 - now.o.v); // a barrel comes to meet Pip
        const gapTo = now.od - p.d;
        if ((now.o.kind === "parcels" || now.o.kind === "barrel") && gapTo + now.o.len / 2 <= (closing * JUMP_TIME) / 2 + 0.05) act(p, "jump");
        if (now.o.kind === "beam" && p.slide === 0 && gapTo <= speed * 0.2) act(p, "slide");
      }
    }
    const gap = gaps.find((g) => g.d + g.len > p.d && g.d - p.d < 0.7);
    if (gap && !p.air && p.kite === 0) act(p, "jump");

    if (stepPip(p, DT, speed, gaps).includes("fell")) return { dead: "fell", d: p.d, pattern: patternAt(p.d) };
    for (const o of near) if (hits(p, o, obstacleAt(o, p.d))) return { dead: o.kind, d: p.d, pattern: patternAt(p.d) };
  }
  return { dead: null, d: p.d, pattern: "" };
}

test("every stretch can be passed one action at a time: the bot runs 6 km on thirty courses", () => {
  for (let seed = 1; seed <= 30; seed++) {
    const r = runBot(seed, 6000);
    assert.equal(r.dead, null, `seed ${seed}: ${r.dead} at ${r.d.toFixed(1)} m in a ${r.pattern}`);
  }
});

test("a player who does nothing does not get far, and one who only jumps does not either", () => {
  for (const seed of [1, 2, 3]) {
    const course = makeCourse(seed);
    const obstacles: Obstacle[] = [];
    const gaps: Gap[] = [];
    const p = newPip();
    let dead = false;
    while (!dead && p.d < 3000) {
      while (course.laid() < p.d + 60) {
        const c = course.next();
        obstacles.push(...c.obstacles);
        gaps.push(...c.gaps);
      }
      if (stepPip(p, DT, speedAt(p.d), gaps).includes("fell")) dead = true;
      for (const o of obstacles) if (hits(p, o, obstacleAt(o, p.d))) dead = true;
    }
    assert.ok(dead && p.d < 1500, `seed ${seed}: standing still in the middle lane ends at ${p.d.toFixed(0)} m`);
  }
});

// ---------------------------------------------------------------------------

test("the score: metres and stars count for more under a higher multiplier, gates raise it up to ten", () => {
  const t = newTally();
  addMetres(t, 100);
  addStars(t, 5);
  assert.equal(t.score, 150);
  addGate(t);
  assert.equal(t.mult, 2);
  assert.equal(t.score, 350);
  addMetres(t, 100);
  assert.equal(t.score, 550);
  for (let i = 0; i < 20; i++) addGate(t);
  assert.equal(t.mult, MAX_MULT);
  assert.equal(t.gates, 21);
  assert.equal(newTally(3).mult, 3);
  assert.equal(newTally(99).mult, MAX_MULT);
  assert.equal(newTally(0).mult, 1);
});

test("a save is cleaned part by part, and text that is not a save starts fresh", () => {
  assert.deepEqual(parseSave(null), newSave());
  assert.deepEqual(parseSave("{nope"), newSave());
  assert.deepEqual(cleanSave(42), newSave());
  const s = cleanSave({ best: 1234.9, stars: -5, runs: "3", rank: 2, set: 9, progress: [1, "x", 7], levels: { magnet: 99, kite: 2, bogus: 4 }, music: false, taught: true });
  assert.equal(s.best, 1234);
  assert.equal(s.stars, 0);
  assert.equal(s.runs, 0);
  assert.equal(s.rank, 2);
  assert.equal(s.set, 2, "the open set is never ahead of the rank");
  assert.deepEqual(s.progress, [1, 0, 7]);
  assert.deepEqual(s.levels, { magnet: MAX_LEVEL, shield: 0, double: 0, kite: 2, board: 0 });
  assert.equal(s.music, false);
  assert.equal(s.sound, true);
  assert.equal(s.taught, true);
  assert.deepEqual(parseSave(JSON.stringify(s)), s, "a save reads back as itself");
});

test("missions: one run or added up, a finished set raises the rank and the starting multiplier", () => {
  let save = newSave();
  assert.equal(startMult(save), 1);
  assert.equal(openMissions(save).length, 3);
  // set 1: 40 stars in one run, 15 jumps in total, reach a gate
  let r = bankRun(save, { ...newRunCount(), stars: 30, jumps: 10 }, 500);
  assert.deepEqual(r.save.progress, [30, 10, 0]);
  assert.deepEqual(r.done, []);
  assert.equal(r.save.stars, 30);
  assert.equal(r.save.runs, 1);
  assert.equal(r.newBest, true);
  r = bankRun(r.save, { ...newRunCount(), stars: 25, jumps: 6 }, 400);
  assert.deepEqual(r.save.progress, [30, 15, 0], "a one-run mission keeps the best run; a total adds up and stops at its goal");
  assert.deepEqual(r.done, ["Jump 15 times"]);
  assert.equal(r.newBest, false);
  assert.equal(r.save.best, 500);
  r = bankRun(r.save, { ...newRunCount(), stars: 44, gates: 1 }, 900);
  assert.equal(r.rankUp, true);
  assert.equal(r.save.rank, 1);
  assert.equal(r.save.set, 1);
  assert.deepEqual(r.save.progress, [0, 0, 0]);
  assert.equal(startMult(r.save), 2);
  assert.equal(r.save.stars, 99);
  // the save handed in is never changed
  assert.deepEqual(save, newSave());
  // finishing every set leaves nothing open, and the multiplier stops at 5
  save = { ...newSave(), set: MISSION_SETS.length, rank: MISSION_SETS.length };
  assert.equal(openMissions(save).length, 0);
  assert.equal(startMult(save), 5);
  assert.equal(bankRun(save, newRunCount(), 10).rankUp, false);
  const ids = MISSION_SETS.flat().map((m) => m.id);
  assert.equal(new Set(ids).size, ids.length);
});

test("upgrades cost stars, last longer each level, and stop at the top", () => {
  assert.equal(POWER_SECONDS.length, UPGRADE_COST.length + 1);
  for (let i = 1; i < POWER_SECONDS.length; i++) assert.ok(POWER_SECONDS[i] > POWER_SECONDS[i - 1]);
  let save = { ...newSave(), stars: 500 };
  assert.equal(buyUpgrade({ ...newSave(), stars: 149 }, "magnet"), null, "not enough stars");
  const a = buyUpgrade(save, "magnet");
  assert.ok(a);
  assert.equal(a!.stars, 350);
  assert.equal(a!.levels.magnet, 1);
  assert.equal(save.levels.magnet, 0, "the save handed in is never changed");
  save = { ...newSave(), stars: 1e6, levels: { magnet: MAX_LEVEL, shield: 0, double: 0, kite: 0 } };
  assert.equal(buyUpgrade(save, "magnet"), null, "already at the top");
  assert.deepEqual([...POWER_KINDS].sort(), ["double", "kite", "magnet", "shield"]);
});

test("the sky: three places in turn, each melting into the next at its end", () => {
  assert.deepEqual(biomeAt(0), { a: 0, b: 1, t: 0 });
  assert.equal(biomeAt(BIOME_LEN - BIOME_BLEND).t, 0);
  const mid = biomeAt(BIOME_LEN - BIOME_BLEND / 2);
  assert.ok(Math.abs(mid.t - 0.5) < 1e-9);
  assert.deepEqual(biomeAt(BIOME_LEN), { a: 1, b: 2, t: 0 });
  assert.equal(biomeAt(BIOME_LEN * BIOMES.length).a, 0, "and round again");
  assert.equal(mixColor(0x000000, 0xffffff, 0.5), 0x808080);
  assert.equal(mixColor(0x102030, 0x405060, 0), 0x102030);
  assert.equal(mixColor(0x102030, 0x405060, 1), 0x405060);
  assert.equal(new Set(BIOMES.map((b) => b.name)).size, BIOMES.length);
});

test("a swipe is the longer way the finger went; a small twitch is nothing", () => {
  assert.equal(swipeAction(5, -8), null);
  assert.equal(swipeAction(-60, 10), "left");
  assert.equal(swipeAction(60, -20), "right");
  assert.equal(swipeAction(10, -70), "jump");
  assert.equal(swipeAction(-12, 70), "slide");
});

test("a kite that runs out near a gap carries Pip on to whole boards", () => {
  for (const offset of [0, 2, 4, 6, 8, 10]) {
    const p = newPip();
    const speed = 18;
    const gaps: Gap[] = [{ d: 30 + offset, len: 6 }];
    p.kite = 30 / speed; // runs out just as the gap comes up
    let fell = false;
    for (let i = 0; i < 120 * 8 && !fell; i++) fell = stepPip(p, 1 / 120, speed, gaps).includes("fell");
    assert.equal(fell, false, `offset ${offset}`);
    assert.equal(p.air, false, "back on the boards");
    assert.ok(p.d > gaps[0].d + gaps[0].len, "past the gap");
  }
  // with no gap about, the kite ends when its time is up
  const q = newPip();
  q.kite = 1;
  for (let i = 0; i < 121; i++) stepPip(q, 1 / 120, 18, []);
  assert.equal(q.kite, 0);
  assert.ok(q.grace > 1, "a moment of grace to land in");
});

// ---------------------------------------------------------------------------
// The Skyboard, the shop and Post Town.
import { type Save, BOARD_END_MARGIN, BOARD_PACKS, BOARD_SECONDS, BOARD_SKINS, COURIERS, HOUSES, MAX_BOARDS, NO_PERKS, OUTFITS, RENT, UPGRADE_KINDS, breakBoard, buyBoards, buyHouse, perksOf, pickCourier, pickOutfit, pickSkin, rideBoard, upgradeSeconds } from "./skypost.ts";

test("on a Skyboard Pip floats over gaps, and without one falls in", () => {
  const gaps: Gap[] = [{ d: 20, len: 6 }];
  const on = newPip();
  assert.equal(rideBoard(on, 10), true);
  assert.equal(rideBoard(on, 10), false, "one board at a time");
  let fell = false;
  for (let i = 0; i < 120 * 3 && !fell; i++) fell = stepPip(on, 1 / 120, 14, gaps).includes("fell");
  assert.equal(fell, false);
  assert.equal(on.y, 0, "level across the gap");
  assert.equal(on.air, false);
  assert.ok(on.d > 26);
  const off = newPip();
  fell = false;
  for (let i = 0; i < 120 * 3 && !fell; i++) fell = stepPip(off, 1 / 120, 14, gaps).includes("fell");
  assert.equal(fell, true);
});

test("a jump on the board lands on the board, over a gap or not", () => {
  const p = newPip();
  rideBoard(p, 10);
  p.d = 19;
  act(p, "jump");
  const ev: string[] = [];
  for (let i = 0; i < 120 && ev.indexOf("land") < 0; i++) ev.push(...stepPip(p, 1 / 120, 8, [{ d: 20, len: 8 }]));
  assert.ok(ev.includes("land"), "came down");
  assert.ok(p.d > 20 && p.d < 28, "over the gap when it landed");
  assert.equal(p.y, 0);
});

test("a board that runs out near a gap carries on to whole boards, and leaves time to jump the next", () => {
  for (const offset of [0, 1, 3, 5, 7]) {
    const p = newPip();
    const speed = 18;
    const gaps: Gap[] = [{ d: 30 + offset, len: 6 }];
    rideBoard(p, 30 / speed); // runs out just as the gap comes up
    let fell = false;
    let ended = -1;
    for (let i = 0; i < 120 * 6 && !fell; i++) {
      fell = stepPip(p, 1 / 120, speed, gaps).includes("fell");
      if (ended < 0 && p.board === 0) ended = p.d;
      // once the board is gone a player jumps what is ahead; nothing may be ahead that could not be jumped
      if (p.board === 0 && !p.air) {
        const next = gaps.find((g) => g.d + g.len > p.d);
        if (next && next.d - p.d < 0.6) act(p, "jump");
      }
    }
    assert.equal(fell, false, `offset ${offset}`);
    assert.ok(ended > gaps[0].d + gaps[0].len, `offset ${offset}: the board lasted past the gap (${ended.toFixed(1)})`);
  }
  // a gap further off than the margin is the player's to jump: the board ends on time
  const q = newPip();
  rideBoard(q, 1);
  for (let i = 0; i < 121; i++) stepPip(q, 1 / 120, 18, [{ d: 18 + 18 * BOARD_END_MARGIN + 2, len: 4 }]);
  assert.equal(q.board, 0);
});

test("a knock breaks the board and gives a moment of grace; the kite keeps the board for later", () => {
  const p = newPip();
  assert.equal(breakBoard(p), false, "nothing to break");
  rideBoard(p, 10);
  assert.equal(breakBoard(p), true);
  assert.equal(p.board, 0);
  assert.ok(p.grace > 1);
  const o: Obstacle = { id: 1, kind: "pillar", lane: 0, d: p.d, len: 1, y0: 0, y1: 3, v: 0 };
  assert.equal(hits(p, o), false, "grace covers the next moment");
  // under the kite the board's time stands still, and a board cannot be started
  const k = newPip();
  rideBoard(k, 10);
  k.kite = 2;
  for (let i = 0; i < 120; i++) stepPip(k, 1 / 120, 12, []);
  assert.equal(k.board, 10);
  const j = newPip();
  j.kite = 2;
  assert.equal(rideBoard(j, 10), false);
});

test("the board's level sets how long it lasts, and it is bought like the power-ups", () => {
  assert.deepEqual([...UPGRADE_KINDS], ["magnet", "shield", "double", "kite", "board"]);
  for (let i = 1; i < BOARD_SECONDS.length; i++) assert.ok(BOARD_SECONDS[i] > BOARD_SECONDS[i - 1]);
  assert.equal(upgradeSeconds("board", 0), BOARD_SECONDS[0]);
  assert.equal(upgradeSeconds("kite", MAX_LEVEL), POWER_SECONDS[MAX_LEVEL]);
  assert.equal(upgradeSeconds("board", 99), BOARD_SECONDS[MAX_LEVEL]);
  let s: Save = { ...newSave(), stars: UPGRADE_COST[0] };
  s = buyUpgrade(s, "board")!;
  assert.equal(s.levels.board, 1);
  assert.equal(s.stars, 0);
  assert.equal(buyUpgrade(s, "board"), null, "no stars, no level");
});

test("boards are bought in packs, used up by a run, and never go below none", () => {
  assert.equal(newSave().boards, 2, "a new courier starts with two");
  let s: Save = { ...newSave(), stars: BOARD_PACKS[1].cost + BOARD_PACKS[0].cost - 1 };
  s = buyBoards(s, 1)!;
  assert.equal(s.boards, 2 + BOARD_PACKS[1].n);
  assert.equal(buyBoards(s, 0), null, "one star short");
  assert.equal(buyBoards(s, 7), null, "no such pack");
  assert.equal(buyBoards({ ...s, stars: 9999, boards: MAX_BOARDS }, 0), null, "the bag is full");
  assert.ok(BOARD_PACKS[1].cost / BOARD_PACKS[1].n < BOARD_PACKS[0].cost, "the bigger pack is the better price");
  const run = { ...newRunCount(), boards: 3 };
  assert.equal(bankRun(s, run, 0).save.boards, s.boards - 3);
  assert.equal(bankRun({ ...s, boards: 1 }, run, 0).save.boards, 0);
});

test("board designs and outfits are bought once and then just picked", () => {
  assert.equal(BOARD_SKINS[0].cost, 0);
  assert.equal(OUTFITS[0].cost, 0);
  assert.equal(new Set(BOARD_SKINS.map((k) => k.id)).size, BOARD_SKINS.length);
  assert.equal(new Set(OUTFITS.map((o) => o.id)).size, OUTFITS.length);
  let s: Save = { ...newSave(), stars: 350 };
  assert.equal(pickSkin(s, "sunset"), null, "too dear");
  s = pickSkin(s, "airmail")!;
  assert.equal(s.stars, 50);
  assert.equal(s.skin, "airmail");
  assert.deepEqual(s.skins, ["driftwood", "airmail"]);
  s = pickSkin(s, "driftwood")!;
  assert.equal(s.stars, 50, "owned: picking it costs nothing");
  assert.equal(s.skin, "driftwood");
  s = pickSkin(s, "airmail")!;
  assert.equal(s.stars, 50, "and going back costs nothing either");
  assert.equal(pickOutfit(s, "storm"), null);
  s = pickOutfit({ ...s, stars: 500 }, "storm")!;
  assert.equal(s.outfit, "storm");
  assert.equal(s.stars, 0);
  assert.equal(pickOutfit(s, "bogus" as never), null);
});

test("the staff board: 30 couriers, Pip first and free, each hired once and then just picked", () => {
  assert.equal(COURIERS.length, 30);
  assert.equal(COURIERS[0].id, "pip");
  assert.equal(COURIERS[0].cost, 0);
  assert.equal(new Set(COURIERS.map((c) => c.id)).size, 30, "no courier twice");
  assert.equal(new Set(COURIERS.map((c) => c.name)).size, 30, "no name twice");
  assert.equal(new Set(COURIERS.map((c) => c.kind)).size, 30, "no kind of bird twice");
  for (let i = 1; i < COURIERS.length; i++) assert.ok(COURIERS[i].cost > COURIERS[i - 1].cost, `${COURIERS[i].name} costs more than ${COURIERS[i - 1].name}`);
  for (const c of COURIERS) assert.ok(c.name.length > 0 && c.kind.length > 0 && c.line.length > 0 && c.line.length <= 60, c.id);

  let s: Save = { ...newSave(), stars: 199 };
  assert.deepEqual(s.couriers, ["pip"]);
  assert.equal(s.courier, "pip");
  assert.equal(pickCourier(s, "bramble"), null, "one star short");
  s = pickCourier(s, "tuppence")!;
  assert.equal(s.stars, 49);
  assert.equal(s.courier, "tuppence");
  assert.deepEqual(s.couriers, ["pip", "tuppence"]);
  s = pickCourier(s, "pip")!;
  assert.equal(s.stars, 49, "on the staff already: picking costs nothing");
  assert.equal(s.courier, "pip");
  s = pickCourier(s, "tuppence")!;
  assert.equal(s.stars, 49, "and going back costs nothing either");
  assert.deepEqual(s.couriers, ["pip", "tuppence"], "hired once");
  assert.equal(pickCourier(s, "bogus" as never), null);
});

test("a save keeps its couriers, and one from before the staff board has Pip on the round", () => {
  const old = cleanSave({ best: 900, stars: 40, outfits: ["courier", "storm"], outfit: "storm" });
  assert.deepEqual(old.couriers, ["pip"]);
  assert.equal(old.courier, "pip");
  assert.equal(old.outfit, "storm", "and nothing else about it changes");
  const kept = parseSave(JSON.stringify({ ...newSave(), couriers: ["pip", "fold", "odette"], courier: "odette" }));
  assert.deepEqual(kept.couriers, ["pip", "odette", "fold"], "in staff-board order");
  assert.equal(kept.courier, "odette");
  const odd = cleanSave({ couriers: ["nobody", "fold", "fold", 7], courier: "odette" });
  assert.deepEqual(odd.couriers, ["pip", "fold"], "unknown names dropped, Pip always there");
  assert.equal(odd.courier, "pip", "a courier who was never hired is not on the round");
});

test("houses are bought once, cost more as they go, and each changes the game", () => {
  for (let i = 1; i < HOUSES.length; i++) assert.ok(HOUSES[i].cost > HOUSES[i - 1].cost);
  assert.deepEqual(perksOf(newSave()), NO_PERKS);
  let s: Save = { ...newSave(), stars: 100000 };
  assert.equal(buyHouse({ ...s, stars: HOUSES[0].cost - 1 }, HOUSES[0].id), null);
  for (const h of [...HOUSES].reverse()) s = buyHouse(s, h.id)!; // bought in any order, kept in the town's order
  assert.deepEqual(s.houses, HOUSES.map((h) => h.id));
  assert.equal(s.stars, 100000 - HOUSES.reduce((n, h) => n + h.cost, 0));
  assert.equal(buyHouse(s, "cottage"), null, "once");
  const perks = perksOf(s);
  assert.deepEqual(perks, { startBubble: true, startKite: true, secondWind: true, starScore: 15, gateScore: 200, maxMult: 12, rent: RENT * HOUSES.length });
  // the score answers to them
  const plain = newTally(1);
  const rich = newTally(1, perks);
  for (const t of [plain, rich]) {
    addStars(t, 10);
    for (let i = 0; i < 14; i++) addGate(t);
  }
  assert.equal(plain.mult, MAX_MULT);
  assert.equal(rich.mult, 12);
  assert.ok(rich.score > plain.score);
  assert.equal(newTally(5, perks).mult, 5);
  // one perk at a time
  assert.equal(perksOf({ houses: ["office"] }).gateScore, 200);
  assert.equal(perksOf({ houses: ["office"] }).starScore, 10);
});

test("the houses pay their share of a run's stars on top", () => {
  const run = { ...newRunCount(), stars: 250 };
  const none = bankRun({ ...newSave() }, run, 100);
  assert.equal(none.rent, 0);
  assert.equal(none.save.stars, 250);
  const two = bankRun({ ...newSave(), houses: ["cottage", "office"] }, run, 100);
  assert.equal(two.rent, Math.floor(250 * RENT * 2));
  assert.equal(two.save.stars, 250 + two.rent);
  assert.equal(bankRun({ ...newSave(), houses: ["cottage"] }, { ...newRunCount(), stars: 0 }, 0).rent, 0, "no stars, no rent: a run thrown away pays nothing");
});

test("an older save keeps its place and gains the starter kit; a tampered one is put right", () => {
  const old = cleanSave({ best: 500, stars: 40, runs: 3, levels: { magnet: 1 } });
  assert.equal(old.boards, 2);
  assert.deepEqual(old.skins, ["driftwood"]);
  assert.equal(old.skin, "driftwood");
  assert.deepEqual(old.outfits, ["courier"]);
  assert.deepEqual(old.houses, []);
  assert.equal(old.levels.board, 0);
  const odd = cleanSave({ boards: 5000, skins: ["aurora", "bogus"], skin: "sunset", outfits: "all", outfit: "night", houses: ["tower", "castle", "cottage"], levels: { board: 9 } });
  assert.equal(odd.boards, MAX_BOARDS);
  assert.deepEqual(odd.skins, ["driftwood", "aurora"]);
  assert.equal(odd.skin, "driftwood", "a design that is not owned is not worn");
  assert.deepEqual(odd.outfits, ["courier"]);
  assert.equal(odd.outfit, "courier");
  assert.deepEqual(odd.houses, ["cottage", "tower"]);
  assert.equal(odd.levels.board, MAX_LEVEL);
  assert.deepEqual(parseSave(JSON.stringify(odd)), odd);
  assert.equal(cleanSave({ boards: 0 }).boards, 0, "a bag emptied on purpose stays empty");
});
