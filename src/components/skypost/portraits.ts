// Skypost — a small picture of every courier, for the staff board. They are
// drawn once with a renderer of their own, which is let go as soon as the
// last one is done; the game's own picture is not touched.

import * as THREE from "three";
import { COURIERS, type CourierId } from "@/lib/skypost";
import { LOOKS } from "./cast";
import { makeCourier } from "./pip";

/** Every courier as a picture (a data URL), from the front (the face) or from behind (what a run shows). */
export function drawPortraits(size = 200, view: "front" | "back" = "front"): Partial<Record<CourierId, string>> {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = Math.round(size * 1.2);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb9a98c, 1.3));
  const sun = new THREE.DirectionalLight(0xfff3d6, 2.2);
  sun.position.set(-0.6, 1, view === "front" ? -0.9 : 0.9);
  scene.add(sun);
  const aspect = canvas.width / canvas.height;
  const camera = new THREE.PerspectiveCamera(28, aspect, 0.1, 40);
  const half = Math.tan((14 * Math.PI) / 180);
  const from = view === "front" ? new THREE.Vector3(0.62, 0.2, -1).normalize() : new THREE.Vector3(0.4, 0.42, 1).normalize();
  const box = new THREE.Box3();
  const out: Partial<Record<CourierId, string>> = {};
  for (const c of COURIERS) {
    const look = LOOKS[c.id];
    const rig = makeCourier((m) => m, look);
    rig.group.scale.setScalar(look.size ?? 1);
    rig.update({ mode: "idle", speed: 0, vy: 0, lean: 0, deadFor: 0 }, 0, 1);
    scene.add(rig.group);
    rig.group.updateMatrixWorld(true);
    box.setFromObject(rig.group);
    const mid = (box.min.y + box.max.y) / 2;
    const tall = box.max.y - box.min.y;
    // a long tail is allowed to run off the edge of the picture: the bird is what fills it
    const wide = Math.min(Math.max(box.max.x - box.min.x, box.max.z - box.min.z), tall * 0.9);
    const away = Math.max(tall / 2 / half, wide / 2 / half / aspect) * 1.1;
    camera.position.copy(from).multiplyScalar(away);
    camera.position.y += mid;
    camera.lookAt(0, mid, 0);
    renderer.render(scene, camera);
    out[c.id] = canvas.toDataURL("image/png");
    scene.remove(rig.group);
    rig.dispose();
  }
  renderer.dispose();
  renderer.forceContextLoss();
  return out;
}
