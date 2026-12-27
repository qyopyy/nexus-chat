// Skypost — an original three-lane runner (Nexus 1.107.0). Pip, a puffin
// courier, runs a boardwalk between floating islands: hop the lost parcels,
// belly-slide under the sign beams, step round the chimneys, jump the gaps,
// and collect stars on the way to the next mailbox gate.
//
// This file is the game without a screen: the course (made from a seed, so
// a run can be replayed and tested), how Pip moves, what counts as a hit,
// the score, the missions and what is kept on the device. The picture and
// the sound are in src/components/skypost/. Everything here is plain
// numbers, in metres and seconds; "d" is distance along the course.

/** A small, fast seeded generator (mulberry32): the same seed gives the same course. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// The measures of the world.

/** Lanes are -1, 0, 1; this is the distance between their middles. */
export const LANE_W = 2.2;
/** The boardwalk is laid in tiles this long; a gap is a whole number of them. */
export const TILE = 2;
export const GRAVITY = 34;
export const JUMP_V = 10.6;
/** How long a belly-slide lasts, and how tall Pip is standing and sliding. */
export const SLIDE_TIME = 0.62;
export const STAND_H = 1.15;
export const SLIDE_H = 0.5;
/** How fast Pip crosses from one lane to the next (m/s sideways). */
export const LANE_SPEED = 16;
/** Under the kite Pip flies at this height, over everything. */
export const KITE_Y = 3.3;
/** After the kite sets Pip down, and after a shield breaks, nothing can hit for this long. */
export const GRACE = 1.2;
/** A mailbox gate stands every this many metres; each one adds one to the multiplier, up to MAX_MULT. */
export const GATE_EVERY = 250;
export const MAX_MULT = 10;
/** Half-widths used for hits: Pip's, and what stands in a lane. Kinder than the picture. */
export const PIP_HALF = 0.3;
export const BLOCK_HALF = 0.66;
/** A star is taken from this far away; the magnet reaches further. */
export const STAR_REACH = 0.95;
export const MAGNET_REACH = 5.2;

/** The air time and the height of a jump, from the two numbers above. */
/** After the kite sets Pip down, this long on whole boards before any gap. */
export const KITE_LAND_MARGIN = 0.45;
/** A Skyboard that runs out leaves this long on whole boards before any gap. */
export const BOARD_END_MARGIN = 0.45;
/** How long the drop from the kite's height takes. */
export const KITE_DROP_TIME = Math.sqrt((2 * KITE_Y) / GRAVITY);
export const JUMP_TIME = (2 * JUMP_V) / GRAVITY;
export const JUMP_HEIGHT = (JUMP_V * JUMP_V) / (2 * GRAVITY);

/** How fast Pip runs after d metres: 10 m/s at the start, towards 20. */
export function speedAt(d: number): number {
  return 10 + 10 * (1 - Math.exp(-Math.max(0, d) / 1500));
}

/** How hard the course is at d: 0 at the start, one step every 350 m, up to 5. */
export function tierAt(d: number): number {
  return Math.min(5, Math.floor(Math.max(0, d) / 350));
}

/** The seconds a player gets between two things that each need an action. Shrinks with the tier, never under 0.72. */
export function reactionAt(d: number): number {
  return Math.max(0.72, 1.22 - tierAt(d) * 0.1);
}

// ---------------------------------------------------------------------------
// What is on the course.

export type ObstacleKind = "parcels" | "beam" | "pillar" | "barrel";
export type PowerKind = "magnet" | "shield" | "double" | "kite";
export const POWER_KINDS: readonly PowerKind[] = ["magnet", "shield", "double", "kite"];

export interface Obstacle {
  id: number;
  kind: ObstacleKind;
  lane: number;
  /** where it starts, and how long it is along the course */
  d: number;
  len: number;
  /** the band of height it fills: Pip is hit when Pip's own band overlaps it */
  y0: number;
  y1: number;
  /** how far it moves for every metre Pip runs once Pip is within ROLL_FROM of it (a barrel rolls towards Pip: negative; the rest stand still: 0) */
  v: number;
}

export interface Star {
  id: number;
  lane: number;
  d: number;
  y: number;
}

export interface Pickup {
  id: number;
  kind: PowerKind;
  lane: number;
  d: number;
}

export interface Gap {
  d: number;
  len: number;
}

export interface Gate {
  d: number;
  /** which gate this is: 1 for the first */
  n: number;
}

/** One stretch of the course, in order of distance. */
export interface Chunk {
  from: number;
  to: number;
  /** what it asks for, for the tests and the hints */
  pattern: string;
  obstacles: Obstacle[];
  stars: Star[];
  pickups: Pickup[];
  gaps: Gap[];
  gates: Gate[];
}

const BAND: Record<ObstacleKind, { y0: number; y1: number; len: number; v: number }> = {
  parcels: { y0: 0, y1: 0.95, len: 1.0, v: 0 },
  beam: { y0: 1.0, y1: 2.5, len: 0.5, v: 0 },
  pillar: { y0: 0, y1: 4, len: 1.2, v: 0 },
  barrel: { y0: 0, y1: 0.9, len: 1.0, v: -0.35 },
};

/** A barrel starts rolling when Pip is this close to where it stands. */
export const ROLL_FROM = 34;

/** The height of a jump t seconds after take-off (0 outside the jump). */
export function jumpY(t: number): number {
  if (t <= 0 || t >= JUMP_TIME) return 0;
  return JUMP_V * t - 0.5 * GRAVITY * t * t;
}

export interface Course {
  /** The next stretch. Call it again for the one after: the course has no end. */
  next(): Chunk;
  /** how far the course has been laid so far */
  laid(): number;
}

/**
 * A course from a seed. Each stretch is one pattern: something to do, the
 * stars that show the way through it, and enough empty boardwalk after it
 * to see the next one coming. Whatever the seed, every pattern leaves a way
 * through that needs no more than one action at a time.
 */
export function makeCourse(seed: number): Course {
  const rnd = seeded(seed);
  let at = 0;
  let id = 1;
  let gates = 0;
  let sincePower = 0;
  let last = "";

  const pick = <T,>(list: readonly T[]): T => list[Math.floor(rnd() * list.length)];
  const lanes3 = [-1, 0, 1];
  const ob = (kind: ObstacleKind, lane: number, d: number): Obstacle => {
    const b = BAND[kind];
    return { id: id++, kind, lane, d, len: b.len, y0: b.y0, y1: b.y1, v: b.v };
  };
  const line = (lane: number, from: number, n: number, gap = 1.6, y = 0.7): Star[] => {
    const out: Star[] = [];
    for (let i = 0; i < n; i++) out.push({ id: id++, lane, d: from + i * gap, y });
    return out;
  };
  /** stars along the path of a jump that starts at `from` */
  const arc = (lane: number, from: number, speed: number, n = 5): Star[] => {
    const out: Star[] = [];
    for (let i = 0; i < n; i++) {
      const t = ((i + 0.5) / n) * JUMP_TIME;
      out.push({ id: id++, lane, d: from + speed * t, y: 0.7 + jumpY(t) });
    }
    return out;
  };

  const next = (): Chunk => {
    const from = at;
    const c: Chunk = { from, to: from, pattern: "", obstacles: [], stars: [], pickups: [], gaps: [], gates: [] };
    const speed = speedAt(from);
    const tier = tierAt(from);
    const room = speed * reactionAt(from); // the empty metres one action needs
    const end = (len: number, pattern: string) => {
      c.to = from + Math.ceil(len / TILE) * TILE;
      c.pattern = pattern;
      at = c.to;
      last = pattern;
      sincePower += c.to - from;
      return c;
    };

    // The first stretch is a clear run with a line of stars: time to find the controls.
    if (from === 0) {
      c.stars.push(...line(0, 14, 8, 2));
      return end(40, "start");
    }
    // A mailbox gate whenever the next one is due: a clear stretch, the gate in its middle.
    if (from >= (gates + 1) * GATE_EVERY - 20) {
      gates++;
      c.gates.push({ d: from + 12, n: gates });
      c.stars.push(...line(-1, from + 6, 5, 1.5), ...line(0, from + 6, 5, 1.5), ...line(1, from + 6, 5, 1.5));
      return end(26, "gate");
    }
    // A power-up now and then, alone in a lane of a clear stretch.
    if (sincePower > 190 + rnd() * 90 && last !== "power") {
      sincePower = 0;
      const lane = pick(lanes3);
      c.pickups.push({ id: id++, kind: pick(POWER_KINDS), lane, d: from + 8 });
      c.stars.push(...line(lane, from + 2, 3, 1.6));
      const done = end(16, "power");
      sincePower = 0;
      return done;
    }

    // What can come now: more of the harder patterns the further the run has gone.
    const menu: string[] = ["single", "single", "double"];
    if (tier >= 1) menu.push("hurdles", "beams", "gap");
    if (tier >= 2) menu.push("slalom", "barrel", "double");
    if (tier >= 3) menu.push("combo", "gap", "slalom");
    if (tier >= 4) menu.push("combo", "barrel");
    let pattern = pick(menu);
    if (pattern === last && rnd() < 0.7) pattern = pick(menu);

    if (pattern === "single") {
      // one thing in one lane; the stars are in a lane beside it
      const kind = pick(tier === 0 ? (["parcels", "pillar", "beam"] as const) : (["parcels", "pillar", "beam", "pillar"] as const));
      const lane = pick(lanes3);
      const d = from + room;
      c.obstacles.push(ob(kind, lane, d));
      const free = pick(lanes3.filter((l) => l !== lane));
      c.stars.push(...line(free, d - 4, 6));
      return end(room + 6, pattern);
    }
    if (pattern === "double") {
      // two lanes shut: one way through
      const open = pick(lanes3);
      const d = from + room;
      for (const l of lanes3) if (l !== open) c.obstacles.push(ob(rnd() < 0.5 ? "pillar" : "parcels", l, d));
      c.stars.push(...line(open, d - 5, 7));
      return end(room + 7, pattern);
    }
    if (pattern === "hurdles") {
      // parcels across the whole boardwalk: jump
      const d = from + room;
      for (const l of lanes3) c.obstacles.push(ob("parcels", l, d));
      c.stars.push(...arc(pick(lanes3), d - speed * JUMP_TIME * 0.5 + 0.5, speed));
      return end(room + speed * 0.5 + 4, pattern);
    }
    if (pattern === "beams") {
      // sign beams across the whole boardwalk: slide
      const d = from + room;
      for (const l of lanes3) c.obstacles.push(ob("beam", l, d));
      c.stars.push(...line(pick(lanes3), d - 3, 5, 1.5, 0.35));
      return end(room + speed * 0.5 + 4, pattern);
    }
    if (pattern === "gap") {
      // boards missing: jump. Never longer than a jump at this speed clears with room to spare.
      const tiles = speed * JUMP_TIME >= 10 ? 3 : 2;
      const d = Math.ceil((from + room) / TILE) * TILE;
      c.gaps.push({ d, len: tiles * TILE });
      c.stars.push(...arc(pick(lanes3), d - (speed * JUMP_TIME - tiles * TILE) / 2, speed));
      return end(d - from + tiles * TILE + speed * 0.5 + 4, pattern);
    }
    if (pattern === "slalom") {
      // three chimneys, one after another, each in the lane the last one left you in
      const step = Math.max(9, room * 0.8);
      let lane = pick(lanes3);
      let d = from + room;
      for (let i = 0; i < 3; i++) {
        c.obstacles.push(ob("pillar", lane, d));
        const to = pick(lanes3.filter((l) => l !== lane));
        c.stars.push(...line(to, d - 2, 4, 1.5));
        lane = to;
        d += step;
      }
      return end(d - from + 2, pattern);
    }
    if (pattern === "barrel") {
      // a barrel rolls up one lane; the lanes beside it have a parcel to hop or are clear
      const lane = pick(lanes3);
      const meet = from + room + 6; // where Pip and the barrel meet
      const k = -BAND.barrel.v;
      c.obstacles.push(ob("barrel", lane, meet + (ROLL_FROM * k) / (1 + k)));
      const free = pick(lanes3.filter((l) => l !== lane));
      c.stars.push(...line(free, from + room, 6));
      return end(room + 14, pattern);
    }
    // combo: hurdles, then beams (or the other way round), a full reaction apart
    {
      const firstJump = rnd() < 0.5;
      const d1 = from + room;
      const d2 = d1 + Math.max(room, speed * (JUMP_TIME + 0.42));
      for (const l of lanes3) c.obstacles.push(ob(firstJump ? "parcels" : "beam", l, d1));
      for (const l of lanes3) c.obstacles.push(ob(firstJump ? "beam" : "parcels", l, d2));
      const lane = pick(lanes3);
      if (firstJump) c.stars.push(...arc(lane, d1 - speed * JUMP_TIME * 0.5 + 0.5, speed), ...line(lane, d2 - 3, 4, 1.5, 0.35));
      else c.stars.push(...line(lane, d1 - 3, 4, 1.5, 0.35), ...arc(lane, d2 - speed * JUMP_TIME * 0.5 + 0.5, speed));
      return end(d2 - from + speed * 0.5 + 4, "combo");
    }
  };

  return { next, laid: () => at };
}

// ---------------------------------------------------------------------------
// Pip.

export type Action = "left" | "right" | "jump" | "slide";

export interface Pip {
  /** the lane Pip is heading for, and where Pip is across the boardwalk right now (metres) */
  lane: number;
  x: number;
  /** height of Pip's feet above the boards, and how fast that is changing */
  y: number;
  vy: number;
  /** true from take-off (or stepping off an edge) until landing */
  air: boolean;
  /** seconds of belly-slide left */
  slide: number;
  /** seconds of kite left, and of the grace after it or after a broken shield */
  kite: number;
  grace: number;
  /** seconds left in which a jump still works after running off an edge */
  coyote: number;
  /** an action asked for while it could not be done yet, and how long it is still wanted */
  queued: Action | null;
  queuedFor: number;
  /** seconds of Skyboard left: on it Pip floats over gaps, and a knock breaks the board instead of ending the run */
  board: number;
  /** how far along the course */
  d: number;
}

export function newPip(): Pip {
  return { lane: 0, x: 0, y: 0, vy: 0, air: false, slide: 0, kite: 0, grace: 0, coyote: 0, queued: null, queuedFor: 0, board: 0, d: 0 };
}

/** The band of height Pip fills right now. */
export function pipBand(p: Pip): { y0: number; y1: number } {
  return { y0: p.y, y1: p.y + (p.slide > 0 ? SLIDE_H : STAND_H) };
}

/**
 * What an action does. Lanes change at once, also in the air. A jump needs
 * the boards; a slide in the air drops Pip fast and slides on landing. What
 * cannot be done yet is remembered for a moment (a jump pressed just before
 * landing still happens), and a jump pressed a moment after running off an
 * edge still counts. True when the action took effect now.
 */
export function act(p: Pip, a: Action): boolean {
  if (a === "left" || a === "right") {
    const to = Math.max(-1, Math.min(1, p.lane + (a === "left" ? -1 : 1)));
    if (to === p.lane) return false;
    p.lane = to;
    return true;
  }
  if (p.kite > 0) return false; // the kite flies itself
  if (a === "jump") {
    if (p.air && !(p.coyote > 0)) {
      p.queued = "jump";
      p.queuedFor = 0.16;
      return false;
    }
    p.vy = JUMP_V;
    p.y = Math.max(p.y, 0);
    p.air = true;
    p.slide = 0;
    p.coyote = 0;
    return true;
  }
  if (p.air) {
    p.vy = Math.min(p.vy, -18);
    p.queued = "slide";
    p.queuedFor = 0.5;
    return false;
  }
  p.slide = SLIDE_TIME;
  return true;
}

/** Step onto a Skyboard for `seconds`. False when Pip is already on one, or under the kite. */
export function rideBoard(p: Pip, seconds: number): boolean {
  if (p.board > 0 || p.kite > 0 || !(seconds > 0)) return false;
  p.board = seconds;
  return true;
}

/** A knock while on the board: the board is gone, Pip runs on with a moment of grace. False when there was no board. */
export function breakBoard(p: Pip): boolean {
  if (!(p.board > 0)) return false;
  p.board = 0;
  p.grace = Math.max(p.grace, GRACE);
  return true;
}

/** True when the boards are missing under d. */
export function overGap(gaps: readonly Gap[], d: number): boolean {
  for (const g of gaps) if (d > g.d + 0.12 && d < g.d + g.len - 0.12) return true;
  return false;
}

export type StepEvent = "land" | "fell" | "jump" | "slide";

/**
 * Move Pip on by dt seconds at `speed`. Returns what happened: "land" when
 * the feet come back to the boards, "fell" when Pip has dropped through a
 * gap (the run is over), "jump"/"slide" when a remembered action fired.
 */
export function stepPip(p: Pip, dt: number, speed: number, gaps: readonly Gap[]): StepEvent[] {
  const ev: StepEvent[] = [];
  p.d += speed * dt;
  const tx = p.lane * LANE_W;
  const dx = tx - p.x;
  const mx = LANE_SPEED * dt;
  p.x = Math.abs(dx) <= mx ? tx : p.x + Math.sign(dx) * mx;
  if (p.slide > 0) p.slide = Math.max(0, p.slide - dt);
  if (p.grace > 0) p.grace = Math.max(0, p.grace - dt);
  if (p.coyote > 0) p.coyote = Math.max(0, p.coyote - dt);
  if (p.queuedFor > 0) {
    p.queuedFor -= dt;
    if (p.queuedFor <= 0) p.queued = null;
  }

  if (p.kite > 0) {
    p.kite = Math.max(0, p.kite - dt);
    // rise to the kite's height and hold it; when it runs out, come down under gravity with a moment of grace
    p.y += (KITE_Y - p.y) * Math.min(1, dt * 5);
    p.vy = 0;
    p.air = true;
    p.slide = 0;
    if (p.kite === 0) {
      // the kite never sets Pip down into a gap, nor so close before one that there is no time to jump it:
      // it carries on until the boards under the landing, and for a moment's run after it, are whole
      const from = p.d - 1;
      const to = p.d + speed * (KITE_DROP_TIME + KITE_LAND_MARGIN);
      if (gaps.some((g) => g.d < to && g.d + g.len > from)) p.kite = dt;
      else p.grace = Math.max(p.grace, GRACE);
    }
    return ev;
  }

  // On the Skyboard the gaps do not count: it floats. Like the kite, it never gives out over a gap or
  // so close before one that there is no time to jump it.
  const floating = p.board > 0;
  if (floating) {
    p.board = Math.max(0, p.board - dt);
    if (p.board === 0) {
      const to = p.d + speed * BOARD_END_MARGIN;
      if (gaps.some((g) => g.d < to && g.d + g.len > p.d - 1)) p.board = dt;
    }
  }
  const hole = !floating && overGap(gaps, p.d);

  if (p.air) {
    // exact for a steady pull, whatever the step: the arc is the same at 60 and at 120 pictures a second
    p.y += p.vy * dt - 0.5 * GRAVITY * dt * dt;
    p.vy -= GRAVITY * dt;
    if (p.y <= 0 && p.vy <= 0) {
      if (hole) {
        if (p.y < -1.4) ev.push("fell");
      } else if (p.y > -0.45) {
        // back on the boards (a foot that has only just dipped under the edge still counts)
        p.y = 0;
        p.vy = 0;
        p.air = false;
        ev.push("land");
        if (p.queued === "jump") {
          p.queued = null;
          p.vy = JUMP_V;
          p.air = true;
          ev.push("jump");
        } else if (p.queued === "slide") {
          p.queued = null;
          p.slide = SLIDE_TIME;
          ev.push("slide");
        }
      } else if (p.y < -1.4) ev.push("fell");
    }
  } else if (hole) {
    // ran off the edge: falling, but a jump in the next moment still takes off
    p.air = true;
    p.vy = 0;
    p.slide = 0;
    p.coyote = 0.11;
  }
  return ev;
}

/** True when Pip, where Pip is now, overlaps this obstacle. `od` is where the obstacle is now (barrels move). */
export function hits(p: Pip, o: Obstacle, od: number = o.d): boolean {
  if (p.kite > 0 || p.grace > 0) return false;
  if (p.d + PIP_HALF < od || p.d - PIP_HALF > od + o.len) return false;
  if (Math.abs(p.x - o.lane * LANE_W) > PIP_HALF + BLOCK_HALF) return false;
  const b = pipBand(p);
  return b.y1 > o.y0 + 0.02 && b.y0 < o.y1 - 0.02;
}

/** Where an obstacle is when Pip is at pipD: a barrel rolls towards Pip once Pip is within ROLL_FROM of where it stood; the rest stay. */
export function obstacleAt(o: Obstacle, pipD: number): number {
  if (o.v === 0) return o.d;
  const into = pipD - (o.d - ROLL_FROM);
  return into <= 0 ? o.d : o.d + o.v * into;
}

/** True when a star at (sx, sy, sd) is taken by Pip: within reach, or within the magnet's reach when it is on. */
export function takes(p: Pip, sx: number, sy: number, sd: number, magnet: boolean): boolean {
  const dz = sd - p.d;
  const dx = sx - p.x;
  const dy = sy - (p.y + 0.6);
  if (magnet) return dz * dz + dx * dx + dy * dy < MAGNET_REACH * MAGNET_REACH;
  return Math.abs(dz) < 0.9 && Math.abs(dx) < STAR_REACH && Math.abs(dy) < 1.05;
}

// ---------------------------------------------------------------------------
// The score.

/** The score of a run: every metre and every star counts, times the multiplier they were earned under. */
export interface Tally {
  metres: number;
  stars: number;
  gates: number;
  mult: number;
  score: number;
  /** what a star and a gate score (times the multiplier), and how high the multiplier goes: the houses change these */
  starScore: number;
  gateScore: number;
  maxMult: number;
}

export function newTally(startMult = 1, perks: Perks = NO_PERKS): Tally {
  return { metres: 0, stars: 0, gates: 0, mult: Math.max(1, Math.min(perks.maxMult, startMult)), score: 0, starScore: perks.starScore, gateScore: perks.gateScore, maxMult: perks.maxMult };
}

/** Pip ran `metres` more. */
export function addMetres(t: Tally, metres: number): void {
  t.metres += metres;
  t.score += metres * t.mult;
}

/** Pip took `n` stars (two for one while Double is on). */
export function addStars(t: Tally, n: number): void {
  t.stars += n;
  t.score += n * t.starScore * t.mult;
}

/** Pip ran through a mailbox gate. */
export function addGate(t: Tally): void {
  t.gates += 1;
  t.mult = Math.min(t.maxMult, t.mult + 1);
  t.score += t.gateScore * t.mult;
}

// ---------------------------------------------------------------------------
// Missions, upgrades, and what is kept on the device.

export type MissionKind = "stars" | "metres" | "jumps" | "slides" | "gates" | "powers" | "runs";

export interface Mission {
  id: string;
  kind: MissionKind;
  /** "run": in one run; "total": added up over runs */
  scope: "run" | "total";
  goal: number;
  text: string;
}

/** Three missions at a time; finishing a set starts the next and raises Pip's rank (a higher multiplier at the start of every run). */
export const MISSION_SETS: readonly (readonly Mission[])[] = [
  [
    { id: "s1a", kind: "stars", scope: "run", goal: 40, text: "Collect 40 stars in one run" },
    { id: "s1b", kind: "jumps", scope: "total", goal: 15, text: "Jump 15 times" },
    { id: "s1c", kind: "gates", scope: "total", goal: 1, text: "Reach a mailbox gate" },
  ],
  [
    { id: "s2a", kind: "metres", scope: "run", goal: 600, text: "Run 600 m in one run" },
    { id: "s2b", kind: "slides", scope: "total", goal: 20, text: "Belly-slide 20 times" },
    { id: "s2c", kind: "powers", scope: "total", goal: 3, text: "Pick up 3 power-ups" },
  ],
  [
    { id: "s3a", kind: "stars", scope: "run", goal: 120, text: "Collect 120 stars in one run" },
    { id: "s3b", kind: "gates", scope: "run", goal: 3, text: "Pass 3 gates in one run" },
    { id: "s3c", kind: "runs", scope: "total", goal: 5, text: "Finish 5 runs" },
  ],
  [
    { id: "s4a", kind: "metres", scope: "run", goal: 1500, text: "Run 1,500 m in one run" },
    { id: "s4b", kind: "stars", scope: "total", goal: 600, text: "Collect 600 stars" },
    { id: "s4c", kind: "powers", scope: "run", goal: 4, text: "Pick up 4 power-ups in one run" },
  ],
  [
    { id: "s5a", kind: "metres", scope: "run", goal: 2500, text: "Run 2,500 m in one run" },
    { id: "s5b", kind: "gates", scope: "run", goal: 8, text: "Pass 8 gates in one run" },
    { id: "s5c", kind: "stars", scope: "run", goal: 300, text: "Collect 300 stars in one run" },
  ],
];

/** The seconds each power-up lasts at upgrade level 0..4, and what the next level costs in stars. */
export const POWER_SECONDS = [6, 7.5, 9, 10.5, 12] as const;
/** How long a Skyboard lasts, by its level. */
export const BOARD_SECONDS = [18, 22, 26, 30, 35] as const;
export const UPGRADE_COST = [150, 320, 640, 1200] as const;
export const MAX_LEVEL = POWER_SECONDS.length - 1;
/** Everything with levels to buy: the four power-ups and the Skyboard. */
export type UpgradeKind = PowerKind | "board";
export const UPGRADE_KINDS: readonly UpgradeKind[] = ["magnet", "shield", "double", "kite", "board"];
export function upgradeSeconds(kind: UpgradeKind, level: number): number {
  return (kind === "board" ? BOARD_SECONDS : POWER_SECONDS)[Math.max(0, Math.min(MAX_LEVEL, level))];
}

// The shop. Skyboards are used up, one a ride; board designs and Pip's outfits are kept.
export const BOARD_PACKS = [
  { n: 1, cost: 60 },
  { n: 5, cost: 250 },
] as const;
export const MAX_BOARDS = 99;
export type SkinId = "driftwood" | "airmail" | "sunset" | "aurora";
export interface Skin {
  id: SkinId;
  name: string;
  cost: number;
  /** the deck, its stripe and its rails */
  deck: number;
  stripe: number;
  rail: number;
}
export const BOARD_SKINS: readonly Skin[] = [
  { id: "driftwood", name: "Driftwood", cost: 0, deck: 0xc98f52, stripe: 0xfbf6ea, rail: 0x73492b },
  { id: "airmail", name: "Airmail", cost: 300, deck: 0xfbf6ea, stripe: 0xd8423f, rail: 0x3f7de0 },
  { id: "sunset", name: "Sunset", cost: 600, deck: 0xff8a2a, stripe: 0xffd166, rail: 0xb5305a },
  { id: "aurora", name: "Aurora", cost: 1000, deck: 0x1f9a8a, stripe: 0x9b6bff, rail: 0x16324f },
];
export type OutfitId = "courier" | "storm" | "night" | "festival";
export interface Outfit {
  id: OutfitId;
  name: string;
  cost: number;
  cap: number;
  scarf: number;
  bag: number;
}
export const OUTFITS: readonly Outfit[] = [
  { id: "courier", name: "Courier blue", cost: 0, cap: 0x2f6fd6, scarf: 0xd8423f, bag: 0x8d5528 },
  { id: "storm", name: "Storm yellow", cost: 500, cap: 0xf2b705, scarf: 0x2e3443, bag: 0x3f7de0 },
  { id: "night", name: "Night post", cost: 900, cap: 0x2b2f5e, scarf: 0x7ee0c3, bag: 0x4a3f7a },
  { id: "festival", name: "Festival red", cost: 1500, cap: 0xc2313a, scarf: 0xffc93a, bag: 0x1f9a5e },
];

// The couriers of the Sky Post. Pip is everyone's first; the others are hired with stars. Who carries the mail
// changes how a run looks, never how it plays: every courier jumps, slides and is knocked over alike.
export type CourierId =
  | "pip" | "tuppence" | "bramble" | "pidge" | "saffron" | "marlow" | "tock" | "flint" | "swoop" | "pistachio"
  | "indigo" | "ember" | "pocket" | "nib" | "dart" | "barnaby" | "odette" | "thimble" | "reveille" | "meringue"
  | "mango" | "gulliver" | "bundle" | "coralie" | "calypso" | "summit" | "biscuit" | "lazuli" | "cinder" | "fold";
export interface Courier {
  id: CourierId;
  name: string;
  /** what kind of bird */
  kind: string;
  /** a line about them, for the staff board */
  line: string;
  cost: number;
}
export const COURIERS: readonly Courier[] = [
  { id: "pip", name: "Pip", kind: "Puffin", line: "First on the round every morning.", cost: 0 },
  { id: "tuppence", name: "Tuppence", kind: "Wren", line: "Smallest on the staff, loudest in the sorting room.", cost: 150 },
  { id: "bramble", name: "Bramble", kind: "Robin", line: "Brings the winter cards, whatever the weather.", cost: 200 },
  { id: "pidge", name: "Pidge", kind: "Carrier pigeon", line: "Five generations in the post.", cost: 250 },
  { id: "saffron", name: "Saffron", kind: "Canary", line: "Sings the house numbers on the way.", cost: 300 },
  { id: "marlow", name: "Marlow", kind: "Mallard", line: "Takes the river round, and the puddles too.", cost: 350 },
  { id: "tock", name: "Tock", kind: "Woodpecker", line: "Knocks on every door. Twice.", cost: 400 },
  { id: "flint", name: "Flint", kind: "Crow", line: "Never forgets an address.", cost: 450 },
  { id: "swoop", name: "Swoop", kind: "Swallow", line: "Back every spring with the far mail.", cost: 500 },
  { id: "pistachio", name: "Pistachio", kind: "Budgerigar", line: "Reads the postcards out loud. All of them.", cost: 600 },
  { id: "indigo", name: "Indigo", kind: "Jay", line: "Hides the spare stamps, then finds them again.", cost: 700 },
  { id: "ember", name: "Ember", kind: "Cardinal", line: "Easy to spot against the snow.", cost: 800 },
  { id: "pocket", name: "Pocket", kind: "Magpie", line: "Lost property goes missing when Pocket is in.", cost: 900 },
  { id: "nib", name: "Nib", kind: "Kiwi", line: "Works the night round, nose first.", cost: 1000 },
  { id: "dart", name: "Dart", kind: "Kingfisher", line: "Fastest across the water.", cost: 1100 },
  { id: "barnaby", name: "Barnaby", kind: "Horned owl", line: "Sorts the mail by moonlight.", cost: 1200 },
  { id: "odette", name: "Odette", kind: "Snowy owl", line: "Flies the northern round without a sound.", cost: 1400 },
  { id: "thimble", name: "Thimble", kind: "Hummingbird", line: "Small parcels only.", cost: 1600 },
  { id: "reveille", name: "Reveille", kind: "Rooster", line: "The early post. The very early post.", cost: 1800 },
  { id: "meringue", name: "Meringue", kind: "Cockatoo", line: "Crest up means the parcel is fragile.", cost: 2000 },
  { id: "mango", name: "Mango", kind: "Toucan", line: "Carries the letters in that beak.", cost: 2200 },
  { id: "gulliver", name: "Gulliver", kind: "Pelican", line: "Does the bulk mail in one go.", cost: 2400 },
  { id: "bundle", name: "Bundle", kind: "Stork", line: "Special deliveries a speciality.", cost: 2700 },
  { id: "coralie", name: "Coralie", kind: "Flamingo", line: "Stands on one leg at every doorstep.", cost: 3000 },
  { id: "calypso", name: "Calypso", kind: "Macaw", line: "Brings the island mail, and the gossip.", cost: 3300 },
  { id: "summit", name: "Summit", kind: "Eagle", line: "Takes the mountain round nobody else will.", cost: 3600 },
  { id: "biscuit", name: "Biscuit", kind: "Dodo", line: "Not extinct. Just late.", cost: 4000 },
  { id: "lazuli", name: "Lazuli", kind: "Peacock", line: "Every delivery is an entrance.", cost: 4500 },
  { id: "cinder", name: "Cinder", kind: "Firebird", line: "Keeps the night mail warm.", cost: 5000 },
  { id: "fold", name: "Fold", kind: "Paper crane", line: "A letter that learned to deliver itself.", cost: 6000 },
];

// Post Town. Stars buy houses on Pip's home island; each house changes the game a little for good
// and pays a share of every run's stars on top.
export type HouseId = "cottage" | "office" | "bakery" | "dock" | "lighthouse" | "tower";
export interface House {
  id: HouseId;
  name: string;
  cost: number;
  perk: string;
}
export const HOUSES: readonly House[] = [
  { id: "cottage", name: "Puffin Cottage", cost: 300, perk: "Every run starts inside a Bubble." },
  { id: "office", name: "Sorting Office", cost: 900, perk: "Gates pay double." },
  { id: "bakery", name: "Bakery", cost: 1800, perk: "The first knock of a run does not end it." },
  { id: "dock", name: "Balloon Dock", cost: 3000, perk: "Every run starts with a kite flight." },
  { id: "lighthouse", name: "Lighthouse", cost: 4500, perk: "Every star scores half as much again." },
  { id: "tower", name: "Clock Tower", cost: 7000, perk: "The multiplier climbs to ×12." },
];
/** The share of a run's stars that each house pays on top. */
export const RENT = 0.04;
/** How long the cottage's Bubble and the dock's kite flight last. */
export const START_BUBBLE = 30;
export const START_KITE = 5;

/** What the houses change. */
export interface Perks {
  startBubble: boolean;
  startKite: boolean;
  secondWind: boolean;
  starScore: number;
  gateScore: number;
  maxMult: number;
  /** stars paid on top of a run's stars, as a share */
  rent: number;
}
export const NO_PERKS: Perks = { startBubble: false, startKite: false, secondWind: false, starScore: 10, gateScore: 100, maxMult: MAX_MULT, rent: 0 };
export function perksOf(save: Pick<Save, "houses">): Perks {
  const has = (id: HouseId) => save.houses.includes(id);
  return { startBubble: has("cottage"), startKite: has("dock"), secondWind: has("bakery"), starScore: has("lighthouse") ? 15 : 10, gateScore: has("office") ? 200 : 100, maxMult: has("tower") ? 12 : MAX_MULT, rent: RENT * save.houses.length };
}

export interface Save {
  /** best score, and the stars in the wallet */
  best: number;
  stars: number;
  runs: number;
  /** which mission set is open, how far each of its three missions has got, and Pip's rank (sets finished) */
  set: number;
  progress: [number, number, number];
  rank: number;
  levels: Record<UpgradeKind, number>;
  /** Skyboards in the bag, the board designs and outfits owned, and the ones in use */
  boards: number;
  skins: SkinId[];
  skin: SkinId;
  outfits: OutfitId[];
  outfit: OutfitId;
  /** the couriers hired, and the one on the round */
  couriers: CourierId[];
  courier: CourierId;
  /** the houses bought in Post Town */
  houses: HouseId[];
  music: boolean;
  sound: boolean;
  /** shown the controls once */
  taught: boolean;
}

export const SAVE_KEY = "skypost.save.v1";

export function newSave(): Save {
  // a new courier is handed two Skyboards to try
  return { best: 0, stars: 0, runs: 0, set: 0, progress: [0, 0, 0], rank: 0, levels: { magnet: 0, shield: 0, double: 0, kite: 0, board: 0 }, boards: 2, skins: ["driftwood"], skin: "driftwood", outfits: ["courier"], outfit: "courier", couriers: ["pip"], courier: "pip", houses: [], music: true, sound: true, taught: false };
}

const whole = (v: unknown, max: number): number => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0);

/** Whatever was stored, as a save the game can use. */
export function cleanSave(raw: unknown): Save {
  const s = newSave();
  if (!raw || typeof raw !== "object") return s;
  const r = raw as Record<string, unknown>;
  s.best = whole(r.best, 1e9);
  s.stars = whole(r.stars, 1e9);
  s.runs = whole(r.runs, 1e9);
  s.rank = whole(r.rank, MISSION_SETS.length);
  s.set = Math.min(whole(r.set, MISSION_SETS.length), s.rank);
  if (Array.isArray(r.progress)) s.progress = [whole(r.progress[0], 1e9), whole(r.progress[1], 1e9), whole(r.progress[2], 1e9)];
  const lv = (r.levels && typeof r.levels === "object" ? r.levels : {}) as Record<string, unknown>;
  for (const k of UPGRADE_KINDS) s.levels[k] = whole(lv[k], MAX_LEVEL);
  // a save from before the shop and the town has none of these: it keeps the starter boards and the first design and outfit
  if (r.boards !== undefined) s.boards = whole(r.boards, MAX_BOARDS);
  const owned = <T extends string>(v: unknown, all: readonly { id: T }[], first: T): T[] => {
    const got = Array.isArray(v) ? all.map((x) => x.id).filter((id) => v.includes(id)) : [];
    return got.includes(first) ? got : [first, ...got];
  };
  s.skins = owned(r.skins, BOARD_SKINS, "driftwood");
  s.skin = s.skins.includes(r.skin as SkinId) ? (r.skin as SkinId) : "driftwood";
  s.outfits = owned(r.outfits, OUTFITS, "courier");
  s.outfit = s.outfits.includes(r.outfit as OutfitId) ? (r.outfit as OutfitId) : "courier";
  // a save from before the staff board has nobody hired: Pip is on the round
  s.couriers = owned(r.couriers, COURIERS, "pip");
  s.courier = s.couriers.includes(r.courier as CourierId) ? (r.courier as CourierId) : "pip";
  s.houses = Array.isArray(r.houses) ? HOUSES.map((h) => h.id).filter((id) => (r.houses as unknown[]).includes(id)) : [];
  s.music = r.music !== false;
  s.sound = r.sound !== false;
  s.taught = r.taught === true;
  return s;
}

export function parseSave(text: string | null | undefined): Save {
  if (!text) return newSave();
  try {
    return cleanSave(JSON.parse(text));
  } catch {
    return newSave();
  }
}

/** The multiplier a run starts with: 1, plus one for each mission set finished (up to 5). */
export function startMult(save: Save): number {
  return 1 + Math.min(4, save.rank);
}

/** What one run did, for the missions. */
export interface RunCount {
  stars: number;
  metres: number;
  jumps: number;
  slides: number;
  gates: number;
  powers: number;
  /** Skyboards used up in the run */
  boards: number;
}

export function newRunCount(): RunCount {
  return { stars: 0, metres: 0, jumps: 0, slides: 0, gates: 0, powers: 0, boards: 0 };
}

/** The open missions, or none when every set is finished. */
export function openMissions(save: Save): readonly Mission[] {
  return MISSION_SETS[save.set] ?? [];
}

/**
 * Bank a finished run: the stars go to the wallet, the best score is kept,
 * the missions move on (a "run" mission keeps the best single run, a
 * "total" one adds up), and a finished set opens the next and raises the
 * rank. The houses pay their share of the run's stars on top, and the
 * Skyboards used are gone from the bag. Returns the new save and what was
 * finished and paid, for the end screen.
 */
export function bankRun(save: Save, run: RunCount, score: number): { save: Save; done: string[]; rankUp: boolean; newBest: boolean; rent: number } {
  const s: Save = { ...save, levels: { ...save.levels }, progress: [...save.progress] as [number, number, number], skins: [...save.skins], outfits: [...save.outfits], houses: [...save.houses] };
  const rent = Math.floor(Math.floor(run.stars) * perksOf(save).rent);
  s.stars += Math.floor(run.stars) + rent;
  s.boards = Math.max(0, s.boards - Math.floor(run.boards));
  s.runs += 1;
  const newBest = Math.floor(score) > s.best;
  if (newBest) s.best = Math.floor(score);
  const done: string[] = [];
  const set = MISSION_SETS[s.set];
  let rankUp = false;
  if (set) {
    set.forEach((m, i) => {
      const before = s.progress[i];
      const got = m.kind === "runs" ? 1 : Math.floor(run[m.kind]);
      s.progress[i] = Math.min(m.goal, m.scope === "run" ? Math.max(before, got) : before + got);
      if (before < m.goal && s.progress[i] >= m.goal) done.push(m.text);
    });
    if (set.every((m, i) => s.progress[i] >= m.goal)) {
      s.set += 1;
      s.rank += 1;
      s.progress = [0, 0, 0];
      rankUp = true;
    }
  }
  return { save: s, done, rankUp, newBest, rent };
}

/** Buy the next level of a power-up or of the Skyboard, when the wallet has the stars and there is a next level. */
export function buyUpgrade(save: Save, kind: UpgradeKind): Save | null {
  const level = save.levels[kind];
  if (level >= MAX_LEVEL) return null;
  const cost = UPGRADE_COST[level];
  if (save.stars < cost) return null;
  return { ...save, stars: save.stars - cost, levels: { ...save.levels, [kind]: level + 1 } };
}

/** Buy a pack of Skyboards (by its place in BOARD_PACKS), when the stars are there and the bag has room. */
export function buyBoards(save: Save, pack: number): Save | null {
  const p = BOARD_PACKS[pack];
  if (!p || save.stars < p.cost || save.boards + p.n > MAX_BOARDS) return null;
  return { ...save, stars: save.stars - p.cost, boards: save.boards + p.n };
}

/** Pick a board design: buys it first when it is not owned yet. Null when the stars are short. */
export function pickSkin(save: Save, id: SkinId): Save | null {
  const skin = BOARD_SKINS.find((k) => k.id === id);
  if (!skin) return null;
  if (save.skins.includes(id)) return { ...save, skin: id };
  if (save.stars < skin.cost) return null;
  return { ...save, stars: save.stars - skin.cost, skins: [...save.skins, id], skin: id };
}

/** Pick an outfit for Pip: buys it first when it is not owned yet. Null when the stars are short. */
export function pickOutfit(save: Save, id: OutfitId): Save | null {
  const outfit = OUTFITS.find((o) => o.id === id);
  if (!outfit) return null;
  if (save.outfits.includes(id)) return { ...save, outfit: id };
  if (save.stars < outfit.cost) return null;
  return { ...save, stars: save.stars - outfit.cost, outfits: [...save.outfits, id], outfit: id };
}

/** Put a courier on the round: hires them first when they are not on the staff yet. Null when the stars are short. */
export function pickCourier(save: Save, id: CourierId): Save | null {
  const who = COURIERS.find((c) => c.id === id);
  if (!who) return null;
  if (save.couriers.includes(id)) return { ...save, courier: id };
  if (save.stars < who.cost) return null;
  return { ...save, stars: save.stars - who.cost, couriers: [...save.couriers, id], courier: id };
}

/** Buy a house in Post Town, once. */
export function buyHouse(save: Save, id: HouseId): Save | null {
  const house = HOUSES.find((h) => h.id === id);
  if (!house || save.houses.includes(id) || save.stars < house.cost) return null;
  return { ...save, stars: save.stars - house.cost, houses: HOUSES.map((h) => h.id).filter((h) => h === id || save.houses.includes(h)) };
}

// ---------------------------------------------------------------------------
// The sky. Three places, one after another, each melting into the next.

export interface Biome {
  name: string;
  /** colours as 0xRRGGBB: the sky at the top and at the horizon, the fog, the sun's light, the light from the sky and from below */
  top: number;
  horizon: number;
  fog: number;
  sun: number;
  skyLight: number;
  groundLight: number;
  /** 0 day .. 1 night: stars, lanterns, the aurora */
  night: number;
}

export const BIOMES: readonly Biome[] = [
  { name: "Morning Isles", top: 0x3d8fe0, horizon: 0xcfeaff, fog: 0xcfeaff, sun: 0xfff3d6, skyLight: 0xd9efff, groundLight: 0xcdbb9c, night: 0 },
  { name: "Amber Cliffs", top: 0x6a4fb3, horizon: 0xffb27a, fog: 0xffc391, sun: 0xffc98a, skyLight: 0xffd9c2, groundLight: 0xb0705a, night: 0.25 },
  { name: "Aurora Night", top: 0x0a1034, horizon: 0x3a2f7a, fog: 0x2a2760, sun: 0x9fb4ff, skyLight: 0x6f7fd6, groundLight: 0x2c2a5c, night: 1 },
];
/** Each place lasts this long, the last stretch of it melting into the next. */
export const BIOME_LEN = 700;
export const BIOME_BLEND = 120;

/** Which two places the sky is between at d, and how far into the second (0..1). */
export function biomeAt(d: number): { a: number; b: number; t: number } {
  const n = BIOMES.length;
  const i = Math.floor(Math.max(0, d) / BIOME_LEN);
  const into = Math.max(0, d) - i * BIOME_LEN;
  const t = into > BIOME_LEN - BIOME_BLEND ? (into - (BIOME_LEN - BIOME_BLEND)) / BIOME_BLEND : 0;
  return { a: i % n, b: (i + 1) % n, t: t * t * (3 - 2 * t) };
}

/** Mix two 0xRRGGBB colours. */
export function mixColor(a: number, b: number, t: number): number {
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const r = Math.round(ar + (((b >> 16) & 255) - ar) * t);
  const g = Math.round(ag + (((b >> 8) & 255) - ag) * t);
  const bl = Math.round(ab + ((b & 255) - ab) * t);
  return (r << 16) | (g << 8) | bl;
}

// ---------------------------------------------------------------------------
// Swipes.

/**
 * A finger moved (dx, dy) pixels: which action that is. Nothing under
 * `min` pixels; otherwise the longer axis decides (up is a jump, down a
 * slide).
 */
export function swipeAction(dx: number, dy: number, min = 22): Action | null {
  if (Math.abs(dx) < min && Math.abs(dy) < min) return null;
  if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? "left" : "right";
  return dy < 0 ? "jump" : "slide";
}
