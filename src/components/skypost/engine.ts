// Skypost — the picture and the run. The rules live in src/lib/skypost.ts
// (the course, Pip's movement, hits, the score); this file draws them with
// three.js and steps them in time:
//
//  - the simulation runs in fixed steps of 1/120 s, however fast the screen
//    is, so a run plays the same on a 60 Hz and a 120 Hz iPhone;
//  - everything that repeats (boards, stars, obstacles, clouds, islands,
//    sparks, shadows) is drawn as instances of one shape, a handful of draw
//    calls for the whole world;
//  - the world curves away under the horizon in the vertex shader (one
//    uniform, patched into every material), which is what lets the course
//    appear out of the haze instead of popping in;
//  - the sharpness of the picture follows the frame rate: a phone that
//    cannot hold it gets a slightly softer picture, not a slower game.

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  BIOMES, BIOME_LEN, BOARD_SKINS, GRACE, GRAVITY, HOUSES, KITE_Y, LANE_SPEED, LANE_W, MAGNET_REACH, OUTFITS, POWER_SECONDS, START_BUBBLE, START_KITE, TILE,
  type Action, type Chunk, type Course, type CourierId, type Gap, type Gate, type HouseId, type Obstacle, type OutfitId, type Pickup, type Pip, type PowerKind, type RunCount, type Save, type Skin, type SkinId, type Star, type Tally, type UpgradeKind,
  act, addGate, addMetres, addStars, biomeAt, breakBoard, hits, makeCourse, mixColor, newPip, newRunCount, newTally, obstacleAt, overGap, perksOf, rideBoard, seeded, speedAt, startMult, stepPip, takes, upgradeSeconds,
} from "@/lib/skypost";
import { SkyAudio } from "./audio";
import { LOOKS } from "./cast";
import { type PipMode, type PipRig, makeCourier } from "./pip";

export interface Hud {
  score: number;
  stars: number;
  mult: number;
  metres: number;
  /** the power-ups that are on: how much is left of how much */
  powers: { kind: PowerKind; left: number; of: number }[];
  /** the Skyboard under Pip, if any, and how many are left in the bag */
  board: { left: number; of: number } | null;
  boards: number;
}

export interface RunResult {
  score: number;
  run: RunCount;
  cause: string;
}

export interface Hooks {
  hud(h: Hud): void;
  over(r: RunResult): void;
  /** "place" (a new sky, with its name), "gate" (with its number), "power" (with its kind), "word" (the text itself) */
  note(kind: "place" | "gate" | "power" | "word", text: string): void;
  /** a moment worth a tap in the hand, on a phone that can give one */
  feel?(kind: "knock" | "gate" | "power" | "pop"): void;
}

const STEP = 1 / 120;
/** Pip is drawn a third larger than the box that decides a knock: a near miss looks like one. */
const PIP_SCALE = 1.42;
/** On the title screen Pip looks back over his shoulder at the player. */
const MENU_TURN = -2.25;
/** Half the side of the square of ground the sun's shadows are worked out for, in metres. */
const SHADE = 24;
const VIEW = 150; // metres of course drawn ahead
const TILES = Math.ceil((VIEW + 14) / TILE);

// --- one curve for the whole world -----------------------------------------
const bend = { value: new THREE.Vector2(0.001, 0) };
function curved<T extends THREE.Material>(m: T): T {
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uBend = bend;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform vec2 uBend;")
      .replace("#include <project_vertex>", "#include <project_vertex>\n{ float bz = mvPosition.z * mvPosition.z; mvPosition.y -= uBend.x * bz; mvPosition.x += uBend.y * bz; gl_Position = projectionMatrix * mvPosition; }");
  };
  m.customProgramCacheKey = () => "skypost-curved";
  return m;
}
const lambert = (p: THREE.MeshLambertMaterialParameters = {}) => curved(new THREE.MeshLambertMaterial(p));
const painted = () => lambert({ vertexColors: true });

// --- shapes made of coloured parts ----------------------------------------
const M4 = new THREE.Matrix4();
const P3 = new THREE.Vector3();
const Q4 = new THREE.Quaternion();
const S3 = new THREE.Vector3();
const E3 = new THREE.Euler();
const C3 = new THREE.Color();
const S3C = new THREE.Color();

function part(geo: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  geo.dispose();
  g.applyMatrix4(M4.compose(P3.set(x, y, z), Q4.setFromEuler(E3.set(rx, ry, rz)), S3.set(sx, sy, sz)));
  const n = g.getAttribute("position").count;
  const arr = new Float32Array(n * 3);
  C3.set(color);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = C3.r;
    arr[i * 3 + 1] = C3.g;
    arr[i * 3 + 2] = C3.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
  g.deleteAttribute("uv");
  return g;
}
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
function build(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return g;
}

function tileShape(): THREE.BufferGeometry {
  const wood = [0xcf9a62, 0xc28b55, 0xd6a36b, 0xc79159];
  const parts: THREE.BufferGeometry[] = [];
  // four rows of boards; each row is cut in different places, so the joints never line up
  const cuts = [[-3.45, -1.3, 1.9, 3.45], [-3.45, -2.2, 0.4, 3.45], [-3.45, -0.6, 2.5, 3.45], [-3.45, -1.9, 1.1, 3.45]];
  for (let i = 0; i < 4; i++)
    for (let k = 0; k < 3; k++) {
      const a = cuts[i][k];
      const b = cuts[i][k + 1];
      parts.push(part(box(b - a - 0.012, 0.14, 0.46), wood[(i + k * 3) % 4], (a + b) / 2, -0.07 - ((i + k) % 2) * 0.006, -0.75 + i * 0.5));
    }
  for (const s of [-1, 1]) {
    parts.push(part(box(0.2, 0.22, 2), 0x8f5f38, 3.5 * s, -0.06, 0)); // the edge beam
    parts.push(part(box(0.22, 0.18, 2), 0x73492b, 1.7 * s, -0.22, 0)); // a joist underneath
    parts.push(part(box(0.075, 0.016, 2), 0x8a5a36, 1.1 * s, 0.006, 0)); // the lane edge: a strip of dark wood let into the boards
    parts.push(part(box(0.045, 0.02, 0.045), 0xe9c46a, 1.1 * s, 0.008, -0.5), part(box(0.045, 0.02, 0.045), 0xe9c46a, 1.1 * s, 0.008, 0.5)); // brass studs along it
    parts.push(part(box(0.1, 0.92, 0.1), 0x73492b, 3.5 * s, 0.46, -0.9)); // rail post
    parts.push(part(box(0.05, 0.05, 2), 0xefe3c8, 3.5 * s, 0.84, 0)); // rope
  }
  return build(parts);
}

/** Two metres of deck. Morning Isles has the wooden boardwalk; Amber Cliffs a sandstone causeway; Aurora Night frosted glass on iron. */
function deckShape(place: number): THREE.BufferGeometry {
  if (place === 0) return tileShape();
  const parts: THREE.BufferGeometry[] = [];
  if (place === 1) {
    const stone = [0xe0b07a, 0xd7a36c, 0xe6b985, 0xdcaa74, 0xd29c66, 0xe3b47f];
    let k = 0;
    for (const zc of [-0.5, 0.5]) for (const xc of [-2.3, 0, 2.3]) parts.push(part(box(2.27, 0.16, 0.97), stone[k++], xc, -0.08, zc));
    for (const s of [-1, 1]) {
      parts.push(part(box(0.34, 0.52, 2), 0xc98d5a, 3.62 * s, 0.18, 0)); // the wall
      parts.push(part(box(0.46, 0.1, 0.86), 0xa9523a, 3.62 * s, 0.49, -0.5)); // its capstones
      parts.push(part(box(0.46, 0.1, 0.86), 0xb85f44, 3.62 * s, 0.49, 0.5));
      parts.push(part(box(0.09, 0.014, 0.9), 0x8a5a3c, 1.1 * s, 0.008, 0)); // the lane mark, inlaid
      parts.push(part(box(0.5, 0.34, 2), 0xb07a4c, 2.4 * s, -0.33, 0)); // the corbel underneath
    }
  } else {
    const pane = [0x8fb4d6, 0x86abd0];
    for (let i = 0; i < 2; i++) parts.push(part(box(6.9, 0.1, 0.97), pane[i], 0, -0.05, -0.5 + i));
    for (const s of [-1, 1]) {
      parts.push(part(box(0.18, 0.2, 2), 0x2b3350, 3.5 * s, -0.06, 0)); // the iron edge
      parts.push(part(box(0.2, 0.16, 2), 0x232a44, 1.7 * s, -0.2, 0)); // a girder underneath
      parts.push(part(box(0.07, 0.9, 0.07), 0x2b3350, 3.5 * s, 0.45, -0.9)); // rail post
      parts.push(part(box(0.04, 0.04, 2), 0x3b4670, 3.5 * s, 0.84, 0)); // rail
    }
  }
  return build(parts);
}

/** What glows on two metres of the night deck: the edges, the lane marks and the tips of the rail posts. Drawn unlit. */
function nightGlowShape(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    parts.push(part(box(0.06, 0.03, 2), 0x7ef0d0, 3.36 * s, 0.012, 0));
    parts.push(part(box(0.07, 0.016, 0.9), 0xb9a6ff, 1.1 * s, 0.01, 0));
    parts.push(part(box(0.1, 0.1, 0.1), 0x7ef0d0, 3.5 * s, 0.93, -0.9));
  }
  return build(parts);
}

/** The arch that stands where one place ends and the next begins: two posts, a crossbeam, a lantern and long banners in the new place's colours. */
function archShape(place: number): THREE.BufferGeometry {
  const post = [0x73492b, 0xc98d5a, 0x2b3350][place];
  const banner = [[0x3f7de0, 0xfbf6ea, 0x3f7de0], [0xff8a2a, 0xffd166, 0xb5305a], [0x7ef0d0, 0xb9a6ff, 0x7ef0d0]][place];
  const parts = [part(box(0.5, 5.2, 0.5), post, -4.5, 2.6, 0), part(box(0.5, 5.2, 0.5), post, 4.5, 2.6, 0), part(box(10.2, 0.5, 0.6), post, 0, 5.2, 0), part(box(8.2, 0.24, 0.4), post, 0, 4.6, 0)];
  for (const s of [-1, 1]) parts.push(part(box(1.5, 0.3, 0.4), post, 3.9 * s, 4.25, 0, 0, 0, 0.7 * s)); // braces
  banner.forEach((c, i) => {
    const x = -2.4 + i * 2.4;
    parts.push(part(box(1.1, 1.5, 0.05), c, x, 3.72, 0.05));
    parts.push(part(new THREE.ConeGeometry(0.55, 0.5, 3), c, x, 2.72, 0.05, Math.PI, 0, 0, 1, 1, 0.08)); // the banner's point
  });
  parts.push(part(new THREE.SphereGeometry(0.26, 12, 10), 0xfff1b0, 0, 5.75, 0), part(box(0.12, 0.3, 0.12), post, 0, 5.5, 0));
  return build(parts);
}

function parcelsShape(): THREE.BufferGeometry {
  return build([
    part(box(1.36, 0.52, 0.92), 0xc99a61, 0, 0.26, 0),
    part(box(0.12, 0.535, 0.94), 0xd8423f, 0.25, 0.26, 0), // string
    part(box(1.38, 0.535, 0.1), 0xd8423f, 0, 0.26, 0.1),
    part(box(0.92, 0.42, 0.7), 0xddb37a, -0.12, 0.73, 0, 0, 0.32, 0),
    part(box(0.94, 0.08, 0.1), 0x3f7de0, -0.12, 0.9, 0, 0, 0.32, 0), // airmail tape
    part(box(0.3, 0.2, 0.02), 0xfbf6ea, 0.32, 0.3, 0.47), // the label, facing the runner
  ]);
}

function beamShape(): THREE.BufferGeometry {
  // a sign hung between two tall posts, with daylight under it: the arrows on its face say "duck"
  const parts = [part(box(0.14, 2.95, 0.14), 0x73492b, -0.98, 1.47, 0), part(box(0.14, 2.95, 0.14), 0x73492b, 0.98, 1.47, 0)];
  parts.push(part(box(1.86, 1.02, 0.1), 0x2e3443, 0, 1.74, 0)); // the board
  for (let i = 0; i < 6; i++) parts.push(part(box(0.31, 0.2, 0.13), i % 2 ? 0x2e3443 : 0xffc93a, -0.78 + i * 0.312, 1.12, 0)); // its striped lower edge
  for (const cx of [-0.56, 0, 0.56])
    for (const side of [-1, 1]) parts.push(part(box(0.36, 0.1, 0.03), 0xffc93a, cx + side * 0.115, 1.74, 0.06, 0, 0, side * 0.72)); // arrows pointing down
  parts.push(part(box(2.1, 0.08, 0.16), 0x5b3a22, 0, 2.3, 0));
  parts.push(part(new THREE.SphereGeometry(0.12, 10, 8), 0xfff1b0, -0.98, 3.02, 0), part(new THREE.SphereGeometry(0.12, 10, 8), 0xfff1b0, 0.98, 3.02, 0));
  return build(parts);
}

function pillarShape(): THREE.BufferGeometry {
  const parts = [part(box(1.3, 3.3, 1.12), 0xb9b2a6, 0, 1.65, 0), part(box(1.46, 0.22, 1.28), 0x8e877c, 0, 3.41, 0), part(box(1.42, 0.2, 1.24), 0x8e877c, 0, 0.1, 0)];
  for (let i = 0; i < 5; i++) parts.push(part(box(1.32, 0.04, 1.14), 0x9d968a, 0, 0.62 + i * 0.6, 0)); // courses of stone
  parts.push(part(box(0.62, 0.1, 0.03), 0x2e3443, 0, 2.2, 0.565)); // the letter slot, facing the runner
  parts.push(part(box(0.76, 0.5, 0.02), 0xd8423f, 0, 2.2, 0.562));
  parts.push(part(box(0.9, 0.5, 0.9), 0x6b6459, 0, 3.75, 0), part(box(1.06, 0.12, 1.06), 0x4e4840, 0, 4.03, 0)); // the chimney pot
  return build(parts);
}

function barrelShape(): THREE.BufferGeometry {
  // built round its own axle, so that it can roll: the engine sets it down half its height above the boards
  const cyl = (r: number, len: number) => new THREE.CylinderGeometry(r, r, len, 18);
  const side = Math.PI / 2;
  const parts = [part(cyl(0.45, 1.12), 0xb0703c, 0, 0, 0, 0, 0, side), part(cyl(0.47, 0.09), 0x4a4f5c, -0.36, 0, 0, 0, 0, side), part(cyl(0.47, 0.09), 0x4a4f5c, 0.36, 0, 0, 0, 0, side), part(cyl(0.2, 1.16), 0x8d5528, 0, 0, 0, 0, 0, side)];
  // staves and a bung, so the roll can be seen
  for (let i = 0; i < 6; i++) parts.push(part(box(0.62, 0.03, 0.05), 0x8d5528, 0, Math.cos((i / 6) * Math.PI * 2) * 0.452, Math.sin((i / 6) * Math.PI * 2) * 0.452, (i / 6) * Math.PI * 2, 0, 0));
  parts.push(part(box(0.14, 0.05, 0.14), 0xfbf6ea, 0, 0.46, 0));
  return build(parts);
}

function starShape(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.16 : 0.36;
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: true, bevelSize: 0.035, bevelThickness: 0.035, bevelSegments: 2, curveSegments: 1 });
  g.translate(0, 0, -0.04);
  return g;
}

function gateShape(): THREE.BufferGeometry {
  const post = () => new THREE.CylinderGeometry(0.16, 0.2, 4.6, 10);
  const parts = [part(post(), 0xf4efe4, -4.05, 2.3, 0), part(post(), 0xf4efe4, 4.05, 2.3, 0), part(box(8.5, 0.3, 0.3), 0xd8423f, 0, 4.55, 0)];
  // airmail stripes on the posts
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) parts.push(part(new THREE.CylinderGeometry(0.185, 0.185, 0.24, 10), i % 2 ? 0x3f7de0 : 0xd8423f, 4.05 * s, 0.5 + i * 0.72, 0));
  // the round sign with an envelope on it
  parts.push(part(new THREE.CylinderGeometry(0.95, 0.95, 0.12, 28), 0xfbf6ea, 0, 5.3, 0, Math.PI / 2));
  parts.push(part(new THREE.TorusGeometry(0.95, 0.07, 8, 28), 0x3f7de0, 0, 5.3, 0));
  parts.push(part(box(1.05, 0.68, 0.04), 0xffd34a, 0, 5.3, 0.08));
  parts.push(part(box(0.78, 0.05, 0.05), 0xd8423f, -0.25, 5.42, 0.11, 0, 0, -0.56), part(box(0.78, 0.05, 0.05), 0xd8423f, 0.25, 5.42, 0.11, 0, 0, 0.56));
  // bunting along the beam
  const flags = [0xffd34a, 0x3f7de0, 0xfbf6ea, 0xd8423f, 0x49c08a];
  for (let i = 0; i < 15; i++) parts.push(part(new THREE.ConeGeometry(0.2, 0.42, 3), flags[i % flags.length], -3.5 + i * 0.5, 4.16 - Math.sin((i / 14) * Math.PI) * 0.22, 0, Math.PI, 0, 0, 1, 1, 0.2));
  return build(parts);
}

function islandShape(kind: 0 | 1): THREE.BufferGeometry {
  const parts = [
    part(new THREE.ConeGeometry(1, 1.7, 9), 0x8c7a6a, 0, -0.85, 0, Math.PI),
    part(new THREE.ConeGeometry(0.62, 1.2, 7), 0x77675a, 0.25, -1.5, 0.1, Math.PI),
    part(new THREE.CylinderGeometry(1.04, 0.98, 0.2, 9), 0x67c26a, 0, 0.06, 0),
  ];
  const pine = (x: number, z: number, s: number) => {
    parts.push(part(new THREE.CylinderGeometry(0.035 * s, 0.05 * s, 0.3 * s, 6), 0x6b4326, x, 0.16 + 0.15 * s, z));
    parts.push(part(new THREE.ConeGeometry(0.22 * s, 0.5 * s, 7), 0x2f8f5b, x, 0.16 + 0.5 * s, z));
    parts.push(part(new THREE.ConeGeometry(0.16 * s, 0.42 * s, 7), 0x3aa56a, x, 0.16 + 0.78 * s, z));
  };
  if (kind === 0) {
    pine(-0.4, 0.2, 1);
    pine(0.3, -0.35, 1.3);
    pine(0.5, 0.4, 0.8);
  } else {
    // a little post office: white walls, red roof, a round tree beside it
    parts.push(part(box(0.62, 0.42, 0.5), 0xfbf6ea, -0.2, 0.37, 0));
    parts.push(part(new THREE.ConeGeometry(0.52, 0.36, 4), 0xd8423f, -0.2, 0.76, 0, 0, Math.PI / 4));
    parts.push(part(box(0.14, 0.24, 0.02), 0x3f7de0, -0.2, 0.28, 0.26));
    parts.push(part(new THREE.CylinderGeometry(0.04, 0.05, 0.36, 6), 0x6b4326, 0.48, 0.34, 0.2));
    parts.push(part(new THREE.IcosahedronGeometry(0.3, 1), 0x49b56e, 0.48, 0.72, 0.2));
    pine(0.1, -0.55, 0.8);
  }
  return build(parts);
}

function balloonShape(a: number, b: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // gores of two colours round the envelope
  for (let i = 0; i < 8; i++) parts.push(part(new THREE.SphereGeometry(1, 3, 10, (i / 8) * Math.PI * 2, Math.PI / 4), i % 2 ? a : b, 0, 0, 0, 0, 0, 0, 1, 1.18, 1));
  parts.push(part(new THREE.CylinderGeometry(0.34, 0.28, 0.3, 10), 0x8a5a33, 0, -1.75, 0));
  for (const [x, z] of [[0.25, 0.25], [-0.25, 0.25], [0.25, -0.25], [-0.25, -0.25]]) parts.push(part(box(0.02, 0.62, 0.02), 0xefe3c8, x, -1.36, z));
  return build(parts);
}

/** The Skyboard: a plank with a turned-up nose, a stripe down the middle, two runners and a fin, in a design's colours. */
function boardShape(skin: Skin): THREE.BufferGeometry {
  return build([
    part(box(0.56, 0.07, 1.5), skin.deck, 0, 0, 0),
    part(box(0.5, 0.07, 0.36), skin.deck, 0, 0.06, -0.88, 0.4, 0, 0), // the nose, turned up
    part(box(0.5, 0.07, 0.26), skin.deck, 0, 0.035, 0.84, -0.28, 0, 0), // the tail
    part(box(0.13, 0.075, 1.46), skin.stripe, 0, 0.004, 0),
    part(box(0.13, 0.075, 0.34), skin.stripe, 0, 0.066, -0.88, 0.4, 0, 0),
    part(box(0.05, 0.05, 1.3), skin.rail, -0.3, -0.035, 0),
    part(box(0.05, 0.05, 1.3), skin.rail, 0.3, -0.035, 0),
    part(box(0.05, 0.14, 0.3), skin.rail, 0, -0.09, 0.56), // the fin
  ]);
}

/** The kite that carries Pip: a diamond in two colours on crossed spars, with a tail of bows. */
function kiteShape(): THREE.BufferGeometry {
  const sail = (color: number, x: number, flip: number) => part(new THREE.OctahedronGeometry(0.7, 0), color, x, 0.1, 0, 0, 0, 0, 0.42 * flip, 1.25, 0.05);
  const parts = [sail(0xff8a2a, -0.15, 1), sail(0xffb347, 0.15, -1), part(box(0.035, 1.8, 0.035), 0x73492b, 0, 0.1, 0.03), part(box(0.9, 0.035, 0.035), 0x73492b, 0, 0.3, 0.03)];
  const bows = [0x3f7de0, 0xd8423f, 0xfbf6ea, 0x3f7de0];
  for (let i = 0; i < 4; i++) {
    parts.push(part(box(0.02, 0.26, 0.02), 0xfbf6ea, Math.sin(i * 1.3) * 0.06, -0.9 - i * 0.26, 0));
    parts.push(part(new THREE.ConeGeometry(0.09, 0.16, 3), bows[i], Math.sin(i * 1.3) * 0.06 - 0.08, -1.02 - i * 0.26, 0, 0, 0, Math.PI / 2));
    parts.push(part(new THREE.ConeGeometry(0.09, 0.16, 3), bows[i], Math.sin(i * 1.3) * 0.06 + 0.08, -1.02 - i * 0.26, 0, 0, 0, -Math.PI / 2));
  }
  return build(parts);
}

function powerShape(kind: PowerKind): THREE.BufferGeometry {
  const ring = part(new THREE.TorusGeometry(0.58, 0.045, 8, 28), 0xffffff);
  if (kind === "magnet") {
    return build([ring, part(new THREE.TorusGeometry(0.26, 0.1, 10, 18, Math.PI), 0xe5373f, 0, -0.05, 0, 0, 0, Math.PI), part(box(0.2, 0.16, 0.2), 0xf4f1ea, -0.26, 0.03, 0), part(box(0.2, 0.16, 0.2), 0xf4f1ea, 0.26, 0.03, 0)]);
  }
  if (kind === "shield") {
    return build([ring, part(new THREE.SphereGeometry(0.34, 16, 12), 0x55b8ff), part(new THREE.TorusGeometry(0.34, 0.035, 6, 20), 0xdff3ff, 0, 0, 0, Math.PI / 2)]);
  }
  if (kind === "double") {
    return build([ring, part(starShape(), 0x4fd08a, -0.17, 0.06, 0.05, 0, 0, 0, 0.7, 0.7, 1), part(starShape(), 0x2fae6c, 0.17, -0.06, -0.05, 0, 0, 0, 0.7, 0.7, 1)]);
  }
  return build([ring, part(new THREE.OctahedronGeometry(0.36, 0), 0xff8a2a, 0, 0.04, 0, 0, 0, 0, 0.82, 1.1, 0.16), part(box(0.03, 0.34, 0.03), 0xfbf6ea, 0, -0.5, 0), part(new THREE.ConeGeometry(0.07, 0.12, 3), 0x3f7de0, 0, -0.42, 0), part(new THREE.ConeGeometry(0.07, 0.12, 3), 0xd8423f, 0, -0.6, 0)]);
}

/** Many copies of one shape, set afresh every frame. */
class Flock {
  readonly mesh: THREE.InstancedMesh;
  private n = 0;
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, private cap: number, tinted = false) {
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    if (tinted) this.mesh.setColorAt(0, C3.set(0xffffff));
  }
  /** Have these stand in the sun: they throw shadows, and shadows fall on them. */
  solid(): this {
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    return this;
  }
  begin(): void {
    this.n = 0;
  }
  put(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx, color?: THREE.Color): void {
    if (this.n >= this.cap) return;
    this.mesh.setMatrixAt(this.n, M4.compose(P3.set(x, y, z), Q4.setFromEuler(E3.set(rx, ry, rz)), S3.set(sx, sy, sz)));
    if (color) this.mesh.setColorAt(this.n, color);
    this.n++;
  }
  end(): void {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

interface Spark {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
  size: number;
  color: number;
  /** pulled towards Pip (a star on its way in) instead of thrown */
  homing: boolean;
  /** a streak of air: drawn long, and does not fall */
  long?: boolean;
}

interface Drift {
  x: number;
  y: number;
  z: number;
  s: number;
  r: number;
  kind: number;
}

const SKY_VERT = `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SKY_FRAG = `
uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uSun; uniform vec3 uSunDir; uniform float uNight; uniform float uTime;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y * 1.2 + 0.1, 0.0, 1.0);
  vec3 col = mix(uHorizon, uTop, pow(h, 0.6));
  float s = max(dot(d, uSunDir), 0.0);
  col += uSun * (smoothstep(0.99935, 0.99975, s) * 0.95 + pow(s, 180.0) * 0.35 + pow(s, 24.0) * 0.22 + pow(s, 4.0) * 0.07);
  vec3 md = normalize(vec3(0.3, 0.33, -0.9));
  float m = dot(d, md);
  float disc = smoothstep(0.99905, 0.99935, m);
  float bite = smoothstep(0.99895, 0.99925, dot(d, normalize(md + vec3(0.02, 0.012, 0.0))));
  col += vec3(0.93, 0.96, 1.0) * (disc * (1.0 - bite * 0.94) + pow(max(m, 0.0), 420.0) * 0.2) * uNight;
  vec3 g = floor(d * 170.0);
  float n = fract(sin(dot(g, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  col += vec3(step(0.9962, n) * smoothstep(0.03, 0.35, d.y) * uNight * (0.55 + 0.45 * sin(uTime * 2.2 + n * 90.0)));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;
const AURORA_FRAG = `
uniform float uTime; uniform float uAmount; varying vec2 vUv;
void main() {
  float x = vUv.x;
  float wave = sin(x * 9.0 + uTime * 0.35) * 0.5 + sin(x * 23.0 - uTime * 0.6) * 0.25;
  float hem = 0.2 + wave * 0.1;
  float rise = smoothstep(hem - 0.05, hem + 0.02, vUv.y);
  float fade = 1.0 - smoothstep(hem, hem + 0.62, vUv.y);
  float folds = 0.25 + 0.75 * pow(0.5 + 0.5 * sin(x * 54.0 + wave * 7.0 + uTime * 0.7), 2.0);
  float rays = 0.8 + 0.2 * sin(x * 260.0 + uTime * 1.3);
  vec3 col = mix(vec3(0.08, 0.95, 0.55), vec3(0.5, 0.28, 0.95), smoothstep(0.0, 0.5, vUv.y - hem));
  float edge = smoothstep(0.0, 0.15, x) * (1.0 - smoothstep(0.85, 1.0, x));
  gl_FragColor = vec4(col * rise * fade * fade * folds * rays * edge * uAmount * 0.5, 1.0);
  #include <colorspace_fragment>
}`;

const SEA_VERT = `
uniform vec2 uBend; varying vec2 vXZ; varying float vDist;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vXZ = wp.xz;
  vec4 mv = viewMatrix * wp;
  float bz = mv.z * mv.z; mv.y -= uBend.x * bz; mv.x += uBend.y * bz;
  vDist = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const SEA_FRAG = `
uniform vec3 uFog; uniform vec3 uLight; uniform vec3 uShade; uniform float uTime;
varying vec2 vXZ; varying float vDist;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
void main() {
  vec2 q = vXZ * 0.03 + vec2(uTime * 0.012, 0.0);
  float n = noise(q) * 0.55 + noise(q * 2.7 + 9.1) * 0.3 + noise(q * 6.3 + 3.7) * 0.15;
  vec3 col = mix(uShade, uLight, smoothstep(0.3, 0.74, n));
  gl_FragColor = vec4(mix(col, uFog, smoothstep(26.0, 165.0, vDist)), 1.0);
  #include <colorspace_fragment>
}`;

/** A far island, seen only as a flat shape in the haze: a mesa with a tapering root and two low hills. */
function farShape(): THREE.BufferGeometry {
  return build([
    part(new THREE.CylinderGeometry(1, 0.86, 0.34, 9), 0xffffff, 0, 0, 0),
    part(new THREE.CylinderGeometry(0.86, 0.12, 1.5, 9), 0xffffff, 0, -0.92, 0),
    part(new THREE.SphereGeometry(0.42, 8, 6), 0xffffff, -0.3, 0.2, 0.1, 0, 0, 0, 1.3, 0.7, 1),
    part(new THREE.SphereGeometry(0.3, 8, 6), 0xffffff, 0.42, 0.18, -0.1, 0, 0, 0, 1.2, 0.8, 1),
  ]);
}

/** A house of Post Town, built like everything else from coloured boxes, cones and cylinders. Each has its own outline. */
function houseShape(id: HouseId): THREE.BufferGeometry {
  const cyl = (r0: number, r1: number, h: number, seg = 12) => new THREE.CylinderGeometry(r0, r1, h, seg);
  const roof = (w: number, h: number, color: number, y: number, x = 0, z = 0) => part(new THREE.ConeGeometry(w * 0.74, h, 4), color, x, y + h / 2, z, 0, Math.PI / 4, 0);
  const P: THREE.BufferGeometry[] = [];
  if (id === "cottage") {
    P.push(part(box(2.2, 1.5, 2), 0xf3ead8, 0, 0.75, 0), roof(2.5, 1.25, 0xc2513f, 1.5), part(box(0.5, 0.9, 0.08), 0x3f6fb0, 0, 0.45, 1.02));
    for (const x of [-0.68, 0.68]) P.push(part(box(0.46, 0.46, 0.08), 0xbfe3ff, x, 0.98, 1.02));
    P.push(part(box(0.34, 0.9, 0.34), 0xb9b0a0, 0.62, 2.15, -0.3), part(box(0.7, 0.5, 0.3), 0x49a35c, -1.0, 0.25, 1.2));
  } else if (id === "office") {
    P.push(part(box(3.4, 1.9, 2.2), 0x4f7fc9, 0, 0.95, 0), part(box(3.7, 0.22, 2.5), 0xfbf6ea, 0, 2.0, 0), part(box(0.7, 1.1, 0.08), 0x73492b, 0, 0.55, 1.12));
    P.push(part(box(1.3, 0.8, 0.1), 0xfbf6ea, 0, 2.7, 1.0), part(box(0.72, 0.07, 0.12), 0xd8423f, -0.3, 2.78, 1.02, 0, 0, -0.55), part(box(0.72, 0.07, 0.12), 0xd8423f, 0.3, 2.78, 1.02, 0, 0, 0.55)); // the envelope sign
    P.push(part(box(0.07, 2.6, 0.07), 0xfbf6ea, 1.5, 3.3, -0.8), part(box(0.8, 0.5, 0.04), 0xd8423f, 1.92, 4.3, -0.8)); // flag
    for (const [x, c] of [[-1.3, 0xb0703c], [-0.9, 0xc98f52]] as const) P.push(part(box(0.5, 0.5, 0.5), c, x, 0.25, 1.4));
  } else if (id === "bakery") {
    P.push(part(box(2.6, 1.7, 2.2), 0xf2c66b, 0, 0.85, 0), roof(3.0, 1.1, 0x8d5528, 1.7), part(box(0.6, 1.0, 0.08), 0x73492b, -0.6, 0.5, 1.12), part(box(0.9, 0.7, 0.08), 0xbfe3ff, 0.6, 0.95, 1.12));
    for (let i = 0; i < 5; i++) P.push(part(box(0.5, 0.08, 0.7), i % 2 ? 0xfbf6ea : 0xd8423f, -1.0 + i * 0.5, 1.5, 1.4, 0.35, 0, 0)); // the awning
    P.push(part(box(0.4, 1.2, 0.4), 0xb9b0a0, -0.8, 2.3, -0.4), part(new THREE.SphereGeometry(0.34, 10, 8), 0xffffff, -0.8, 3.25, -0.4), part(new THREE.SphereGeometry(0.24, 10, 8), 0xffffff, -0.55, 3.65, -0.4));
  } else if (id === "dock") {
    P.push(part(box(3.2, 0.25, 2.6), 0xb0703c, 0, 0.5, 0));
    for (const [x, z] of [[-1.4, -1.1], [1.4, -1.1], [-1.4, 1.1], [1.4, 1.1]]) P.push(part(box(0.2, 0.6, 0.2), 0x73492b, x, 0.25, z));
    P.push(part(box(1.1, 1.0, 1.0), 0xf3ead8, -0.9, 1.13, -0.6), roof(1.3, 0.6, 0x3f7de0, 1.63, -0.9, -0.6));
    P.push(part(new THREE.SphereGeometry(1.15, 16, 12), 0xd8423f, 0.7, 4.3, 0.2), part(new THREE.SphereGeometry(1.16, 16, 6, 0, Math.PI * 2, Math.PI * 0.36, Math.PI * 0.2), 0xfbf6ea, 0.7, 4.3, 0.2));
    P.push(part(box(0.5, 0.4, 0.5), 0x8d5528, 0.7, 2.5, 0.2), part(box(0.03, 1.9, 0.03), 0xfbf6ea, 0.7, 1.55, 0.2));
  } else if (id === "lighthouse") {
    const bands = [0xfbf6ea, 0xd8423f, 0xfbf6ea, 0xd8423f, 0xfbf6ea];
    bands.forEach((c, i) => P.push(part(cyl(0.95 - (i + 1) * 0.09, 0.95 - i * 0.09, 1.1), c, 0, 0.55 + i * 1.1, 0)));
    P.push(part(cyl(0.75, 0.75, 0.14), 0x2e3443, 0, 5.57, 0), part(cyl(0.42, 0.42, 0.7, 10), 0xffe27a, 0, 5.99, 0), part(new THREE.ConeGeometry(0.62, 0.6, 10), 0x2e3443, 0, 6.64, 0), part(box(0.5, 0.9, 0.08), 0x3f6fb0, 0, 0.45, 0.93));
  } else {
    P.push(part(box(1.5, 5.2, 1.5), 0xcfc7b8, 0, 2.6, 0), part(box(1.8, 0.2, 1.8), 0xa9a091, 0, 5.3, 0), roof(1.9, 1.6, 0x1f9a8a, 5.4));
    for (const [x, z, ry] of [[0, 0.77, 0], [0.77, 0, Math.PI / 2]] as const) {
      P.push(part(cyl(0.52, 0.52, 0.06, 20), 0xfbf6ea, x, 4.3, z, Math.PI / 2, 0, ry));
      P.push(part(box(0.06, 0.4, 0.04), 0x2e3443, x * 1.05, 4.44, z * 1.05, 0, ry, 0), part(box(0.3, 0.06, 0.04), 0x2e3443, x * 1.05 + (ry ? 0 : 0.12), 4.3, z * 1.05 + (ry ? -0.12 : 0), 0, ry, 0));
    }
    P.push(part(box(0.5, 1.0, 0.08), 0x73492b, 0, 0.5, 0.77), part(new THREE.SphereGeometry(0.16, 10, 8), 0xffc93a, 0, 7.1, 0));
  }
  return build(P);
}

/** Pip's home island: a flat green top on a wedge of rock, a jetty out to the boardwalk, and a pegged-out plot where each house can go. */
const PLOTS: Record<HouseId, [number, number, number]> = { cottage: [2.6, 2.4, -0.5], office: [-2.8, 2.6, 0.4], bakery: [3.6, -1.6, -0.9], dock: [-3.8, -1.4, 0.7], lighthouse: [0.6, -4.2, 0], tower: [-0.3, -0.3, 0.2] };
function homeIslandShape(): THREE.BufferGeometry {
  const parts = [
    part(new THREE.CylinderGeometry(6.6, 6.0, 0.7, 18), 0x6fbf5e, 0, -0.35, 0),
    part(new THREE.CylinderGeometry(6.0, 1.2, 6.5, 12), 0x8d7a66, 0, -3.95, 0),
    part(new THREE.CylinderGeometry(2.2, 0.3, 3.4, 8), 0x7b6a58, 1.5, -8.4, -0.6),
    part(box(4.6, 0.12, 1.2), 0xc98f52, 8.2, -0.02, 2.6), // the jetty to the boardwalk
    part(box(0.16, 0.9, 0.16), 0x73492b, 6.2, -0.4, 3.1),
    part(box(0.16, 0.9, 0.16), 0x73492b, 6.2, -0.4, 2.1),
    part(cylPath(), 0xe6d3a3, 0, 0.012, 0),
  ];
  for (const [x, z, s] of [[-5.2, 0.8, 1], [4.9, 1.2, 0.8], [-1.6, -5.4, 0.9], [5.2, -3.6, 1.1], [-4.6, -3.8, 0.7]]) {
    parts.push(part(box(0.22 * s, 0.9 * s, 0.22 * s), 0x73492b, x, 0.45 * s, z), part(new THREE.ConeGeometry(0.8 * s, 1.5 * s, 7), 0x2f8f4e, x, 1.5 * s, z), part(new THREE.ConeGeometry(0.6 * s, 1.1 * s, 7), 0x3aa35c, x, 2.25 * s, z));
  }
  return build(parts);
}
/** The sandy path that runs through the middle of the home island. */
function cylPath(): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(1.5, 1.5, 0.02, 14);
}
/** A plot waiting for its house: four pegs and a string, and a little sign. */
function plotShape(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const [x, z] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) parts.push(part(box(0.08, 0.4, 0.08), 0x73492b, x, 0.2, z));
  for (const [x, z, w, d] of [[0, -0.9, 1.8, 0.03], [0, 0.9, 1.8, 0.03], [-0.9, 0, 0.03, 1.8], [0.9, 0, 0.03, 1.8]]) parts.push(part(box(w, 0.03, d), 0xfbf6ea, x, 0.34, z));
  parts.push(part(box(0.07, 0.7, 0.07), 0x73492b, 0, 0.35, 0), part(box(0.6, 0.36, 0.05), 0xfbf6ea, 0, 0.78, 0), part(box(0.6, 0.08, 0.06), 0xd8423f, 0, 0.92, 0));
  return build(parts);
}

export class SkypostGame {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(70, 1, 0.1, 400);
  private audio = new SkyAudio();
  private raf = 0;
  private last = 0;
  private clock = 0;
  private acc = 0;
  private disposed = false;
  private held = false;
  private calm = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  private turn = MENU_TURN;
  private paint = true;

  private state: "menu" | "run" | "pause" | "over" = "menu";
  private course: Course = makeCourse(1);
  private pip: Pip = newPip();
  private tally: Tally = newTally();
  private count: RunCount = newRunCount();
  private obstacles: Obstacle[] = [];
  private stars: Star[] = [];
  private pickups: Pickup[] = [];
  private gaps: Gap[] = [];
  private gates: Gate[] = [];
  private timers: Record<PowerKind, number> = { magnet: 0, shield: 0, double: 0, kite: 0 };
  private spans: Record<PowerKind, number> = { magnet: 0, shield: 0, double: 0, kite: 0 };
  private levels: Record<UpgradeKind, number> = { magnet: 0, shield: 0, double: 0, kite: 0, board: 0 };
  /** Skyboards left in the bag for this run, how long the one under Pip was good for, and whether the second wind is still unused */
  private boardsLeft = 0;
  private boardSpan = 0;
  private wind = false;
  private boardMeshes = new Map<SkinId, THREE.Mesh>();
  private boardRig = new THREE.Group();
  private skin: Skin = BOARD_SKINS[0];
  private overFor = 0;
  private overTold = false;
  private cause = "";
  private hudAt = 0;
  private placeAt = -1;
  private lean = 0;
  private shake = 0;
  private starId = 1e6;

  private rig: PipRig;
  private courier: CourierId = "pip";
  private outfit: { cap: number; scarf: number; bag: number } = OUTFITS[0];
  private decks: Flock[];
  private nightGlow: Flock;
  private arches: THREE.Mesh[] = [];
  private tileFirst = -1e9;
  private tileGaps = -1;
  private lamps: Flock;
  private lips: Flock;
  private shapes: Record<Obstacle["kind"], Flock>;
  private starFlock: Flock;
  private shadows: Flock;
  private sparkFlock: Flock;
  private sparks: Spark[] = [];
  private clouds: Flock;
  private islands: [Flock, Flock];
  private drift: { clouds: Drift[]; islands: Drift[]; balloons: { mesh: THREE.Mesh; d: Drift }[] };
  private gateMeshes: THREE.Mesh[] = [];
  private powerMeshes: Record<PowerKind, THREE.Mesh[]>;
  private bubble: THREE.Mesh;
  private kite: THREE.Group;
  private sky: THREE.Mesh;
  private skyU: { uTop: { value: THREE.Color }; uHorizon: { value: THREE.Color }; uSun: { value: THREE.Color }; uSunDir: { value: THREE.Vector3 }; uNight: { value: number }; uTime: { value: number } };
  private aurora: THREE.Mesh;
  private auroraU: { uTime: { value: number }; uAmount: { value: number } };
  private sea: THREE.Mesh;
  private seaU: { uBend: { value: THREE.Vector2 }; uFog: { value: THREE.Color }; uLight: { value: THREE.Color }; uShade: { value: THREE.Color }; uTime: { value: number } };
  private farIsles: Flock;
  private far: Drift[] = [];
  private gulls: [Flock, Flock];
  private halo: Flock;
  private town = new THREE.Group();
  private houses = new Map<HouseId, { house: THREE.Mesh; plot: THREE.Mesh }>();
  private hemi = new THREE.HemisphereLight(0xffffff, 0xcdbb9c, 1.15);
  private sun = new THREE.DirectionalLight(0xfff3d6, 1.7);
  private lampGlow: THREE.MeshLambertMaterial;
  private fog = new THREE.Fog(0xcfeaff, 46, VIEW);
  private camPos = new THREE.Vector3(2.6, 1.8, 3.4);
  private camLook = new THREE.Vector3(0, 0.8, -1.5);
  private width = 1;
  private height = 1;
  private dpr = 1;
  private sharp = 1;
  private slowFrames = 0;
  private fastFrames = 0;
  private rnd = Math.random;

  constructor(
    private canvas: HTMLCanvasElement,
    private hooks: Hooks,
    /** For browser checks only: place the clouds, islands and balloons from this seed, so that two pictures of the same moment show the same surroundings. Left out, they are placed by chance, as in play. */
    scenerySeed?: number,
  ) {
    if (scenerySeed !== undefined) this.rnd = seeded(scenerySeed);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance", alpha: false, stencil: false });
    this.scene.fog = this.fog;
    this.sun.position.set(-0.5, 1, 0.4);
    // the sun casts real shadows over the stretch of deck in view: the rails, the posts, whatever stands in the way, and the courier
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const reach = this.sun.shadow.camera;
    reach.left = -SHADE;
    reach.right = SHADE;
    reach.top = SHADE;
    reach.bottom = -SHADE;
    reach.near = 1;
    reach.far = 120;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.035;
    this.scene.add(this.hemi, this.sun, this.sun.target);

    // the sky: a dome that travels with the camera
    this.skyU = { uTop: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uSun: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(-0.32, 0.36, -0.88).normalize() }, uNight: { value: 0 }, uTime: { value: 0 } };
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 18), new THREE.ShaderMaterial({ uniforms: this.skyU, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false }));
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    this.auroraU = { uTime: { value: 0 }, uAmount: { value: 0 } };
    this.aurora = new THREE.Mesh(
      new THREE.CylinderGeometry(230, 230, 90, 48, 1, true, Math.PI * 0.62, Math.PI * 0.76),
      new THREE.ShaderMaterial({ uniforms: this.auroraU, vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`, fragmentShader: AURORA_FRAG, side: THREE.BackSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, fog: false }),
    );
    this.aurora.renderOrder = -9;
    this.aurora.frustumCulled = false;
    // the sea of cloud far below
    this.seaU = { uBend: bend, uFog: { value: new THREE.Color() }, uLight: { value: new THREE.Color() }, uShade: { value: new THREE.Color() }, uTime: { value: 0 } };
    this.sea = new THREE.Mesh(new THREE.PlaneGeometry(900, 900, 24, 60), new THREE.ShaderMaterial({ uniforms: this.seaU, vertexShader: SEA_VERT, fragmentShader: SEA_FRAG, fog: false }));
    this.sea.rotation.x = -Math.PI / 2;
    this.sea.frustumCulled = false;
    // far islands: flat shapes in the haze of the horizon, beyond the bend of the near world, that come up out of the haze as Pip nears them
    this.farIsles = new Flock(farShape(), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), 16, true);
    this.farIsles.mesh.renderOrder = -8;
    for (let i = 0; i < 14; i++) {
      const d: Drift = { x: 0, y: 0, z: 0, s: 1, r: 0, kind: 0 };
      this.placeFar(d, true);
      this.far.push(d);
    }
    // gulls: two wings each, wheeling in the distance by day
    const wing = (side: number) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([0, 0, -0.16, 0, 0, 0.16, 1.0 * side, 0, 0.05]), 3));
      g.computeVertexNormals();
      return g;
    };
    const gullMat = curved(new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
    this.gulls = [new Flock(wing(-1), gullMat, 12), new Flock(wing(1), gullMat, 12)];
    // the light round a lamp at night: a soft disc that adds to what is behind it
    const glowPx = new Uint8Array(64 * 64 * 4);
    for (let y = 0; y < 64; y++)
      for (let x = 0; x < 64; x++) {
        const r = Math.min(1, Math.hypot(x - 31.5, y - 31.5) / 31.5);
        const a = (1 - r) * (1 - r);
        glowPx.set([255, 255, 255, Math.round(a * 255)], (y * 64 + x) * 4);
      }
    const glowMap = new THREE.DataTexture(glowPx, 64, 64, THREE.RGBAFormat);
    glowMap.needsUpdate = true;
    this.halo = new Flock(new THREE.PlaneGeometry(1, 1), curved(new THREE.MeshBasicMaterial({ map: glowMap, color: 0xffd98a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })), 40);
    this.halo.mesh.renderOrder = 3;
    this.scene.add(this.sky, this.aurora, this.farIsles.mesh, this.sea, this.gulls[0].mesh, this.gulls[1].mesh, this.halo.mesh);

    // Post Town: Pip's home island by the start of the boardwalk, with a plot for each house
    const townMat = painted();
    const homeIsland = new THREE.Mesh(homeIslandShape(), townMat);
    homeIsland.receiveShadow = true;
    this.town.add(homeIsland);
    const plotGeo = plotShape();
    for (const h of HOUSES) {
      const [x, z, turn] = PLOTS[h.id];
      const house = new THREE.Mesh(houseShape(h.id), townMat);
      const plot = new THREE.Mesh(plotGeo, townMat);
      for (const m of [house, plot]) {
        m.position.set(x, 0, z);
        m.rotation.y = turn;
        this.town.add(m);
      }
      house.visible = false;
      this.houses.set(h.id, { house, plot });
    }
    this.town.position.set(-12.2, -0.25, -15.5);
    this.town.rotation.y = 0.5;
    this.town.traverse((o) => (o.frustumCulled = false));
    this.scene.add(this.town);

    // the course
    const deckMat = painted();
    this.decks = [0, 1, 2].map((place) => new Flock(deckShape(place), deckMat, TILES).solid());
    this.nightGlow = new Flock(nightGlowShape(), curved(new THREE.MeshBasicMaterial({ vertexColors: true })), TILES);
    for (const place of [0, 1, 2]) {
      const arch = new THREE.Mesh(archShape(place), deckMat);
      arch.frustumCulled = false;
      arch.visible = false;
      this.arches.push(arch);
      this.scene.add(arch);
    }
    this.lampGlow = lambert({ color: 0xfff1b0, emissive: 0xffc24a, emissiveIntensity: 0.2 });
    this.lamps = new Flock(build([part(box(0.09, 1.9, 0.09), 0x4a3524, 0, 0.95, 0), part(box(0.36, 0.06, 0.09), 0x4a3524, -0.14, 1.86, 0)]), painted(), 40);
    const glass = new Flock(new THREE.SphereGeometry(0.15, 10, 8), this.lampGlow, 40);
    this.lampGlass = glass;
    this.shapes = { parcels: new Flock(parcelsShape(), painted(), 48), beam: new Flock(beamShape(), painted(), 36), pillar: new Flock(pillarShape(), painted(), 36), barrel: new Flock(barrelShape(), painted(), 12) };
    this.starFlock = new Flock(starShape(), lambert({ color: 0xffd23a, emissive: 0xc27a00, emissiveIntensity: 0.9 }), 220);
    const lip = [part(box(6.7, 0.05, 0.34), 0x2e3443, 0, 0.115, 0)];
    for (let i = 0; i < 11; i++) lip.push(part(box(0.34, 0.056, 0.345), 0xffc93a, -3.05 + i * 0.61, 0.115, 0));
    this.lips = new Flock(build(lip), painted(), 12).solid();
    this.lamps.solid();
    this.starFlock.mesh.castShadow = true;
    this.shadows = new Flock(new THREE.CircleGeometry(0.5, 18).rotateX(-Math.PI / 2), curved(new THREE.MeshBasicMaterial({ color: 0x1a1430, transparent: true, opacity: 0.24, depthWrite: false })), 96);
    this.shadows.mesh.renderOrder = 1;
    this.sparkFlock = new Flock(new THREE.OctahedronGeometry(0.5, 0), curved(new THREE.MeshBasicMaterial({ color: 0xffffff })), 200, true);
    this.scene.add(this.decks[0].mesh, this.decks[1].mesh, this.decks[2].mesh, this.nightGlow.mesh, this.lamps.mesh, glass.mesh, this.lips.mesh, this.starFlock.mesh, this.shadows.mesh, this.sparkFlock.mesh);
    for (const f of Object.values(this.shapes)) this.scene.add(f.solid().mesh);

    const gateGeo = gateShape();
    const gateMat = painted();
    for (let i = 0; i < 2; i++) {
      const g = new THREE.Mesh(gateGeo, gateMat);
      g.castShadow = true;
      g.frustumCulled = false;
      g.visible = false;
      this.gateMeshes.push(g);
      this.scene.add(g);
    }
    this.powerMeshes = { magnet: [], shield: [], double: [], kite: [] };
    const glow = lambert({ vertexColors: true, emissive: 0xffffff, emissiveIntensity: 0.28 });
    for (const kind of ["magnet", "shield", "double", "kite"] as const) {
      const geo = powerShape(kind);
      for (let i = 0; i < 2; i++) {
        const m = new THREE.Mesh(geo, glow);
        m.frustumCulled = false;
        m.visible = false;
        this.powerMeshes[kind].push(m);
        this.scene.add(m);
      }
    }

    // the scenery: clouds, islands, balloons, all drifting past and coming round again
    this.clouds = new Flock(new THREE.IcosahedronGeometry(1, 2), lambert({ color: 0xffffff }), 96);
    this.islands = [new Flock(islandShape(0), painted(), 18), new Flock(islandShape(1), painted(), 12)];
    this.scene.add(this.clouds.mesh, this.islands[0].mesh, this.islands[1].mesh);
    this.drift = { clouds: [], islands: [], balloons: [] };
    const seed = (list: Drift[], n: number, place: (d: Drift, first: boolean) => void) => {
      for (let i = 0; i < n; i++) {
        const d: Drift = { x: 0, y: 0, z: 0, s: 1, r: 0, kind: 0 };
        place(d, true);
        list.push(d);
      }
    };
    seed(this.drift.clouds, 30, (d, first) => this.placeCloud(d, first));
    seed(this.drift.islands, 26, (d, first) => this.placeIsland(d, first));
    const balloonMat = painted();
    for (const [a, b] of [[0xe5373f, 0xfbf6ea], [0x3f7de0, 0xffd34a], [0x49c08a, 0xfbf6ea]]) {
      const mesh = new THREE.Mesh(balloonShape(a, b), balloonMat);
      mesh.frustumCulled = false;
      const d: Drift = { x: 0, y: 0, z: 0, s: 1, r: 0, kind: 0 };
      this.placeBalloon(d, true);
      this.drift.balloons.push({ mesh, d });
      this.scene.add(mesh);
    }

    // Pip, and what the power-ups put round Pip
    this.rig = makeCourier(curved, LOOKS.pip);
    this.rig.group.scale.setScalar(PIP_SCALE);
    this.sunlit(this.rig.group);
    this.scene.add(this.rig.group);
    this.bubble = new THREE.Mesh(new THREE.SphereGeometry(0.86, 22, 16), curved(new THREE.MeshBasicMaterial({ color: 0x8fdcff, transparent: true, opacity: 0.26, depthWrite: false })));
    this.bubble.visible = false;
    this.bubble.renderOrder = 2;
    this.kite = new THREE.Group();
    const kiteBody = new THREE.Mesh(kiteShape(), curved(new THREE.MeshBasicMaterial({ vertexColors: true })));
    kiteBody.position.set(0, 2.25, -0.95);
    kiteBody.rotation.x = -0.3;
    const line = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 2.1, 4), curved(new THREE.MeshBasicMaterial({ color: 0xfbf6ea })));
    line.position.set(0, 1.45, -0.45);
    line.rotation.x = -0.42;
    this.kite.add(kiteBody, line);
    this.kite.visible = false;
    const boardMat = painted();
    for (const skin of BOARD_SKINS) {
      const m = new THREE.Mesh(boardShape(skin), boardMat);
      m.castShadow = true;
      m.visible = skin.id === this.skin.id;
      this.boardMeshes.set(skin.id, m);
      this.boardRig.add(m);
    }
    this.boardRig.visible = false;
    this.scene.add(this.bubble, this.kite, this.boardRig);

    this.reset(1);
    this.applySky(0);
    this.raf = requestAnimationFrame(this.tick);
  }
  private lampGlass: Flock;

  // --- scenery placement ----------------------------------------------------
  private side(min: number, max: number): number {
    return (this.rnd() < 0.5 ? -1 : 1) * (min + this.rnd() * (max - min));
  }
  private ahead(first: boolean): number {
    const z = -this.pip.d;
    return first ? z + 20 - this.rnd() * (VIEW + 60) : z - VIEW - 10 - this.rnd() * 50;
  }
  private placeCloud(d: Drift, first: boolean): void {
    d.s = 2.2 + this.rnd() * 3.6;
    d.x = this.side(9 + d.s * 1.4, 70);
    d.y = -8 - d.s + this.rnd() * 6 + (Math.abs(d.x) > 30 ? this.rnd() * 26 : 0);
    d.z = this.ahead(first);
    d.r = this.rnd() * 6.28;
  }
  private placeIsland(d: Drift, first: boolean): void {
    d.x = this.side(9.5, 52);
    d.y = -7 + this.rnd() * 11 - (Math.abs(d.x) < 14 ? 3 : 0);
    d.z = this.ahead(first);
    d.s = 2.6 + this.rnd() * 4.6 + (Math.abs(d.x) > 30 ? 3 : 0);
    d.r = this.rnd() * 6.28;
    d.kind = this.rnd() < 0.36 ? 1 : 0;
    // nothing drifts between the start of the route and Post Town: the home island is not to be hidden
    if (d.z > -36 && d.z < 14 && d.x < -2 && d.x > -30) d.x = -34 - this.rnd() * 18;
  }
  private placeFar(d: Drift, first: boolean): void {
    d.x = this.side(95, 190);
    d.y = -38 + this.rnd() * 62;
    d.z = -this.pip.d - (first ? 80 + this.rnd() * 250 : 330);
    d.s = 14 + this.rnd() * 18;
    d.r = this.rnd() * 6.28;
  }
  private placeBalloon(d: Drift, first: boolean): void {
    d.x = this.side(16, 44);
    d.y = 7 + this.rnd() * 13;
    d.z = this.ahead(first);
    d.s = 2.2 + this.rnd() * 1.6;
    d.r = this.rnd() * 6.28;
    if (d.z > -36 && d.z < 14 && d.x < 0) d.x = -d.x; // nor a balloon
  }

  // --- a run ---------------------------------------------------------------
  private reset(seed: number): void {
    this.course = makeCourse(seed);
    this.pip = newPip();
    this.obstacles = [];
    this.stars = [];
    this.pickups = [];
    this.gaps = [];
    this.gates = [];
    this.timers = { magnet: 0, shield: 0, double: 0, kite: 0 };
    this.wind = false;
    this.sparks = [];
    this.tileFirst = -1e9;
    this.overFor = 0;
    this.overTold = false;
    this.acc = 0;
    this.placeAt = -1;
    this.lay();
    for (const list of [this.drift.clouds, this.drift.islands]) for (const d of list) (list === this.drift.clouds ? this.placeCloud : this.placeIsland).call(this, d, true);
    for (const b of this.drift.balloons) this.placeBalloon(b.d, true);
    for (const d of this.far) this.placeFar(d, true);
  }

  private lay(): void {
    while (this.course.laid() < this.pip.d + VIEW + 30) {
      const c: Chunk = this.course.next();
      this.obstacles.push(...c.obstacles);
      this.stars.push(...c.stars);
      this.pickups.push(...c.pickups);
      this.gaps.push(...c.gaps);
      this.gates.push(...c.gates);
    }
  }

  /** Begin a run with what the save gives: the starting multiplier and the power-up levels. */
  start(save: Save, seed?: number): void {
    this.audio.unlock();
    this.audio.setMusic(save.music);
    this.audio.setSound(save.sound);
    this.reset(seed ?? (((Date.now() % 2147483000) ^ (save.runs * 7919)) >>> 0 || 1));
    this.levels = { ...save.levels };
    const perks = perksOf(save);
    this.tally = newTally(startMult(save), perks);
    this.count = newRunCount();
    this.boardsLeft = save.boards;
    this.wind = perks.secondWind;
    this.wear(save.outfit, save.skin);
    if (perks.startBubble) this.timers.shield = this.spans.shield = START_BUBBLE;
    if (perks.startKite) {
      this.pip.kite = this.spans.kite = START_KITE;
      this.ribbon(START_KITE);
    }
    this.state = "run";
    this.audio.suspend(false);
    this.audio.start();
    this.pushHud(true);
  }

  action(a: Action): void {
    if (this.state !== "run") return;
    const was = this.pip.lane;
    const did = act(this.pip, a);
    if (!did) return;
    if (a === "jump") {
      this.count.jumps++;
      this.audio.play("jump");
    } else if (a === "slide") {
      this.count.slides++;
      this.audio.play("slide");
    } else {
      this.lean = this.pip.lane - was;
      this.audio.play("lane");
    }
  }

  /** Step onto a Skyboard, if there is one in the bag and Pip is not on one already. */
  useBoard(): boolean {
    if (this.state !== "run" || this.boardsLeft <= 0) return false;
    const span = upgradeSeconds("board", this.levels.board);
    if (!rideBoard(this.pip, span)) return false;
    this.boardsLeft--;
    this.count.boards++;
    this.boardSpan = span;
    this.audio.play("board");
    this.hooks.feel?.("power");
    this.hooks.note("word", "Skyboard");
    this.burst(this.pip.x, 0.2, -this.pip.d, 18, this.skin.stripe, 5, 0.5);
    this.pushHud(true);
    return true;
  }

  /** Pip's outfit and the board's design, as picked in the shop: shown on the title screen at once. */
  wear(outfit: OutfitId, skin: SkinId): void {
    const o = OUTFITS.find((x) => x.id === outfit) ?? OUTFITS[0];
    this.outfit = o;
    this.rig.dress(o);
    this.skin = BOARD_SKINS.find((x) => x.id === skin) ?? BOARD_SKINS[0];
    for (const [id, m] of this.boardMeshes) m.visible = id === this.skin.id;
  }

  /** Everything in `root` throws a shadow. */
  private sunlit(root: THREE.Object3D): void {
    root.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = true;
    });
  }

  /** Put another courier on the round: a different bird in the same kit, under the same rules. */
  setCourier(id: CourierId): void {
    if (id === this.courier || !LOOKS[id]) return;
    this.courier = id;
    const old = this.rig;
    const look = LOOKS[id];
    this.rig = makeCourier(curved, look);
    this.rig.group.scale.setScalar(PIP_SCALE * (look.size ?? 1));
    this.rig.group.position.copy(old.group.position);
    this.rig.group.rotation.copy(old.group.rotation);
    this.rig.dress(this.outfit);
    this.sunlit(this.rig.group);
    this.scene.remove(old.group);
    old.dispose();
    this.scene.add(this.rig.group);
  }

  /** The houses bought in Post Town stand on the home island; the rest are pegged-out plots. */
  setTown(owned: readonly HouseId[]): void {
    for (const [id, m] of this.houses) {
      m.house.visible = owned.includes(id);
      m.plot.visible = !m.house.visible;
    }
  }

  /** A ribbon of stars at the kite's height, weaving from lane to lane, for as long as the kite will fly. */
  private ribbon(span: number): void {
    const p = this.pip;
    const speed = speedAt(p.d);
    let lane = p.lane;
    for (let d = p.d + 8; d < p.d + speed * span - 6; d += 1.7) {
      if (Math.floor((d - p.d) / 14) % 2 === 1 && Math.floor((d - 1.7 - p.d) / 14) % 2 === 0) lane = lane >= 1 ? 0 : lane + 1;
      this.stars.push({ id: this.starId++, lane, d, y: KITE_Y + 0.55 });
    }
    this.stars.sort((a, b) => a.d - b.d);
  }

  pause(): void {
    if (this.state !== "run") return;
    this.state = "pause";
    this.audio.suspend(true);
  }

  resume(): void {
    if (this.state !== "pause") return;
    this.state = "run";
    this.last = 0;
    this.audio.suspend(false);
  }

  toMenu(): void {
    this.state = "menu";
    this.audio.stop();
    this.reset(1);
  }

  setSound(music: boolean, sound: boolean): void {
    this.audio.setMusic(music);
    this.audio.setSound(sound);
  }

  /** A tap anywhere may be the first: sound can only start from one. */
  wake(): void {
    this.audio.unlock();
  }

  click(): void {
    this.audio.play("tap");
  }

  /** The sound of something bought. */
  chime(): void {
    this.audio.play("buy");
  }

  setSize(w: number, h: number, dpr: number): void {
    this.width = Math.max(1, w);
    this.height = Math.max(1, h);
    this.dpr = Math.min(2, Math.max(1, dpr));
    this.applySize();
  }

  private applySize(): void {
    this.renderer.setPixelRatio(this.dpr * this.sharp);
    this.renderer.setSize(this.width, this.height, false);
    const aspect = this.width / this.height;
    this.camera.aspect = aspect;
    // a tall screen needs a wide vertical view to keep all three lanes in the picture
    const across = THREE.MathUtils.degToRad(aspect < 1 ? 46 : 84);
    this.camera.fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(across / 2) / aspect)), 50, 98);
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.audio.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    });
    this.renderer.dispose();
  }

  // --- time ------------------------------------------------------------------
  private tick = (now: number): void => {
    if (this.disposed || this.held) return;
    this.raf = requestAnimationFrame(this.tick);
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 1 / 60;
    this.last = now;
    this.frame(dt, true);
    this.tune(dt);
  };

  private frame(dt: number, paint: boolean): void {
    this.clock += dt;
    if (this.state === "run") {
      this.acc += dt;
      let guard = 0;
      while (this.acc >= STEP && guard++ < 12) {
        this.simulate(STEP);
        this.acc -= STEP;
        if (this.state !== "run") break;
      }
    } else if (this.state === "over") {
      this.overFor += dt;
      if (this.overFor > 1.25 && !this.overTold) {
        this.overTold = true;
        this.audio.stop();
        this.hooks.over({ score: Math.floor(this.tally.score), run: { ...this.count, metres: Math.floor(this.pip.d), stars: this.tally.stars, gates: this.tally.gates }, cause: this.cause });
      }
    }
    this.paint = paint;
    this.draw(dt);
  }

  /** For checks in a browser: stop the clock so a script can move it by hand. */
  hold(): void {
    this.held = true;
    cancelAnimationFrame(this.raf);
  }

  /** For checks in a browser, after hold(): run this many seconds of the game at 60 frames a second and paint only the last frame. */
  advance(seconds: number, paint = true): void {
    const frames = Math.max(1, Math.round(seconds * 60));
    for (let i = 0; i < frames; i++) this.frame(1 / 60, paint && i === frames - 1);
  }

  /** Follow the frame rate with the picture's sharpness: softer when frames run long, sharp again when they do not. */
  private tune(dt: number): void {
    if (this.state !== "run") return;
    if (dt > 1 / 45) this.slowFrames++;
    else if (dt < 1 / 55) this.fastFrames++;
    if (this.slowFrames > 40 && this.sharp <= 0.88 && this.sun.castShadow) {
      // a device that is still behind after one step down in sharpness gives up the sun's shadows next, and keeps the round blots
      this.sun.castShadow = false;
      this.slowFrames = this.fastFrames = 0;
    } else if (this.slowFrames > 40 && this.sharp > 0.6) {
      this.sharp = Math.max(0.6, this.sharp - 0.12);
      this.slowFrames = this.fastFrames = 0;
      this.applySize();
    } else if (this.fastFrames > 600 && this.sharp < 1) {
      this.sharp = Math.min(1, this.sharp + 0.12);
      this.slowFrames = this.fastFrames = 0;
      this.applySize();
    } else if (this.slowFrames + this.fastFrames > 900) this.slowFrames = this.fastFrames = 0;
  }

  private simulate(h: number): void {
    const p = this.pip;
    const before = p.d;
    const events = stepPip(p, h, speedAt(p.d), this.gaps);
    addMetres(this.tally, p.d - before);
    for (const e of events) {
      if (e === "land") {
        this.audio.play("land");
        this.burst(p.x, 0.05, -p.d, 6, 0xf6e8cc, 1.6, 0.35);
      } else if (e === "jump") {
        this.count.jumps++;
        this.audio.play("jump");
      } else if (e === "slide") {
        this.count.slides++;
        this.audio.play("slide");
      } else if (e === "fell") return this.end("fell");
    }
    if (p.slide > 0 && this.rnd() < 0.5) this.spark(p.x + (this.rnd() - 0.5) * 0.5, 0.08, -p.d + 0.3, (this.rnd() - 0.5) * 2, 1 + this.rnd() * 1.5, 3 + this.rnd() * 2, 0.3, 0.1, 0xf6e8cc);

    for (const k of ["magnet", "shield", "double"] as const) if (this.timers[k] > 0) this.timers[k] = Math.max(0, this.timers[k] - h);
    this.timers.kite = p.kite;

    // what Pip runs into
    for (let i = 0; i < this.obstacles.length; i++) {
      const o = this.obstacles[i];
      if (o.d - p.d > 40) break; // laid in order: the rest are further still
      const od = obstacleAt(o, p.d);
      if (od - p.d > 2 || !hits(p, o, od)) continue;
      if (this.timers.shield > 0) {
        // the bubble takes it: the thing is knocked away, Pip gets a breath
        this.timers.shield = 0;
        p.grace = GRACE;
        this.obstacles.splice(i--, 1);
        this.audio.play("shield");
        this.hooks.feel?.("pop");
        this.burst(o.lane * LANE_W, 0.8, -od, 22, 0x8fdcff, 6, 0.6);
        this.shake = 0.25;
        continue;
      }
      if (breakBoard(p)) {
        // the board takes it and is gone: splinters, and Pip runs on
        this.obstacles.splice(i--, 1);
        this.audio.play("crack");
        this.hooks.feel?.("pop");
        this.hooks.note("word", "Board broke");
        this.burst(p.x, 0.3, -p.d, 24, this.skin.deck, 6, 0.6);
        this.shake = 0.3;
        this.pushHud(true);
        continue;
      }
      if (this.wind) {
        // the bakery's second wind: once a run, a knock is only a stumble
        this.wind = false;
        p.grace = GRACE * 1.5;
        this.obstacles.splice(i--, 1);
        this.audio.play("wind");
        this.hooks.feel?.("pop");
        this.hooks.note("word", "Second wind");
        this.burst(o.lane * LANE_W, 0.8, -od, 22, 0xffc93a, 6, 0.6);
        this.shake = 0.3;
        continue;
      }
      return this.end(o.kind);
    }

    // stars
    const magnet = this.timers.magnet > 0;
    for (let i = 0; i < this.stars.length; i++) {
      const s = this.stars[i];
      if (s.d - p.d > MAGNET_REACH + 1) break;
      const sx = s.lane * LANE_W;
      if (!takes(p, sx, s.y, s.d, magnet)) continue;
      this.stars.splice(i--, 1);
      const n = this.timers.double > 0 ? 2 : 1;
      addStars(this.tally, n);
      this.audio.play("star");
      if (magnet && Math.abs(s.d - p.d) > 1.2) this.sparks.push({ x: sx, y: s.y, z: -s.d, vx: 0, vy: 0, vz: 0, life: 0.22, max: 0.22, size: 0.3, color: 0xffd23a, homing: true });
      else this.burst(sx, s.y, -s.d, 5, 0xffe27a, 3, 0.32);
    }

    // power-ups
    for (let i = 0; i < this.pickups.length; i++) {
      const u = this.pickups[i];
      if (u.d - p.d > 2) break;
      if (Math.abs(u.d - p.d) > 1 || Math.abs(u.lane * LANE_W - p.x) > 1.1 || p.y > 1.6) continue;
      this.pickups.splice(i--, 1);
      const span = POWER_SECONDS[this.levels[u.kind]];
      this.spans[u.kind] = span;
      if (u.kind === "kite") {
        p.kite = span;
        this.ribbon(span);
      } else this.timers[u.kind] = span;
      this.count.powers++;
      this.audio.play("power");
      this.hooks.feel?.("power");
      this.hooks.note("power", u.kind);
      this.burst(u.lane * LANE_W, 1, -u.d, 16, 0xffffff, 5, 0.5);
    }

    // gates
    if (this.gates.length && p.d >= this.gates[0].d) {
      const g = this.gates.shift() as Gate;
      addGate(this.tally);
      this.audio.play("gate");
      this.hooks.feel?.("gate");
      this.hooks.note("gate", String(g.n));
      const flags = [0xffd34a, 0x3f7de0, 0xfbf6ea, 0xd8423f, 0x49c08a];
      for (let i = 0; i < 46; i++) this.spark((this.rnd() - 0.5) * 7.6, 3 + this.rnd() * 1.6, -g.d - this.rnd() * 3, (this.rnd() - 0.5) * 5, 1 + this.rnd() * 4, -2 - this.rnd() * 5, 0.9 + this.rnd() * 0.6, 0.13, flags[i % flags.length]);
    }

    // what is behind is forgotten; what is ahead is laid
    const behind = p.d - 12;
    while (this.obstacles.length && this.obstacles[0].d < behind - 40) this.obstacles.shift();
    while (this.stars.length && this.stars[0].d < behind) this.stars.shift();
    while (this.pickups.length && this.pickups[0].d < behind) this.pickups.shift();
    while (this.gaps.length && this.gaps[0].d + this.gaps[0].len < behind) this.gaps.shift();
    this.lay();

    this.hudAt -= h;
    if (this.hudAt <= 0) this.pushHud(false);
  }

  private pushHud(force: boolean): void {
    this.hudAt = force ? 0 : 0.1;
    const powers: Hud["powers"] = [];
    for (const k of ["magnet", "shield", "double", "kite"] as const) if (this.timers[k] > 0) powers.push({ kind: k, left: this.timers[k], of: this.spans[k] || 1 });
    const board = this.pip.board > 0 ? { left: this.pip.board, of: this.boardSpan || 1 } : null;
    this.hooks.hud({ score: Math.floor(this.tally.score), stars: this.tally.stars, mult: this.tally.mult, metres: Math.floor(this.pip.d), powers, board, boards: this.boardsLeft });
  }

  private end(cause: string): void {
    this.state = "over";
    this.cause = cause;
    this.overFor = 0;
    this.shake = 0.5;
    this.audio.play(cause === "fell" ? "fell" : "hit");
    this.hooks.feel?.("knock");
    this.pushHud(true);
    if (cause !== "fell") this.burst(this.pip.x, 0.7 + this.pip.y, -this.pip.d - 0.4, 26, 0xfbf6ea, 6, 0.7);
  }

  // --- sparks ----------------------------------------------------------------
  private spark(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, color: number): void {
    if (this.sparks.length > 190) this.sparks.shift();
    this.sparks.push({ x, y, z, vx, vy, vz, life, max: life, size, color, homing: false });
  }
  private burst(x: number, y: number, z: number, n: number, color: number, speed: number, life: number): void {
    for (let i = 0; i < n; i++) {
      const a = this.rnd() * 6.28;
      const up = this.rnd();
      this.spark(x, y, z, Math.cos(a) * speed * (0.4 + this.rnd() * 0.6), up * speed * 0.9, Math.sin(a) * speed * (0.4 + this.rnd() * 0.6), life * (0.6 + this.rnd() * 0.6), 0.07 + this.rnd() * 0.07, color);
    }
  }

  // --- the sky ---------------------------------------------------------------
  private applySky(d: number): number {
    const { a, b, t } = biomeAt(d);
    const A = BIOMES[a];
    const B = BIOMES[b];
    this.skyU.uTop.value.set(mixColor(A.top, B.top, t));
    this.skyU.uHorizon.value.set(mixColor(A.horizon, B.horizon, t));
    this.skyU.uSun.value.set(mixColor(A.sun, B.sun, t));
    const fog = mixColor(A.fog, B.fog, t);
    this.fog.color.set(fog);
    this.seaU.uFog.value.set(fog);
    this.hemi.color.set(mixColor(A.skyLight, B.skyLight, t));
    this.hemi.groundColor.set(mixColor(A.groundLight, B.groundLight, t));
    this.sun.color.set(mixColor(A.sun, B.sun, t));
    const night = A.night + (B.night - A.night) * t;
    // a strong sun over a quieter sky light, so that everything has a lit side and a shaded side
    this.sun.intensity = 2.6 - night * 1.5;
    this.hemi.intensity = 0.85 + night * 0.5;
    this.skyU.uNight.value = night;
    this.auroraU.uAmount.value = Math.max(0, night - 0.4) / 0.6;
    this.lampGlow.emissiveIntensity = 0.15 + night * 1.6;
    this.seaU.uLight.value.set(fog).lerp(C3.set(0xffffff), 0.55 - night * 0.4);
    this.seaU.uShade.value.set(fog).lerp(C3.set(night > 0.5 ? 0x0c1030 : 0x6f93c4), 0.3);
    (this.halo.mesh.material as THREE.MeshBasicMaterial).opacity = night * 0.8;
    this.halo.mesh.visible = night > 0.04;
    (this.clouds.mesh.material as THREE.MeshLambertMaterial).color.set(mixColor(0xffffff, 0x9aa0e0, night * 0.7));
    if (t === 0 && this.placeAt !== a && this.state === "run") {
      this.placeAt = a;
      this.hooks.note("place", A.name);
    }
    return night;
  }

  // --- drawing ---------------------------------------------------------------
  private draw(dt: number): void {
    const p = this.pip;
    const t = this.clock;
    const running = this.state === "run";
    // The simulation moves in steps of 1/120 s; a frame rarely ends on a step. What is left over (acc) is
    // time Pip has already run but the steps have not counted yet: draw him that much further on, so that
    // he moves the same distance every frame on a 60, 90 or 120 Hz screen instead of in uneven hops.
    const over = running ? this.acc : 0;
    const z = -(p.d + speedAt(p.d) * over);
    const toLane = p.lane * LANE_W - p.x;
    const px = p.x + Math.sign(toLane) * Math.min(Math.abs(toLane), LANE_SPEED * over);
    const py = p.air && p.kite === 0 && over > 0 ? Math.max(overGap(this.gaps, p.d) && p.board === 0 ? -9 : 0, p.y + p.vy * over - 0.5 * GRAVITY * over * over) : p.y;
    const night = this.applySky(p.d);
    this.skyU.uTime.value = t;
    this.auroraU.uTime.value = t;
    this.seaU.uTime.value = t;
    // the route sweeps from side to side and rolls over crests and into dips: two slow waves each way, so it never repeats by eye
    const rd = -z;
    bend.value.y = (Math.sin(rd * 0.0045) * 0.62 + Math.sin(rd * 0.0113 + 2) * 0.38) * 0.00085;
    bend.value.x = 0.00095 + Math.sin(rd * 0.0031 + 1.3) * 0.00045 + Math.sin(rd * 0.0079) * 0.00012;
    this.audio.setMood((speedAt(p.d) - 10) / 10, night);

    // Pip
    const riding = p.board > 0 && this.state !== "menu";
    const mode: PipMode = this.state === "menu" ? "idle" : this.state === "over" ? "dead" : p.kite > 0 ? "kite" : p.slide > 0 ? "slide" : riding ? "board" : p.air ? "air" : "run";
    this.lean += (0 - this.lean) * Math.min(1, dt * 7);
    const fallen = this.state === "over" && this.cause === "fell";
    const lie = this.state === "over" && !fallen ? Math.min(1, this.overFor / 0.5) : 0;
    const onBoard = riding && p.kite === 0 ? 0.17 : 0; // feet on the board, not through it
    this.rig.group.position.set(px, Math.max(fallen ? -30 : 0, py - (fallen ? this.overFor * this.overFor * 14 : 0)) + lie * 0.12 + onBoard, z + lie * 0.9);
    this.rig.group.visible = !(p.grace > 0 && running && Math.floor(t * 14) % 2 === 0); // blinking during grace
    const turnTo = this.state === "menu" ? MENU_TURN : 0;
    this.turn += (turnTo - this.turn) * Math.min(1, dt * 9);
    this.rig.group.rotation.y = this.turn;
    this.rig.update({ mode, speed: running ? speedAt(p.d) : 0, vy: p.vy, lean: this.lean, deadFor: this.overFor }, t, this.state === "pause" ? 0 : dt);
    this.bubble.visible = this.timers.shield > 0 && this.state !== "menu";
    if (this.bubble.visible) {
      this.bubble.position.set(px, py + 0.62, z);
      this.bubble.scale.setScalar(1 + Math.sin(t * 6) * 0.04);
      (this.bubble.material as THREE.MeshBasicMaterial).opacity = this.timers.shield < 1.5 ? 0.12 + 0.14 * Math.abs(Math.sin(t * 12)) : 0.26;
    }
    this.kite.visible = p.kite > 0;
    if (this.kite.visible) {
      this.kite.position.set(px, py, z);
      this.kite.rotation.z = Math.sin(t * 2.3) * 0.12;
    }
    // the Skyboard: floats a hand above the boards, tips with the jump, banks with the lane change, leaves a wake
    this.boardRig.visible = riding && this.state !== "over";
    if (this.boardRig.visible) {
      const hover = 0.13 + Math.sin(t * 5.2) * 0.025;
      this.boardRig.position.set(px, py + hover, z);
      this.boardRig.rotation.set(THREE.MathUtils.clamp(p.vy * 0.035, -0.45, 0.45), this.lean * -0.25, this.lean * -0.5 + Math.sin(t * 3.1) * 0.04);
      // going out: it blinks for its last two seconds
      this.boardRig.visible = p.board > 2 || Math.floor(t * 9) % 2 === 0;
      if (running && this.rnd() < 0.7) this.spark(px + (this.rnd() - 0.5) * 0.4, py + 0.1, z + 0.8, (this.rnd() - 0.5) * 0.8, 0.4 + this.rnd() * 0.8, 4 + this.rnd() * 3, 0.32, 0.08, this.rnd() < 0.5 ? this.skin.stripe : 0xffffff);
      // streaks of air past the board
      if (running && !this.calm && this.rnd() < 0.45) {
        this.spark(this.side(2.6, 6), 0.4 + this.rnd() * 2.6, z - 12 - this.rnd() * 22, 0, 0, speedAt(p.d) * 0.7, 0.3, 0.07, 0xffffff);
        this.sparks[this.sparks.length - 1].long = true;
      }
    }

    // the deck: laid again only when Pip has moved on a tile or a gap has come into view; each tile is in the deck of its place
    const first = Math.floor((p.d - 12) / TILE);
    if (first !== this.tileFirst || this.gaps.length !== this.tileGaps) {
      this.tileFirst = first;
      this.tileGaps = this.gaps.length;
      for (const f of this.decks) f.begin();
      this.nightGlow.begin();
      for (let i = first; i < first + TILES; i++) {
        const mid = i * TILE + TILE / 2;
        if (overGap(this.gaps, mid)) continue;
        const place = Math.floor(Math.max(0, mid) / BIOME_LEN) % 3;
        this.decks[place].put(0, 0, -mid);
        if (place === 2) this.nightGlow.put(0, 0, -mid);
      }
      for (const f of this.decks) f.end();
      this.nightGlow.end();
    }
    // the arch into the next place
    const border = (Math.floor(p.d / BIOME_LEN) + 1) * BIOME_LEN;
    this.arches.forEach((m, i) => {
      m.visible = i === Math.floor(border / BIOME_LEN) % 3 && border - p.d < VIEW && !overGap(this.gaps, border);
      if (m.visible) m.position.set(0, 0, -border);
    });
    // a lamp every eight tiles, on alternate sides
    this.lamps.begin();
    this.lampGlass.begin();
    this.halo.begin();
    for (let i = Math.floor(first / 8) * 8; i < first + TILES; i += 8) {
      const d = i * TILE;
      if (overGap(this.gaps, d + 0.5)) continue;
      const side = (i / 8) % 2 === 0 ? 1 : -1;
      this.lamps.put(3.5 * side, 0, -d, 0, side > 0 ? 0 : Math.PI);
      this.lampGlass.put(3.5 * side - 0.3 * side, 1.72, -d);
      this.halo.put(3.5 * side - 0.3 * side, 1.72, -d + 0.05, 0, 0, 0, 2.8);
    }
    this.lamps.end();
    this.lampGlass.end();
    this.halo.end();

    this.lips.begin();
    for (const g of this.gaps) {
      if (g.d - p.d > VIEW) break;
      this.lips.put(0, 0, -g.d + 0.2);
      this.lips.put(0, 0, -g.d - g.len - 0.2);
    }
    this.lips.end();

    // obstacles and their shadows
    this.shadows.begin();
    for (const f of Object.values(this.shapes)) f.begin();
    for (const o of this.obstacles) {
      const od = obstacleAt(o, p.d);
      if (od - p.d > VIEW) break;
      if (od < p.d - 14) continue;
      const x = o.lane * LANE_W;
      if (o.kind === "barrel") {
        this.shapes.barrel.put(x, 0.45, -od - 0.5, -(o.d - od) / 0.45, 0, 0);
        this.shadows.put(x, 0.014, -od - 0.5, 0, 0, 0, 1.5, 1, 1.1);
      } else {
        this.shapes[o.kind].put(x, 0, -od - o.len / 2);
        if (o.kind !== "beam") this.shadows.put(x, 0.014, -od - o.len / 2, 0, 0, 0, 1.9, 1, 1.5);
      }
    }
    for (const f of Object.values(this.shapes)) f.end();
    const lift = Math.max(0, p.y);
    if (!overGap(this.gaps, p.d) && !fallen) this.shadows.put(px, 0.016, z, 0, 0, 0, Math.max(0.4, 1.2 - lift * 0.2), 1, Math.max(0.4, 1.2 - lift * 0.2));
    this.shadows.end();
    // the round blots are what a device gets that cannot afford the sun's shadows
    this.shadows.mesh.visible = !this.sun.castShadow;
    // the square of ground the sun's shadows cover moves down the course with the courier, two metres at a time so that the shadows hold still in between
    const shadeZ = Math.round((z - (this.state === "menu" ? 0 : 13)) / 2) * 2;
    this.sun.target.position.set(0, 0, shadeZ);
    this.sun.position.set(-0.5 * 50, 50, shadeZ + 0.4 * 50);

    // stars: turning, bobbing; near Pip under the magnet they lean in
    this.starFlock.begin();
    for (const s of this.stars) {
      if (s.d - p.d > VIEW - 20) break;
      const bob = Math.sin(t * 3 + s.d * 0.7) * 0.07;
      this.starFlock.put(s.lane * LANE_W, s.y + bob, -s.d, 0, t * 3.2 + s.d * 0.45, 0);
    }
    this.starFlock.end();

    // power-ups and gates: a few real meshes, moved to where the next ones are
    for (const k of ["magnet", "shield", "double", "kite"] as const) this.powerMeshes[k].forEach((m) => (m.visible = false));
    const used: Record<PowerKind, number> = { magnet: 0, shield: 0, double: 0, kite: 0 };
    for (const u of this.pickups) {
      if (u.d - p.d > VIEW - 20) break;
      const m = this.powerMeshes[u.kind][used[u.kind]++];
      if (!m) continue;
      m.visible = true;
      m.position.set(u.lane * LANE_W, 1 + Math.sin(t * 2.6) * 0.1, -u.d);
      m.rotation.y = t * 2.2;
    }
    this.gateMeshes.forEach((m) => (m.visible = false));
    for (let i = 0; i < Math.min(2, this.gates.length); i++) {
      if (this.gates[i].d - p.d > VIEW) break;
      this.gateMeshes[i].visible = true;
      this.gateMeshes[i].position.set(0, 0, -this.gates[i].d);
    }

    // sparks
    this.sparkFlock.begin();
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.sparks.splice(i, 1);
        continue;
      }
      if (s.homing) {
        const k = 1 - s.life / s.max;
        s.x += (px - s.x) * k * 0.5;
        s.y += (py + 0.6 - s.y) * k * 0.5;
        s.z += (z - s.z) * k * 0.5;
      } else {
        if (!s.long) s.vy -= 9 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.z += s.vz * dt - (running ? 0 : 0);
      }
      const f = s.life / s.max;
      if (s.long) this.sparkFlock.put(s.x, s.y, s.z, 0, 0, 0, s.size * 0.5, s.size * 0.5, s.size * 26 * f, C3.set(s.color));
      else this.sparkFlock.put(s.x, s.y, s.z, t * 5 + i, t * 3, 0, s.size * (0.4 + f * 0.8), s.size * (0.4 + f * 0.8), s.size * (0.4 + f * 0.8), C3.set(s.color));
    }
    this.sparkFlock.end();

    // scenery: what has fallen behind comes round again ahead
    const back = z + 16;
    this.clouds.begin();
    for (const c of this.drift.clouds) {
      if (c.z > back) this.placeCloud(c, false);
      c.x += dt * 0.25;
      this.clouds.put(c.x, c.y, c.z, 0, c.r, 0, c.s * 1.5, c.s * 0.62, c.s);
      this.clouds.put(c.x + c.s * 1.1, c.y - c.s * 0.1, c.z + c.s * 0.3, 0, c.r, 0, c.s, c.s * 0.5, c.s * 0.8);
      this.clouds.put(c.x - c.s * 1.0, c.y - c.s * 0.14, c.z - c.s * 0.2, 0, c.r, 0, c.s * 0.9, c.s * 0.46, c.s * 0.75);
    }
    this.clouds.end();
    this.islands[0].begin();
    this.islands[1].begin();
    for (const d of this.drift.islands) {
      if (d.z > back) this.placeIsland(d, false);
      this.islands[d.kind].put(d.x, d.y + Math.sin(t * 0.5 + d.r) * 0.25, d.z, 0, d.r, 0, d.s);
    }
    this.islands[0].end();
    this.islands[1].end();
    // far islands: the colour of the haze where they first show, darker as they near, and gone round again before they could pass close
    const haze = this.skyU.uHorizon.value;
    this.farIsles.begin();
    for (const d of this.far) {
      if (d.z > z - 75) this.placeFar(d, false);
      const dist = z - d.z;
      const shown = THREE.MathUtils.smoothstep(330 - dist, 0, 80) * (0.3 + 0.25 * Math.min(1, (330 - dist) / 250));
      C3.copy(haze).lerp(S3C.set(night > 0.5 ? 0x10163a : 0x5d7fa8), shown);
      this.farIsles.put(d.x, d.y, d.z, 0, d.r, 0, d.s * 1.5, d.s, d.s * 1.5, C3);
    }
    this.farIsles.end();
    // gulls wheel in threes, off to the sides, by day
    this.gulls[0].begin();
    this.gulls[1].begin();
    if (night < 0.55) {
      for (let i = 0; i < 9; i++) {
        const flock = Math.floor(i / 3);
        const a = t * (0.22 + flock * 0.05) + i * 0.5 + flock * 2.1;
        const R = 9 + flock * 4 + (i % 3) * 1.6;
        const cx = (flock % 2 ? 1 : -1) * (15 + flock * 6);
        const gx = cx + Math.cos(a) * R;
        const gy = 9 + flock * 3.5 + Math.sin(a * 2 + i) * 0.8;
        const gz = z - 42 - flock * 16 + Math.sin(a) * R;
        const flap = Math.sin(t * (6 + (i % 3)) + i) * 0.55 + 0.15;
        const heading = -a;
        this.gulls[0].put(gx, gy, gz, 0, heading, -flap, 1.3);
        this.gulls[1].put(gx, gy, gz, 0, heading, flap, 1.3);
      }
    }
    this.gulls[0].end();
    this.gulls[1].end();
    for (const b of this.drift.balloons) {
      if (b.d.z > back) this.placeBalloon(b.d, false);
      b.mesh.position.set(b.d.x, b.d.y + Math.sin(t * 0.4 + b.d.r) * 0.8, b.d.z);
      b.mesh.rotation.y = b.d.r + t * 0.1;
      b.mesh.scale.setScalar(b.d.s);
    }

    // the camera: behind and above in a run, at Pip's shoulder on the title screen
    let tx: number;
    let ty: number;
    let tz: number;
    let lx: number;
    let ly: number;
    let lz: number;
    const tall = this.camera.aspect < 1;
    if (this.state === "menu") {
      const sway = Math.sin(t * 0.3) * 0.35;
      // Pip to the right of the picture, Post Town on its island behind his shoulder
      [tx, ty, tz] = tall ? [2.6 + sway, 2.0, z + 4.6] : [3.2 + sway, 1.7, z + 3.6];
      [lx, ly, lz] = tall ? [-1.6, 1.5, z - 1.6] : [-1.2, 1.0, z - 1.6];
    } else {
      const lift = Math.min(Math.max(0, py), KITE_Y) * 0.42;
      [tx, ty, tz] = [px * 0.6, (tall ? 3.9 : 3.4) + lift, z + (tall ? 6.4 : 6.6)];
      [lx, ly, lz] = [px * 0.76, (tall ? 0.95 : 0.9) + lift * 0.8, z - 7];
    }
    const follow = this.state === "menu" ? 2.2 : 9;
    this.camPos.x += (tx - this.camPos.x) * Math.min(1, dt * follow);
    this.camPos.y += (ty - this.camPos.y) * Math.min(1, dt * follow);
    this.camPos.z = this.state === "menu" ? this.camPos.z + (tz - this.camPos.z) * Math.min(1, dt * 2.2) : tz + (this.camPos.z - tz) * Math.exp(-dt * 14);
    this.camLook.x += (lx - this.camLook.x) * Math.min(1, dt * follow);
    this.camLook.y += (ly - this.camLook.y) * Math.min(1, dt * follow);
    this.camLook.z = lz;
    this.shake = Math.max(0, this.shake - dt * 1.6);
    const jolt = this.calm ? 0 : this.shake * this.shake * 0.5; // no camera shake where the device asks for less motion
    this.camera.position.set(this.camPos.x + (this.rnd() - 0.5) * jolt, this.camPos.y + (this.rnd() - 0.5) * jolt, this.camPos.z);
    this.camera.lookAt(this.camLook);
    // the picture banks a little into a lane change
    if (!this.calm && this.state === "run") this.camera.rotateZ(-this.lean * 0.022);
    this.sky.position.copy(this.camera.position);
    this.aurora.position.set(this.camera.position.x, 70, this.camera.position.z);
    this.sea.position.set(this.camera.position.x, -17, this.camera.position.z - 200);

    if (this.paint) this.renderer.render(this.scene, this.camera);
  }

  /** For checks in a browser: where things stand. */
  probe(): { state: string; cause: string; d: number; lane: number; y: number; stars: number; score: number; mult: number; obstacles: number; sharp: number; calls: number; triangles: number; powers: Record<PowerKind, number>; board: number; boards: number } {
    return { board: this.pip.board, boards: this.boardsLeft, state: this.state, cause: this.cause, d: this.pip.d, lane: this.pip.lane, y: this.pip.y, stars: this.tally.stars, score: Math.floor(this.tally.score), mult: this.tally.mult, obstacles: this.obstacles.length, sharp: this.sharp, calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles, powers: { ...this.timers } };
  }

  /** For checks in a browser: what is coming, so a script can play. */
  peek(): { d: number; speed: number; lane: number; air: boolean; slide: number; kite: number; obstacles: { kind: string; lane: number; d: number; len: number }[]; gaps: Gap[]; gates: number[]; pickups: { kind: string; lane: number; d: number }[] } {
    const p = this.pip;
    return {
      d: p.d,
      speed: speedAt(p.d),
      lane: p.lane,
      air: p.air,
      slide: p.slide,
      kite: p.kite,
      obstacles: this.obstacles.filter((o) => obstacleAt(o, p.d) - p.d < 40).map((o) => ({ kind: o.kind, lane: o.lane, d: obstacleAt(o, p.d), len: o.len })),
      gaps: this.gaps.slice(0, 4),
      gates: this.gates.map((g) => g.d),
      pickups: this.pickups.map((k) => ({ kind: k.kind, lane: k.lane, d: k.d })),
    };
  }
}
