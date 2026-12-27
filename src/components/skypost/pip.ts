// Skypost — Pip, the puffin courier: built from simple shapes, moved by a
// handful of joints. Pip faces away from the camera (down the course, -Z),
// so the back is what a player looks at: the slate coat, the blue cap, the
// satchel strap and the red scarf that streams behind.

import * as THREE from "three";

export type PipMode = "idle" | "run" | "air" | "slide" | "kite" | "board" | "dead";

export interface PipPose {
  mode: PipMode;
  /** metres per second along the course */
  speed: number;
  /** vertical speed, for the wings and the tilt in the air */
  vy: number;
  /** -1..1: leaning into a lane change */
  lean: number;
  /** seconds since the run ended (mode "dead") */
  deadFor: number;
}

export interface PipRig {
  group: THREE.Group;
  /** Move the joints towards `pose`. `t` is the clock in seconds, `dt` the frame's length. */
  update(pose: PipPose, t: number, dt: number): void;
  /** Change the colours of the cap, the scarf and the satchel: Pip's outfit. */
  dress(colors: { cap: number; scarf: number; bag: number }): void;
}

const SLATE = 0x2a2f3d;
const BELLY = 0xf6f3ea;
const BEAK = 0xff6b2c;
const BEAK_BASE = 0xffd34a;
const FOOT = 0xff8a1e;
const CAP = 0x2f6fe0;
const SCARF = 0xe63950;
const SATCHEL = 0x8a5a33;

/** Paint a sphere two-tone: `front` where the surface faces down the course (the belly, the face), `back` elsewhere, with a soft edge between. */
function twoTone(geo: THREE.BufferGeometry, front: number, back: number, edge = -0.15, soft = 0.3): void {
  const n = geo.getAttribute("normal");
  const colors = new Float32Array(n.count * 3);
  const a = new THREE.Color(front);
  const b = new THREE.Color(back);
  const c = new THREE.Color();
  for (let i = 0; i < n.count; i++) {
    const k = THREE.MathUtils.smoothstep(n.getZ(i), edge - soft, edge + soft);
    c.copy(a).lerp(b, k);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
}

export function makePip(patch: (m: THREE.Material) => THREE.Material): PipRig {
  const lambert = (color: number, extra: THREE.MeshLambertMaterialParameters = {}) => patch(new THREE.MeshLambertMaterial({ color, ...extra })) as THREE.MeshLambertMaterial;
  const tone = patch(new THREE.MeshLambertMaterial({ vertexColors: true }));
  // what an outfit colours: one material each, so that dress() can repaint them
  const capMat = lambert(CAP);
  const scarfMat = lambert(SCARF);
  const bagMat = lambert(SATCHEL);
  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };

  const group = new THREE.Group();
  /** everything above the feet: tilts, rolls and bobs as one */
  const torso = new THREE.Group();
  torso.position.y = 0.2;
  group.add(torso);

  // body: a plump egg, white underneath
  const bodyGeo = new THREE.SphereGeometry(0.36, 24, 18);
  twoTone(bodyGeo, BELLY, SLATE, -0.2, 0.35);
  const body = mesh(bodyGeo, tone, torso, 0, 0.36, 0);
  body.scale.set(1, 1.16, 0.96);
  // tail: a small wedge behind
  const tail = mesh(new THREE.ConeGeometry(0.13, 0.26, 10), lambert(SLATE), torso, 0, 0.14, 0.3);
  tail.rotation.x = Math.PI * 0.62;

  // head, with the white face in front
  const head = new THREE.Group();
  head.position.set(0, 0.82, -0.04);
  torso.add(head);
  const headGeo = new THREE.SphereGeometry(0.235, 22, 16);
  twoTone(headGeo, BELLY, SLATE, -0.05, 0.22);
  mesh(headGeo, tone, head);
  const beakBase = mesh(new THREE.CylinderGeometry(0.105, 0.115, 0.07, 14), lambert(BEAK_BASE), head, 0, -0.03, -0.21);
  beakBase.rotation.x = Math.PI / 2;
  const beak = mesh(new THREE.ConeGeometry(0.1, 0.24, 14), lambert(BEAK), head, 0, -0.035, -0.35);
  beak.rotation.x = -Math.PI / 2;
  beak.scale.set(0.8, 1, 1.15);
  const eyeMat = patch(new THREE.MeshBasicMaterial({ color: 0x14161c }));
  const glint = patch(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  for (const side of [1, -1]) {
    mesh(new THREE.SphereGeometry(0.043, 12, 10), eyeMat, head, 0.115 * side, 0.045, -0.19);
    mesh(new THREE.SphereGeometry(0.014, 8, 6), glint, head, 0.115 * side + 0.012, 0.064, -0.222); // the light in the eye
  }
  // the courier's cap: crown, peak and a brass badge
  const cap = new THREE.Group();
  cap.position.set(0, 0.1, 0);
  cap.rotation.x = -0.12;
  head.add(cap);
  mesh(new THREE.SphereGeometry(0.245, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.46), capMat, cap, 0, 0.0, 0);
  const band = mesh(new THREE.CylinderGeometry(0.246, 0.246, 0.05, 20, 1, true), lambert(0x1f4fb0, { side: THREE.DoubleSide }), cap, 0, 0.035, 0);
  band.renderOrder = 1;
  const peak = mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.025, 16, 1, false, Math.PI * 0.5, Math.PI), lambert(0x1f4fb0), cap, 0, 0.02, -0.2);
  peak.scale.set(1.05, 1, 0.9);
  mesh(new THREE.SphereGeometry(0.034, 10, 8), lambert(0xffcf3f, { emissive: 0x6b4a00 }), cap, 0, 0.1, -0.225);

  // wings, hinged at the shoulder
  const wing = (side: 1 | -1) => {
    const pivot = new THREE.Group();
    pivot.position.set(0.31 * side, 0.52, 0.02);
    torso.add(pivot);
    const w = mesh(new THREE.SphereGeometry(0.2, 14, 10), lambert(SLATE), pivot, 0.03 * side, -0.2, 0.02);
    w.scale.set(0.34, 1.18, 0.82);
    return pivot;
  };
  const wingL = wing(-1);
  const wingR = wing(1);

  // legs, hinged at the hip
  const leg = (side: 1 | -1) => {
    const pivot = new THREE.Group();
    pivot.position.set(0.14 * side, 0.2, 0);
    group.add(pivot);
    mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.17, 8), lambert(FOOT), pivot, 0, -0.09, 0);
    const foot = mesh(new THREE.SphereGeometry(0.1, 12, 8), lambert(FOOT), pivot, 0, -0.18, -0.05);
    foot.scale.set(1, 0.34, 1.5);
    return pivot;
  };
  const legL = leg(-1);
  const legR = leg(1);

  // satchel on the left hip, its strap across the back, a letter peeking out
  const strap = mesh(new THREE.BoxGeometry(0.06, 0.86, 0.03), lambert(0x6b4326), torso, 0, 0.42, 0.335);
  strap.rotation.z = 0.72;
  strap.rotation.x = 0.06;
  const bag = new THREE.Group();
  bag.position.set(-0.33, 0.22, 0.1);
  bag.rotation.y = 0.35;
  torso.add(bag);
  mesh(new THREE.BoxGeometry(0.13, 0.22, 0.3), bagMat, bag);
  mesh(new THREE.BoxGeometry(0.135, 0.08, 0.31), lambert(0x6b4326), bag, 0, 0.08, 0);
  mesh(new THREE.BoxGeometry(0.02, 0.16, 0.22), lambert(0xfdfaf2), bag, 0.02, 0.15, 0);
  mesh(new THREE.SphereGeometry(0.026, 8, 6), scarfMat, bag, 0.035, 0.17, 0);

  // scarf: a ring at the neck and two tails that stream behind
  const neck = mesh(new THREE.TorusGeometry(0.2, 0.058, 10, 22), scarfMat, torso, 0, 0.66, -0.01);
  neck.rotation.x = Math.PI / 2;
  neck.scale.set(1, 1, 0.9);
  const tailOf = (x: number, len: number) => {
    const a = new THREE.Group();
    a.position.set(x, 0.66, 0.2);
    torso.add(a);
    mesh(new THREE.BoxGeometry(0.1, 0.035, len), scarfMat, a, 0, 0, len / 2);
    const b = new THREE.Group();
    b.position.set(0, 0, len);
    a.add(b);
    mesh(new THREE.BoxGeometry(0.095, 0.03, len * 0.9), lambert(0xc92c44), b, 0, 0, (len * 0.9) / 2);
    return { a, b };
  };
  const scarf1 = tailOf(0.07, 0.27);
  const scarf2 = tailOf(-0.05, 0.2);

  // Joint targets are eased, so a change of mode never snaps.
  let phase = 0;
  const cur = { pitch: 0, roll: 0, bob: 0, legL: 0, legR: 0, wingL: 0, wingR: 0, wingBack: 0, head: 0, squash: 1, drop: 0, yaw: 0 };
  const ease = (k: keyof typeof cur, to: number, dt: number, rate = 16) => {
    cur[k] += (to - cur[k]) * Math.min(1, dt * rate);
  };

  const update = (pose: PipPose, t: number, dt: number) => {
    const fast = Math.min(1.4, pose.speed / 14);
    let pitch = 0;
    let roll = pose.lean * 0.28;
    let bob = 0;
    let lL = 0;
    let lR = 0;
    let wL = 0.12;
    let wR = 0.12;
    let wingBack = 0;
    let headTilt = 0;
    let squash = 1;
    let drop = 0;
    let yaw = 0;

    if (pose.mode === "run") {
      phase += dt * (11 + pose.speed * 0.62);
      const s = Math.sin(phase);
      lL = s * 1.05;
      lR = -s * 1.05;
      bob = Math.abs(Math.cos(phase)) * 0.06;
      roll += s * 0.11; // the waddle
      pitch = -0.16 - fast * 0.08; // leaning into the run
      wL = 0.32 + s * 0.22;
      wR = 0.32 - s * 0.22;
      headTilt = -s * 0.06;
    } else if (pose.mode === "air") {
      const rising = pose.vy > 0;
      const flap = Math.sin(t * 34);
      lL = lR = 0.9; // feet tucked back
      pitch = rising ? 0.14 : -0.3;
      wL = wR = rising ? 1.15 + flap * 0.55 : 1.45 + Math.sin(t * 9) * 0.08;
      squash = rising ? 1.07 : 0.97;
      headTilt = rising ? 0.12 : -0.1;
    } else if (pose.mode === "slide") {
      // on the belly, beak first
      pitch = -1.32;
      drop = 0.13;
      lL = lR = 1.25;
      wL = wR = 0.5;
      wingBack = 0.9;
      headTilt = 0.95;
      roll += Math.sin(t * 22) * 0.025;
    } else if (pose.mode === "kite") {
      pitch = -0.5;
      lL = 0.5 + Math.sin(t * 5) * 0.2;
      lR = 0.5 - Math.sin(t * 5) * 0.2;
      wL = wR = 2.5; // holding the line overhead
      roll += Math.sin(t * 2.3) * 0.12;
      headTilt = 0.3;
    } else if (pose.mode === "board") {
      // riding the Skyboard: side on, knees bent, wings out for balance, leaning hard into every lane change
      yaw = -0.95;
      pitch = -0.08;
      drop = 0.05;
      lL = 0.38;
      lR = -0.3;
      roll = pose.lean * 0.5 + Math.sin(t * 3.1) * 0.05;
      wL = 1.05 + pose.lean * 0.5 + Math.sin(t * 2.3) * 0.08;
      wR = 1.05 - pose.lean * 0.5 - Math.sin(t * 2.3) * 0.08;
      headTilt = 0.05;
      bob = Math.sin(t * 4.2) * 0.015;
    } else if (pose.mode === "dead") {
      // knocked over backwards: a tumble, then flat out
      const k = Math.min(1, pose.deadFor / 0.55);
      pitch = k * 1.5 + Math.sin(Math.min(pose.deadFor, 0.55) * 11) * 0.25 * (1 - k);
      lL = -0.9 * k;
      lR = -0.6 * k;
      wL = wR = 1.5 * k;
      drop = k * 0.06;
      yaw = k * 0.5;
    } else {
      // waiting: breathing, a look around, now and then a shuffle of the wings
      bob = Math.sin(t * 2.2) * 0.012;
      yaw = Math.sin(t * 0.7) * 0.35;
      headTilt = Math.sin(t * 1.3) * 0.08;
      const shrug = Math.max(0, Math.sin(t * 0.9 + 1) - 0.92) * 9;
      wL = wR = 0.12 + shrug * 0.5;
      squash = 1 + Math.sin(t * 2.2) * 0.012;
    }

    const quick = pose.mode === "dead" ? 9 : 18;
    ease("pitch", pitch, dt, quick);
    ease("roll", roll, dt, 14);
    ease("bob", bob, dt, 30);
    ease("legL", lL, dt, 30);
    ease("legR", lR, dt, 30);
    ease("wingL", wL, dt, 26);
    ease("wingR", wR, dt, 26);
    ease("wingBack", wingBack, dt, 16);
    ease("head", headTilt, dt, 14);
    ease("squash", squash, dt, 20);
    ease("drop", drop, dt, 18);
    ease("yaw", yaw, dt, 8);

    torso.rotation.set(cur.pitch, cur.yaw, cur.roll);
    torso.position.y = 0.2 + cur.bob - cur.drop;
    torso.scale.set(1 / Math.sqrt(cur.squash), cur.squash, 1 / Math.sqrt(cur.squash));
    legL.rotation.x = cur.legL;
    legR.rotation.x = cur.legR;
    legL.position.y = legR.position.y = 0.2 - cur.drop * 0.5;
    wingL.rotation.set(cur.wingBack, 0, -cur.wingL);
    wingR.rotation.set(cur.wingBack, 0, cur.wingR);
    head.rotation.set(cur.head, -cur.yaw * 0.4, -cur.roll * 0.5);

    // the scarf streams back with speed, lifts on the way down, and never stops fluttering
    const stream = pose.mode === "idle" || pose.mode === "dead" ? 1.15 : Math.max(-0.5, 0.18 - fast * 0.1 + pose.vy * 0.025);
    const flutter = pose.mode === "idle" ? 0.05 : 0.16 + fast * 0.1;
    scarf1.a.rotation.set(stream - cur.pitch + Math.sin(t * 13) * flutter, Math.sin(t * 7.1) * flutter, 0);
    scarf1.b.rotation.set(Math.sin(t * 13 - 1.1) * flutter * 1.6, Math.sin(t * 7.1 - 0.8) * flutter * 1.5, 0);
    scarf2.a.rotation.set(stream - cur.pitch + Math.sin(t * 11.3 + 2) * flutter, Math.sin(t * 6.3 + 1) * flutter, 0);
    scarf2.b.rotation.set(Math.sin(t * 11.3 + 0.9) * flutter * 1.6, Math.sin(t * 6.3 + 0.2) * flutter * 1.5, 0);
  };

  const dress = (colors: { cap: number; scarf: number; bag: number }) => {
    capMat.color.set(colors.cap);
    scarfMat.color.set(colors.scarf);
    bagMat.color.set(colors.bag);
  };

  return { group, update, dress };
}
