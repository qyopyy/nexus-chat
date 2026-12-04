/** Bike engines. Numbers are the ride itself: accel, top speed, flip, and how flat you must land. */

export type RiderEngine = {
  id: string;
  name: string;
  price: number;
  accel: number;
  brake: number;
  top: number;
  /** Radians of error you can still land. */
  grip: number;
  flip: number;
  /** Boost bursts stored at the start of a run. */
  boosts: number;
  pay: number;
  /** Pass and premium motors are claimed, not bought with coins. */
  gate?: "pass" | "premium";
};

const CORE_ENGINES: RiderEngine[] = [
  { id: "pulse", name: "Pulse", price: 0, accel: 260, brake: 140, top: 760, grip: 0.9, flip: 3.4, boosts: 0, pay: 1 },
  { id: "torque", name: "Torque neon", price: 400, accel: 420, brake: 180, top: 680, grip: 0.85, flip: 3.1, boosts: 1, pay: 1.1 },
  { id: "overdrive", name: "Overdrive", price: 900, accel: 300, brake: 90, top: 980, grip: 0.7, flip: 3.6, boosts: 1, pay: 1.25 },
  { id: "gyro", name: "Gyro flip", price: 1200, accel: 220, brake: 160, top: 700, grip: 1.25, flip: 5.2, boosts: 0, pay: 1.15 },
  { id: "nitro", name: "Nitro wire", price: 1800, accel: 340, brake: 150, top: 860, grip: 0.95, flip: 4, boosts: 3, pay: 1.35 },
  { id: "founder", name: "Founder core", price: 3200, accel: 460, brake: 170, top: 1040, grip: 1.05, flip: 4.6, boosts: 3, pay: 1.6 },
];

/** Fifty motors after the original six. The last ten need the premium pass, and the ten before those need the Rider Pass. */
const MOTOR_NAMES = [
  "Wire spark", "Lane burner", "Pulse dart", "Neon coil", "Grid wasp",
  "Halo twin", "Arc needle", "Volt fox", "Ribbon jet", "Prism hop",
  "Comet saw", "Ion skate", "Flare bit", "Quark dash", "Laser mule",
  "Orbit nail", "Static kite", "Nova sled", "Pixel ram", "Echo blade",
  "Turbo lily", "Chrome ant", "Sigma ray", "Blaze puck", "Kinetic owl",
  "Photon eel", "Delta horn", "Amber gyro", "Ultra moth", "Cosmic pin",
  "Pass rotor", "Pass coil", "Pass lance", "Pass drift", "Pass helix",
  "Pass comet", "Pass valve", "Pass spark", "Pass nexus", "Pass crown",
  "Prime ion", "Prime vortex", "Prime halo", "Prime forge", "Prime apex",
  "Prime relic", "Prime myth", "Prime solar", "Prime royal", "Prime founder",
] as const;

const EXTRA_MOTORS: RiderEngine[] = MOTOR_NAMES.map((name, index) => {
  const n = index + 1;
  const gate = n > 40 ? "premium" : n > 30 ? "pass" : undefined;
  const pay = Math.round((1.05 + (n % 5) * 0.08) * 100) / 100;
  return {
    id: `motor-${n}`,
    name,
    price: gate ? 0 : 600 + index * 220,
    accel: 200 + (index % 7) * 40,
    brake: 80 + (index % 5) * 20,
    top: 640 + (index % 9) * 50,
    grip: Math.round((0.7 + (index % 6) * 0.08) * 100) / 100,
    flip: Math.round((3 + (index % 8) * 0.35) * 100) / 100,
    boosts: index % 4 === 0 ? 2 : index % 3 === 0 ? 1 : 0,
    pay,
    gate,
  };
});

export const RIDER_ENGINES: RiderEngine[] = [...CORE_ENGINES, ...EXTRA_MOTORS];

export const engineById = (id: string) => RIDER_ENGINES.find((e) => e.id === id) ?? RIDER_ENGINES[0];

/** Canvas Y grows downward, so a drop ahead is a positive slope. You leave the wire on that drop. */
export function leavesWire(slope: number, speed: number): boolean {
  return slope > 8 && speed > 340;
}

/**
 * Hold rotates the bike nose-up. Canvas rotation is clockwise, so a backflip is negative.
 * Releasing eases the spin instead of adding the other way.
 */
export function flipRate(hold: boolean, flip: number, angVel: number, dt: number): number {
  const next = hold ? angVel - flip * dt : angVel * Math.max(0, 1 - 2.5 * dt);
  return Math.max(-7, Math.min(7, next));
}

export function landingOk(angle: number, target: number, grip: number): boolean {
  let delta = angle - target;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return Math.abs(delta) <= grip;
}

export function buyEngine(save: { coins: number; engines: string[]; engine: string }, engine: RiderEngine): { coins: number; engines: string[]; engine: string } | null {
  if (engine.gate || save.engines.includes(engine.id) || save.coins < engine.price) return null;
  return { coins: save.coins - engine.price, engines: [...save.engines, engine.id], engine: engine.id };
}

/** Claim a pass or premium motor. Premium also opens the Rider Pass motors. */
export function claimMotor(
  save: { engines: string[]; engine: string },
  engine: RiderEngine,
  pass: boolean,
  premium: boolean,
): { engines: string[]; engine: string } | null {
  if (!engine.gate || save.engines.includes(engine.id)) return null;
  if (engine.gate === "premium" && !premium) return null;
  if (engine.gate === "pass" && !pass && !premium) return null;
  return { engines: [...save.engines, engine.id], engine: engine.id };
}

type Terrain = { freq: number; amp: number };

// World units are independent of canvas size and orientation. Positive Y is down.
export function wireHeight(x: number, map: Terrain): number {
  const phase = x * map.freq;
  return 640 * map.amp * (0.85 * Math.sin(phase) + 0.28 * Math.sin(phase * 0.37 + 1.2));
}

const gravity = 1100;
export const rideTick = 1 / 120;

export function startRide(map: Terrain, engine: RiderEngine) {
  return {
    dist: 0, speed: 220, y: wireHeight(0, map), vy: 0, angle: Math.atan((wireHeight(1, map) - wireHeight(-1, map)) / 2),
    spin: 0, grounded: true, crashed: false, streak: 0, bonus: 0, points: 0,
    boosts: engine.boosts, boostTime: 0,
  };
}

export function stepRide(s: ReturnType<typeof startRide>, map: Terrain, engine: RiderEngine, held: boolean, boost: boolean) {
  if (s.crashed) return;
  if (boost && s.boosts > 0 && s.boostTime <= 0) {
    s.boosts--;
    s.boostTime = 0.45;
  }
  let accel = s.grounded ? (held ? engine.accel : -engine.brake) : 0;
  if (s.boostTime > 0) accel += engine.accel * 1.4;
  s.speed = Math.max(140, Math.min(engine.top * (s.boostTime > 0 ? 1.2 : 1), s.speed + accel * rideTick));
  s.boostTime = Math.max(0, s.boostTime - rideTick);

  const x = s.dist;
  const height = wireHeight(x, map);
  const ahead = wireHeight(x + 1, map);
  const behind = wireHeight(x - 1, map);
  const slope = (ahead - behind) / 2;
  const curvature = ahead + behind - 2 * height;
  // At a crest the track can fall away faster than gravity pulls the bike down.
  if (s.grounded && curvature * s.speed * s.speed > gravity) {
    s.grounded = false;
    s.vy = slope * s.speed;
    s.spin = held ? -1.8 : 0;
  }
  s.dist += s.speed * rideTick;
  const floor = wireHeight(s.dist, map);
  const tangent = Math.atan((wireHeight(s.dist + 1, map) - wireHeight(s.dist - 1, map)) / 2);
  if (!s.grounded) {
    s.y += s.vy * rideTick + 0.5 * gravity * rideTick * rideTick;
    s.vy += gravity * rideTick;
    s.spin = flipRate(held, engine.flip, s.spin, rideTick);
    s.angle += s.spin * rideTick;
    if (!held) {
      // Let the suspension settle toward the upcoming surface along the shortest arc.
      const error = tangent - s.angle;
      s.angle += Math.atan2(Math.sin(error), Math.cos(error)) * (1 - Math.exp(-4 * rideTick));
    }
    if (s.y >= floor && s.vy >= s.speed * Math.tan(tangent)) {
      s.y = floor;
      if (landingOk(s.angle, tangent, engine.grip)) {
        s.grounded = true;
        s.bonus += ++s.streak;
        s.boosts = Math.min(engine.boosts, s.boosts + 1);
      } else s.crashed = true;
    }
  }
  if (s.grounded) {
    s.y = floor;
    s.angle = tangent;
    s.spin = 0;
  }
  s.points = Math.floor(s.dist / 48) + s.bonus;
}

/** Limit catch-up to twelve physics ticks after a rendering stall. */
export function advanceRide(remainder: number, elapsed: number, tick: () => void): number {
  const total = remainder + Math.min(0.1, Math.max(0, elapsed));
  const count = Math.floor(total / rideTick + 1e-9);
  for (let i = 0; i < count; i++) tick();
  return Math.max(0, total - count * rideTick);
}
