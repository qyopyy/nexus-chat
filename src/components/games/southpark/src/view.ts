import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { GAME_DB } from './data/db';
import { paperCanvas } from './paper';
import { townLine } from './chatter';
import type { KidLook } from './look';
import type { Game } from './sim';

export type QualityName = 'low' | 'medium' | 'high' | 'ultra' | 'cinematic';

const S = 0.02;

export function detectQuality(): QualityName {
  const ua = navigator.userAgent || '';
  const iphone = /iPhone|iPad|iPod/i.test(ua);
  const mobile = iphone || /Android|Mobile/i.test(ua);
  const cores = navigator.hardwareConcurrency || 4;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory || 4;
  if (iphone) return 'medium';
  if (mobile) return cores >= 8 ? 'medium' : 'low';
  if (cores >= 8 && mem >= 8) return 'cinematic';
  if (cores >= 4) return 'high';
  return 'medium';
}

const VignetteShader = {
  uniforms: { tDiffuse: { value: null }, strength: { value: 0.42 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float strength; varying vec2 vUv;
    void main(){ vec4 c = texture2D(tDiffuse, vUv); float d = distance(vUv, vec2(0.5)); c.rgb *= smoothstep(0.9, 0.35, d * (0.65 + strength)); gl_FragColor = c; }`
};

const PaperShader = {
  uniforms: { map: { value: null as THREE.Texture | null }, hurt: { value: 0 }, pixel: { value: 0 }, talk: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `uniform sampler2D map; uniform float hurt; uniform float pixel; uniform float talk; varying vec2 vUv;
    void main(){
      vec2 uv = vUv;
      if (pixel > 0.5) uv = floor(uv * 48.0) / 48.0;
      vec4 c = texture2D(map, uv);
      if (c.a < 0.4) discard;
      float grain = fract(sin(dot(uv, vec2(12.9898, 78.233))) * 43758.5453);
      c.rgb *= 0.9 + grain * 0.12;
      float bands = 6.0;
      c.rgb = floor(c.rgb * bands + 0.12) / bands;
      vec2 mouth = uv - vec2(0.5, 0.62);
      float open = smoothstep(0.05, 0.018, length(mouth * vec2(1.7, 2.8)));
      c.rgb = mix(c.rgb, vec3(0.09, 0.05, 0.07), open * talk);
      float edge = smoothstep(0.48, 0.18, abs(uv.x - 0.5));
      c.rgb += vec3(0.07, 0.09, 0.14) * (1.0 - edge) * 0.45;
      c.rgb = mix(c.rgb, vec3(1.0, 0.28, 0.22), hurt);
      gl_FragColor = c;
    }`
};

function zoneOf(id: string): any {
  return (GAME_DB.zones as Record<string, any>)[id];
}

export class View {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(48, 1, 0.1, 180);
  composer: EffectComposer;
  private world = new THREE.Group();
  private actors = new THREE.Group();
  private arena = new THREE.Group();
  private snow: THREE.Points;
  private sun: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private ambient: THREE.AmbientLight;
  private bloom: UnrealBloomPass;
  private ssao: { enabled: boolean; setSize: (w: number, h: number) => void } | null = null;
  private fxaa: ShaderPass;
  private smaa: SMAAPass | null = null;
  private vignette: ShaderPass;
  private bokeh: BokehPass;
  private output: OutputPass;
  quality: QualityName = 'high';
  reduceMotion = false;
  private dyn = 1;
  private slow = 0;
  private fast = 0;
  private builtZone = '';
  private epoch = -1;
  private actorMeshes: { mesh: THREE.Mesh; shadow: THREE.Mesh; key: string }[] = [];
  private clock = 0;
  private tileMeshes: THREE.Mesh[] = [];
  private look = new THREE.Vector3();
  private camPos = new THREE.Vector3(8, 9, 18);
  private menuAngle = 0;
  private fxPoints: THREE.Points;
  private fxGeo: THREE.BufferGeometry;
  overlay: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement, overlay: HTMLCanvasElement) {
    this.overlay = overlay;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene.fog = new THREE.FogExp2('#c5d4e8', 0.028);
    this.hemi = new THREE.HemisphereLight('#dbeafe', '#94a3b8', 0.55);
    this.ambient = new THREE.AmbientLight('#fff7ed', 0.28);
    this.sun = new THREE.DirectionalLight('#fff4d6', 2.4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 80;
    this.sun.shadow.camera.left = -30;
    this.sun.shadow.camera.right = 30;
    this.sun.shadow.camera.top = 30;
    this.sun.shadow.camera.bottom = -30;
    this.sun.shadow.bias = -0.0004;
    this.scene.add(this.hemi, this.ambient, this.sun, this.world, this.actors, this.arena);
    const snowGeo = new THREE.BufferGeometry();
    const count = 900;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = Math.random() * 60;
      pos[i * 3 + 1] = Math.random() * 18;
      pos[i * 3 + 2] = Math.random() * 30;
    }
    snowGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const snowMat = new THREE.PointsMaterial({ color: '#ffffff', size: 0.08, transparent: true, opacity: 0.85, depthWrite: false });
    this.snow = new THREE.Points(snowGeo, snowMat);
    this.scene.add(this.snow);
    this.fxGeo = new THREE.BufferGeometry();
    this.fxGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(180), 3));
    this.fxPoints = new THREE.Points(this.fxGeo, new THREE.PointsMaterial({ color: '#fde047', size: 0.16, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.scene.add(this.fxPoints);
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    // SSAOPass multiplies the frame by its occlusion buffer. On this three build that
    // buffer comes back empty and the multiply turns the picture black, so the pass
    // stays out of the chain. Contact shading comes from the shadow map instead.
    this.ssao = null;
    this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.22, 0.4, 0.85);
    this.composer.addPass(this.bloom);
    this.bokeh = new BokehPass(this.scene, this.camera, { focus: 12, aperture: 0.00018, maxblur: 0.008 });
    this.bokeh.enabled = false;
    this.composer.addPass(this.bokeh);
    this.fxaa = new ShaderPass(FXAAShader);
    this.composer.addPass(this.fxaa);
    try {
      this.smaa = new SMAAPass(512, 512);
      this.composer.addPass(this.smaa);
    } catch {
      this.smaa = null;
    }
    this.vignette = new ShaderPass(VignetteShader);
    this.composer.addPass(this.vignette);
    this.output = new OutputPass();
    this.composer.addPass(this.output);
    this.buildArena();
    this.setQuality(detectQuality());
  }

  setQuality(q: QualityName) {
    this.quality = q;
    const shadows = q !== 'low';
    this.renderer.shadowMap.enabled = shadows;
    this.sun.castShadow = shadows;
    const map = q === 'cinematic' || q === 'ultra' ? 4096 : q === 'high' ? 2048 : 1024;
    if (shadows) this.sun.shadow.mapSize.set(map, map);
    this.bloom.enabled = q !== 'low';
    this.bloom.strength = q === 'cinematic' ? 0.4 : q === 'ultra' ? 0.32 : q === 'high' ? 0.22 : 0.12;
    if (this.ssao) this.ssao.enabled = false;
    this.fxaa.enabled = q === 'low' || q === 'medium';
    if (this.smaa) this.smaa.enabled = q === 'high' || q === 'ultra' || q === 'cinematic';
    const n = q === 'cinematic' || q === 'ultra' ? 900 : q === 'high' ? 520 : q === 'medium' ? 240 : 90;
    const attr = this.snow.geometry.getAttribute('position') as THREE.BufferAttribute;
    this.snow.geometry.setDrawRange(0, n);
    const snowMat = this.snow.material as THREE.PointsMaterial;
    snowMat.size = q === 'cinematic' ? 0.05 : 0.08;
    snowMat.opacity = q === 'cinematic' ? 0.62 : 0.85;
    attr.needsUpdate = true;
    this.resize();
  }

  private baseRatio() {
    const dpr = window.devicePixelRatio || 1;
    const iphone = /iPhone|iPad|iPod/i.test(navigator.userAgent || '');
    if (this.quality === 'low') return Math.min(1, dpr) * 0.7;
    if (this.quality === 'medium') return iphone ? 1 : Math.min(1.25, dpr);
    if (this.quality === 'high') return Math.min(1.5, dpr);
    if (this.quality === 'ultra') return Math.min(1.75, dpr);
    return Math.min(2, dpr);
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const ratio = this.baseRatio() * this.dyn;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(w, h);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.overlay.width = w;
    this.overlay.height = h;
    const pixelRatio = this.renderer.getPixelRatio();
    this.fxaa.uniforms.resolution.value.set(1 / (w * pixelRatio), 1 / (h * pixelRatio));
  }

  private addStreet(z: { width: number; height: number; roadY?: number; is8Bit?: boolean; id?: string }) {
    const roadZ = (z.roadY || 690) * S;
    const walkMat = new THREE.MeshStandardMaterial({ color: z.is8Bit ? '#86efac' : '#e2e8f0', roughness: 0.92 });
    for (const side of [-1, 1]) {
      const walk = new THREE.Mesh(new THREE.PlaneGeometry(z.width * S, 0.85), walkMat);
      walk.rotation.x = -Math.PI / 2;
      walk.position.set((z.width * S) / 2, 0.018, roadZ + side * 1.75);
      walk.receiveShadow = true;
      this.world.add(walk);
      const bank = new THREE.Mesh(
        new THREE.BoxGeometry(z.width * S, 0.16, 0.38),
        new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.95 })
      );
      bank.position.set((z.width * S) / 2, 0.08, roadZ + side * 2.28);
      this.world.add(bank);
    }
    const stripeMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.7 });
    for (let i = -2; i <= 2; i++) {
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 2.1), stripeMat);
      stripe.rotation.x = -Math.PI / 2;
      stripe.position.set((z.width * S) / 2 + i * 0.42, 0.03, roadZ);
      this.world.add(stripe);
    }
    const poleMat = new THREE.MeshStandardMaterial({ color: '#0b1020', roughness: 0.6 });
    const glow = new THREE.MeshStandardMaterial({ color: '#fde68a', emissive: '#f59e0b', emissiveIntensity: 0.8, roughness: 0.35 });
    const lamps = this.quality === 'low' ? 4 : 8;
    for (let i = 0; i < lamps; i++) {
      const x = (180 + i * ((z.width - 360) / Math.max(1, lamps - 1))) * S;
      const lamp = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 1.7, 6), poleMat);
      pole.position.y = 0.85;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), glow);
      head.position.y = 1.72;
      lamp.add(pole, head);
      lamp.position.set(x, 0, roadZ + (i % 2 === 0 ? -2.15 : 2.15));
      this.world.add(lamp);
    }
    if (z.id === 'starks_pond') {
      const pond = new THREE.Mesh(
        new THREE.CircleGeometry(3.4, 24),
        new THREE.MeshStandardMaterial({ color: '#38bdf8', roughness: 0.25, metalness: 0.15, transparent: true, opacity: 0.85 })
      );
      pond.rotation.x = -Math.PI / 2;
      pond.position.set(z.width * S * 0.72, 0.03, z.height * S * 0.78);
      this.world.add(pond);
    }
    if (z.id === 'mephesto_lab') {
      const tower = new THREE.Mesh(
        new THREE.CylinderGeometry(0.7, 0.9, 3.4, 8),
        new THREE.MeshStandardMaterial({ color: '#6d28d9', emissive: '#4c1d95', emissiveIntensity: 0.35, roughness: 0.45 })
      );
      tower.position.set(z.width * S * 0.82, 1.7, z.height * S * 0.22);
      tower.castShadow = true;
      this.world.add(tower);
    }
    if (z.id === 'school_grounds') {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.4, 6), poleMat);
      pole.position.set(z.width * S * 0.5, 1.2, z.height * S * 0.2);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.4), new THREE.MeshStandardMaterial({ color: '#dc2626', side: THREE.DoubleSide }));
      flag.position.set(z.width * S * 0.5 + 0.38, 2.15, z.height * S * 0.2);
      this.world.add(pole, flag);
    }
  }

  private paperTile(color: string) {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const g = canvas.getContext('2d');
    if (!g) return this.tex(canvas);
    g.fillStyle = color;
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = 'rgba(15,23,42,0.16)';
    g.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      g.beginPath();
      g.moveTo(0, i * 16);
      g.lineTo(128, i * 16 + 5);
      g.stroke();
    }
    for (let i = 0; i < 28; i++) {
      g.fillStyle = i % 2 ? 'rgba(255,255,255,0.4)' : 'rgba(100,116,139,0.22)';
      g.fillRect((i * 41) % 120, (i * 17) % 120, 7, 3);
    }
    const t = this.tex(canvas);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(16, 10);
    return t;
  }

  private tex(canvas: HTMLCanvasElement) {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  }

  private paperMaterial(id: string, era: string, color: string, pixel: boolean, look?: KidLook | null) {
    const map = this.tex(paperCanvas(id, era, color, pixel, look));
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        map: { value: map },
        hurt: { value: 0 },
        pixel: { value: pixel ? 1 : 0 },
        talk: { value: 0 }
      },
      vertexShader: PaperShader.vertexShader,
      fragmentShader: PaperShader.fragmentShader,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    return mat;
  }

  private makeActor(id: string, era: string, color: string, pixel: boolean, look?: KidLook | null) {
    const mat = this.paperMaterial(id, era, color, pixel, look);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.55), mat);
    mesh.castShadow = false;
    const ink = new THREE.Mesh(
      mesh.geometry,
      new THREE.MeshBasicMaterial({
        map: mat.uniforms.map.value as THREE.Texture,
        color: '#0b1020',
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide
      })
    );
    ink.scale.set(1.07, 1.07, 1);
    ink.position.z = -0.03;
    ink.renderOrder = -1;
    mesh.add(ink);
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.42, 16),
      new THREE.MeshBasicMaterial({ color: '#0b1020', transparent: true, opacity: 0.28, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.04;
    return { mesh, shadow, key: '' };
  }

  private buildArena() {
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(14, 0.4, 8),
      new THREE.MeshStandardMaterial({ color: '#dbe4ee', roughness: 0.72, metalness: 0.04 })
    );
    floor.position.y = -0.2;
    floor.receiveShadow = true;
    this.arena.add(floor);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 6; c++) {
        const tile = new THREE.Mesh(
          new THREE.BoxGeometry(1.35, 0.08, 1.15),
          new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.6, metalness: 0.08 })
        );
        tile.position.set((c - 2.5) * 1.55, 0.05, (r - 1) * 1.45);
        tile.receiveShadow = true;
        tile.userData = { col: c, row: r };
        this.arena.add(tile);
        this.tileMeshes.push(tile);
      }
    }
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(6.2, 0.08, 8, 40),
      new THREE.MeshStandardMaterial({ color: '#7c3aed', emissive: '#4c1d95', emissiveIntensity: 0.4, roughness: 0.4, metalness: 0.2 })
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.02;
    this.arena.add(rim);
    this.arena.visible = false;
  }

  rebuildZone(game: Game) {
    const z = zoneOf(game.currentZoneId);
    this.builtZone = game.currentZoneId;
    this.epoch = game.zoneEpoch;
    while (this.world.children.length) this.world.remove(this.world.children[0]);
    const snowCol = new THREE.Color(z.bgSnow || '#e8eef5');
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(z.width * S + 8, z.height * S + 8),
      new THREE.MeshStandardMaterial({ color: snowCol, map: this.paperTile(z.bgSnow || '#e8eef5'), roughness: 0.96, metalness: 0 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set((z.width * S) / 2, 0, (z.height * S) / 2);
    ground.receiveShadow = true;
    this.world.add(ground);
    const curb = new THREE.Mesh(
      new THREE.PlaneGeometry(z.width * S, 2.85),
      new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.95, metalness: 0 })
    );
    curb.rotation.x = -Math.PI / 2;
    curb.position.set((z.width * S) / 2, 0.012, (z.roadY || 690) * S);
    this.world.add(curb);
    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(z.width * S, 2.4),
      new THREE.MeshStandardMaterial({ color: z.is8Bit ? '#166534' : '#94a3b8', roughness: 0.8, metalness: 0.05 })
    );
    road.rotation.x = -Math.PI / 2;
    road.position.set((z.width * S) / 2, 0.02, (z.roadY || 690) * S);
    road.receiveShadow = true;
    this.world.add(road);
    const ns = new THREE.Mesh(
      new THREE.PlaneGeometry(2.2, z.height * S),
      new THREE.MeshStandardMaterial({ color: z.is8Bit ? '#15803d' : '#a8b6c8', roughness: 0.82, metalness: 0.04 })
    );
    ns.rotation.x = -Math.PI / 2;
    ns.position.set((z.width * S) / 2, 0.021, (z.height * S) / 2);
    this.world.add(ns);
    this.addStreet(z);
    const wallMat = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0, emissive: color, emissiveIntensity: 0.22 });
    const roofMat = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.08 });
    for (const b of z.buildings) {
      const w = b.w * S;
      const d = b.h * S;
      const h = 2.1 + Math.min(1.6, b.h / 180);
      const group = new THREE.Group();
      const shell = new THREE.Mesh(new THREE.BoxGeometry(w + 0.28, h + 0.16, d + 0.28), new THREE.MeshStandardMaterial({ color: '#0b1020', roughness: 1 }));
      shell.position.y = h / 2;
      group.add(shell);
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat(b.color));
      body.position.y = h / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      group.add(body);
      const glass = new THREE.MeshStandardMaterial({ color: '#38bdf8', roughness: 0.15, emissive: '#0284c7', emissiveIntensity: 0.35 });
      const trim = new THREE.MeshStandardMaterial({ color: '#0b1020', roughness: 1 });
      const doorMat = new THREE.MeshStandardMaterial({ color: '#c2410c', roughness: 0.55, emissive: '#9a3412', emissiveIntensity: 0.25 });
      for (const face of [1, -1]) {
        const front = face * (d / 2 + 0.24);
        for (let wi = 0; wi < 2; wi++) {
          const wx = -w * 0.26 + wi * w * 0.52;
          const frame = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.86, 0.08), trim);
          frame.position.set(wx, h * 0.64, front);
          const pane = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.6, 0.1), glass);
          pane.position.set(wx, h * 0.64, front + face * 0.02);
          group.add(frame, pane);
        }
        const door = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.05, 0.1), doorMat);
        door.position.set(0, 0.58, front);
        group.add(door);
      }
      const roofInk = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.78, 1.48, 4), new THREE.MeshStandardMaterial({ color: '#0b1020', roughness: 1 }));
      roofInk.position.y = h + 0.42;
      roofInk.rotation.y = Math.PI / 4;
      group.add(roofInk);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.72, 1.35, 4), roofMat(b.roofColor || '#334155'));
      roof.position.y = h + 0.45;
      roof.rotation.y = Math.PI / 4;
      roof.castShadow = true;
      group.add(roof);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.5, 0.45, 4), new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.4, metalness: 0.02 }));
      cap.position.y = h + 0.95;
      cap.rotation.y = Math.PI / 4;
      group.add(cap);
      if (z.is8Bit) {
        for (let i = 0; i < 4; i++) {
          const merlon = new THREE.Mesh(new THREE.BoxGeometry(w / 5, 0.35, d / 5), roofMat('#f8fafc'));
          merlon.position.set(-w / 2 + (i + 0.5) * (w / 4), h + 0.2, -d / 2);
          group.add(merlon);
        }
      }
      if (b.label) {
        const label = document.createElement('canvas');
        label.width = 512;
        label.height = 96;
        const ctx = label.getContext('2d')!;
        ctx.fillStyle = 'rgba(9,12,24,0.88)';
        ctx.fillRect(8, 16, 496, 64);
        ctx.strokeStyle = b.isShop ? '#4ade80' : '#fde047';
        ctx.lineWidth = 6;
        ctx.strokeRect(8, 16, 496, 64);
        ctx.fillStyle = b.isShop ? '#86efac' : '#fef9c3';
        ctx.font = 'bold 28px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(b.label.slice(0, 32), 256, 58);
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex(label), transparent: true }));
        sprite.position.y = h + 2.1;
        sprite.scale.set(w * 1.4, 0.42, 1);
        group.add(sprite);
      }
      group.position.set((b.x + b.w / 2) * S, 0, (b.y + b.h / 2) * S);
      this.world.add(group);
    }
    const rng = mulberry(game.currentZoneId.length * 97 + z.width);
    const trees = this.quality === 'low' ? 10 : 22;
    for (let i = 0; i < trees; i++) {
      const x = 80 + rng() * (z.width - 160);
      const y = rng() > 0.5 ? 180 + rng() * 80 : z.height - 180 - rng() * 70;
      if (Math.abs(y - (z.roadY || 690)) < 90) continue;
      const pine = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.5, 6), new THREE.MeshStandardMaterial({ color: '#5c2d0c', roughness: 0.9 }));
      trunk.position.y = 0.25;
      const leaves = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.5, z.is8Bit ? 4 : 7), new THREE.MeshStandardMaterial({ color: z.is8Bit ? '#16a34a' : '#166534', roughness: 0.75 }));
      leaves.position.y = 1.15;
      leaves.castShadow = this.quality !== 'low';
      const snowCap = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.35, 6), new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.45 }));
      snowCap.position.y = 1.85;
      pine.add(trunk, leaves, snowCap);
      pine.position.set(x * S, 0, y * S);
      this.world.add(pine);
    }
    if ('hasRift' in z && z.hasRift) {
      const rift = new THREE.Mesh(
        new THREE.TorusGeometry(1.4, 0.18, 12, 28),
        new THREE.MeshStandardMaterial({ color: '#c084fc', emissive: '#7e22ce', emissiveIntensity: 1.2, roughness: 0.25, metalness: 0.3 })
      );
      rift.position.set(16, 1.4, 14);
      this.world.add(rift);
    }
    for (let i = 0; i < 5; i++) {
      const hill = new THREE.Mesh(new THREE.ConeGeometry(4 + i, 3 + i * 0.4, 6), new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.95 }));
      hill.position.set(-6 + i * 12, 1.2, -4);
      this.world.add(hill);
    }
  }

  private npcSpot(npc: { id: string; x: number; y: number }, i: number, game: Game) {
    const stroll = game.stroll[npc.id];
    const lane = ((i * 5) % 3 - 1) * 64;
    return {
      x: npc.x + (stroll?.ox || 0) + lane,
      y: npc.y + (stroll?.oy || 0) + ((i % 2) * 40 - 20)
    };
  }

  private faceCamera(obj: THREE.Object3D) {
    obj.quaternion.copy(this.camera.quaternion);
  }

  private syncActors(game: Game) {
    const z = zoneOf(game.currentZoneId);
    const pixel = !!z.is8Bit;
    const want: { id: string; x: number; y: number; era: string; hurt: number; bob: number; combat: boolean; col: number; row: number; tag?: string; look?: KidLook | null; coat?: string; face?: number; talk?: number }[] = [];
    if (game.combat.active) {
      for (const u of game.combat.units) {
        if (u.hp <= 0) continue;
        want.push({ id: u.id, x: 0, y: 0, era: u.team === 'ally' ? game.era : 'hero', hurt: u.hurtFlash > 0 ? 0.65 : 0, bob: 0, combat: true, col: u.col, row: u.row });
      }
    } else {
      want.push({ id: 'newkid', x: game.player.x, y: game.player.y, era: game.era, hurt: 0, bob: Math.sin(game.player.walkPhase) * 0.08, combat: false, col: 0, row: 0, tag: 'me', look: game.look, coat: game.look.coat, face: game.player.facing, talk: game.player.isMoving ? 0 : (Math.sin(this.clock * 3) > 0.65 ? 1 : 0) });
      for (const r of game.remotes) {
        want.push({ id: 'newkid', x: r.x, y: r.y, era: 'fantasy', hurt: 0, bob: 0, combat: false, col: 0, row: 0, tag: r.id, look: r.look, coat: r.look?.coat || '#38bdf8' });
      }
      game.party.slice(1, 3).forEach((id, i) => {
        const f = game.followersPos[i];
        if (f) want.push({ id, x: f.x, y: f.y, era: game.era, hurt: 0, bob: Math.sin(f.phase) * 0.05, combat: false, col: 0, row: 0 });
      });
      z.npcs.forEach((npc: { id: string; charId: string; x: number; y: number }, i: number) => {
        const spot = this.npcSpot(npc, i, game);
        const x = spot.x;
        const y = spot.y;
        const near = Math.hypot(x - game.player.x, y - game.player.y) < 220;
        want.push({
          id: npc.charId,
          x,
          y,
          era: game.era,
          hurt: 0,
          bob: Math.sin(this.clock * 2.2 + x) * 0.04,
          combat: false,
          col: 0,
          row: 0,
          face: game.player.x >= x ? 1 : -1,
          talk: near && Math.sin(this.clock * 5 + npc.x) > 0.2 ? 1 : 0
        });
      });
      for (const en of game.enemyStates) want.push({ id: en.charId, x: en.curX, y: en.curY, era: 'hero', hurt: en.stunTimer > 0 ? 0.25 : 0, bob: Math.sin(en.walkPhase) * 0.05, combat: false, col: 0, row: 0 });
      for (const prop of z.props) {
        if (game.lootedProps[prop.id]) continue;
        const marker = prop.type === 'chinpokomon' ? 'gnome' : prop.type === 'quest_pickup' ? 'butters' : prop.type === 'chest' ? 'cartman' : 'stan';
        want.push({ id: marker, x: prop.x, y: prop.y, era: 'fantasy', hurt: 0, bob: 0, combat: false, col: 0, row: 0 });
      }
    }
    want.forEach((a, i) => {
      const coat = a.coat || game.customSuitColor;
      const key = `${a.tag || a.id}|${a.era}|${pixel && !a.combat}|${coat}|${a.look?.hat || ''}|${a.look?.skin || ''}`;
      let slot = this.actorMeshes[i];
      if (!slot || slot.key !== key) {
        if (slot) {
          slot.mesh.removeFromParent();
          slot.shadow.removeFromParent();
        }
        const made = this.makeActor(a.id, a.era, coat, pixel && !a.combat, a.look);
        slot = { mesh: made.mesh, shadow: made.shadow, key };
        this.actorMeshes[i] = slot;
      }
      const px = a.combat ? (a.col - 2.5) * 1.55 : a.x * S;
      const pz = a.combat ? (a.row - 1) * 1.45 : a.y * S;
      slot.mesh.position.set(px, (a.combat ? 0.9 : 0.85) + a.bob, pz);
      slot.mesh.visible = true;
      slot.mesh.scale.x = (a.face ?? 1) < 0 ? -1 : 1;
      slot.shadow.position.set(px, 0.04, pz + 0.15);
      slot.shadow.visible = !a.combat;
      const paper = slot.mesh.material as THREE.ShaderMaterial;
      paper.uniforms.hurt.value = a.hurt;
      paper.uniforms.talk.value = a.talk ?? 0;
      const parent = a.combat ? this.arena : this.actors;
      if (slot.mesh.parent !== parent) parent.add(slot.mesh);
      if (slot.shadow.parent !== this.actors) this.actors.add(slot.shadow);
    });
    for (let i = want.length; i < this.actorMeshes.length; i++) {
      this.actorMeshes[i].mesh.visible = false;
      this.actorMeshes[i].shadow.visible = false;
    }
  }

  private paintTiles(game: Game) {
    const cbt = game.combat;
    for (const tile of this.tileMeshes) {
      const mat = tile.material as THREE.MeshStandardMaterial;
      const { col, row } = tile.userData as { col: number; row: number };
      let color = '#cbd5e1';
      if (cbt.active && cbt.currentUnit && cbt.currentUnit.team === 'ally' && !cbt.qte) {
        if (cbt.currentUnit.col === col && cbt.currentUnit.row === row) color = '#facc15';
        else if (cbt.canMoveTo(cbt.currentUnit, col, row)) color = '#7dd3fc';
        if (cbt.hoverTile && cbt.selectedAbility) {
          const aff = cbt.getAffectedTiles(cbt.currentUnit, cbt.selectedAbility, cbt.hoverTile.col, cbt.hoverTile.row);
          if (aff.some((t) => t.col === col && t.row === row)) color = cbt.selectedAbility.isHeal ? '#34d399' : '#f87171';
        }
      }
      mat.color.set(color);
      mat.emissive = new THREE.Color(color);
      mat.emissiveIntensity = color === '#cbd5e1' ? 0 : 0.25;
    }
  }

  pickTile(clientX: number, clientY: number) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const hits = ray.intersectObjects(this.tileMeshes, false);
    if (!hits.length) return null;
    return hits[0].object.userData as { col: number; row: number };
  }

  private updateFx(game: Game) {
    const arr = this.fxGeo.getAttribute('position') as THREE.BufferAttribute;
    const data = arr.array as Float32Array;
    data.fill(0);
    let n = 0;
    const push = (x: number, y: number, z: number) => {
      if (n >= 60) return;
      data[n * 3] = x;
      data[n * 3 + 1] = y;
      data[n * 3 + 2] = z;
      n++;
    };
    for (const fx of game.fx) {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + fx.life;
        push(fx.x * S + Math.cos(a) * (1 - fx.life) * 1.4, 0.6 + i * 0.08, fx.y * S + Math.sin(a) * (1 - fx.life) * 1.4);
      }
    }
    if (game.combat.active) {
      for (const fx of game.fx) {
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          push((fx.col - 2.5) * 1.55 + Math.cos(a) * 0.8, 1.2 + Math.sin(fx.life * 8) * 0.2, (fx.row - 1) * 1.45 + Math.sin(a) * 0.8);
        }
      }
    }
    arr.needsUpdate = true;
    this.fxGeo.setDrawRange(0, n);
    const mat = this.fxPoints.material as THREE.PointsMaterial;
    mat.color.set(game.era === 'hero' ? '#38bdf8' : '#c084fc');
  }

  private dayNight(game: Game) {
    const t = game.timeOfDay;
    const elev = Math.sin(t * Math.PI * 2 - 0.4);
    const day = THREE.MathUtils.clamp(elev * 0.5 + 0.55, 0.08, 1);
    const z = zoneOf(game.currentZoneId);
    const sky = new THREE.Color(z.bgTop || '#7dd3fc');
    const night = new THREE.Color('#0b1220');
    const col = sky.clone().lerp(night, 1 - day);
    if (game.combat.active) {
      const combatSky = game.era === 'hero' ? new THREE.Color('#0f172a') : new THREE.Color('#3b0764');
      if (z.is8Bit) combatSky.set('#14532d');
      col.copy(combatSky);
    }
    this.scene.background = col;
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.copy(col);
    fog.density = (game.combat.active ? 0.02 : 0.03) + (1 - day) * 0.02;
    this.sun.intensity = 0.35 + day * 2.3;
    this.sun.position.set(Math.cos(t * Math.PI * 2) * 28, 6 + Math.max(0.4, elev) * 22, 10);
    this.sun.color.set(day > 0.45 ? '#fff4d6' : '#93c5fd');
    this.hemi.intensity = 0.2 + day * 0.45 + (this.quality === 'cinematic' ? 0.14 : 0);
    this.ambient.intensity = 0.12 + (1 - day) * 0.22;
    this.renderer.toneMappingExposure = 0.9 + day * 0.25;
  }

  frame(game: Game, dt: number, menu: boolean) {
    this.clock += dt;
    if (this.builtZone !== game.currentZoneId || this.epoch !== game.zoneEpoch) this.rebuildZone(game);
    this.dayNight(game);
    this.arena.visible = game.combat.active;
    this.world.visible = !game.combat.active;
    this.syncActors(game);
    if (game.combat.active) this.paintTiles(game);
    const shake = this.reduceMotion ? 0 : game.shake * 0.03;
    if (game.combat.active) {
      const target = new THREE.Vector3(0, 1.1, 0);
      const pos = new THREE.Vector3(0.2, 7.2, 9.4);
      this.camPos.lerp(pos, 1 - Math.exp(-dt * 4));
      this.look.lerp(target, 1 - Math.exp(-dt * 4));
    } else if (menu) {
      this.menuAngle += dt * 0.15;
      const cx = zoneOf(game.currentZoneId).width * S * 0.45;
      const cz = 14;
      this.camPos.set(cx + Math.sin(this.menuAngle) * 10, 8.5, cz + Math.cos(this.menuAngle) * 8);
      this.look.set(cx, 1.5, cz);
    } else {
      const px = game.player.x * S;
      const pz = game.player.y * S;
      const behind = game.player.facing > 0 ? -1 : 1;
      const pos = new THREE.Vector3(px + behind * 0.15, 5.35, pz + 6.05);
      this.camPos.lerp(pos, 1 - Math.exp(-dt * 3.2));
      this.look.lerp(new THREE.Vector3(px, 1.05, pz - 0.35), 1 - Math.exp(-dt * 4));
    }
    this.camera.position.copy(this.camPos);
    this.camera.position.x += (Math.random() - 0.5) * shake;
    this.camera.position.y += (Math.random() - 0.5) * shake;
    this.camera.lookAt(this.look);
    for (const a of this.actorMeshes) this.faceCamera(a.mesh);
    const snowPos = this.snow.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = snowPos.array as Float32Array;
    const originX = this.camera.position.x - 20;
    const originZ = this.camera.position.z - 16;
    for (let i = 0; i < arr.length / 3; i++) {
      arr[i * 3 + 1] -= dt * (1.6 + (i % 5) * 0.25);
      arr[i * 3] -= dt * 0.35;
      if (arr[i * 3 + 1] < 0) {
        arr[i * 3] = originX + Math.random() * 50;
        arr[i * 3 + 1] = 12 + Math.random() * 6;
        arr[i * 3 + 2] = originZ + Math.random() * 36;
      }
    }
    snowPos.needsUpdate = true;
    this.updateFx(game);
    const menuDof = menu || !game.playing;
    this.bokeh.enabled = menuDof && (this.quality === 'high' || this.quality === 'ultra' || this.quality === 'cinematic') && !this.reduceMotion;
    try {
      this.composer.render();
    } catch {
      this.renderer.render(this.scene, this.camera);
    }
  }

  noteFrame(ms: number) {
    const iphone = /iPhone|iPad|iPod/i.test(navigator.userAgent || '');
    const budget = iphone ? 16.7 : 18;
    if (ms > budget + 3) {
      this.slow++;
      this.fast = 0;
      if (this.slow > 12) {
        this.dyn = Math.max(0.55, this.dyn - 0.07);
        this.slow = 0;
        this.resize();
      }
    } else if (ms < budget - 3) {
      this.fast++;
      this.slow = 0;
      if (this.fast > 40 && this.dyn < 1) {
        this.dyn = Math.min(1, this.dyn + 0.05);
        this.fast = 0;
        this.resize();
      }
    }
  }

  drawOverlay(game: Game) {
    const ctx = this.overlay.getContext('2d');
    if (!ctx) return;
    const w = this.overlay.width;
    const h = this.overlay.height;
    ctx.clearRect(0, 0, w, h);
    const project = (x: number, y: number, height: number) => {
      const v = new THREE.Vector3(x * S, height, y * S);
      v.project(this.camera);
      return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, z: v.z };
    };
    ctx.font = '700 14px sans-serif';
    ctx.textAlign = 'center';
    if (game.playing && !game.combat.active) this.drawBubbles(ctx, game, project, w, h);
    for (const t of game.worldTexts) {
      const p = project(t.x, t.y, 2.2);
      if (p.z > 1) continue;
      ctx.globalAlpha = Math.max(0, t.life);
      ctx.fillStyle = '#0b1020';
      ctx.fillText(t.text, p.x + 1, p.y + 1);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, p.x, p.y);
    }
    if (game.combat.active) {
      for (const f of game.combat.floaters) {
        const v = new THREE.Vector3((f.col - 2.5) * 1.55, 2.1 + f.yoff * 0.02, (f.row - 1) * 1.45);
        v.project(this.camera);
        const x = (v.x * 0.5 + 0.5) * w;
        const y = (-v.y * 0.5 + 0.5) * h;
        ctx.globalAlpha = Math.max(0, f.life);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, x, y);
      }
    }
    ctx.globalAlpha = 1;
    this.drawMinimap(ctx, game, w, h);
  }

  private drawBubbles(
    ctx: CanvasRenderingContext2D,
    game: Game,
    project: (x: number, y: number, height: number) => { x: number; y: number; z: number },
    w: number,
    h: number
  ) {
    const z = zoneOf(game.currentZoneId);
    const npcs = z.npcs as { id: string; charId: string; x: number; y: number; name: string }[];
    const near = npcs
      .map((npc, i) => {
        const spot = this.npcSpot(npc, i, game);
        return { npc, x: spot.x, y: spot.y, d: Math.hypot(spot.x - game.player.x, spot.y - game.player.y) };
      })
      .filter((n) => n.d < 240)
      .sort((a, b) => a.d - b.d)
      .slice(0, 2);
    ctx.save();
    ctx.font = '700 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const n of near) {
      const p = project(n.x, n.y, 2.7);
      if (p.z > 1 || p.x < -20 || p.x > w + 20 || p.y < -20 || p.y > h + 20) continue;
      let text = townLine(n.npc.charId, this.clock + n.npc.x * 0.01);
      const label = n.npc.name.split(' (')[0];
      while (ctx.measureText(text + '…').width > 300 && text.length > 12) text = text.slice(0, -1);
      if (townLine(n.npc.charId, this.clock + n.npc.x * 0.01) !== text) text = text.trimEnd() + '…';
      const tw = Math.max(ctx.measureText(text).width, ctx.measureText(label).width);
      const bw = tw + 22;
      const bh = 40;
      const x = Math.max(10, Math.min(w - bw - 10, p.x - bw / 2));
      let y = p.y - bh;
      if (x < 560 && y < 188) y = 196;
      y = Math.max(12, Math.min(h - bh - 120, y));
      const cx = x + bw / 2;
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = '#fffdf6';
      ctx.strokeStyle = '#0b1020';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(x, y, bw, bh, 10);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 7, y + bh - 1);
      ctx.lineTo(cx, y + bh + 9);
      ctx.lineTo(cx + 7, y + bh - 1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#1d4ed8';
      ctx.font = '700 11px sans-serif';
      ctx.fillText(label, cx, y + 13);
      ctx.fillStyle = '#0b1020';
      ctx.font = '700 13px sans-serif';
      ctx.fillText(text, cx, y + 28);
    }
    ctx.restore();
  }

  private drawMinimap(ctx: CanvasRenderingContext2D, game: Game, w: number, h: number) {
    if (!game.playing || game.combat.active) return;
    const z = zoneOf(game.currentZoneId);
    const mw = 228;
    const mh = 132;
    const x0 = w - mw - 16;
    const y0 = h - mh - 18;
    ctx.fillStyle = 'rgba(244,239,228,0.92)';
    ctx.strokeStyle = '#0b1020';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(x0, y0, mw, mh, 10);
    ctx.fill();
    ctx.stroke();
    const pad = 8;
    const top = y0 + 22;
    const innerW = mw - pad * 2;
    const innerH = mh - 30;
    const sx = innerW / z.width;
    const sy = innerH / z.height;
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(x0 + pad, top + (z.roadY || 690) * sy - 3, innerW, 6);
    for (const b of z.buildings) {
      ctx.fillStyle = b.color || '#64748b';
      ctx.fillRect(x0 + pad + b.x * sx, top + b.y * sy, Math.max(4, b.w * sx), Math.max(4, b.h * sy));
    }
    ctx.fillStyle = '#ef4444';
    for (const e of game.enemyStates) ctx.fillRect(x0 + pad + e.curX * sx - 2, top + e.curY * sy - 2, 4, 4);
    ctx.fillStyle = '#0284c7';
    z.npcs.forEach((n: { id: string; x: number; y: number }, i: number) => {
      const spot = this.npcSpot(n, i, game);
      ctx.fillRect(x0 + pad + spot.x * sx - 2, top + spot.y * sy - 2, 4, 4);
    });
    const tracked = game.getTracked();
    if (tracked.targetZone === game.currentZoneId && tracked.targetX) {
      ctx.fillStyle = '#ca8a04';
      ctx.beginPath();
      ctx.arc(x0 + pad + tracked.targetX * sx, top + (tracked.targetY || z.roadY || 690) * sy, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    const px = x0 + pad + game.player.x * sx;
    const py = top + game.player.y * sy;
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#0b1020';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px + game.player.facing * 6, py);
    ctx.lineTo(px - game.player.facing * 4, py - 4);
    ctx.lineTo(px - game.player.facing * 4, py + 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#0b1020';
    ctx.font = '800 11px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(String(z.name).split(' (')[0].slice(0, 28), x0 + 8, y0 + 15);
    ctx.textAlign = 'right';
    ctx.fillText('N', x0 + mw - 8, y0 + 15);
  }

  minimapHit(clientX: number, clientY: number) {
    const rect = this.overlay.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const w = rect.width;
    const h = rect.height;
    return x > w - 252 && y > h - 162;
  }
}

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
