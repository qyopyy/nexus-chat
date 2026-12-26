import { test } from "node:test";
import assert from "node:assert/strict";
import { type GalaxyCanvas, STAR_TINTS, galaxyCanvasSize, galaxyStillFits, paintGalaxy, paintNebula, paintStars, planGalaxy, seeded } from "./dawGalaxy.ts";

test("seeded: the same seed gives the same numbers, between 0 and 1", () => {
  const a = seeded(999);
  const b = seeded(999);
  const c = seeded(1000);
  const first = [a(), a(), a(), a()];
  assert.deepEqual(first, [b(), b(), b(), b()]);
  assert.notDeepEqual(first, [c(), c(), c(), c()]);
  const r = seeded(7);
  for (let i = 0; i < 2000; i++) {
    const v = r();
    assert.ok(v >= 0 && v < 1, `out of range: ${v}`);
  }
});

test("planGalaxy: the same screen gets the same sky every time", () => {
  const one = planGalaxy(390, 844);
  const two = planGalaxy(390, 844);
  assert.deepEqual(one, two);
  assert.notDeepEqual(planGalaxy(390, 844, 1).arms.slice(0, 5), one.arms.slice(0, 5));
});

test("planGalaxy: a phone gets a whole galaxy, upper right, and a sky that is mostly faint", () => {
  const p = planGalaxy(390, 844);
  // the spiral's middle is on the screen, in its upper half, right of centre
  assert.ok(p.disc.x > 390 / 2 && p.disc.x < 390, `x ${p.disc.x}`);
  assert.ok(p.disc.y > 0 && p.disc.y < 844 / 2, `y ${p.disc.y}`);
  // and it is sized by the short side: its long axis is wider than half the screen but not three screens
  assert.ok(p.disc.radius > 390 * 0.4 && p.disc.radius < 390 * 0.9, `radius ${p.disc.radius}`);
  assert.ok(p.arms.length >= 2000 && p.arms.length <= 9500, `spiral stars ${p.arms.length}`);
  assert.ok(p.glows.length >= 60 && p.glows.length <= 400, `glows ${p.glows.length}`);
  assert.ok(p.field.length >= 200 && p.field.length <= 1500, `field stars ${p.field.length}`);
  // most stars of the arms are near the disc: within its radius of its middle (the flattening only brings them closer)
  const near = p.arms.filter((s) => Math.hypot(s.x - p.disc.x, s.y - p.disc.y) <= p.disc.radius * 1.25).length;
  assert.ok(near / p.arms.length > 0.97, `only ${near} of ${p.arms.length} arm stars are near the disc`);
  // the middle is denser than the rim: the inner third of the radius (a ninth of the disc) holds over a third of the stars
  const inner = p.arms.filter((s) => Math.hypot(s.x - p.disc.x, s.y - p.disc.y) <= p.disc.radius * 0.33).length;
  assert.ok(inner / p.arms.length > 1 / 3, `inner share ${inner / p.arms.length}`);
  // faint sky: fewer than one field star in five is bright
  const clear = p.field.filter((s) => s.a > 0.6).length;
  assert.ok(clear / p.field.length < 1 / 5, `bright share ${clear / p.field.length}`);
  for (const s of p.glows) assert.ok(s.r > 4 && s.r < p.disc.radius * 0.2 && s.a > 0 && s.a < 0.1, `glow ${s.r} ${s.a}`);
  for (const s of [...p.arms, ...p.field, ...p.bright]) {
    assert.ok(Number.isFinite(s.x) && Number.isFinite(s.y), "a star has a place");
    assert.ok(s.r > 0 && s.r < 3, `radius ${s.r}`);
    assert.ok(s.a > 0 && s.a <= 1, `brightness ${s.a}`);
    assert.ok(Number.isInteger(s.tint) && s.tint >= 0 && s.tint < STAR_TINTS.length, `tint ${s.tint}`);
  }
  for (const s of p.field) assert.ok(s.x >= 0 && s.x <= 390 && s.y >= 0 && s.y <= 844, "field stars are on the screen");
});

test("planGalaxy: a computer screen gets more stars, and odd sizes do not break it", () => {
  const phone = planGalaxy(390, 844);
  const desk = planGalaxy(1440, 900);
  assert.ok(desk.arms.length > phone.arms.length);
  assert.ok(desk.field.length > phone.field.length);
  assert.ok(desk.disc.x > 1440 / 2 && desk.disc.y < 900 / 2);
  for (const [w, h] of [[0, 0], [1, 1], [320, 480], [4000, 2200], [844, 390], [NaN, 100]] as const) {
    const p = planGalaxy(w, h);
    assert.ok(p.w >= 1 && p.h >= 1);
    assert.ok(p.arms.length <= 9500 && p.field.length <= 1500, `too many stars for ${w}x${h}`);
    assert.ok(p.arms.every((s) => Number.isFinite(s.x) && Number.isFinite(s.y)));
  }
});

/** A stand-in canvas that counts what is drawn and checks the numbers it is given. */
function recorder() {
  const log = { rects: 0, arcs: 0, fills: 0, gradients: 0, stops: 0, saves: 0, restores: 0, modes: [] as string[], bad: [] as string[] };
  const ok = (what: string, ...n: number[]) => {
    if (n.some((v) => !Number.isFinite(v))) log.bad.push(`${what}(${n.join(", ")})`);
  };
  const gradient = () => {
    log.gradients++;
    return {
      addColorStop(at: number, color: string) {
        log.stops++;
        if (!(at >= 0 && at <= 1)) log.bad.push(`stop at ${at}`);
        if (!/^(#[0-9a-f]{6}|rgba\(\d+, \d+, \d+, (0|1|0?\.\d+)\))$/.test(color)) log.bad.push(`colour ${color}`);
      },
    } as unknown as CanvasGradient;
  };
  let mode = "source-over";
  let alpha = 1;
  let style: string | CanvasGradient | CanvasPattern = "#000";
  const g: GalaxyCanvas = {
    get fillStyle() {
      return style;
    },
    set fillStyle(v) {
      if (typeof v === "string" && !/^(#[0-9a-f]{6}|rgb\(\d+, \d+, \d+\)|rgba\(\d+, \d+, \d+, (0|1|0?\.\d+)\))$/.test(v)) log.bad.push(`fill ${v}`);
      style = v;
    },
    get globalCompositeOperation() {
      return mode;
    },
    set globalCompositeOperation(v) {
      mode = v;
      log.modes.push(v);
    },
    get globalAlpha() {
      return alpha;
    },
    set globalAlpha(v) {
      if (!(v >= 0 && v <= 1)) log.bad.push(`alpha ${v}`);
      alpha = v;
    },
    fillRect: (x, y, w, h) => {
      log.rects++;
      ok("fillRect", x, y, w, h);
    },
    beginPath: () => undefined,
    arc: (x, y, r, a0, a1) => {
      log.arcs++;
      ok("arc", x, y, r, a0, a1);
      if (r < 0) log.bad.push(`arc radius ${r}`);
    },
    fill: () => {
      log.fills++;
    },
    save: () => {
      log.saves++;
    },
    restore: () => {
      log.restores++;
    },
    translate: (x, y) => ok("translate", x, y),
    rotate: (a) => ok("rotate", a),
    scale: (x, y) => ok("scale", x, y),
    createLinearGradient: (...n) => {
      ok("linear", ...n);
      return gradient();
    },
    createRadialGradient: (...n) => {
      ok("radial", ...n);
      if (n[2] < 0 || n[5] < 0) log.bad.push(`radial radius ${n[2]} ${n[5]}`);
      return gradient();
    },
  };
  return { g, log, alpha: () => alpha };
}

test("paintGalaxy: draws every star once, with numbers a canvas accepts, and leaves the canvas as it found it", () => {
  for (const [w, h, scale] of [[390, 844, 2], [1440, 900, 1], [1, 1, 1], [844, 390, 1.5]] as const) {
    const plan = planGalaxy(w, h);
    const { g, log } = recorder();
    paintGalaxy(g, plan, scale);
    assert.deepEqual(log.bad, [], `bad numbers for ${w}x${h}`);
    // one mark per star (a square or a disc) and per glow, plus the sky, the clouds, the disc and the edge
    const stars = plan.arms.length + plan.field.length + plan.bright.length + plan.glows.length;
    assert.ok(log.rects + log.arcs >= stars, `${log.rects} + ${log.arcs} marks for ${stars} stars`);
    assert.ok(log.rects + log.arcs <= stars + plan.bright.length + plan.clouds.length + 6);
    assert.equal(log.saves, log.restores, "every save is restored");
    assert.equal(g.globalAlpha, 1, "the canvas's alpha is put back");
    assert.equal(log.modes.at(-1), "source-over", "the blend mode is put back");
    assert.equal(log.modes.includes("lighter"), true, "light adds up");
  }
});

test("paintNebula and paintStars: the soft part has no stars in it, the sharp part nothing that fills the canvas", () => {
  const plan = planGalaxy(390, 844);
  const stars = plan.arms.length + plan.field.length + plan.bright.length;
  const soft = recorder();
  paintNebula(soft.g, plan, 0.5);
  assert.deepEqual(soft.log.bad, []);
  // the sky, one fill per cloud and the edge are rectangles; the haze, the middle and each glow are discs
  assert.equal(soft.log.rects, plan.clouds.length + 2);
  assert.equal(soft.log.arcs, plan.glows.length + 2);
  assert.equal(soft.log.modes.at(-1), "source-over");
  const sharp = recorder();
  paintStars(sharp.g, plan, 2);
  assert.deepEqual(sharp.log.bad, []);
  assert.equal(sharp.log.rects + sharp.log.arcs, stars + plan.bright.length, "one mark per star, and a glow for each bright one");
  assert.equal(sharp.log.gradients, plan.bright.length, "no gradient but the bright stars' glows");
  assert.equal(sharp.log.modes.at(-1), "source-over");
  assert.equal(sharp.alpha(), 1, "the canvas's alpha is put back");
  // together they are the whole sky
  const whole = recorder();
  paintGalaxy(whole.g, plan, 1);
  assert.equal(whole.log.rects + whole.log.arcs, soft.log.rects + soft.log.arcs + sharp.log.rects + sharp.log.arcs);
});

test("galaxyCanvasSize: the screen's own pixels, capped", () => {
  assert.deepEqual(galaxyCanvasSize(390, 844, 3), { width: 780, height: 1688, scale: 2 });
  assert.deepEqual(galaxyCanvasSize(390, 844, 1), { width: 390, height: 844, scale: 1 });
  const big = galaxyCanvasSize(2560, 1440, 2);
  assert.equal(Math.max(big.width, big.height), 2200);
  assert.ok(Math.abs(big.width / big.height - 2560 / 1440) < 0.01, "the shape is kept");
  for (const dpr of [0, NaN, -1, Infinity]) assert.deepEqual(galaxyCanvasSize(100, 50, dpr), { width: 100, height: 50, scale: 1 });
  assert.deepEqual(galaxyCanvasSize(0, 0, 2), { width: 2, height: 2, scale: 2 });
});

test("galaxyStillFits: repaint when the window turns or outgrows the sky, not for an address bar", () => {
  assert.equal(galaxyStillFits(0, 0, 390, 844), false, "nothing painted yet");
  assert.equal(galaxyStillFits(390, 844, 390, 844), true);
  assert.equal(galaxyStillFits(390, 760, 390, 844), true, "the address bar slid away");
  assert.equal(galaxyStillFits(390, 844, 844, 390), false, "turned on its side");
  assert.equal(galaxyStillFits(900, 700, 1440, 900), false, "the window grew a lot");
  assert.equal(galaxyStillFits(1440, 900, 1000, 700), true, "the window shrank");
  assert.equal(galaxyStillFits(820, 800, 800, 820), true, "nearly square: no flip-flopping");
});
