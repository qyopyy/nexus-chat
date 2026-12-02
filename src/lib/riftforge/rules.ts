// Riftforge combat and forge rules. Original Nexus game — not League of Legends and not Minecraft.

export type AbilityId = "q" | "w" | "e" | "r";
export type SkinId = "nexus" | "ember" | "void" | "gold" | "frost";

export type Ability = {
  id: AbilityId;
  name: string;
  blurb: string;
  cd: number;
  damage: number;
  shield: number;
  dash: number;
  radius: number;
};

export const ABILITIES: Record<AbilityId, Ability> = {
  q: { id: "q", name: "Arc Bolt", blurb: "A piercing shot along your aim.", cd: 3.2, damage: 26, shield: 0, dash: 0, radius: 0 },
  w: { id: "w", name: "Aegis", blurb: "A shield that soaks the next hits.", cd: 8, damage: 0, shield: 42, dash: 0, radius: 0 },
  e: { id: "e", name: "Rift Step", blurb: "Blink forward.", cd: 6.5, damage: 0, shield: 0, dash: 96, radius: 0 },
  r: { id: "r", name: "Starfall", blurb: "A burst around you.", cd: 18, damage: 64, shield: 0, dash: 0, radius: 118 },
};

export const SKINS: { id: SkinId; name: string; color: string; locked?: boolean }[] = [
  { id: "nexus", name: "Nexus", color: "#5eead4" },
  { id: "ember", name: "Ember", color: "#fb923c", locked: true },
  { id: "void", name: "Void", color: "#a78bfa", locked: true },
  { id: "gold", name: "Goldleaf", color: "#fbbf24", locked: true },
  { id: "frost", name: "Frost", color: "#7dd3fc", locked: true },
];

export type AdminTune = { damage: number; cooldown: number; god: boolean; allSkins: boolean; startOre: number };

export const DEFAULT_ADMIN: AdminTune = { damage: 1, cooldown: 1, god: false, allSkins: false, startOre: 0 };

export function cleanAdmin(raw: unknown): AdminTune {
  const r = raw && typeof raw === "object" ? (raw as Partial<AdminTune>) : {};
  const num = (v: unknown, d: number, min: number, max: number) => {
    const n = typeof v === "number" ? v : Number(v);
    if (!Number.isFinite(n)) return d;
    return Math.min(max, Math.max(min, n));
  };
  return {
    damage: num(r.damage, 1, 0.25, 4),
    cooldown: num(r.cooldown, 1, 0.25, 2),
    god: r.god === true,
    allSkins: r.allSkins === true,
    startOre: Math.round(num(r.startOre, 0, 0, 999)),
  };
}

export function tunedAbility(id: AbilityId, admin: AdminTune): Ability {
  const a = ABILITIES[id];
  return {
    ...a,
    damage: Math.round(a.damage * admin.damage),
    shield: Math.round(a.shield * admin.damage),
    cd: Math.round(a.cd * admin.cooldown * 10) / 10,
  };
}

export function strike(hp: number, shield: number, raw: number, god: boolean): { hp: number; shield: number; dealt: number } {
  if (god || raw <= 0) return { hp, shield, dealt: 0 };
  const soaked = Math.min(shield, raw);
  const dealt = raw - soaked;
  return { hp: Math.max(0, hp - dealt), shield: shield - soaked, dealt };
}

export function inRadius(ax: number, ay: number, bx: number, by: number, r: number) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy <= r * r;
}

export type Block = "air" | "grass" | "dirt" | "stone" | "ore" | "wood" | "plank";

export const BLOCK_HP: Record<Block, number> = { air: 0, grass: 1, dirt: 1, stone: 3, ore: 2, wood: 2, plank: 1 };

export function mineBlock(block: Block, power: number): { left: Block; ore: number; wood: number } {
  if (block === "air" || power <= 0) return { left: block, ore: 0, wood: 0 };
  if (power < BLOCK_HP[block]) return { left: block, ore: 0, wood: 0 };
  if (block === "ore") return { left: "air", ore: 1, wood: 0 };
  if (block === "wood") return { left: "air", ore: 0, wood: 1 };
  return { left: "air", ore: 0, wood: 0 };
}

export function craftPlanks(wood: number): { wood: number; planks: number } | null {
  if (wood < 2) return null;
  return { wood: wood - 2, planks: 2 };
}

export function skinUnlocked(id: SkinId, unlocked: SkinId[], admin: AdminTune) {
  if (admin.allSkins || id === "nexus") return true;
  return unlocked.includes(id);
}
