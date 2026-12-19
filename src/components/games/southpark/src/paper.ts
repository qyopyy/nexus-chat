import type { KidLook } from './look';

type Style = {
  coat: string;
  pants: string;
  gloves?: string;
  cape?: string;
  hat?: string;
  weapon?: string | null;
  skin?: string;
  mask?: string;
  wide?: boolean;
  hair?: string;
};

const WIDE = new Set(['cartman', 'boss_chaos', 'manbearpig', 'mutant_clone']);

export function charStyle(id: string, era: string, customColor = '#2563eb', look?: KidLook | null): Style {
  const hero = era === 'hero';
  const map: Record<string, Style> = {
    newkid: hero
      ? { coat: customColor, pants: '#0f172a', gloves: '#38bdf8', cape: '#0ea5e9', hat: 'hero_hair', weapon: 'claws', mask: 'visor' }
      : { coat: '#7e22ce', pants: '#1e1b4b', gloves: '#facc15', cape: '#dc2626', hat: 'crown', weapon: 'stick' },
    cartman: hero
      ? { coat: '#dc2626', pants: '#3f3f46', gloves: '#18181b', cape: '#991b1b', hat: 'coon_ears', weapon: 'claws', mask: 'coon' }
      : { coat: '#9333ea', pants: '#581c87', gloves: '#fde047', cape: '#6b21a8', hat: 'wizard', weapon: 'staff' },
    kyle: hero
      ? { coat: '#0284c7', pants: '#1e3a8a', gloves: '#22c55e', hat: 'ushanka', weapon: null, mask: 'visor' }
      : { coat: '#ea580c', pants: '#14532d', gloves: '#16a34a', cape: '#15803d', hat: 'ushanka', weapon: 'sword' },
    kenny: hero
      ? { coat: '#4c1d95', pants: '#1e1b4b', gloves: '#18181b', cape: '#581c87', hat: 'mysterion' }
      : { coat: '#ec4899', pants: '#be185d', gloves: '#fbcfe8', hat: 'tiara', weapon: 'staff' },
    butters: hero
      ? { coat: '#16a34a', pants: '#14532d', gloves: '#cbd5e1', cape: '#22c55e', hat: 'chaos_helm', weapon: 'hammer' }
      : { coat: '#2dd4bf', pants: '#0f766e', gloves: '#fde047', cape: '#38bdf8', hat: 'chaos_helm', weapon: 'hammer' },
    stan: hero
      ? { coat: '#92400e', pants: '#1d4ed8', gloves: '#dc2626', hat: 'beanie_stan', weapon: 'drill', mask: 'visor' }
      : { coat: '#78350f', pants: '#1e3a8a', gloves: '#dc2626', cape: '#991b1b', hat: 'beanie_stan', weapon: 'sword' },
    tweek: hero
      ? { coat: '#0284c7', pants: '#1e3a8a', gloves: '#fde047', cape: '#38bdf8', hat: 'spiky', weapon: 'coffee' }
      : { coat: '#15803d', pants: '#1e293b', gloves: '#fcd5b5', hat: 'spiky', weapon: 'coffee' },
    craig: hero
      ? { coat: '#1d4ed8', pants: '#0f172a', gloves: '#1e3a8a', cape: '#2563eb', hat: 'chullo' }
      : { coat: '#1e40af', pants: '#1e293b', gloves: '#eab308', cape: '#1d4ed8', hat: 'chullo', weapon: 'sword' },
    wendy: hero
      ? { coat: '#db2777', pants: '#1e1b4b', gloves: '#38bdf8', hat: 'beret', weapon: 'phone', mask: 'visor' }
      : { coat: '#a855f7', pants: '#3b0764', gloves: '#fbcfe8', hat: 'beret', weapon: 'phone' },
    randy: { coat: '#0d9488', pants: '#1e3a8a', hat: 'black_hair' },
    jimbo: { coat: '#65a30d', pants: '#422006', gloves: '#ea580c', hat: 'hunter', weapon: 'rifle' },
    lu_kim: { coat: '#f8fafc', pants: '#1e293b', hat: 'black_hair' },
    al_gore: { coat: '#1e3a8a', pants: '#0f172a', cape: '#dc2626', hat: 'black_hair' },
    big_gay_al: { coat: '#ec4899', pants: '#7e22ce', gloves: '#fde047', hat: 'hero_hair' },
    father_maxi: { coat: '#18181b', pants: '#09090b', hat: 'black_hair' },
    mephesto: { coat: '#f1f5f9', pants: '#334155', gloves: '#94a3b8', hat: 'hunter' },
    sixth_grader: { coat: '#991b1b', pants: '#1e293b', gloves: '#18181b', hat: 'headband', weapon: 'sword' },
    gnome: { coat: '#78350f', pants: '#3f3f46', gloves: '#d6d3d1', hat: 'gnome', skin: '#fed7aa' },
    chaos_minion: { coat: '#15803d', pants: '#1e293b', gloves: '#94a3b8', hat: 'chaos_helm', weapon: 'drill' },
    crab_person: { coat: '#e11d48', pants: '#9f1239', gloves: '#fb7185', hat: 'crown', weapon: 'claws', skin: '#fda4af' },
    raisins_girl: { coat: '#f97316', pants: '#ffffff', hat: 'beret' },
    vampire_kid: { coat: '#18181b', pants: '#09090b', gloves: '#e2e8f0', cape: '#7f1d1d', hat: 'black_hair', skin: '#e2e8f0' },
    manbearpig: { coat: '#92400e', pants: '#78350f', gloves: '#f472b6', hat: 'bear', weapon: 'claws', skin: '#d97706' },
    mutant_clone: { coat: '#a21caf', pants: '#4a044e', gloves: '#f0abfc', hat: 'spiky', weapon: 'claws', skin: '#f5d0fe' },
    boss_chaos: { coat: '#4c1d95', pants: '#09090b', gloves: '#facc15', cape: '#dc2626', hat: 'wizard', weapon: 'stick', mask: 'coon' },
    canadian_prince: { coat: '#dc2626', pants: '#f8fafc', gloves: '#fde047', hat: 'crown', weapon: 'sword' },
    dire_wolf: { coat: '#57534e', pants: '#292524', gloves: '#1c1917', hat: 'bear', weapon: 'claws', skin: '#a8a29e' },
    barking_spider: { coat: '#166534', pants: '#14532d', gloves: '#84cc16', hat: 'none', weapon: 'claws', skin: '#4ade80' },
    clyde: { coat: '#65a30d', pants: '#1c1917', gloves: '#86efac', hat: 'hero_hair', weapon: 'claws' },
    token: { coat: '#7c3aed', pants: '#1e1b4b', gloves: '#c4b5fd', hat: 'black_hair', weapon: 'sword', cape: '#4c1d95' },
    jimmy: { coat: '#0284c7', pants: '#0f172a', gloves: '#fde047', hat: 'beanie_stan', weapon: 'staff' },
    timmy: { coat: '#f97316', pants: '#7c2d12', gloves: '#fdba74', hat: 'headband', weapon: 'hammer' },
    bebe: { coat: '#db2777', pants: '#fbcfe8', gloves: '#fde047', hat: 'beret', weapon: 'phone' },
    heidi: { coat: '#0d9488', pants: '#134e4a', gloves: '#99f6e4', hat: 'chullo', weapon: 'stick' },
    nichole: { coat: '#2563eb', pants: '#1e3a8a', gloves: '#bfdbfe', hat: 'hero_hair', weapon: 'staff', cape: '#1d4ed8' },
    scott: { coat: '#b45309', pants: '#44403c', gloves: '#fde68a', hat: 'ushanka', weapon: 'sword' }
  };
  const known = map[id];
  if (!known) {
    let h = 0;
    for (let i = 0; i < id.length; i++) h = (h * 33 + id.charCodeAt(i)) >>> 0;
    const hats = ['beanie_stan', 'beret', 'chullo', 'headband', 'black_hair', 'hero_hair', 'ushanka', 'tiara', 'hunter', 'spiky'];
    return {
      coat: `hsl(${h % 360} 58% 42%)`,
      pants: `hsl(${(h >>> 8) % 360} 42% 24%)`,
      gloves: '#fcd5b5',
      hat: hats[h % hats.length],
      weapon: h % 2 === 0 ? 'stick' : null,
      wide: false
    };
  }
  const style = { ...known };
  style.wide = WIDE.has(id);
  if (id === 'newkid' && look) {
    style.coat = look.coat;
    style.pants = look.pants;
    style.skin = look.skin;
    style.hat = look.hat;
    style.hair = look.hair;
    style.weapon = look.className === 'Mage' ? 'staff' : look.className === 'Thief' ? 'sword' : look.className === 'Healer' ? 'hammer' : 'stick';
  }
  return style;
}

const cache = new Map<string, HTMLCanvasElement>();

export function paperCanvas(id: string, era: string, customColor = '#2563eb', pixel = false, look?: KidLook | null): HTMLCanvasElement {
  const key = `${id}|${era}|${customColor}|${pixel ? 1 : 0}|${look ? look.coat + look.hat + look.skin + look.hair + look.pants : ''}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 320;
  const g = c.getContext('2d')!;
  const s = charStyle(id, era, customColor, look);
  const skin = s.skin || '#fdcba8';
  const bw = s.wide ? 92 : 70;
  const cx = 128;
  g.clearRect(0, 0, 256, 320);
  g.lineJoin = 'round';
  g.lineWidth = pixel ? 6 : 8;
  g.strokeStyle = '#0b1020';

  const shape = (fill: string, draw: () => void) => {
    g.beginPath();
    draw();
    g.fillStyle = fill;
    g.fill();
    g.stroke();
  };

  if (s.cape) {
    shape(s.cape, () => {
      g.moveTo(cx - bw * 0.2, 150);
      g.lineTo(cx - bw * 0.85, 250);
      g.lineTo(cx + bw * 0.15, 250);
      g.closePath();
    });
  }
  shape(s.pants, () => {
    g.rect(cx - bw * 0.38, 210, bw * 0.32, 62);
    g.rect(cx + bw * 0.06, 210, bw * 0.32, 62);
  });
  shape(s.coat, () => g.roundRect(cx - bw / 2, 138, bw, 86, 10));
  if (s.gloves) {
    shape(s.gloves, () => {
      g.arc(cx - bw * 0.58, 188, 12, 0, Math.PI * 2);
      g.arc(cx + bw * 0.58, 188, 12, 0, Math.PI * 2);
    });
  }
  shape(skin, () => g.arc(cx, 108, 36, 0, Math.PI * 2));
  g.fillStyle = '#0b1020';
  g.fillRect(cx - 16, 100, 8, 8);
  g.fillRect(cx + 8, 100, 8, 8);
  if (s.mask === 'visor') {
    g.fillStyle = '#38bdf8';
    g.fillRect(cx - 22, 96, 44, 12);
  } else if (s.mask === 'coon') {
    g.fillStyle = '#18181b';
    g.beginPath();
    g.ellipse(cx, 108, 28, 22, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#f8fafc';
    g.fillRect(cx - 14, 102, 8, 8);
    g.fillRect(cx + 6, 102, 8, 8);
  }

  const hat = s.hat;
  if (hat === 'crown') shape('#facc15', () => { g.moveTo(cx - 34, 86); g.lineTo(cx - 24, 58); g.lineTo(cx - 8, 82); g.lineTo(cx, 52); g.lineTo(cx + 8, 82); g.lineTo(cx + 24, 58); g.lineTo(cx + 34, 86); g.closePath(); });
  else if (hat === 'wizard') shape('#6b21a8', () => { g.moveTo(cx - 32, 88); g.lineTo(cx, 18); g.lineTo(cx + 32, 88); g.closePath(); });
  else if (hat === 'ushanka') shape('#15803d', () => g.roundRect(cx - 40, 62, 80, 36, 8));
  else if (hat === 'tiara') shape('#fbcfe8', () => { g.moveTo(cx - 28, 84); g.lineTo(cx, 62); g.lineTo(cx + 28, 84); g.closePath(); });
  else if (hat === 'chaos_helm') shape('#94a3b8', () => g.arc(cx, 96, 40, Math.PI, 0));
  else if (hat === 'mysterion') shape('#1e1b4b', () => g.roundRect(cx - 40, 58, 80, 42, 6));
  else if (hat === 'beanie_stan') shape('#1d4ed8', () => g.arc(cx, 86, 34, Math.PI, 0));
  else if (hat === 'spiky') {
    g.fillStyle = s.hair || '#fde047';
    g.beginPath();
    for (let i = -2; i <= 2; i++) {
      g.lineTo(cx + i * 14, 92);
      g.lineTo(cx + i * 14 + 7, 48);
    }
    g.fill();
  } else if (hat === 'chullo') shape('#1e3a8a', () => g.roundRect(cx - 38, 64, 76, 34, 10));
  else if (hat === 'beret') shape('#db2777', () => g.ellipse(cx + 6, 78, 36, 16, -0.3, 0, Math.PI * 2));
  else if (hat === 'hero_hair') shape(s.hair || '#fde047', () => g.arc(cx, 78, 34, Math.PI, 0));
  else if (hat === 'hunter') shape('#f97316', () => g.roundRect(cx - 42, 66, 84, 22, 4));
  else if (hat === 'black_hair') shape('#18181b', () => g.arc(cx, 82, 36, Math.PI, 0));
  else if (hat === 'headband') {
    g.fillStyle = '#dc2626';
    g.fillRect(cx - 36, 86, 72, 8);
  } else if (hat === 'gnome') shape('#dc2626', () => { g.moveTo(cx - 28, 90); g.lineTo(cx, 28); g.lineTo(cx + 28, 90); g.closePath(); });
  else if (hat === 'bear') shape('#78350f', () => { g.arc(cx - 22, 70, 12, 0, Math.PI * 2); g.arc(cx + 22, 70, 12, 0, Math.PI * 2); });
  else if (hat === 'coon_ears') {
    shape('#18181b', () => { g.moveTo(cx - 30, 80); g.lineTo(cx - 42, 40); g.lineTo(cx - 12, 74); g.moveTo(cx + 30, 80); g.lineTo(cx + 42, 40); g.lineTo(cx + 12, 74); });
  }

  if (s.weapon === 'stick') shape('#92400e', () => g.rect(cx + bw * 0.45, 120, 10, 90));
  else if (s.weapon === 'staff') shape('#78350f', () => g.rect(cx + bw * 0.48, 70, 8, 150));
  else if (s.weapon === 'sword') shape('#e2e8f0', () => { g.moveTo(cx + bw * 0.5, 100); g.lineTo(cx + bw * 0.62, 100); g.lineTo(cx + bw * 0.56, 190); g.closePath(); });
  else if (s.weapon === 'hammer') shape('#64748b', () => { g.rect(cx + bw * 0.5, 110, 8, 90); g.rect(cx + bw * 0.38, 96, 36, 18); });
  else if (s.weapon === 'claws') {
    g.strokeStyle = '#e2e8f0';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(cx + bw * 0.6, 170); g.lineTo(cx + bw * 0.85, 150);
    g.moveTo(cx + bw * 0.6, 180); g.lineTo(cx + bw * 0.9, 168);
    g.stroke();
  } else if (s.weapon === 'drill') shape('#f97316', () => g.rect(cx + bw * 0.45, 160, 36, 14));
  else if (s.weapon === 'rifle') shape('#44403c', () => g.rect(cx + 20, 168, 70, 8));
  else if (s.weapon === 'phone') shape('#0ea5e9', () => g.roundRect(cx + bw * 0.4, 160, 16, 28, 3));
  else if (s.weapon === 'coffee') shape('#f8fafc', () => g.roundRect(cx + bw * 0.4, 150, 22, 26, 4));

  if (pixel) {
    const small = document.createElement('canvas');
    small.width = 64;
    small.height = 80;
    const sg = small.getContext('2d')!;
    sg.imageSmoothingEnabled = false;
    sg.drawImage(c, 0, 0, 64, 80);
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, 256, 320);
    g.drawImage(small, 0, 0, 256, 320);
  }
  cache.set(key, c);
  return c;
}
