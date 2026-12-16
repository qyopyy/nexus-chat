import { GAME_DB } from './data/db';
import { sound } from './audio';
import { haptic } from './haptics';
import type { Game } from './sim';

type Ability = {
  id: string;
  name: string;
  dmg: number;
  pattern: string;
  push: number;
  status: string | null;
  desc: string;
  isHeal?: boolean;
};

export type Unit = {
  uid: string;
  id: string;
  team: 'ally' | 'enemy';
  name: string;
  maxHp: number;
  hp: number;
  atk: number;
  atkBonus: number;
  speed: number;
  moveRange: number;
  col: number;
  row: number;
  shield: number;
  statuses: string[];
  hurtFlash: number;
  isBoss?: boolean;
  is8Bit?: boolean;
};

export type Qte = {
  type: 'attack' | 'defend';
  progress: number;
  speed: number;
  windowStart: number;
  windowEnd: number;
  label: string;
  resolved: boolean;
  onComplete: (grade: string) => void;
};

export type Floater = { col: number; row: number; text: string; color: string; life: number; yoff: number };

type Encounter = {
  id: string;
  label: string;
  roster: { id: string; name: string; hp: number; atk: number; col: number; row: number; isBoss?: boolean }[];
  rewardGold?: number;
  rewardScrap?: number;
  isBoss?: boolean;
  mainQuestAdvanceFrom?: number;
  sideQuestCompleteReady?: string;
};

export class Combat {
  active = false;
  cols = 6;
  rows = 3;
  units: Unit[] = [];
  turnQueue: Unit[] = [];
  currentUnit: Unit | null = null;
  selectedAbility: Ability | null = null;
  hasMovedThisTurn = false;
  usedItemThisTurn = false;
  usedSummonThisBattle = false;
  hoverTile: { col: number; row: number } | null = null;
  fartMeter = 35;
  qte: Qte | null = null;
  floaters: Floater[] = [];
  encounter: Encounter | null = null;
  timeFartActive = 0;
  summonBanner: { text: string; timer: number } | null = null;
  private timers: number[] = [];

  constructor(private game: Game) {}

  private later(ms: number, fn: () => void) {
    const id = window.setTimeout(fn, ms);
    this.timers.push(id);
  }

  clearTimers() {
    this.timers.forEach((id) => clearTimeout(id));
    this.timers = [];
  }

  startEncounter(encounter: Encounter, isAmbush = false) {
    this.clearTimers();
    this.active = true;
    this.encounter = encounter;
    this.units = [];
    this.floaters = [];
    this.qte = null;
    this.timeFartActive = 0;
    this.usedSummonThisBattle = false;
    this.summonBanner = null;
    const weaponAtk = this.game.getEquippedWeapon().atk;
    const artifactHp = this.game.getEquippedArtifact().hp;
    const perkAtk = (this.game.perks.stickMastery || 0) * 6;
    const perkMove = (this.game.perks.gridAgility || 0) >= 1 ? 1 : 0;
    const starts = [
      { col: 1, row: 1 },
      { col: 0, row: 0 },
      { col: 0, row: 2 }
    ];
    this.game.party.slice(0, 3).forEach((heroId, idx) => {
      const hData = GAME_DB.heroes[heroId as keyof typeof GAME_DB.heroes];
      const maxHp = hData.hp + artifactHp + (this.game.level - 1) * 20 + (heroId === 'newkid' ? this.game.classBonus('hp') : 0);
      this.units.push({
        uid: 'hero_' + heroId,
        id: heroId,
        team: 'ally',
        name: hData.baseName,
        maxHp,
        hp: maxHp,
        atk: 0,
        atkBonus: weaponAtk + perkAtk + (this.game.level - 1) * 4 + (heroId === 'newkid' ? this.game.classBonus('atk') : 0),
        speed: hData.speed,
        moveRange: hData.moveRange + perkMove + (heroId === 'newkid' ? this.game.classBonus('move') : 0),
        col: starts[idx].col,
        row: starts[idx].row,
        shield: isAmbush ? 32 : 0,
        statuses: isAmbush ? ['shield'] : [],
        hurtFlash: 0
      });
    });
    const isZone8Bit = !!(GAME_DB.zones as Record<string, { is8Bit?: boolean }>)[this.game.currentZoneId]?.is8Bit;
    encounter.roster.forEach((e, idx) => {
      const startHp = isAmbush ? Math.max(15, Math.floor(e.hp * 0.82)) : e.hp;
      this.units.push({
        uid: 'enemy_' + idx,
        id: e.id,
        team: 'enemy',
        name: e.name,
        maxHp: e.hp,
        hp: startHp,
        atk: e.atk,
        atkBonus: 0,
        speed: 11 - idx,
        moveRange: 2,
        col: Math.min(5, Math.max(2, e.col)),
        row: Math.min(2, Math.max(0, e.row)),
        shield: 0,
        statuses: [],
        hurtFlash: 0,
        isBoss: !!e.isBoss,
        is8Bit: isZone8Bit
      });
    });
    sound.startMusic(isZone8Bit ? 'canada_8bit' : this.game.era === 'hero' ? 'combat_hero' : 'combat_fantasy');
    const fartFloor = 35 + this.game.classBonus('fart');
    if (this.fartMeter < fartFloor) this.fartMeter = fartFloor;
    if (isAmbush) {
      this.addPopup(3, 1, 'AMBUSH! -18% HP + SHIELD', '#facc15');
      this.fartMeter = Math.min(100, this.fartMeter + 22);
      void haptic('medium');
    }
    this.buildTurnQueue();
    this.nextTurn();
  }

  unitAt(col: number, row: number) {
    return this.units.find((u) => u.hp > 0 && u.col === col && u.row === row) || null;
  }

  buildTurnQueue() {
    this.turnQueue = this.units.filter((u) => u.hp > 0).sort((a, b) => b.speed - a.speed);
  }

  nextTurn(): void {
    if (!this.active) return;
    if (this.checkVictoryOrDefeat()) return;
    this.turnQueue = this.turnQueue.filter((u) => u.hp > 0);
    if (this.turnQueue.length === 0) this.buildTurnQueue();
    this.currentUnit = this.turnQueue.shift() || null;
    if (!this.currentUnit || this.currentUnit.hp <= 0) return this.nextTurn();
    this.applyTurnStartStatuses(this.currentUnit);
    if (this.currentUnit.hp <= 0) {
      if (this.checkVictoryOrDefeat()) return;
      return this.nextTurn();
    }
    if (this.currentUnit.team === 'enemy' && this.timeFartActive > 0) {
      this.timeFartActive--;
      this.addPopup(this.currentUnit.col, this.currentUnit.row, 'TIMEFART FROZEN', '#c084fc');
      this.later(520, () => this.nextTurn());
      return;
    }
    this.hasMovedThisTurn = false;
    this.usedItemThisTurn = false;
    if (this.currentUnit.team === 'ally') {
      this.selectedAbility = this.getUnitAbilities(this.currentUnit)[0] || null;
    } else {
      this.selectedAbility = null;
      const enemy = this.currentUnit;
      this.later(620, () => this.runEnemyAI(enemy));
    }
  }

  applyTurnStartStatuses(u: Unit) {
    if (!u.statuses.length) return;
    let dot = 0;
    const labels: string[] = [];
    if (u.statuses.includes('burn')) { dot += 14; labels.push('BURN -14'); }
    if (u.statuses.includes('bleed')) { dot += 12; labels.push('BLEED -12'); }
    if (u.statuses.includes('gross')) { dot += 13; labels.push('GROSS -13'); }
    if (u.statuses.includes('shock')) { dot += 10; labels.push('SHOCK -10'); }
    if (dot > 0) {
      u.hp = Math.max(0, u.hp - dot);
      u.hurtFlash = 0.22;
      this.addPopup(u.col, u.row, labels.join(' '), '#fb923c');
      sound.sfxHit(false);
    }
    u.statuses = u.shield > 0 ? ['shield'] : [];
  }

  getUnitAbilities(u: Unit): Ability[] {
    const h = GAME_DB.heroes[u.id as keyof typeof GAME_DB.heroes];
    if (!h) return [];
    return (this.game.era === 'hero' ? h.hero.abilities : h.fantasy.abilities) as Ability[];
  }

  canMoveTo(u: Unit, col: number, row: number) {
    if (this.hasMovedThisTurn) return false;
    if (col < 0 || col >= this.cols || row < 0 || row >= this.rows) return false;
    if (this.unitAt(col, row)) return false;
    const dist = Math.abs(u.col - col) + Math.abs(u.row - row);
    return dist > 0 && dist <= u.moveRange;
  }

  getAffectedTiles(u: Unit, ability: Ability, targetCol: number, targetRow: number) {
    const tiles: { col: number; row: number }[] = [];
    const dir = u.team === 'ally' ? 1 : -1;
    if (ability.pattern === 'melee') {
      if (Math.abs(targetCol - u.col) <= 1 && Math.abs(targetRow - u.row) <= 1 && !(targetCol === u.col && targetRow === u.row)) {
        tiles.push({ col: targetCol, row: targetRow });
      }
    } else if (ability.pattern === 'line3') {
      if (targetRow === u.row && (targetCol - u.col) * dir > 0 && Math.abs(targetCol - u.col) <= 3) {
        for (let i = 1; i <= 3; i++) {
          const c = u.col + dir * i;
          if (c >= 0 && c < this.cols) tiles.push({ col: c, row: u.row });
        }
      }
    } else if (ability.pattern === 'line_full') {
      if (targetRow === u.row && (targetCol - u.col) * dir > 0) {
        for (let c = u.col + dir; c >= 0 && c < this.cols; c += dir) tiles.push({ col: c, row: u.row });
      }
    } else if (ability.pattern === 'ranged') {
      const dist = Math.abs(targetCol - u.col) + Math.abs(targetRow - u.row);
      if (dist >= 1 && dist <= 4) tiles.push({ col: targetCol, row: targetRow });
    } else if (ability.pattern === 'cross') {
      const dist = Math.abs(targetCol - u.col) + Math.abs(targetRow - u.row);
      if (dist >= 1 && dist <= 4) {
        [
          { col: targetCol, row: targetRow },
          { col: targetCol + 1, row: targetRow },
          { col: targetCol - 1, row: targetRow },
          { col: targetCol, row: targetRow + 1 },
          { col: targetCol, row: targetRow - 1 }
        ].forEach((p) => {
          if (p.col >= 0 && p.col < this.cols && p.row >= 0 && p.row < this.rows) tiles.push(p);
        });
      }
    } else if (ability.pattern === 'leap') {
      const occupant = this.unitAt(targetCol, targetRow);
      if (occupant && occupant.team !== u.team) tiles.push({ col: targetCol, row: targetRow });
    } else if (ability.pattern === 'all_allies') {
      this.units.filter((a) => a.hp > 0 && a.team === u.team).forEach((a) => tiles.push({ col: a.col, row: a.row }));
    }
    return tiles;
  }

  clickTile(col: number, row: number) {
    if (!this.active || this.qte) {
      if (this.qte) this.triggerQTEPress();
      return;
    }
    if (!this.currentUnit || this.currentUnit.team !== 'ally') return;
    const tile = { col, row };
    if (this.selectedAbility) {
      const affected = this.getAffectedTiles(this.currentUnit, this.selectedAbility, col, row);
      const hasValid = affected.some((t) => {
        const occ = this.unitAt(t.col, t.row);
        if (!occ) return false;
        return this.selectedAbility!.isHeal ? occ.team === 'ally' : occ.team === 'enemy';
      });
      if (hasValid) {
        this.beginPlayerAbility(this.currentUnit, this.selectedAbility, tile, affected);
        return;
      }
    }
    if (this.canMoveTo(this.currentUnit, col, row)) {
      this.currentUnit.col = col;
      this.currentUnit.row = row;
      this.hasMovedThisTurn = true;
      sound.sfxStep();
    }
  }

  beginPlayerAbility(attacker: Unit, ability: Ability, clickedTile: { col: number; row: number }, affected: { col: number; row: number }[]) {
    this.qte = {
      type: 'attack',
      progress: 0,
      speed: 1.32,
      windowStart: 0.64,
      windowEnd: 0.91,
      label: 'TAP / SPACE',
      resolved: false,
      onComplete: (grade) => this.executePlayerAbility(attacker, ability, clickedTile, affected, grade)
    };
  }

  triggerQTEPress() {
    if (!this.qte || this.qte.resolved) return;
    this.qte.resolved = true;
    const p = this.qte.progress;
    let grade = 'normal';
    if (p >= this.qte.windowStart && p <= this.qte.windowEnd) grade = 'perfect';
    else if (p >= this.qte.windowStart - 0.14 && p <= this.qte.windowEnd + 0.07) grade = 'good';
    const cb = this.qte.onComplete;
    this.qte = null;
    cb(grade);
  }

  executePlayerAbility(attacker: Unit, ability: Ability, clickedTile: { col: number; row: number }, affectedTiles: { col: number; row: number }[], grade: string) {
    if (!this.active) return;
    if (ability.pattern === 'leap') {
      const landingCols = [clickedTile.col - 1, clickedTile.col + 1];
      for (const lc of landingCols) {
        if (lc >= 0 && lc < this.cols && !this.unitAt(lc, clickedTile.row)) {
          attacker.col = lc;
          attacker.row = clickedTile.row;
          break;
        }
      }
    }
    const mult = grade === 'perfect' ? 1.58 : grade === 'good' ? 1.22 : 1.0;
    const gradeLabel = grade === 'perfect' ? 'PERFECT ' : grade === 'good' ? 'GOOD ' : '';
    if (ability.isHeal) {
      sound.sfxShift(true);
      affectedTiles.forEach((t) => {
        const ally = this.unitAt(t.col, t.row);
        if (ally && ally.team === 'ally') {
          const healAmt = Math.round((ability.dmg + attacker.atkBonus * 0.5) * mult);
          ally.hp = Math.min(ally.maxHp, ally.hp + healAmt);
          ally.shield = Math.max(ally.shield, Math.round(24 * mult));
          if (!ally.statuses.includes('shield')) ally.statuses.push('shield');
          this.addPopup(ally.col, ally.row, `${gradeLabel}+${healAmt} HP`, '#34d399');
        }
      });
    } else {
      sound.sfxHit(grade === 'perfect');
      this.game.addShake(grade === 'perfect' ? 12 : 5);
      if (grade === 'perfect') {
        this.game.triggerHitstop(0.07);
        void haptic('heavy');
      }
      this.game.spawnFx(ability.status || 'hit', clickedTile.col, clickedTile.row);
      const targets: Unit[] = [];
      affectedTiles.forEach((t) => {
        const enemy = this.unitAt(t.col, t.row);
        if (enemy && enemy.team === 'enemy' && !targets.includes(enemy)) targets.push(enemy);
      });
      targets.forEach((enemy) => {
        const raw = Math.round((ability.dmg + attacker.atkBonus) * mult);
        this.dealDamage(enemy, raw, gradeLabel, grade === 'perfect' ? '#fde047' : '#f87171');
        if (ability.status && (grade === 'perfect' || grade === 'good') && !enemy.statuses.includes(ability.status)) {
          enemy.statuses.push(ability.status);
        }
        if (ability.push && enemy.hp > 0) this.applyKnockback(enemy, ability.push);
      });
    }
    const fartBonus = (this.game.perks.fartPotency || 0) * 6;
    this.fartMeter = Math.min(100, this.fartMeter + (grade === 'perfect' ? 25 : 15) + fartBonus);
    this.later(640, () => this.nextTurn());
  }

  applyKnockback(unit: Unit, steps: number) {
    const dir = unit.team === 'enemy' ? 1 : -1;
    const bonusCollision = (this.game.perks.gridAgility || 0) * 8;
    for (let s = 0; s < Math.abs(steps); s++) {
      const nextCol = unit.col + dir;
      if (nextCol < 0 || nextCol >= this.cols) {
        const wallDmg = 20 + bonusCollision;
        unit.hp = Math.max(0, unit.hp - wallDmg);
        this.game.addShake(8);
        this.addPopup(unit.col, unit.row, `WALL -${wallDmg}`, '#c084fc');
        break;
      }
      const blocker = this.unitAt(nextCol, unit.row);
      if (blocker) {
        const colDmg = 24 + bonusCollision;
        unit.hp = Math.max(0, unit.hp - colDmg);
        blocker.hp = Math.max(0, blocker.hp - colDmg);
        blocker.hurtFlash = 0.25;
        this.game.addShake(10);
        this.addPopup(blocker.col, blocker.row, `SLAM -${colDmg}`, '#38bdf8');
        break;
      }
      unit.col = nextCol;
    }
  }

  dealDamage(target: Unit, amount: number, prefix = '', color = '#f87171') {
    let dmg = amount;
    if (target.shield > 0) {
      const absorbed = Math.min(target.shield, dmg);
      target.shield -= absorbed;
      dmg -= absorbed;
      if (target.shield <= 0) target.statuses = target.statuses.filter((s) => s !== 'shield');
    }
    target.hp = Math.max(0, target.hp - dmg);
    target.hurtFlash = 0.26;
    this.addPopup(target.col, target.row, `${prefix}-${dmg}`, color);
  }

  useUltimate(type: 'nagasaki' | 'time') {
    if (!this.active || this.fartMeter < 100 || !this.currentUnit || this.currentUnit.team !== 'ally' || this.qte) return;
    this.fartMeter = 0;
    const perkDmg = (this.game.perks.fartPotency || 0) * 14;
    void haptic('heavy');
    if (type === 'nagasaki') {
      sound.sfxFart(true);
      this.game.addShake(18);
      this.game.spawnFx('fart', 3, 1);
      this.units.filter((u) => u.hp > 0 && u.team === 'enemy').forEach((e) => {
        this.dealDamage(e, 72 + this.game.level * 8 + perkDmg, 'NAGASAKI ', '#a3e635');
        if (!e.statuses.includes('gross')) e.statuses.push('gross');
        this.applyKnockback(e, 1);
      });
    } else {
      sound.sfxTimeFart();
      this.game.addShake(12);
      this.timeFartActive = this.units.filter((u) => u.hp > 0 && u.team === 'enemy').length;
      this.addPopup(2, 1, 'TIMEFART: ENEMIES SKIP A TURN', '#e879f9');
      this.units.filter((u) => u.hp > 0 && u.team === 'enemy').forEach((e) => {
        this.dealDamage(e, 36 + perkDmg, 'CHRONO ', '#e879f9');
      });
    }
    this.later(450, () => {
      if (!this.checkVictoryOrDefeat()) this.nextTurn();
    });
  }

  useSummon(summonId: string) {
    if (!this.active || this.usedSummonThisBattle || !this.currentUnit || this.currentUnit.team !== 'ally' || this.qte) return;
    if (!this.game.unlockedSummons.includes(summonId)) return;
    const sum = GAME_DB.summons[summonId as keyof typeof GAME_DB.summons];
    if (!sum) return;
    this.usedSummonThisBattle = true;
    this.summonBanner = { text: `SUMMON: ${sum.name}`, timer: 1.8 };
    sound.sfxQuest();
    this.game.addShake(16);
    void haptic('heavy');
    this.units.filter((u) => u.hp > 0 && u.team === 'enemy').forEach((e) => {
      this.dealDamage(e, sum.dmg + this.game.level * 6, 'SUMMON ', '#fde047');
      if ('status' in sum && sum.status && !e.statuses.includes(sum.status)) e.statuses.push(sum.status);
    });
    if ('healAllies' in sum && sum.healAllies) {
      const heal = sum.healAllies;
      this.units.filter((u) => u.hp > 0 && u.team === 'ally').forEach((a) => {
        a.hp = Math.min(a.maxHp, a.hp + heal);
        a.shield = Math.max(a.shield, 35);
        this.addPopup(a.col, a.row, `MIRACLE +${heal}`, '#4ade80');
      });
    }
    this.later(500, () => {
      if (!this.checkVictoryOrDefeat()) this.nextTurn();
    });
  }

  useItem(itemId: string) {
    if (!this.active || !this.currentUnit || this.currentUnit.team !== 'ally' || this.usedItemThisTurn || this.qte) return;
    const count = this.game.inventory[itemId] || 0;
    if (count <= 0) return;
    const item = GAME_DB.items[itemId as keyof typeof GAME_DB.items];
    this.game.inventory[itemId]--;
    this.usedItemThisTurn = true;
    sound.sfxCoin();
    if ('revive' in item && item.revive) {
      const ko = this.units.find((u) => u.team === 'ally' && u.hp <= 0);
      if (ko) {
        ko.hp = Math.min(ko.maxHp, item.heal);
        this.addPopup(ko.col, ko.row, `REVIVED +${item.heal}`, '#4ade80');
      } else if (this.currentUnit) {
        this.currentUnit.hp = Math.min(this.currentUnit.maxHp, this.currentUnit.hp + item.heal);
        this.addPopup(this.currentUnit.col, this.currentUnit.row, `+${item.heal} HP`, '#4ade80');
      }
    } else if (this.currentUnit) {
      this.currentUnit.hp = Math.min(this.currentUnit.maxHp, this.currentUnit.hp + item.heal);
      this.addPopup(this.currentUnit.col, this.currentUnit.row, `+${item.heal} HP`, '#4ade80');
    }
    this.fartMeter = Math.min(100, this.fartMeter + (item.fart || 15));
  }

  runEnemyAI(enemy: Unit) {
    if (!this.active || enemy.hp <= 0) return this.nextTurn();
    const living = this.units.filter((u) => u.team === 'ally' && u.hp > 0);
    if (!living.length) return this.checkVictoryOrDefeat();
    living.sort((a, b) => Math.abs(a.col - enemy.col) + Math.abs(a.row - enemy.row) - (Math.abs(b.col - enemy.col) + Math.abs(b.row - enemy.row)));
    const target = living[0];
    let best = { col: enemy.col, row: enemy.row };
    let bestScore = 999;
    for (let c = 0; c < this.cols; c++) {
      for (let r = 0; r < this.rows; r++) {
        const distMove = Math.abs(c - enemy.col) + Math.abs(r - enemy.row);
        if (distMove <= enemy.moveRange && (!this.unitAt(c, r) || (c === enemy.col && r === enemy.row))) {
          const distTarget = Math.abs(c - (target.col + 1)) + Math.abs(r - target.row) * 1.5;
          if (distTarget < bestScore) {
            bestScore = distTarget;
            best = { col: c, row: r };
          }
        }
      }
    }
    enemy.col = best.col;
    enemy.row = best.row;
    this.later(350, () => {
      if (!this.active) return;
      this.qte = {
        type: 'defend',
        progress: 0,
        speed: 1.38,
        windowStart: 0.63,
        windowEnd: 0.9,
        label: 'BLOCK',
        resolved: false,
        onComplete: (grade) => {
          const mult = grade === 'perfect' ? 0.34 : grade === 'good' ? 0.66 : 1.0;
          const dmg = Math.max(4, Math.round(enemy.atk * mult));
          const prefix = grade === 'perfect' ? 'PERFECT BLOCK ' : grade === 'good' ? 'BLOCKED ' : '';
          sound.sfxHit(grade !== 'perfect');
          this.game.addShake(grade === 'perfect' ? 3 : 8);
          this.dealDamage(target, dmg, prefix, grade === 'perfect' ? '#60a5fa' : '#f87171');
          if (grade === 'perfect') {
            this.fartMeter = Math.min(100, this.fartMeter + 18);
            this.dealDamage(enemy, 16 + this.game.level * 2, 'RIPOSTE ', '#a3e635');
            void haptic('medium');
          }
          this.later(540, () => this.nextTurn());
        }
      };
    });
  }

  checkVictoryOrDefeat() {
    const alliesAlive = this.units.some((u) => u.team === 'ally' && u.hp > 0);
    const enemiesAlive = this.units.some((u) => u.hp > 0 && u.team === 'enemy');
    if (!enemiesAlive && this.encounter) {
      this.active = false;
      this.qte = null;
      this.clearTimers();
      const gold = this.encounter.rewardGold || 65;
      const xp = this.encounter.isBoss ? 240 : 75;
      const scrap = this.encounter.rewardScrap || 3;
      this.game.onCombatVictory(this.encounter, gold, xp, scrap);
      return true;
    }
    if (!alliesAlive) {
      this.active = false;
      this.qte = null;
      this.clearTimers();
      this.game.onCombatDefeat();
      return true;
    }
    return false;
  }

  addPopup(col: number, row: number, text: string, color: string) {
    this.floaters.push({ col, row, text, color, life: 1.4, yoff: 0 });
  }

  update(dt: number) {
    if (!this.active) return;
    if (this.summonBanner) {
      this.summonBanner.timer -= dt;
      if (this.summonBanner.timer <= 0) this.summonBanner = null;
    }
    this.units.forEach((u) => {
      if (u.hurtFlash > 0) u.hurtFlash = Math.max(0, u.hurtFlash - dt);
    });
    if (this.qte && !this.qte.resolved) {
      this.qte.progress += dt * this.qte.speed;
      if (this.qte.progress >= 1.02) {
        this.qte.resolved = true;
        const cb = this.qte.onComplete;
        this.qte = null;
        cb('miss');
      }
    }
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const ft = this.floaters[i];
      ft.yoff += 28 * dt;
      ft.life -= dt;
      if (ft.life <= 0) this.floaters.splice(i, 1);
    }
  }
}
