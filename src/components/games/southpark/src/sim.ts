import { GAME_DB } from './data/db';
import { sound } from './audio';
import { haptic } from './haptics';
import { Combat } from './combat';
import { loadLook, saveLook, type KidLook } from './look';
import { online } from './online';

export const SAVE_PREFIX = 'sp_fractured_stick_v3_slot_';

type SideState = { status: string; count: number };
type EnemyState = {
  id: string;
  x: number;
  y: number;
  curX: number;
  curY: number;
  dir: number;
  stunTimer: number;
  walkPhase: number;
  patrolRange: number;
  charId: string;
  label: string;
  roster: { id: string; name: string; hp: number; atk: number; col: number; row: number; isBoss?: boolean }[];
  rewardGold?: number;
  rewardScrap?: number;
  isBoss?: boolean;
  mainQuestAdvanceFrom?: number;
  sideQuestCompleteReady?: string;
};

export type WorldText = { x: number; y: number; text: string; color: string; life: number };
export type FxEvent = { kind: string; col: number; row: number; x: number; y: number; life: number };

function zoneOf(id: string): any {
  return (GAME_DB.zones as Record<string, any>)[id];
}

export class Game {
  era: 'fantasy' | 'hero' = 'fantasy';
  level = 1;
  xp = 0;
  gold = 75;
  scrap = 4;
  perkPoints = 1;
  perks = { stickMastery: 0, fartPotency: 0, gridAgility: 0 };
  mainQuestStage = 0;
  sideQuestState: Record<string, SideState> = {};
  trackedSideQuestId: string | null = null;
  customWaypointZone: string | null = null;
  discoveredZones: Record<string, boolean> = { neighborhood: true };
  unlockedHeroes = ['newkid', 'cartman', 'kyle', 'kenny', 'butters', 'stan'];
  party = ['newkid', 'cartman', 'kyle'];
  unlockedSummons: string[] = [];
  ownedWeapons = ['wooden_twig'];
  equippedWeapon = 'wooden_twig';
  ownedArtifacts = ['tinfoil_core'];
  equippedArtifact = 'tinfoil_core';
  customSuitColor = '#2563eb';
  look: KidLook = loadLook();
  inventory: Record<string, number> = { poofs: 3, kung_pao: 1, coffee: 2, taco: 1, quesadilla: 0 };
  followers = 120;
  selfies: string[] = [];
  chinpokomon: string[] = [];
  defeatedEncounters: Record<string, boolean> = {};
  lootedProps: Record<string, boolean> = {};
  timeOfDay = 0.22;
  currentZoneId = 'neighborhood';
  player = { x: 340, y: 700, vx: 0, vy: 0, radius: 17, facing: 1, walkPhase: 0, isMoving: false, dashTimer: 0, dashCooldown: 0, strikeTimer: 0, fartWaveTimer: 0 };
  followersPos = [
    { x: 300, y: 700, facing: 1, phase: 0 },
    { x: 260, y: 700, facing: 1, phase: 0 }
  ];
  trail: { x: number; y: number; facing: number }[] = [];
  keys: Record<string, boolean> = {};
  touch = { x: 0, y: 0 };
  enemyStates: EnemyState[] = [];
  stroll: Record<string, { ox: number; oy: number; phase: number }> = {};
  worldTexts: WorldText[] = [];
  fx: FxEvent[] = [];
  shake = 0;
  hitstop = 0;
  shiftFlash = 0;
  slot = 1;
  playing = false;
  zoneEpoch = 0;
  combat: Combat;
  blocked = () => false;
  onToast: (title: string, body: string, color: string) => void = () => {};
  onDialogue: (title: string, lines: string[], after?: () => void) => void = () => {};
  private gpLatch = { a: false, b: false, y: false, sel: false, start: false };
  private stepAcc = 0;

  constructor() {
    this.combat = new Combat(this);
  }

  reset() {
    this.era = 'fantasy';
    this.level = 1;
    this.xp = 0;
    this.gold = 75;
    this.scrap = 4;
    this.perkPoints = 1;
    this.perks = { stickMastery: 0, fartPotency: 0, gridAgility: 0 };
    this.mainQuestStage = 0;
    this.sideQuestState = {};
    this.trackedSideQuestId = null;
    this.customWaypointZone = null;
    this.discoveredZones = { neighborhood: true };
    this.unlockedHeroes = ['newkid', 'cartman', 'kyle', 'kenny', 'butters', 'stan'];
    this.party = ['newkid', 'cartman', 'kyle'];
    this.unlockedSummons = [];
    this.ownedWeapons = ['wooden_twig'];
    this.equippedWeapon = 'wooden_twig';
    this.ownedArtifacts = ['tinfoil_core'];
    this.equippedArtifact = 'tinfoil_core';
    this.customSuitColor = this.look.coat;
    this.inventory = { poofs: 3, kung_pao: 1, coffee: 2, taco: 1, quesadilla: 0 };
    this.followers = 120;
    this.selfies = [];
    this.chinpokomon = [];
    this.defeatedEncounters = {};
    this.lootedProps = {};
    this.timeOfDay = 0.22;
    this.combat.active = false;
    this.loadZone('neighborhood', 340, 700);
  }

  snapshot() {
    return {
      version: 3,
      era: this.era, level: this.level, xp: this.xp, gold: this.gold, scrap: this.scrap,
      perkPoints: this.perkPoints, perks: this.perks,
      mainQuestStage: this.mainQuestStage, sideQuestState: this.sideQuestState,
      trackedSideQuestId: this.trackedSideQuestId, customWaypointZone: this.customWaypointZone,
      discoveredZones: this.discoveredZones, unlockedHeroes: this.unlockedHeroes, party: this.party,
      unlockedSummons: this.unlockedSummons, ownedWeapons: this.ownedWeapons, equippedWeapon: this.equippedWeapon,
      ownedArtifacts: this.ownedArtifacts, equippedArtifact: this.equippedArtifact,
      customSuitColor: this.look.coat, look: this.look, inventory: this.inventory, followers: this.followers,
      selfies: this.selfies, chinpokomon: this.chinpokomon, defeatedEncounters: this.defeatedEncounters,
      lootedProps: this.lootedProps, currentZoneId: this.currentZoneId, px: this.player.x, py: this.player.y,
      timeOfDay: this.timeOfDay, savedAt: Date.now()
    };
  }

  save(slot = this.slot) {
    this.slot = slot;
    const json = JSON.stringify(this.snapshot());
    localStorage.setItem(SAVE_PREFIX + slot, json);
    const api = window.NexusDesktopAPI;
    if (api?.saveToDisk) void api.saveToDisk(json);
    this.onToast('Saved', `Slot ${slot}`, '#4ade80');
  }

  static slotMeta(slot: number) {
    const raw = localStorage.getItem(SAVE_PREFIX + slot);
    if (!raw) return null;
    try {
      const d = JSON.parse(raw) as { level?: number; currentZoneId?: string; mainQuestStage?: number; savedAt?: number };
      const z = zoneOf(d.currentZoneId || 'neighborhood');
      return { level: d.level || 1, zone: z.name, chapter: (d.mainQuestStage || 0) + 1, savedAt: d.savedAt || 0 };
    } catch {
      return null;
    }
  }

  load(slot = this.slot) {
    const raw = localStorage.getItem(SAVE_PREFIX + slot);
    if (!raw) return false;
    try {
      const d = JSON.parse(raw);
      this.slot = slot;
      this.era = d.era === 'hero' ? 'hero' : 'fantasy';
      this.level = d.level || 1;
      this.xp = d.xp || 0;
      this.gold = d.gold ?? 75;
      this.scrap = d.scrap ?? 4;
      this.perkPoints = d.perkPoints ?? 0;
      this.perks = d.perks || { stickMastery: 0, fartPotency: 0, gridAgility: 0 };
      this.mainQuestStage = d.mainQuestStage || 0;
      this.sideQuestState = d.sideQuestState || {};
      this.trackedSideQuestId = d.trackedSideQuestId || null;
      this.customWaypointZone = d.customWaypointZone || null;
      this.discoveredZones = d.discoveredZones || { neighborhood: true };
      this.unlockedHeroes = d.unlockedHeroes || this.unlockedHeroes;
      this.party = d.party || this.party;
      this.unlockedSummons = d.unlockedSummons || [];
      this.ownedWeapons = d.ownedWeapons || ['wooden_twig'];
      this.equippedWeapon = d.equippedWeapon || 'wooden_twig';
      this.ownedArtifacts = d.ownedArtifacts || ['tinfoil_core'];
      this.equippedArtifact = d.equippedArtifact || 'tinfoil_core';
      this.look = { ...this.look, ...(d.look || {}) };
      if (d.customSuitColor && !d.look) this.look.coat = d.customSuitColor;
      this.customSuitColor = this.look.coat;
      saveLook(this.look);
      this.inventory = d.inventory || { poofs: 3, kung_pao: 1, coffee: 2, taco: 1, quesadilla: 0 };
      this.followers = d.followers ?? 120;
      this.selfies = d.selfies || [];
      this.chinpokomon = d.chinpokomon || [];
      this.defeatedEncounters = d.defeatedEncounters || {};
      this.lootedProps = d.lootedProps || {};
      this.timeOfDay = d.timeOfDay ?? 0.22;
      this.combat.active = false;
      this.loadZone(d.currentZoneId || 'neighborhood', d.px || 340, d.py || 700);
      return true;
    } catch {
      return false;
    }
  }

  loadZone(zoneId: string, spawnX: number, spawnY: number) {
    this.currentZoneId = zoneId;
    this.discoveredZones[zoneId] = true;
    if (this.customWaypointZone === zoneId) this.customWaypointZone = null;
    const z = zoneOf(zoneId);
    this.player.x = spawnX;
    this.player.y = spawnY;
    this.player.vx = 0;
    this.player.vy = 0;
    this.trail = [];
    for (let i = 0; i < 48; i++) this.trail.push({ x: spawnX - i * 8, y: spawnY + (i % 2) * 10, facing: this.player.facing });
    this.followersPos.forEach((f, idx) => {
      f.x = spawnX - (idx + 1) * 120;
      f.y = spawnY + (idx + 1) * 28;
    });
    this.enemyStates = z.enemies
      .filter((e: EnemyState) => !this.defeatedEncounters[e.id])
      .map((e: EnemyState) => ({
        ...e,
        curX: e.x,
        curY: e.y,
        dir: 1,
        stunTimer: 0,
        walkPhase: Math.random() * 6
      }));
    this.zoneEpoch++;
    sound.startMusic((z.music as 'town' | 'canada_8bit' | 'mephesto_night' | undefined) || 'town');
    if (this.playing) this.onToast(z.name, z.is8Bit ? '8-bit Canada' : 'Press M for the map', z.is8Bit ? '#4ade80' : '#38bdf8');
  }

  fastTravel(zoneId: string) {
    if (!this.discoveredZones[zoneId]) return;
    const z = zoneOf(zoneId);
    this.loadZone(zoneId, z.width * 0.42, 700);
    sound.sfxMapPing();
  }

  toggleEra() {
    this.era = this.era === 'fantasy' ? 'hero' : 'fantasy';
    this.shiftFlash = 0.35;
    sound.sfxShift(this.era === 'hero');
    this.addWorldText(this.player.x, this.player.y - 72, this.era === 'hero' ? 'SUPERHERO SHIFT' : 'FANTASY SHIFT', this.era === 'hero' ? '#38bdf8' : '#fde047');
    if (this.combat.active && this.combat.currentUnit?.team === 'ally') {
      const abilities = this.combat.getUnitAbilities(this.combat.currentUnit);
      this.combat.selectedAbility = abilities[0] || null;
      const is8 = !!zoneOf(this.currentZoneId).is8Bit;
      if (!is8) sound.startMusic(this.era === 'hero' ? 'combat_hero' : 'combat_fantasy');
    }
    void haptic('light');
  }

  triggerDash() {
    if (this.combat.active || this.blocked()) return;
    const p = this.player;
    if (p.dashCooldown > 0) return;
    p.dashTimer = 0.2;
    p.dashCooldown = 0.62;
    let dx = p.vx;
    let dy = p.vy;
    const mag = Math.hypot(dx, dy);
    if (mag < 10) { dx = p.facing; dy = 0; } else { dx /= mag; dy /= mag; }
    p.vx = dx * 740;
    p.vy = dy * 740;
    sound.sfxFart(false);
    this.addShake(4);
    this.fx.push({ kind: 'fart', col: 0, row: 0, x: p.x, y: p.y, life: 0.45 });
    this.addWorldText(p.x, p.y - 56, 'FART DASH', '#a3e635');
    void haptic('medium');
  }

  triggerFart() {
    if (this.combat.active || this.blocked()) return;
    const p = this.player;
    p.fartWaveTimer = 0.45;
    sound.sfxFart(true);
    this.addShake(7);
    this.fx.push({ kind: 'fart', col: 0, row: 0, x: p.x, y: p.y, life: 0.6 });
    let stunned = 0;
    this.enemyStates.forEach((en) => {
      if (Math.hypot(en.curX - p.x, en.curY - p.y) < 210) {
        en.stunTimer = 4.8;
        stunned++;
        this.addWorldText(en.curX, en.curY - 65, 'STUNNED 4.8s', '#a3e635');
      }
    });
    if (!stunned) this.addWorldText(p.x, p.y - 60, 'TIME-STUN BLAST', '#84cc16');
    void haptic('heavy');
  }

  interact() {
    if (this.combat.active || this.blocked()) return;
    const p = this.player;
    const z = zoneOf(this.currentZoneId);
    const reachX = p.x + p.facing * 44;
    for (const npc of z.npcs) {
      if (Math.hypot(npc.x - p.x, npc.y - p.y) < 100) {
        this.interactNPC(npc);
        return;
      }
    }
    for (const prop of z.props) {
      if (this.lootedProps[prop.id]) continue;
      if (Math.hypot(prop.x - p.x, prop.y - p.y) < 92) {
        if (prop.type === 'fast_travel') {
          this.onToast('__map__', '', '');
          return;
        }
        if (prop.type === 'quest_pickup') {
          this.handleQuestPickup(prop);
          return;
        }
        this.lootedProps[prop.id] = true;
        sound.sfxCoin();
        if (prop.type === 'chinpokomon') {
          const name = (prop as { name?: string }).name || 'Chinpokomon';
          this.chinpokomon.push(name);
          this.xp += 55;
          this.followers += 40;
          this.addWorldText(prop.x, prop.y - 52, `CHINPOKOMON: ${name} +55 XP`, '#f472b6');
        } else {
          const bag = prop as { gold?: number; scrap?: number; item?: string };
          const gold = bag.gold || 30;
          const scrap = bag.scrap || 2;
          this.gold += gold;
          this.scrap += scrap;
          if (bag.item) this.inventory[bag.item] = (this.inventory[bag.item] || 0) + 1;
          this.addWorldText(prop.x, prop.y - 52, `+$${gold} +${scrap} scrap`, '#fde047');
        }
        this.checkLevelUp();
        return;
      }
    }
    p.strikeTimer = 0.24;
    sound.sfxLaser();
    for (const en of this.enemyStates) {
      if (Math.hypot(en.curX - reachX, en.curY - p.y) < 96) {
        sound.sfxHit(true);
        this.addShake(9);
        this.combat.startEncounter(en, true);
        void haptic('heavy');
        return;
      }
    }
  }

  interactNPC(npc: any) {
    if ('selfieId' in npc && npc.selfieId && !this.selfies.includes(npc.selfieId)) {
      this.selfies.push(npc.selfieId);
      this.followers += 95;
      this.addWorldText(npc.x, npc.y - 82, 'SELFIE +95 FOLLOWERS', '#38bdf8');
    }
    if ('mainQuestAdvanceFrom' in npc && typeof npc.mainQuestAdvanceFrom === 'number' && this.mainQuestStage === npc.mainQuestAdvanceFrom) {
      this.mainQuestStage++;
      sound.sfxQuest();
      const next = GAME_DB.mainQuests[Math.min(this.mainQuestStage, GAME_DB.mainQuests.length - 1)];
      this.onToast('Main quest updated', next.title, '#fde047');
    }
    const openShop = () => {
      if ('shopId' in npc && npc.shopId) this.onToast('__shop__' + npc.shopId, '', '');
    };
    if ('sideQuestId' in npc && npc.sideQuestId) {
      const sq = GAME_DB.sideQuests[npc.sideQuestId as keyof typeof GAME_DB.sideQuests];
      const st = this.sideQuestState[sq.id] || { status: 'not_started', count: 0 };
      if (st.status === 'not_started') {
        this.sideQuestState[sq.id] = { status: 'active', count: 0 };
        this.trackedSideQuestId = sq.id;
        sound.sfxQuest();
        this.onToast('New side quest', sq.title, '#38bdf8');
        this.onDialogue(npc.name, 'startLines' in npc ? [...npc.startLines] : [], openShop);
        return;
      }
      if (st.status === 'ready_turnin') {
        this.completeSideQuest(sq);
        this.onDialogue(npc.name, 'turnInLines' in npc ? [...npc.turnInLines] : [], openShop);
        return;
      }
      if (st.status === 'active') {
        this.onDialogue(npc.name, 'activeLines' in npc ? [...npc.activeLines] : [], openShop);
        return;
      }
    }
    this.onDialogue(npc.name, 'lines' in npc ? [...npc.lines] : ['...'], openShop);
  }

  handleQuestPickup(prop: { id: string; x: number; y: number; questId?: string; label?: string }) {
    if (!prop.questId) return;
    const sq = GAME_DB.sideQuests[prop.questId as keyof typeof GAME_DB.sideQuests];
    if (!sq) return;
    let st = this.sideQuestState[sq.id];
    if (!st || st.status === 'not_started') {
      st = { status: 'active', count: 0 };
      this.sideQuestState[sq.id] = st;
      this.trackedSideQuestId = sq.id;
    }
    if (st.status === 'completed' || st.status === 'ready_turnin') return;
    this.lootedProps[prop.id] = true;
    st.count = (st.count || 0) + 1;
    sound.sfxQuest();
    const needed = 'needCount' in sq ? sq.needCount || 1 : 1;
    if (st.count >= needed) {
      st.status = 'ready_turnin';
      this.addWorldText(prop.x, prop.y - 58, `RETURN TO ${sq.giver.toUpperCase()}`, '#4ade80');
      this.onToast('Objective complete', `Return to ${sq.giver}`, '#4ade80');
    } else {
      this.addWorldText(prop.x, prop.y - 58, `${prop.label || 'Found'} (${st.count}/${needed})`, '#38bdf8');
    }
  }

  completeSideQuest(sq: (typeof GAME_DB.sideQuests)[keyof typeof GAME_DB.sideQuests]) {
    const need = 'needCount' in sq ? sq.needCount || 1 : 1;
    this.sideQuestState[sq.id] = { status: 'completed', count: need };
    if (this.trackedSideQuestId === sq.id) this.trackedSideQuestId = null;
    this.gold += sq.rewardGold || 100;
    this.xp += sq.rewardXp || 100;
    this.scrap += ('rewardScrap' in sq ? sq.rewardScrap : 3) || 3;
    this.followers += 120;
    if ('rewardItem' in sq && sq.rewardItem) this.inventory[sq.rewardItem] = (this.inventory[sq.rewardItem] || 0) + 1;
    if ('unlockHeroes' in sq && sq.unlockHeroes) {
      sq.unlockHeroes.forEach((hid) => {
        if (!this.unlockedHeroes.includes(hid)) this.unlockedHeroes.push(hid);
      });
    }
    if ('unlockSummon' in sq && sq.unlockSummon && !this.unlockedSummons.includes(sq.unlockSummon)) {
      this.unlockedSummons.push(sq.unlockSummon);
    }
    sound.sfxQuest();
    this.checkLevelUp();
    this.onToast('Side quest complete', sq.rewardText, '#4ade80');
    void haptic('medium');
  }

  onCombatVictory(encounter: { id: string; mainQuestAdvanceFrom?: number; sideQuestCompleteReady?: string; isBoss?: boolean }, gold: number, xp: number, scrap: number) {
    this.defeatedEncounters[encounter.id] = true;
    this.enemyStates = this.enemyStates.filter((e) => e.id !== encounter.id);
    this.gold += gold;
    this.xp += xp;
    this.scrap += scrap;
    this.followers += 50;
    if (typeof encounter.mainQuestAdvanceFrom === 'number' && this.mainQuestStage <= encounter.mainQuestAdvanceFrom) {
      this.mainQuestStage = encounter.mainQuestAdvanceFrom + 1;
      sound.sfxQuest();
      const next = GAME_DB.mainQuests[Math.min(this.mainQuestStage, GAME_DB.mainQuests.length - 1)];
      this.onToast('Chapter complete', next.title, '#fde047');
    }
    if (encounter.sideQuestCompleteReady) {
      const sqId = encounter.sideQuestCompleteReady;
      const sq = GAME_DB.sideQuests[sqId as keyof typeof GAME_DB.sideQuests];
      const cur = this.sideQuestState[sqId];
      if (!cur || cur.status !== 'completed') {
        this.sideQuestState[sqId] = { status: 'ready_turnin', count: 1 };
        this.trackedSideQuestId = sqId;
        this.onToast(`${sq.title} target down`, `Return to ${sq.giver}`, '#38bdf8');
      }
    }
    this.checkLevelUp();
    const z = zoneOf(this.currentZoneId);
    sound.startMusic((z.music as 'town' | undefined) || 'town');
    if (encounter.id === 'enc_final_boss') {
      this.mainQuestStage = 6;
      if (!this.ownedWeapons.includes('reforged_stick')) {
        this.ownedWeapons.push('reforged_stick');
        this.equippedWeapon = 'reforged_stick';
      }
      this.onDialogue('The stick is reforged', [
        'You defeated Supreme Emperor Mitch-Chaos across all 7 districts.',
        'The Reforged Fractured Stick (+48 ATK) is yours. The open world stays open: finish the side quests, the nine heroes, and the three summons.'
      ]);
    } else {
      this.addWorldText(this.player.x, this.player.y - 70, `VICTORY +$${gold} +${xp} XP +${scrap} scrap`, '#4ade80');
    }
    void haptic('medium');
    this.save();
  }

  onCombatDefeat() {
    const z = zoneOf(this.currentZoneId);
    sound.startMusic((z.music as 'town' | undefined) || 'town');
    this.player.x = Math.max(180, this.player.x - 160);
    this.onDialogue('Mysterion', [
      'A hero does not stay down. The shops on Main Street and Jimbo\'s Guns in SoDoSoPa sell better weapons, artifacts, and revive tacos. Press E to ambush a patrol.'
    ]);
  }

  checkLevelUp() {
    let needed = this.level * 105;
    while (this.xp >= needed) {
      this.xp -= needed;
      this.level++;
      this.perkPoints++;
      needed = this.level * 105;
      sound.sfxQuest();
      this.addWorldText(this.player.x, this.player.y - 92, `LEVEL ${this.level} +1 PERK`, '#fde047');
    }
  }

  getEquippedWeapon() {
    return GAME_DB.gear.weapons.find((w) => w.id === this.equippedWeapon) || GAME_DB.gear.weapons[0];
  }

  getEquippedArtifact() {
    return GAME_DB.gear.artifacts.find((a) => a.id === this.equippedArtifact) || GAME_DB.gear.artifacts[0];
  }

  buy(kind: 'item' | 'weapon' | 'artifact', id: string) {
    if (kind === 'item') {
      const item = GAME_DB.items[id as keyof typeof GAME_DB.items];
      if (this.gold < item.cost) return;
      this.gold -= item.cost;
      this.inventory[id] = (this.inventory[id] || 0) + 1;
      sound.sfxCoin();
    } else if (kind === 'weapon') {
      const w = GAME_DB.gear.weapons.find((x) => x.id === id);
      if (!w || this.gold < w.cost || this.ownedWeapons.includes(id)) return;
      this.gold -= w.cost;
      this.ownedWeapons.push(id);
      this.equippedWeapon = id;
      sound.sfxCoin();
    } else {
      const a = GAME_DB.gear.artifacts.find((x) => x.id === id);
      if (!a || this.gold < a.cost || this.ownedArtifacts.includes(id)) return;
      this.gold -= a.cost;
      this.ownedArtifacts.push(id);
      this.equippedArtifact = id;
      sound.sfxCoin();
    }
  }

  craft(recipeId: string) {
    const recipe = GAME_DB.recipes.find((r) => r.id === recipeId);
    if (!recipe || this.scrap < recipe.scrapCost) return;
    this.scrap -= recipe.scrapCost;
    this.inventory[recipe.result] = (this.inventory[recipe.result] || 0) + recipe.qty;
    sound.sfxQuest();
    this.onToast('Crafted', recipe.desc, '#fde047');
  }

  upgradePerk(id: 'stickMastery' | 'fartPotency' | 'gridAgility') {
    const max = id === 'gridAgility' ? 3 : 5;
    if (this.perkPoints <= 0 || this.perks[id] >= max) return;
    this.perks[id]++;
    this.perkPoints--;
    sound.sfxCoin();
  }

  setParty(ids: string[]) {
    const unique = ids.filter((id, i) => this.unlockedHeroes.includes(id) && ids.indexOf(id) === i);
    if (unique.length === 3) this.party = unique;
  }

  getTracked() {
    if (this.trackedSideQuestId) {
      const sq = GAME_DB.sideQuests[this.trackedSideQuestId as keyof typeof GAME_DB.sideQuests];
      const st = this.sideQuestState[this.trackedSideQuestId];
      if (sq && st && st.status !== 'completed') {
        const dest = st.status === 'ready_turnin' ? sq.startZone : sq.targetZone;
        return {
          title: sq.title,
          desc: st.status === 'ready_turnin' ? `Return to ${sq.giver}` : sq.desc,
          targetZone: dest,
          targetX: undefined as number | undefined,
          targetY: undefined as number | undefined
        };
      }
    }
    const mq = GAME_DB.mainQuests[Math.min(this.mainQuestStage, GAME_DB.mainQuests.length - 1)];
    return { title: mq.title, desc: mq.desc, targetZone: mq.zone, targetX: mq.targetX, targetY: mq.targetY };
  }

  gps() {
    const cur = zoneOf(this.currentZoneId);
    const destId = this.customWaypointZone || this.getTracked().targetZone;
    if (!destId) return null;
    if (destId === this.currentZoneId) {
      const t = this.getTracked();
      const tx = t.targetX || cur.width * 0.55;
      const dx = tx - this.player.x;
      if (Math.abs(dx) < 110) return { label: 'Objective here', arrow: 'HERE' };
      return { label: 'Objective nearby', arrow: dx > 0 ? 'EAST' : 'WEST' };
    }
    const dest = zoneOf(destId);
    const dc = dest.mapCol - cur.mapCol;
    const dr = dest.mapRow - cur.mapRow;
    let dir = 'MAP';
    if (dr < 0 && cur.northZone) dir = 'NORTH';
    else if (dr > 0 && cur.southZone) dir = 'SOUTH';
    else if (dc > 0 && cur.eastZone) dir = 'EAST';
    else if (dc < 0 && cur.westZone) dir = 'WEST';
    else if (cur.eastZone) dir = 'EAST';
    else if (cur.northZone) dir = 'NORTH';
    else if (cur.southZone) dir = 'SOUTH';
    else if (cur.westZone) dir = 'WEST';
    return { label: dest.name, arrow: dir };
  }

  applyLook(look: KidLook) {
    this.look = look;
    this.customSuitColor = look.coat;
    saveLook(look);
  }

  get remotes() {
    return online.remotes.filter((r) => r.zone === this.currentZoneId);
  }

  classBonus(kind: 'atk' | 'hp' | 'move' | 'fart') {
    const c = this.look.className;
    if (kind === 'atk') return c === 'Fighter' ? 6 : 0;
    if (kind === 'hp') return c === 'Healer' ? 20 : 0;
    if (kind === 'move') return c === 'Thief' ? 1 : 0;
    return c === 'Mage' ? 15 : 0;
  }

  addShake(amount: number) {
    this.shake = Math.min(22, this.shake + amount);
  }
  triggerHitstop(duration: number) {
    this.hitstop = duration;
  }
  spawnFx(kind: string, col: number, row: number) {
    this.fx.push({ kind, col, row, x: 0, y: 0, life: 0.7 });
  }
  addWorldText(x: number, y: number, text: string, color = '#fff') {
    this.worldTexts.push({ x, y, text, color, life: 1.55 });
  }

  pollGamepad() {
    const empty = { x: 0, y: 0, sprint: false };
    if (!navigator.getGamepads) return empty;
    const gp = navigator.getGamepads()[0];
    if (!gp) return empty;
    const ax = Math.abs(gp.axes[0]) > 0.16 ? gp.axes[0] : 0;
    const ay = Math.abs(gp.axes[1]) > 0.16 ? gp.axes[1] : 0;
    const press = (i: number, key: keyof typeof this.gpLatch, fn: () => void) => {
      const down = !!gp.buttons[i]?.pressed;
      if (down && !this.gpLatch[key]) fn();
      this.gpLatch[key] = down;
    };
    press(0, 'a', () => {
      if (this.combat.active) this.combat.triggerQTEPress();
      else this.interact();
    });
    press(1, 'b', () => { if (!this.combat.active) this.triggerDash(); });
    press(3, 'y', () => this.toggleEra());
    press(8, 'sel', () => this.onToast('__map__', '', ''));
    press(9, 'start', () => this.onToast('__pause__', '', ''));
    return { x: ax, y: ay, sprint: !!(gp.buttons[5]?.pressed || gp.buttons[7]?.pressed) };
  }

  fixedUpdate(dt: number) {
    if (this.player.dashTimer > 0) this.player.dashTimer -= dt;
    if (this.player.dashCooldown > 0) this.player.dashCooldown -= dt;
    if (this.player.strikeTimer > 0) this.player.strikeTimer -= dt;
    if (this.player.fartWaveTimer > 0) this.player.fartWaveTimer -= dt;
    if (this.shiftFlash > 0) this.shiftFlash -= dt;
    if (this.combat.active || this.blocked() || !this.playing) return;
    this.timeOfDay = (this.timeOfDay + dt * 0.0035) % 1;
    const p = this.player;
    const z = zoneOf(this.currentZoneId);
    const gp = this.pollGamepad();
    let ix = 0;
    let iy = 0;
    if (this.keys['arrowleft'] || this.keys['a']) ix -= 1;
    if (this.keys['arrowright'] || this.keys['d']) ix += 1;
    if (this.keys['arrowup'] || this.keys['w']) iy -= 1;
    if (this.keys['arrowdown'] || this.keys['s']) iy += 1;
    if (Math.hypot(this.touch.x, this.touch.y) > 0.12) {
      ix = this.touch.x;
      iy = this.touch.y;
    } else if (Math.hypot(gp.x, gp.y) > 0.08) {
      ix = gp.x;
      iy = gp.y;
    }
    const mag = Math.hypot(ix, iy);
    if (mag > 1) { ix /= mag; iy /= mag; }
    const sprinting = !!this.keys['shift'] || gp.sprint || mag > 0.85;
    const maxSpeed = sprinting ? 355 : 245;
    const accel = 2950;
    const friction = 3450;
    if (p.dashTimer <= 0) {
      if (mag > 0.05) {
        const targetVx = ix * maxSpeed * Math.min(1, mag);
        const targetVy = iy * maxSpeed * Math.min(1, mag);
        p.vx += Math.sign(targetVx - p.vx) * Math.min(Math.abs(targetVx - p.vx), accel * dt);
        p.vy += Math.sign(targetVy - p.vy) * Math.min(Math.abs(targetVy - p.vy), accel * dt);
        if (Math.abs(ix) > 0.1) p.facing = ix > 0 ? 1 : -1;
        p.isMoving = true;
      } else {
        const cur = Math.hypot(p.vx, p.vy);
        if (cur > 0) {
          const drop = Math.min(cur, friction * dt);
          p.vx *= (cur - drop) / cur;
          p.vy *= (cur - drop) / cur;
        }
        p.isMoving = Math.hypot(p.vx, p.vy) > 12;
      }
    }
    p.x += p.vx * dt;
    this.collide(p, z, 'x');
    p.y += p.vy * dt;
    this.collide(p, z, 'y');
    const speedNow = Math.hypot(p.vx, p.vy);
    if (speedNow > 18) {
      this.stepAcc += dt * speedNow * 0.055;
      if (this.stepAcc > Math.PI) {
        this.stepAcc = 0;
        sound.sfxStep(!!z.is8Bit);
      }
      p.walkPhase += dt * speedNow * 0.055;
    }
    const crossRoadX = z.width * 0.5;
    if (p.x > z.width - 24 && z.eastZone) {
      this.loadZone(z.eastZone, 70, p.y);
      return;
    }
    if (p.x < 24 && z.westZone) {
      const dest = zoneOf(z.westZone);
      this.loadZone(z.westZone, dest.width - 75, p.y);
      return;
    }
    if (z.northZone && p.y < 452 && Math.abs(p.x - crossRoadX) < 185) {
      const dest = zoneOf(z.northZone);
      this.loadZone(z.northZone, dest.width * 0.5, dest.height - 95);
      return;
    }
    if (z.southZone && p.y > z.height - 52 && Math.abs(p.x - crossRoadX) < 220) {
      const dest = zoneOf(z.southZone);
      this.loadZone(z.southZone, dest.width * 0.5, 495);
      return;
    }
    p.x = Math.max(30, Math.min(z.width - 30, p.x));
    const minY = z.northZone && Math.abs(p.x - crossRoadX) < 175 ? 430 : 458;
    const maxY = z.southZone && Math.abs(p.x - crossRoadX) < 210 ? z.height - 35 : z.height - 62;
    p.y = Math.max(minY, Math.min(maxY, p.y));
    if (Math.hypot(p.x - this.trail[0].x, p.y - this.trail[0].y) > 8) {
      this.trail.unshift({ x: p.x, y: p.y, facing: p.facing });
      if (this.trail.length > 60) this.trail.pop();
    }
    this.followersPos.forEach((f, idx) => {
      const node = this.trail[Math.min(this.trail.length - 1, (idx + 1) * 14)];
      const dx = node.x - f.x;
      const dy = node.y - f.y;
      if (Math.hypot(dx, dy) > 4) {
        f.x += dx * Math.min(1, dt * 11);
        f.y += dy * Math.min(1, dt * 11);
        if (Math.abs(dx) > 1.5) f.facing = dx > 0 ? 1 : -1;
        f.phase += dt * 13;
      }
    });
    for (const en of this.enemyStates) {
      if (en.stunTimer > 0) {
        en.stunTimer -= dt;
        continue;
      }
      en.curX += en.dir * 84 * dt;
      en.walkPhase += dt * 8;
      if (en.curX > en.x + en.patrolRange) en.dir = -1;
      if (en.curX < en.x - en.patrolRange) en.dir = 1;
      if (Math.hypot(en.curX - p.x, en.curY - p.y) < 38) {
        this.combat.startEncounter(en, p.dashTimer > 0);
        void haptic('medium');
        return;
      }
    }
    for (const npc of z.npcs) {
      let step = this.stroll[npc.id];
      if (!step) {
        step = { ox: 0, oy: 0, phase: (npc.x % 9) * 0.4 };
        this.stroll[npc.id] = step;
      }
      step.phase += dt;
      step.ox = Math.sin(step.phase * 0.65) * 42;
      step.oy = Math.cos(step.phase * 0.4) * 16;
    }
  }

  collide(p: Game['player'], zone: ReturnType<typeof zoneOf>, axis: 'x' | 'y') {
    const cross = zone.width * 0.5;
    for (const b of zone.buildings) {
      if (zone.northZone && Math.abs(b.x + b.w * 0.5 - cross) < 110) continue;
      const rx = b.x;
      const ry = b.y + 40;
      const rw = b.w;
      const rh = b.h - 32;
      if (p.x + p.radius > rx && p.x - p.radius < rx + rw && p.y + p.radius > ry && p.y - p.radius < ry + rh) {
        if (axis === 'x') {
          if (p.vx > 0) p.x = rx - p.radius;
          else if (p.vx < 0) p.x = rx + rw + p.radius;
          p.vx = 0;
        } else {
          if (p.vy > 0) p.y = ry - p.radius;
          else if (p.vy < 0) p.y = ry + rh + p.radius;
          p.vy = 0;
        }
      }
    }
  }

  update(dt: number) {
    if (this.hitstop > 0) {
      this.hitstop -= dt;
      return;
    }
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 18);
    for (let i = this.worldTexts.length - 1; i >= 0; i--) {
      this.worldTexts[i].life -= dt;
      this.worldTexts[i].y -= 18 * dt;
      if (this.worldTexts[i].life <= 0) this.worldTexts.splice(i, 1);
    }
    for (let i = this.fx.length - 1; i >= 0; i--) {
      this.fx[i].life -= dt;
      if (this.fx[i].life <= 0) this.fx.splice(i, 1);
    }
    if (this.combat.active) this.combat.update(dt);
  }
}

declare global {
  interface Window {
    NexusDesktopAPI?: { platform: string; saveToDisk: (json: string) => Promise<unknown> };
  }
}
