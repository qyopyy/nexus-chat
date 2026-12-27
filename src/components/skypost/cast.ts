// Skypost — what each courier looks like. The staff board itself (names,
// kinds, prices) is in lib/skypost.ts; this is only the paint and the
// proportions that pip.ts builds a bird from. Every courier wears the Sky
// Post's kit — scarf, satchel, and a cap or a headband — in the colours of
// the outfit in use.

import type { CourierId } from "@/lib/skypost";
import { PIP_LOOK, type CourierLook } from "./pip";

const INK = 0x1c1d24;
const BONE = 0xf6f3ea;
const WHITE = 0xffffff;

export const LOOKS: Record<CourierId, CourierLook> = {
  pip: PIP_LOOK,
  tuppence: { back: 0x8f5d36, belly: 0xecd7b4, saddle: 0x6c4424, face: 0xe4c79c, beak: 0x4a3a2c, feet: 0xc98a5a, wing: 0x7a4e2c, size: 0.76, plump: 1.1, tall: 0.9, headSize: 1.1, beakKind: "needle", beakLen: 0.5, tailKind: "up", tail: 0x6c4424 },
  bramble: { back: 0x7c5c3f, belly: BONE, bib: 0xea5a2c, face: 0xea5a2c, beak: 0x3d3229, feet: 0x9a6a48, size: 0.86, plump: 1.12, beakLen: 0.6 },
  pidge: { back: 0x8e98a8, belly: 0xc9cfd9, head: 0x6c7789, face: 0x7d8899, bib: 0x5fae95, saddle: 0xaab3c0, beak: 0x44474f, beakBase: BONE, feet: 0xd8575b, wingTip: 0x3c4250, plump: 1.08, tail: 0x3c4250, beakLen: 0.7 },
  saffron: { back: 0xf4c81e, belly: 0xffe98a, beak: 0xf08a3c, feet: 0xe8a070, wingTip: 0xdca20a, size: 0.82, beakLen: 0.6, tailKind: "long", tailLen: 0.45, tail: 0xdca20a },
  marlow: { back: 0x8d7b68, belly: 0xdcd7cb, bib: 0x7a4a34, head: 0x1d6d4b, face: 0x1d6d4b, beak: 0xf2c230, feet: 0xf08a2c, wingTip: 0x3a62c4, beakKind: "flat", plump: 1.14, tailKind: "up", tail: 0x2c2f36, tailLen: 0.6 },
  tock: { back: 0x1e2026, belly: BONE, face: BONE, saddle: 0xe9e6de, beak: 0x5a5f6a, feet: 0x6c6f78, wingTip: BONE, beakKind: "needle", beakLen: 0.72, crest: "spike", crestColor: 0xd8322f, crown: 0xd8322f, tail: 0x1e2026, tailLen: 1.3 },
  flint: { back: 0x1b1c26, belly: 0x2a2b3a, face: 0x26273a, saddle: 0x32296a, beak: 0x15151b, feet: 0x2b2b33, wingTip: 0x2c3277, tall: 1.05, beakLen: 1.25, tailKind: "long", tailLen: 0.55, tail: 0x15151b },
  swoop: { back: 0x23408f, belly: 0xf6efe2, face: 0xc9482e, beak: INK, feet: 0x3a3a44, size: 0.88, wings: 1.2, beakLen: 0.5, tailKind: "fork", tail: 0x1b2f6e },
  pistachio: { back: 0x6fc24a, belly: 0x9be05c, head: 0xf6e04a, face: 0xf6e04a, wing: 0x44523a, wingTip: 0xf6e04a, beak: 0xe0a23c, beakBase: 0x6f8fe0, feet: 0x9aa0b4, size: 0.84, beakKind: "hook", beakLen: 0.8, tailKind: "long", tail: 0x2f6fb8, tailLen: 0.6 },
  indigo: { back: 0x3f74d6, belly: 0xeef0f4, face: 0xf4f6fa, mask: 0x1c2233, wing: 0x2f5fc0, wingTip: 0xf4f6fa, beak: 0x23262e, feet: 0x3a3d46, crest: "spike", tailKind: "long", tail: 0x2f5fc0, tailTip: 0xf4f6fa, tailLen: 0.6, beakLen: 0.8 },
  ember: { back: 0xd8262c, belly: 0xe5433a, face: 0xd8262c, mask: 0x1a1a1f, wing: 0xb81f28, beak: 0xf2783a, feet: 0x9a5a48, beakLen: 0.8, crest: "spike", crestColor: 0xe5433a, tailKind: "long", tail: 0xb81f28, tailLen: 0.55 },
  pocket: { back: 0x15161c, belly: BONE, bib: 0x15161c, face: 0x15161c, wing: 0x1d4a8a, wingTip: BONE, beak: 0x15161c, feet: 0x25262c, tall: 1.02, tailKind: "long", tail: 0x175a5a, tailTip: 0x15161c, tailLen: 0.95 },
  nib: { back: 0x8a6a4a, belly: 0xa98a66, face: 0x9a7a58, beak: 0xe8d8c0, feet: 0xb89a7a, size: 0.95, plump: 1.24, tall: 0.92, headSize: 0.82, wings: 0.3, legs: 1.1, beakKind: "needle", beakLen: 1.15, tailKind: "none" },
  dart: { back: 0x1c8fa8, belly: 0xf08a35, bib: BONE, head: 0x1672a0, face: 0xf08a35, saddle: 0x3ad4ec, beak: 0x22252d, feet: 0xe8553a, size: 0.86, headSize: 1.12, beakKind: "needle", beakLen: 1.0, tail: 0x1672a0 },
  barnaby: { back: 0x7a5a3c, belly: 0xd9c09a, bib: 0xf2ead8, face: 0xcfae84, saddle: 0x5a4028, beak: 0x3a3229, feet: 0xc9a36a, size: 1.02, plump: 1.14, headSize: 1.16, eyes: 1.22, eyeRing: 0xf4b81e, beakKind: "stub", crest: "tufts", crestColor: 0x5a4028 },
  odette: { back: 0xeef1f6, belly: WHITE, saddle: 0xc3c9d4, head: 0xf8fafc, face: WHITE, wingTip: 0xb4bcc9, beak: 0x2a2c33, feet: 0xe9e4d8, size: 1.04, plump: 1.16, headSize: 1.14, eyes: 1.18, eyeRing: 0xf6c21e, beakKind: "stub" },
  thimble: { back: 0x1fa86a, belly: 0xeef4ea, bib: 0xd83a7a, head: 0x1a8f5a, face: 0x1a8f5a, wing: 0x2c3a44, beak: 0x22252d, feet: 0x3a3d46, size: 0.68, wings: 0.9, buzz: true, beakKind: "needle", beakLen: 1.25, tailKind: "fork", tail: 0x157a4c, tailLen: 0.5 },
  reveille: { back: 0xb5552a, belly: 0xe8c078, bib: 0xd98a3a, head: 0xe8a03a, face: 0xd8322f, wing: 0x8a3a22, beak: 0xf2c230, feet: 0xf2c230, size: 1.02, legs: 1.25, beakLen: 0.7, crest: "comb", crestColor: 0xd8322f, tailKind: "plumes", tail: 0x1d5a4a, tailTip: 0x14323a },
  meringue: { back: 0xf8f6f0, belly: WHITE, face: 0xfff3c4, wingTip: 0xfff0a8, beak: 0x3a3d46, feet: 0x6c6f78, headSize: 1.05, beakKind: "hook", crest: "fan", crestColor: 0xf6d21e, tail: 0xfff0a8 },
  mango: { back: 0x16171d, belly: 0x1d1e26, bib: 0xf8e04a, face: 0xf8f4e8, saddle: 0xd8322f, beak: 0xf59a1e, beakBase: 0x1a1a20, feet: 0x5a8fd8, eyeRing: 0x3aa0e8, beakKind: "huge" },
  gulliver: { back: 0xf2f0ea, belly: WHITE, head: 0xf6f2e4, face: 0xfff6dc, wingTip: 0x2a2c33, beak: 0xf2a03a, beakBase: 0xf7c64a, feet: 0xf08a2c, size: 1.1, plump: 1.18, neck: 0.1, beakKind: "pouch" },
  bundle: { back: 0xf6f4ee, belly: WHITE, wingTip: 0x16171d, beak: 0xe0412f, feet: 0xe0412f, size: 0.92, tall: 0.92, headSize: 0.86, legs: 2.0, neck: 0.26, beakKind: "needle", beakLen: 1.2, tail: 0x16171d },
  coralie: { back: 0xff8fa8, belly: 0xffb3c4, head: 0xff9db3, face: 0xffc2cf, wingTip: 0xe8527a, beak: 0x2a2c33, beakBase: 0xffd9c2, feet: 0xf2708f, size: 0.9, plump: 0.94, tall: 0.86, headSize: 0.8, legs: 2.1, neck: 0.36, beakKind: "hook", tailKind: "puff", tail: 0xff7a98 },
  calypso: { back: 0xd8262c, belly: 0xe5433a, face: 0xf6f2ea, wing: 0xf2c21e, wingTip: 0x1f5fd0, beak: 0x2a2c33, beakBase: 0xf2ead8, feet: 0x4a4d57, size: 1.02, beakKind: "hook", tailKind: "long", tail: 0x1f5fd0, tailTip: 0xd8262c, tailLen: 1.1 },
  summit: { back: 0x4a3526, belly: 0x5c4330, head: 0xf6f4ee, face: 0xf6f4ee, beak: 0xf2c21e, feet: 0xf2c21e, size: 1.1, plump: 1.08, wings: 1.18, eyes: 0.9, beakKind: "hook", beakLen: 1.15, tail: 0xf6f4ee, tailLen: 1.4 },
  biscuit: { back: 0x8a8f9a, belly: 0xb9bdc6, head: 0x9a9faa, face: 0xd9d4c4, beak: 0xc9b46a, beakBase: 0xe8dcc0, feet: 0xe0b040, size: 1.08, plump: 1.28, tall: 0.98, headSize: 1.08, wings: 0.55, legs: 0.9, beakKind: "hook", beakLen: 1.5, tailKind: "puff", tail: 0xf2f0ea },
  lazuli: { back: 0x1848c8, belly: 0x1f58e0, face: 0xf2f6ff, wing: 0x8a6a3a, beak: 0xd9d4c8, feet: 0x8a8478, headSize: 0.9, legs: 1.3, neck: 0.14, beakLen: 0.7, crest: "crown", crestColor: 0x24c8b0, tailKind: "fan", tail: 0x1fa86a, tailTip: 0x1848c8 },
  cinder: { back: 0xf2581e, belly: 0xffc83a, head: 0xf2701e, face: 0xffe27a, wing: 0xd8361e, wingTip: 0xffc83a, beak: 0x3a1a14, feet: 0x5a2a1a, size: 1.04, wings: 1.12, glow: 0xb03a0a, beakKind: "hook", crest: "flame", crestColor: 0xffd23a, tailKind: "flame", tail: 0xff8a1e, tailTip: 0xffe27a },
  fold: { back: 0xf6f1e4, belly: WHITE, beak: 0xe8e0cc, feet: 0xcfc6b0, seal: 0xd8322f, paper: true, headSize: 0.7, wings: 1.25, neck: 0.2, hat: "none", beakKind: "needle", beakLen: 0.9, tailKind: "up", tailLen: 1.3 },
};
