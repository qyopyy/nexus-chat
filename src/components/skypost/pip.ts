// Skypost — the couriers: birds built from simple shapes and moved by a
// handful of joints. A courier faces away from the camera (down the course,
// -Z), so the back is what a player looks at: the coat, the cap or crest,
// the tail, the satchel strap and the scarf that streams behind. Pip the
// puffin is the first of them; every other courier is the same rig with its
// own proportions, colours, beak, crest and tail (see cast.ts).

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
  /** Change the colours of the cap, the scarf and the satchel: the outfit. */
  dress(colors: { cap: number; scarf: number; bag: number }): void;
  /** Free what the courier was built from, when another takes over the round. */
  dispose(): void;
}

export type BeakKind = "cone" | "needle" | "flat" | "hook" | "huge" | "pouch" | "stub";
export type CrestKind = "none" | "spike" | "tufts" | "fan" | "comb" | "crown" | "flame";
export type TailKind = "wedge" | "up" | "long" | "fork" | "fan" | "plumes" | "flame" | "puff" | "none";

/** How one courier differs from the plain rig. Sizes are multiples of Pip's; a neck is in metres before scaling. */
export interface CourierLook {
  back: number;
  belly: number;
  /** the head where it is not in the body's colours: its back, its face, the top of it, a band across the eyes */
  head?: number;
  face?: number;
  crown?: number;
  mask?: number;
  /** a patch on the breast, and one high on the back */
  bib?: number;
  saddle?: number;
  beak: number;
  beakBase?: number;
  feet: number;
  wing?: number;
  wingTip?: number;
  tail?: number;
  tailTip?: number;
  crestColor?: number;
  /** a coloured disc round each eye */
  eyeRing?: number;
  /** a wax seal on the back */
  seal?: number;
  size?: number;
  plump?: number;
  tall?: number;
  headSize?: number;
  neck?: number;
  legs?: number;
  wings?: number;
  eyes?: number;
  beakKind?: BeakKind;
  beakLen?: number;
  crest?: CrestKind;
  /** what is worn on the head, in the outfit's colour: a courier's cap where there is no crest, a headband where there is */
  hat?: "cap" | "band" | "none";
  tailKind?: TailKind;
  tailLen?: number;
  /** wings that never stop beating */
  buzz?: boolean;
  /** lit from within, in this colour */
  glow?: number;
  /** folded from paper: flat faces, sharp edges */
  paper?: boolean;
}

export const PIP_LOOK: CourierLook = { back: 0x2a2f3d, belly: 0xf6f3ea, beak: 0xff6b2c, beakBase: 0xffd34a, feet: 0xff8a1e };

const CAP = 0x2f6fe0;
const SCARF = 0xe63950;
const SATCHEL = 0x8a5a33;
const step = THREE.MathUtils.smoothstep;

/** Colour a shape point by point from the way its surface faces: `at` is given the normal and fills in the colour. */
function paint(geo: THREE.BufferGeometry, at: (ny: number, nz: number, out: THREE.Color) => void): void {
  const n = geo.getAttribute("normal");
  const colors = new Float32Array(n.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < n.count; i++) {
    at(n.getY(i), n.getZ(i), c);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
}

export function makePip(patch: (m: THREE.Material) => THREE.Material): PipRig {
  return makeCourier(patch, PIP_LOOK);
}

export function makeCourier(patch: (m: THREE.Material) => THREE.Material, look: CourierLook): PipRig {
  const paper = look.paper === true;
  const lit: THREE.MeshLambertMaterialParameters = look.glow === undefined ? {} : { emissive: look.glow, emissiveIntensity: 0.55 };
  const made: THREE.Material[] = [];
  const keepMat = <T extends THREE.Material>(m: T): T => {
    made.push(m);
    return m;
  };
  /** a coat of paint; a courier that glows glows in its `own` parts (the bird, not the kit) */
  const lambert = (color: number, extra: THREE.MeshLambertMaterialParameters = {}, own = false) =>
    keepMat(patch(new THREE.MeshLambertMaterial({ color, flatShading: paper, ...(own ? lit : {}), ...extra })) as THREE.MeshLambertMaterial);
  const coat = (color: number) => lambert(color, {}, true);
  const tone = keepMat(patch(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: paper, ...lit })));
  // what an outfit colours: one material each, so that dress() can repaint them
  const capMat = lambert(CAP);
  const capDark = lambert(0x1f4fb0);
  const capDarkOpen = lambert(0x1f4fb0, { side: THREE.DoubleSide });
  const scarfMat = lambert(SCARF);
  const scarfDark = lambert(0xc92c44);
  const bagMat = lambert(SATCHEL);
  const brass = () => lambert(0xffcf3f, { emissive: 0x6b4a00 });
  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  const pivotAt = (parent: THREE.Object3D, x: number, y: number, z: number) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };
  // paper is folded, not rounded: the same shapes with a handful of faces
  const sphere = (r: number, w: number, h: number) => new THREE.SphereGeometry(r, paper ? Math.max(5, Math.round(w / 4)) : w, paper ? Math.max(3, Math.round(h / 4)) : h);
  const cone = (r: number, h: number, seg: number) => new THREE.ConeGeometry(r, h, paper ? Math.min(seg, 4) : seg);

  const plump = look.plump ?? 1;
  const tall = look.tall ?? 1;
  const neckLen = look.neck ?? 0;
  const legLen = look.legs ?? 1;
  const wingSize = look.wings ?? 1;
  const hip = 0.2 * legLen;
  const backC = new THREE.Color(look.back);
  const bellyC = new THREE.Color(look.belly);
  const headBack = look.head ?? look.back;
  const headC = new THREE.Color(headBack);
  const faceC = new THREE.Color(look.face ?? look.belly);
  const tmpA = new THREE.Color();
  const tmpB = new THREE.Color();

  const group = new THREE.Group();
  /** everything above the feet: tilts, rolls and bobs as one */
  const torso = new THREE.Group();
  torso.position.y = hip;
  group.add(torso);

  // body: a plump egg, pale underneath
  const bodyGeo = sphere(0.36, 24, 18);
  const bibC = look.bib === undefined ? null : new THREE.Color(look.bib);
  const saddleC = look.saddle === undefined ? null : new THREE.Color(look.saddle);
  paint(bodyGeo, (ny, nz, c) => {
    tmpA.copy(bellyC);
    if (bibC) tmpA.lerp(bibC, step(ny, -0.05, 0.3));
    tmpB.copy(backC);
    if (saddleC) tmpB.lerp(saddleC, step(ny, 0.05, 0.45) * step(nz, 0.15, 0.6));
    c.copy(tmpA).lerp(tmpB, step(nz, -0.55, 0.15));
  });
  const body = mesh(bodyGeo, tone, torso, 0, 0.36 * tall, 0);
  body.scale.set(plump, 1.16 * tall, 0.96 * plump);
  if (look.seal !== undefined) {
    const seal = mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 12), lambert(look.seal), torso, 0.1, 0.5 * tall, 0.325 * plump);
    seal.rotation.x = Math.PI / 2 - 0.2;
  }

  // what moves a little on its own: the tail sways, flames flicker
  const flick: THREE.Object3D[] = [];
  const tailPivot = pivotAt(torso, 0, 0.2 * tall, 0.28 * plump);
  const tailKind = look.tailKind ?? "wedge";
  const tailLen = look.tailLen ?? 1;
  const tailColor = look.tail ?? look.back;
  const tailTip = look.tailTip ?? tailColor;
  if (tailKind === "wedge") {
    // a small wedge behind
    const t = mesh(cone(0.13, 0.26 * tailLen, 10), coat(tailColor), tailPivot, 0, -0.06 * tall, 0.02 * plump + 0.05 * (tailLen - 1));
    t.rotation.x = Math.PI * 0.62;
  } else if (tailKind === "up") {
    const t = mesh(cone(0.08, 0.34 * tailLen, 8), coat(tailColor), tailPivot, 0, 0.14 * tall + 0.1 * tailLen, 0.07 * plump + 0.05 * tailLen);
    t.rotation.x = 0.5;
  } else if (tailKind === "long") {
    // two long feathers, one over the other, each tapering to a point
    tailPivot.rotation.x = 0.16;
    const feather = (color: number, wide: number, len: number, y: number) => {
      const f = mesh(cone(wide, len, 8), coat(color), tailPivot, 0, y, len / 2 - 0.04);
      f.rotation.x = Math.PI / 2;
      f.scale.set(1, 1, 0.28);
    };
    feather(tailColor, 0.11, 0.66 * tailLen, 0);
    feather(tailTip, 0.07, 0.9 * tailLen, -0.025);
  } else if (tailKind === "fork") {
    for (const side of [1, -1]) {
      const prong = pivotAt(tailPivot, 0.03 * side, 0, 0);
      prong.rotation.y = 0.26 * side;
      const t = mesh(cone(0.034, 0.6 * tailLen, 6), coat(tailColor), prong, 0, 0, 0.3 * tailLen);
      t.rotation.x = Math.PI / 2;
    }
  } else if (tailKind === "fan") {
    // a train of long feathers, each with an eye at its tip, carried low enough to see the road over
    tailPivot.position.y = 0.3 * tall;
    tailPivot.rotation.x = 0.5;
    const feather = coat(tailColor);
    const eye = coat(tailTip);
    const pupil = coat(0xf2c21e);
    for (let i = -4; i <= 4; i++) {
      const f = pivotAt(tailPivot, 0, 0, 0);
      f.rotation.z = i * 0.2;
      const len = (0.74 - Math.abs(i) * 0.03) * tailLen;
      mesh(new THREE.BoxGeometry(0.05, len, 0.016), feather, f, 0, len / 2, 0);
      mesh(sphere(0.07, 10, 8), eye, f, 0, len, 0).scale.set(1, 1.25, 0.3);
      mesh(sphere(0.034, 8, 6), pupil, f, 0, len - 0.005, 0).scale.set(1, 1.2, 0.5);
    }
  } else if (tailKind === "plumes" || tailKind === "flame") {
    const fire = tailKind === "flame";
    const a = fire ? lambert(tailColor, { emissive: tailColor, emissiveIntensity: 0.7 }) : coat(tailColor);
    const b = fire ? lambert(tailTip, { emissive: tailTip, emissiveIntensity: 0.8 }) : coat(tailTip);
    tailPivot.position.y = 0.28 * tall;
    for (let k = 0; k < 4; k++) {
      const f = pivotAt(tailPivot, 0, 0, 0);
      f.rotation.set(0.7 + k * 0.36, 0, (k % 2 ? 1 : -1) * 0.13);
      const len = (0.5 - k * 0.04) * tailLen;
      mesh(cone(0.05 - k * 0.004, len, 6), k % 2 ? b : a, f, 0, len / 2, 0);
      if (fire) flick.push(f);
    }
  } else if (tailKind === "puff") {
    mesh(sphere(0.11, 12, 10), coat(tailColor), tailPivot, 0, 0.08 * tall, 0.08 * plump);
    mesh(sphere(0.075, 10, 8), coat(tailTip), tailPivot, 0.05, 0.14 * tall, 0.12 * plump);
  }
  const tailRest = tailPivot.rotation.x;

  // a long neck, where there is one
  if (neckLen > 0.05) mesh(new THREE.CylinderGeometry(0.07, 0.1, neckLen + 0.2, paper ? 4 : 10), coat(headBack), torso, 0, 0.7 * tall + neckLen / 2, -0.03);

  // head, with the face in front
  const head = new THREE.Group();
  head.position.set(0, 0.82 * tall + neckLen, -0.04);
  head.scale.setScalar(look.headSize ?? 1);
  torso.add(head);
  const headGeo = sphere(0.235, 22, 16);
  const crownC = look.crown === undefined ? null : new THREE.Color(look.crown);
  const maskC = look.mask === undefined ? null : new THREE.Color(look.mask);
  paint(headGeo, (ny, nz, c) => {
    c.copy(faceC).lerp(headC, step(nz, -0.27, 0.17));
    if (maskC) c.lerp(maskC, step(-nz, 0.25, 0.5) * (1 - step(Math.abs(ny - 0.1), 0.2, 0.36)));
    if (crownC) c.lerp(crownC, step(ny, 0.35, 0.62));
  });
  mesh(headGeo, tone, head);

  const beakKind = look.beakKind ?? "cone";
  const beakLen = look.beakLen ?? 1;
  const beakMat = lambert(look.beak);
  const beakBaseMat = lambert(look.beakBase ?? look.beak);
  if (beakKind === "cone") {
    const base = mesh(new THREE.CylinderGeometry(0.105, 0.115, 0.07, paper ? 5 : 14), beakBaseMat, head, 0, -0.03, -0.21);
    base.rotation.x = Math.PI / 2;
    const b = mesh(cone(0.1, 0.24 * beakLen, 14), beakMat, head, 0, -0.035, -0.23 - 0.12 * beakLen);
    b.rotation.x = -Math.PI / 2;
    b.scale.set(0.8, 1, 1.15);
  } else if (beakKind === "needle") {
    const b = mesh(cone(0.036, 0.5 * beakLen, 8), beakMat, head, 0, -0.03, -0.2 - 0.25 * beakLen);
    b.rotation.x = -Math.PI / 2;
  } else if (beakKind === "flat") {
    mesh(sphere(0.1, 14, 10), beakMat, head, 0, -0.05, -0.27).scale.set(1.2, 0.36, 1.7 * beakLen);
  } else if (beakKind === "hook") {
    mesh(sphere(0.05, 10, 8), beakBaseMat, head, 0, 0.0, -0.215).scale.set(1.5, 0.7, 0.9);
    mesh(sphere(0.085, 14, 10), beakMat, head, 0, -0.04, -0.25).scale.set(0.82, 0.95, 1.45 * beakLen);
    const tip = mesh(cone(0.045, 0.14 * beakLen, 8), beakMat, head, 0, -0.12, -0.3 - 0.045 * beakLen);
    tip.rotation.x = Math.PI - 0.25;
  } else if (beakKind === "huge") {
    mesh(sphere(0.115, 16, 12), beakMat, head, 0, -0.05, -0.46).scale.set(0.7, 0.92, 2.9 * beakLen);
    mesh(sphere(0.075, 12, 10), beakBaseMat, head, 0, -0.07, -0.46 - 0.27 * beakLen).scale.set(0.66, 0.9, 1.25);
  } else if (beakKind === "pouch") {
    mesh(sphere(0.07, 12, 10), beakMat, head, 0, -0.01, -0.44).scale.set(1, 0.42, 4.5 * beakLen);
    mesh(sphere(0.1, 14, 10), beakBaseMat, head, 0, -0.1, -0.4).scale.set(0.82, 1, 2.5 * beakLen);
  } else {
    const b = mesh(cone(0.05, 0.12, 10), beakMat, head, 0, -0.045, -0.225);
    b.rotation.x = -2.5;
  }

  const eyeSize = look.eyes ?? 1;
  const eyeMat = keepMat(patch(new THREE.MeshBasicMaterial({ color: 0x14161c })));
  const glint = keepMat(patch(new THREE.MeshBasicMaterial({ color: 0xffffff })));
  const ringMat = look.eyeRing === undefined ? null : lambert(look.eyeRing);
  for (const side of [1, -1]) {
    const out = ringMat ? 0.018 : 0;
    if (ringMat) mesh(sphere(0.088 * eyeSize, 14, 10), ringMat, head, 0.115 * side, 0.045, -0.186).scale.set(1, 1, 0.32);
    mesh(sphere(0.043 * eyeSize, 12, 10), eyeMat, head, 0.115 * side, 0.045, -0.19 - out);
    mesh(sphere(0.014 * eyeSize, 8, 6), glint, head, 0.115 * side + 0.012 * eyeSize, 0.045 + 0.019 * eyeSize, -0.19 - out - 0.032 * eyeSize); // the light in the eye
  }

  const crest = look.crest ?? "none";
  const hat = look.hat ?? (crest === "none" ? "cap" : "band");
  if (hat === "cap") {
    // the courier's cap: crown, peak and a brass badge
    const cap = new THREE.Group();
    cap.position.set(0, 0.1, 0);
    cap.rotation.x = -0.12;
    head.add(cap);
    mesh(new THREE.SphereGeometry(0.245, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.46), capMat, cap, 0, 0.0, 0);
    const band = mesh(new THREE.CylinderGeometry(0.246, 0.246, 0.05, 20, 1, true), capDarkOpen, cap, 0, 0.035, 0);
    band.renderOrder = 1;
    const peak = mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.025, 16, 1, false, Math.PI * 0.5, Math.PI), capDark, cap, 0, 0.02, -0.2);
    peak.scale.set(1.05, 1, 0.9);
    mesh(new THREE.SphereGeometry(0.034, 10, 8), brass(), cap, 0, 0.1, -0.225);
  } else if (hat === "band") {
    // a crest will not go under a cap: the same colour as a headband, with the badge in front
    const band = mesh(new THREE.TorusGeometry(0.218, 0.03, 8, 22), capMat, head, 0, 0.1, 0);
    band.rotation.x = Math.PI / 2 - 0.12;
    mesh(new THREE.SphereGeometry(0.034, 10, 8), brass(), head, 0, 0.125, -0.228);
  }
  const crestColor = look.crestColor ?? headBack;
  if (crest === "spike") {
    const c = mesh(cone(0.085, 0.34, 10), coat(crestColor), head, 0, 0.27, 0.07);
    c.rotation.x = 0.6;
  } else if (crest === "tufts") {
    for (const side of [1, -1]) {
      const c = mesh(cone(0.058, 0.22, 8), coat(crestColor), head, 0.135 * side, 0.25, 0.0);
      c.rotation.z = -0.38 * side;
    }
  } else if (crest === "fan") {
    const m = coat(crestColor);
    for (let i = -2; i <= 2; i++) {
      const f = pivotAt(head, 0, 0.19, 0.03);
      f.rotation.x = 0.2 + i * 0.3;
      const len = 0.34 - Math.abs(i) * 0.03;
      mesh(cone(0.042, len, 6), m, f, 0, len / 2, 0).scale.set(0.6, 1, 1);
    }
  } else if (crest === "comb") {
    const m = coat(crestColor);
    const zs = [-0.13, -0.05, 0.035, 0.11];
    const rs = [0.05, 0.064, 0.06, 0.046];
    zs.forEach((z, i) => mesh(sphere(rs[i], 10, 8), m, head, 0, Math.sqrt(0.235 * 0.235 - z * z) + 0.025, z).scale.set(0.42, 1.1, 1));
    mesh(sphere(0.04, 10, 8), m, head, 0, -0.15, -0.19).scale.set(0.6, 1.35, 0.6); // the wattle
  } else if (crest === "crown") {
    const m = coat(crestColor);
    for (let i = -1; i <= 1; i++) {
      const f = pivotAt(head, 0, 0.21, 0.03);
      f.rotation.set(0.15, 0, i * 0.34);
      mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.17, 5), m, f, 0, 0.085, 0);
      mesh(sphere(0.03, 8, 6), m, f, 0, 0.18, 0);
    }
  } else if (crest === "flame") {
    const sizes: [number, number, number][] = [
      [0.07, 0.32, 0.01],
      [0.056, 0.24, 0.09],
      [0.046, 0.18, -0.07],
    ];
    sizes.forEach(([r, h, z], i) => {
      const f = pivotAt(head, 0, 0.2, z);
      f.rotation.x = 0.4 + i * 0.12;
      const col = i === 0 ? crestColor : (look.tail ?? crestColor);
      mesh(cone(r, h, 7), lambert(col, { emissive: col, emissiveIntensity: 0.75 }), f, 0, h / 2, 0);
      flick.push(f);
    });
  }

  // wings, hinged at the shoulder
  const wingMat = coat(look.wing ?? look.back);
  const wingTipMat = look.wingTip === undefined ? null : coat(look.wingTip);
  const wing = (side: 1 | -1) => {
    const pivot = pivotAt(torso, 0.31 * plump * side, 0.52 * tall, 0.02);
    if (paper) {
      // a folded triangle
      const w = mesh(new THREE.ConeGeometry(0.27 * wingSize, 0.66 * wingSize, 3), wingMat, pivot, 0.03 * side, -0.26 * wingSize, 0.05);
      w.rotation.z = Math.PI;
      w.scale.set(0.14, 1, 1);
      return pivot;
    }
    const w = mesh(sphere(0.2, 14, 10), wingMat, pivot, 0.03 * side, -0.2 * wingSize, 0.02);
    w.scale.set(0.34, 1.18 * wingSize, 0.82 * wingSize);
    if (wingTipMat) mesh(sphere(0.135, 12, 8), wingTipMat, pivot, 0.04 * side, -0.33 * wingSize, 0.035).scale.set(0.36, 0.8 * wingSize, 0.86 * wingSize);
    return pivot;
  };
  const wingL = wing(-1);
  const wingR = wing(1);

  // legs, hinged at the hip
  const footMat = lambert(look.feet);
  const leg = (side: 1 | -1) => {
    const pivot = pivotAt(group, 0.14 * plump * side, hip, 0);
    const len = 0.17 + (legLen - 1) * 0.2;
    mesh(new THREE.CylinderGeometry(0.034, 0.034, len, 8), footMat, pivot, 0, -0.005 - len / 2, 0);
    const foot = mesh(sphere(0.1, 12, 8), footMat, pivot, 0, 0.02 - hip, -0.05);
    foot.scale.set(1, 0.34, 1.5);
    return pivot;
  };
  const legL = leg(-1);
  const legR = leg(1);

  // satchel on the left hip, its strap across the back, a letter peeking out
  const strap = mesh(new THREE.BoxGeometry(0.06, 0.86 * tall, 0.03), lambert(0x6b4326), torso, 0, 0.42 * tall, 0.335 * plump);
  strap.rotation.z = 0.72;
  strap.rotation.x = 0.06;
  const bag = new THREE.Group();
  bag.position.set(-0.33 * plump, 0.22 * tall, 0.1);
  bag.rotation.y = 0.35;
  torso.add(bag);
  mesh(new THREE.BoxGeometry(0.13, 0.22, 0.3), bagMat, bag);
  mesh(new THREE.BoxGeometry(0.135, 0.08, 0.31), lambert(0x6b4326), bag, 0, 0.08, 0);
  mesh(new THREE.BoxGeometry(0.02, 0.16, 0.22), lambert(0xfdfaf2), bag, 0.02, 0.15, 0);
  mesh(new THREE.SphereGeometry(0.026, 8, 6), scarfMat, bag, 0.035, 0.17, 0);

  // scarf: a ring at the neck and two tails that stream behind
  const slim = neckLen > 0.05 ? 0.6 : 0.5 + 0.5 * plump;
  const scarfY = neckLen > 0.05 ? 0.74 * tall : 0.66 * tall;
  const neck = mesh(new THREE.TorusGeometry(0.2 * slim, 0.058, 10, 22), scarfMat, torso, 0, scarfY, -0.01);
  neck.rotation.x = Math.PI / 2;
  neck.scale.set(1, 1, 0.9);
  const tailOf = (x: number, len: number) => {
    const a = new THREE.Group();
    a.position.set(x, scarfY, 0.2 * slim);
    torso.add(a);
    mesh(new THREE.BoxGeometry(0.1, 0.035, len), scarfMat, a, 0, 0, len / 2);
    const b = new THREE.Group();
    b.position.set(0, 0, len);
    a.add(b);
    mesh(new THREE.BoxGeometry(0.095, 0.03, len * 0.9), scarfDark, b, 0, 0, (len * 0.9) / 2);
    return { a, b };
  };
  const scarf1 = tailOf(0.07, 0.27);
  const scarf2 = tailOf(-0.05, 0.2);

  // Joint targets are eased, so a change of mode never snaps.
  let phase = 0;
  let was: PipMode = "idle";
  /** a landing flattens the courier for a moment, a take-off stretches it: each is set to 1 and dies away */
  let landed = 0;
  let sprung = 0;
  const cur = { pitch: 0, roll: 0, bob: 0, legL: 0, legR: 0, wingL: 0, wingR: 0, wingBack: 0, head: 0, squash: 1, drop: 0, yaw: 0, tail: 0 };
  const ease = (k: keyof typeof cur, to: number, dt: number, rate = 16) => {
    cur[k] += (to - cur[k]) * Math.min(1, dt * rate);
  };
  /** how far the body must come down for the belly to reach the deck, on legs longer than Pip's */
  const reach = hip - 0.2;

  const update = (pose: PipPose, t: number, dt: number) => {
    const fast = Math.min(1.4, pose.speed / 14);
    const grounded = pose.mode === "run" || pose.mode === "slide" || pose.mode === "board";
    if (dt > 0) {
      if (was === "air" && grounded) landed = 1;
      if (pose.mode === "air" && was !== "air" && pose.vy > 0) sprung = 1;
      landed = Math.max(0, landed - dt * 5.5);
      sprung = Math.max(0, sprung - dt * 4.5);
      was = pose.mode;
    }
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
      // the whole bird turns into a lane change, then straightens
      yaw = -pose.lean * 0.42;
      // down onto the deck: flat for a moment, knees taking it
      squash = 1 - landed * landed * 0.24;
      drop = landed * landed * 0.05;
    } else if (pose.mode === "air") {
      const rising = pose.vy > 0;
      const flap = Math.sin(t * 34);
      lL = lR = 0.9; // feet tucked back
      pitch = rising ? 0.14 : -0.3;
      wL = wR = rising ? 1.15 + flap * 0.55 : 1.45 + Math.sin(t * 9) * 0.08;
      squash = (rising ? 1.07 : 0.97) + sprung * sprung * 0.14;
      headTilt = rising ? 0.12 : -0.1;
      yaw = -pose.lean * 0.3;
    } else if (pose.mode === "slide") {
      // on the belly, beak first
      pitch = -1.32;
      drop = 0.13 + reach;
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
      drop = 0.05 + landed * landed * 0.05;
      lL = 0.38;
      lR = -0.3;
      roll = pose.lean * 0.5 + Math.sin(t * 3.1) * 0.05;
      wL = 1.05 + pose.lean * 0.5 + Math.sin(t * 2.3) * 0.08;
      wR = 1.05 - pose.lean * 0.5 - Math.sin(t * 2.3) * 0.08;
      headTilt = 0.05;
      bob = Math.sin(t * 4.2) * 0.015;
      squash = 1 - landed * landed * 0.16;
    } else if (pose.mode === "dead") {
      // knocked over backwards: a tumble, then flat out
      const k = Math.min(1, pose.deadFor / 0.55);
      pitch = k * 1.5 + Math.sin(Math.min(pose.deadFor, 0.55) * 11) * 0.25 * (1 - k);
      lL = -0.9 * k;
      lR = -0.6 * k;
      wL = wR = 1.5 * k;
      drop = k * (0.06 + reach);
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
    if (look.buzz && (pose.mode === "run" || pose.mode === "air" || pose.mode === "idle")) wL = wR = (pose.mode === "idle" ? 0.7 : 1.15) + Math.sin(t * 61) * 0.5;

    const quick = pose.mode === "dead" ? 9 : 18;
    ease("pitch", pitch, dt, quick);
    ease("roll", roll, dt, 14);
    ease("bob", bob, dt, 30);
    ease("legL", lL, dt, 30);
    ease("legR", lR, dt, 30);
    ease("wingL", wL, dt, look.buzz ? 60 : 26);
    ease("wingR", wR, dt, look.buzz ? 60 : 26);
    ease("wingBack", wingBack, dt, 16);
    ease("head", headTilt, dt, 14);
    ease("squash", squash, dt, 26);
    ease("drop", drop, dt, 18);
    ease("yaw", yaw, dt, pose.mode === "run" || pose.mode === "air" ? 16 : 8);
    // the tail lags behind the body: it swings out of a lane change and lifts on the way down
    ease("tail", -pose.lean * 0.7 - THREE.MathUtils.clamp(pose.vy * 0.03, -0.35, 0.35), dt, 9);

    torso.rotation.set(cur.pitch, cur.yaw, cur.roll);
    torso.position.y = hip + cur.bob - cur.drop;
    torso.scale.set(1 / Math.sqrt(cur.squash), cur.squash, 1 / Math.sqrt(cur.squash));
    legL.rotation.x = cur.legL;
    legR.rotation.x = cur.legR;
    legL.position.y = legR.position.y = hip - cur.drop * 0.5;
    wingL.rotation.set(cur.wingBack, 0, -cur.wingL);
    wingR.rotation.set(cur.wingBack, 0, cur.wingR);
    head.rotation.set(cur.head, -cur.yaw * 0.4, -cur.roll * 0.5);
    tailPivot.rotation.set(tailRest + (pose.mode === "run" ? Math.sin(phase * 2) * 0.05 : 0), cur.tail * 0.6, cur.tail * 0.25);
    for (let i = 0; i < flick.length; i++) {
      const f = Math.sin(t * 17 + i * 2.1) * 0.5 + Math.sin(t * 29 + i) * 0.5;
      flick[i].scale.set(1 - f * 0.07, 1 + f * 0.18, 1 - f * 0.07);
    }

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
    // the cap's band and peak, and the far half of each scarf tail, are a darker shade of the same cloth
    capDark.color.set(colors.cap).multiplyScalar(0.6);
    capDarkOpen.color.copy(capDark.color);
    scarfMat.color.set(colors.scarf);
    scarfDark.color.set(colors.scarf).multiplyScalar(0.72);
    bagMat.color.set(colors.bag);
  };

  const dispose = () => {
    group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    for (const m of made) m.dispose();
  };

  return { group, update, dress, dispose };
}
