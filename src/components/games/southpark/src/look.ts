export type KidClass = 'Fighter' | 'Mage' | 'Thief' | 'Healer';

export type KidLook = {
  name: string;
  skin: string;
  hair: string;
  coat: string;
  pants: string;
  hat: string;
  className: KidClass;
};

export const DEFAULT_LOOK: KidLook = {
  name: 'The New Kid',
  skin: '#fdcba8',
  hair: '#fde047',
  coat: '#7e22ce',
  pants: '#1e1b4b',
  hat: 'crown',
  className: 'Fighter'
};

export const SKINS = ['#fdcba8', '#f1c27d', '#c68642', '#8d5524', '#4a3124', '#f6d7c3'];
export const HAIRS = ['#fde047', '#18181b', '#7c2d12', '#b45309', '#9a3412', '#e2e8f0'];
export const COATS = ['#7e22ce', '#dc2626', '#2563eb', '#15803d', '#ea580c', '#0f172a'];
export const PANTS = ['#1e1b4b', '#1e3a8a', '#14532d', '#44403c', '#7f1d1d', '#0f172a'];
export const HATS = [
  ['crown', 'Crown'],
  ['wizard', 'Wizard'],
  ['beanie_stan', 'Beanie'],
  ['ushanka', 'Ushanka'],
  ['beret', 'Beret'],
  ['chullo', 'Chullo'],
  ['tiara', 'Tiara'],
  ['hero_hair', 'Hair'],
  ['spiky', 'Spiky'],
  ['headband', 'Band']
] as const;
export const CLASSES: KidClass[] = ['Fighter', 'Mage', 'Thief', 'Healer'];

const KEY = 'sp_fractured_stick_v3_look';

export function loadLook(): KidLook {
  try {
    return { ...DEFAULT_LOOK, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return { ...DEFAULT_LOOK };
  }
}

export function saveLook(look: KidLook) {
  localStorage.setItem(KEY, JSON.stringify(look));
}
