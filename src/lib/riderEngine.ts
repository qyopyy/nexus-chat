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
