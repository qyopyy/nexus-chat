class HybridCombatEngine {
  constructor(game) {
    this.game = game;
    this.active = false;
    this.cols = 6;
    this.rows = 3;
    this.units = [];
    this.turnQueue = [];
    this.currentUnit = null;
    this.selectedAbility = null;
    this.hasMovedThisTurn = false;
    this.usedItemThisTurn = false;
    this.usedSummonThisBattle = false;
    this.hoverTile = null;
    this.fartMeter = 35;
    this.qte = null;
    this.floatingTexts = [];
    this.encounterRef = null;
    this.timeFartActive = 0;
    this.summonBanner = null;
  }

  startEncounter(encounter, isAmbush = false) {
    this.active = true;
    this.encounterRef = encounter;
    this.units = [];
    this.floatingTexts = [];
    this.qte = null;
    this.timeFartActive = 0;
    this.usedSummonThisBattle = false;
    this.summonBanner = null;

    const weaponAtk = this.game.getEquippedWeapon().atk;
    const artifactHp = this.game.getEquippedArtifact().hp;
    const perkAtk = (this.game.perks.stickMastery || 0) * 6;
    const perkMove = (this.game.perks.gridAgility || 0) >= 1 ? 1 : 0;

    const startPositions = [
      { col: 1, row: 1 },
      { col: 0, row: 0 },
      { col: 0, row: 2 }
    ];
    this.game.party.forEach((heroId, idx) => {
      const hData = window.GAME_DB.heroes[heroId];
      const maxHp = hData.hp + artifactHp + (this.game.level - 1) * 20;
      this.units.push({
        uid: 'hero_' + heroId,
        id: heroId,
        team: 'ally',
        name: hData.baseName,
        maxHp,
        hp: maxHp,
        atkBonus: weaponAtk + perkAtk + (this.game.level - 1) * 4,
        speed: hData.speed,
        moveRange: hData.moveRange + perkMove,
        col: startPositions[idx].col,
        row: startPositions[idx].row,
        visualX: 0,
        visualY: 0,
        shield: isAmbush ? 32 : 0,
        statuses: isAmbush ? ['shield'] : [],
        hurtFlash: 0,
        era: this.game.era
      });
    });

    const isZone8Bit = !!window.GAME_DB.zones[this.game.currentZoneId].is8Bit;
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
        speed: 11 - idx,
        moveRange: 2,
        col: Math.min(5, Math.max(2, e.col)),
        row: Math.min(2, Math.max(0, e.row)),
        visualX: 0,
        visualY: 0,
        shield: 0,
        statuses: [],
        hurtFlash: 0,
        isBoss: !!e.isBoss,
        is8Bit: isZone8Bit,
        era: 'hero'
      });
    });

    this.syncVisualCoords(true);
    window.Sound.startMusic(isZone8Bit ? 'canada_8bit' : (this.game.era === 'hero' ? 'combat_hero' : 'combat_fantasy'));

    if (isAmbush) {
      this.addPopup(3, 1, '⚡ AMBUSH! -18% ENEMY HP + PARTY SHIELD!', '#facc15');
      this.fartMeter = Math.min(100, this.fartMeter + 22);
    }

    this.buildTurnQueue();
    this.nextTurn();
    this.game.ui.renderCombatHUD();
  }

  getGridMetrics(canvasW, canvasH) {
    const gridW = Math.min(canvasW * 0.84, 880);
    const gridH = Math.min(canvasH * 0.42, 275);
    const startX = (canvasW - gridW) * 0.5;
    const startY = canvasH * 0.41;
    const cellW = gridW / this.cols;
    const cellH = gridH / this.rows;
    return { startX, startY, gridW, gridH, cellW, cellH };
  }

  tileToScreen(col, row) {
    const m = this.getGridMetrics(this.game.logicalW, this.game.logicalH);
    const perspectiveOffset = (row - 1) * 14;
    return {
      x: m.startX + col * m.cellW + m.cellW * 0.5 + perspectiveOffset * (col - 2.5) * 0.18,
      y: m.startY + row * m.cellH + m.cellH * 0.72
    };
  }

  screenToTile(sx, sy) {
    const m = this.getGridMetrics(this.game.logicalW, this.game.logicalH);
    if (sy < m.startY - 25 || sy > m.startY + m.gridH + 20) return null;
    const row = Math.floor((sy - m.startY) / m.cellH);
    if (row < 0 || row >= this.rows) return null;
    const col = Math.floor((sx - m.startX) / m.cellW);
    if (col < 0 || col >= this.cols) return null;
    return { col, row };
  }

  syncVisualCoords(instant = false) {
    this.units.forEach((u) => {
      const pos = this.tileToScreen(u.col, u.row);
      if (instant || (!u.visualX && !u.visualY)) {
        u.visualX = pos.x;
        u.visualY = pos.y;
      } else {
        u.visualX += (pos.x - u.visualX) * 0.24;
        u.visualY += (pos.y - u.visualY) * 0.24;
      }
    });
  }

  unitAt(col, row) {
    return this.units.find((u) => u.hp > 0 && u.col === col && u.row === row) || null;
  }

  buildTurnQueue() {
    this.turnQueue = this.units
      .filter((u) => u.hp > 0)
      .sort((a, b) => b.speed - a.speed);
  }

  nextTurn() {
    if (this.checkVictoryOrDefeat()) return;

    this.turnQueue = this.turnQueue.filter((u) => u.hp > 0);
    if (this.turnQueue.length === 0) {
      this.buildTurnQueue();
    }
    this.currentUnit = this.turnQueue.shift();
    if (!this.currentUnit || this.currentUnit.hp <= 0) {
      return this.nextTurn();
    }

    this.applyTurnStartStatuses(this.currentUnit);
    if (this.currentUnit.hp <= 0) {
      if (this.checkVictoryOrDefeat()) return;
      return this.nextTurn();
    }

    if (this.currentUnit.team === 'enemy' && this.timeFartActive > 0) {
      this.timeFartActive--;
      this.addPopup(this.currentUnit.col, this.currentUnit.row, '⏳ TIMEFART FROZEN!', '#c084fc');
      this.game.ui.renderCombatHUD();
      setTimeout(() => this.nextTurn(), 520);
      return;
    }

    this.hasMovedThisTurn = false;
    this.usedItemThisTurn = false;

    if (this.currentUnit.team === 'ally') {
      this.currentUnit.era = this.game.era;
      const abilities = this.getUnitAbilities(this.currentUnit);
      this.selectedAbility = abilities[0];
      this.game.ui.renderCombatHUD();
    } else {
      this.selectedAbility = null;
      this.game.ui.renderCombatHUD();
      setTimeout(() => this.runEnemyAI(this.currentUnit), 620);
    }
  }

  applyTurnStartStatuses(u) {
    if (!u.statuses || u.statuses.length === 0) return;
    let dot = 0;
    const labels = [];
    if (u.statuses.includes('burn')) { dot += 14; labels.push('🔥 BURN -14'); }
    if (u.statuses.includes('bleed')) { dot += 12; labels.push('🩸 BLEED -12'); }
    if (u.statuses.includes('gross')) { dot += 13; labels.push('🤢 GROSS -13'); }
    if (u.statuses.includes('shock')) { dot += 10; labels.push('⚡ SHOCK -10'); }
    if (dot > 0) {
      u.hp = Math.max(0, u.hp - dot);
      u.hurtFlash = 0.22;
      this.addPopup(u.col, u.row, labels.join(' '), '#fb923c');
      window.Sound.sfxHit(false);
    }
    u.statuses = u.shield > 0 ? ['shield'] : [];
  }

  getUnitAbilities(u) {
    const h = window.GAME_DB.heroes[u.id];
    if (!h) return [];
    return this.game.era === 'hero' ? h.hero.abilities : h.fantasy.abilities;
  }

  canMoveTo(u, col, row) {
    if (this.hasMovedThisTurn) return false;
    if (col < 0 || col >= this.cols || row < 0 || row >= this.rows) return false;
    if (this.unitAt(col, row)) return false;
    const dist = Math.abs(u.col - col) + Math.abs(u.row - row);
    return dist > 0 && dist <= u.moveRange;
  }

  getAffectedTiles(u, ability, targetCol, targetRow) {
    if (!ability) return [];
    const tiles = [];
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
        for (let c = u.col + dir; c >= 0 && c < this.cols; c += dir) {
          tiles.push({ col: c, row: u.row });
        }
      }
    } else if (ability.pattern === 'ranged') {
      const dist = Math.abs(targetCol - u.col) + Math.abs(targetRow - u.row);
      if (dist >= 1 && dist <= 4) {
        tiles.push({ col: targetCol, row: targetRow });
      }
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
      if (occupant && occupant.team !== u.team) {
        tiles.push({ col: targetCol, row: targetRow });
      }
    } else if (ability.pattern === 'all_allies') {
      this.units.filter((a) => a.hp > 0 && a.team === u.team).forEach((a) => {
        tiles.push({ col: a.col, row: a.row });
      });
    }
    return tiles;
  }

  handleCanvasClick(sx, sy) {
    if (!this.active) return;
    if (this.qte) {
      this.triggerQTEPress();
      return;
    }
    if (!this.currentUnit || this.currentUnit.team !== 'ally') return;

    const tile = this.screenToTile(sx, sy);
    if (!tile) return;

    if (this.selectedAbility) {
      const affected = this.getAffectedTiles(this.currentUnit, this.selectedAbility, tile.col, tile.row);
      const hasValidTarget = affected.some((t) => {
        const occ = this.unitAt(t.col, t.row);
        if (!occ) return false;
        return this.selectedAbility.isHeal ? occ.team === 'ally' : occ.team === 'enemy';
      });
      if (hasValidTarget) {
        this.beginPlayerAbility(this.currentUnit, this.selectedAbility, tile, affected);
        return;
      }
    }

    if (this.canMoveTo(this.currentUnit, tile.col, tile.row)) {
      this.currentUnit.col = tile.col;
      this.currentUnit.row = tile.row;
      this.hasMovedThisTurn = true;
      window.Sound.sfxStep();
      this.game.ui.renderCombatHUD();
    }
  }

  beginPlayerAbility(attacker, ability, clickedTile, affectedTiles) {
    const targetPos = this.tileToScreen(clickedTile.col, clickedTile.row);
    this.qte = {
      type: 'attack',
      x: targetPos.x,
      y: targetPos.y - 34,
      progress: 0,
      speed: 1.32,
      windowStart: 0.64,
      windowEnd: 0.91,
      label: 'TAP / SPACE!',
      onComplete: (grade) => {
        this.executePlayerAbility(attacker, ability, clickedTile, affectedTiles, grade);
      }
    };
    this.game.ui.renderCombatHUD();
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

  executePlayerAbility(attacker, ability, clickedTile, affectedTiles, grade) {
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
    const gradeLabel = grade === 'perfect' ? '⭐ PERFECT! ' : grade === 'good' ? 'GOOD! ' : '';

    if (ability.isHeal) {
      window.Sound.sfxShift(true);
      affectedTiles.forEach((t) => {
        const ally = this.unitAt(t.col, t.row);
        if (ally && ally.team === 'ally') {
          const healAmt = Math.round((ability.dmg + attacker.atkBonus * 0.5) * mult);
          ally.hp = Math.min(ally.maxHp, ally.hp + healAmt);
          ally.shield = Math.max(ally.shield, Math.round(24 * mult));
          if (!ally.statuses.includes('shield')) ally.statuses.push('shield');
          this.addPopup(ally.col, ally.row, `${gradeLabel}+${healAmt} HP & SHIELD`, '#34d399');
        }
      });
    } else {
      window.Sound.sfxHit(grade === 'perfect');
      this.game.addShake(grade === 'perfect' ? 12 : 5);
      if (grade === 'perfect') this.game.triggerHitstop(0.07);

      const targets = [];
      affectedTiles.forEach((t) => {
        const enemy = this.unitAt(t.col, t.row);
        if (enemy && enemy.team === 'enemy' && !targets.includes(enemy)) targets.push(enemy);
      });

      targets.forEach((enemy) => {
        const raw = Math.round((ability.dmg + attacker.atkBonus) * mult);
        this.dealDamage(enemy, raw, gradeLabel, grade === 'perfect' ? '#fde047' : '#f87171');
        if (ability.status && (grade === 'perfect' || grade === 'good')) {
          if (!enemy.statuses.includes(ability.status)) enemy.statuses.push(ability.status);
        }
        if (ability.push && enemy.hp > 0) {
          this.applyKnockback(enemy, ability.push);
        }
      });
    }

    const fartBonus = (this.game.perks.fartPotency || 0) * 6;
    this.fartMeter = Math.min(100, this.fartMeter + (grade === 'perfect' ? 25 : 15) + fartBonus);
    if (navigator.vibrate && grade === 'perfect') navigator.vibrate(35);

    setTimeout(() => this.nextTurn(), 640);
  }

  applyKnockback(unit, steps) {
    const dir = unit.team === 'enemy' ? 1 : -1;
    const bonusCollision = (this.game.perks.gridAgility || 0) * 8;
    for (let s = 0; s < Math.abs(steps); s++) {
      const nextCol = unit.col + dir;
      if (nextCol < 0 || nextCol >= this.cols) {
        const wallDmg = 20 + bonusCollision;
        unit.hp = Math.max(0, unit.hp - wallDmg);
        this.game.addShake(8);
        this.addPopup(unit.col, unit.row, `💥 WALL SLAM -${wallDmg}!`, '#c084fc');
        break;
      }
      const blocker = this.unitAt(nextCol, unit.row);
      if (blocker) {
        const colDmg = 24 + bonusCollision;
        unit.hp = Math.max(0, unit.hp - colDmg);
        blocker.hp = Math.max(0, blocker.hp - colDmg);
        blocker.hurtFlash = 0.25;
        this.game.addShake(10);
        this.addPopup(blocker.col, blocker.row, `💥 COLLISION COMBO -${colDmg}!`, '#38bdf8');
        break;
      }
      unit.col = nextCol;
    }
  }

  dealDamage(target, amount, prefix = '', color = '#f87171') {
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

  useUltimate(type) {
    if (!this.active || this.fartMeter < 100 || !this.currentUnit || this.currentUnit.team !== 'ally' || this.qte) return;
    this.fartMeter = 0;
    const perkDmg = (this.game.perks.fartPotency || 0) * 14;

    if (type === 'nagasaki') {
      window.Sound.sfxFart(true);
      this.game.addShake(18);
      this.units.filter((u) => u.hp > 0 && u.team === 'enemy').forEach((e) => {
        this.dealDamage(e, 72 + this.game.level * 8 + perkDmg, '💨 NAGASAKI! ', '#a3e635');
        if (!e.statuses.includes('gross')) e.statuses.push('gross');
        this.applyKnockback(e, 1);
      });
    } else {
      window.Sound.sfxTimeFart();
      this.game.addShake(12);
      this.timeFartActive = this.units.filter((u) => u.hp > 0 && u.team === 'enemy').length;
      this.addPopup(2, 1, '⏳ TIMEFART PAUSE! ALL ENEMIES FROZEN 1 TURN!', '#e879f9');
      this.units.filter((u) => u.hp > 0 && u.team === 'enemy').forEach((e) => {
        this.dealDamage(e, 36 + perkDmg, '⏳ CHRONO RIFT ', '#e879f9');
      });
    }
    this.game.ui.renderCombatHUD();
    setTimeout(() => this.checkVictoryOrDefeat(), 450);
  }

  useSummon(summonId) {
    if (!this.active || this.usedSummonThisBattle || !this.currentUnit || this.currentUnit.team !== 'ally' || this.qte) return;
    if (!this.game.unlockedSummons.includes(summonId)) return;
    const sum = window.GAME_DB.summons[summonId];
    if (!sum) return;

    this.usedSummonThisBattle = true;
    this.summonBanner = { text: `🌟 SUMMON: ${sum.name}!`, timer: 1.8 };
    window.Sound.sfxQuest();
    this.game.addShake(16);

    this.units.filter((u) => u.hp > 0 && u.team === 'enemy').forEach((e) => {
      this.dealDamage(e, sum.dmg + this.game.level * 6, '🌟 SUMMON ', '#fde047');
      if (sum.status && !e.statuses.includes(sum.status)) e.statuses.push(sum.status);
    });

    if (sum.healAllies) {
      this.units.filter((u) => u.hp > 0 && u.team === 'ally').forEach((a) => {
        a.hp = Math.min(a.maxHp, a.hp + sum.healAllies);
        a.shield = Math.max(a.shield, 35);
        this.addPopup(a.col, a.row, `✨ MIRACLE +${sum.healAllies} HP!`, '#4ade80');
      });
    }

    this.game.ui.renderCombatHUD();
    setTimeout(() => this.checkVictoryOrDefeat(), 500);
  }

  useQuickItem(itemId) {
    if (!this.active || !this.currentUnit || this.currentUnit.team !== 'ally' || this.usedItemThisTurn || this.qte) return;
    const count = this.game.inventory[itemId] || 0;
    if (count <= 0) return;
    const item = window.GAME_DB.items[itemId];
    this.game.inventory[itemId]--;
    this.usedItemThisTurn = true;
    window.Sound.sfxCoin();

    if (item.revive) {
      const koAlly = this.units.find((u) => u.team === 'ally' && u.hp <= 0);
      if (koAlly) {
        koAlly.hp = Math.min(koAlly.maxHp, item.heal);
        this.addPopup(koAlly.col, koAlly.row, `🌮 REVIVED +${item.heal} HP!`, '#4ade80');
      } else {
        this.currentUnit.hp = Math.min(this.currentUnit.maxHp, this.currentUnit.hp + item.heal);
        this.addPopup(this.currentUnit.col, this.currentUnit.row, `🌮 +${item.heal} HP!`, '#4ade80');
      }
    } else {
      this.currentUnit.hp = Math.min(this.currentUnit.maxHp, this.currentUnit.hp + item.heal);
      this.addPopup(this.currentUnit.col, this.currentUnit.row, `🧀 +${item.heal} HP`, '#4ade80');
    }
    this.fartMeter = Math.min(100, this.fartMeter + (item.fart || 15));
    this.game.ui.renderCombatHUD();
  }

  runEnemyAI(enemy) {
    if (!this.active || enemy.hp <= 0) return this.nextTurn();
    const livingAllies = this.units.filter((u) => u.team === 'ally' && u.hp > 0);
    if (livingAllies.length === 0) return this.checkVictoryOrDefeat();

    livingAllies.sort((a, b) => (Math.abs(a.col - enemy.col) + Math.abs(a.row - enemy.row)) - (Math.abs(b.col - enemy.col) + Math.abs(b.row - enemy.row)));
    const target = livingAllies[0];

    let bestTile = { col: enemy.col, row: enemy.row };
    let bestScore = 999;
    for (let c = 0; c < this.cols; c++) {
      for (let r = 0; r < this.rows; r++) {
        const distMove = Math.abs(c - enemy.col) + Math.abs(r - enemy.row);
        if (distMove <= enemy.moveRange && (!this.unitAt(c, r) || (c === enemy.col && r === enemy.row))) {
          const distTarget = Math.abs(c - (target.col + 1)) + Math.abs(r - target.row) * 1.5;
          if (distTarget < bestScore) {
            bestScore = distTarget;
            bestTile = { col: c, row: r };
          }
        }
      }
    }
    enemy.col = bestTile.col;
    enemy.row = bestTile.row;

    setTimeout(() => {
      if (!this.active) return;
      const tPos = this.tileToScreen(target.col, target.row);
      this.qte = {
        type: 'defend',
        x: tPos.x,
        y: tPos.y - 36,
        progress: 0,
        speed: 1.38,
        windowStart: 0.63,
        windowEnd: 0.90,
        label: '🛡️ BLOCK!',
        onComplete: (grade) => {
          const mult = grade === 'perfect' ? 0.34 : grade === 'good' ? 0.66 : 1.0;
          const dmg = Math.max(4, Math.round(enemy.atk * mult));
          const prefix = grade === 'perfect' ? '🛡️ PERFECT BLOCK! ' : grade === 'good' ? '🛡️ BLOCKED ' : '';
          window.Sound.sfxHit(grade !== 'perfect');
          this.game.addShake(grade === 'perfect' ? 3 : 8);
          this.dealDamage(target, dmg, prefix, grade === 'perfect' ? '#60a5fa' : '#f87171');

          if (grade === 'perfect') {
            this.fartMeter = Math.min(100, this.fartMeter + 18);
            this.dealDamage(enemy, 16 + this.game.level * 2, '💨 RIPOSTE ', '#a3e635');
          }
          this.game.ui.renderCombatHUD();
          setTimeout(() => this.nextTurn(), 540);
        }
      };
      this.game.ui.renderCombatHUD();
    }, 350);
  }

  checkVictoryOrDefeat() {
    const alliesAlive = this.units.some((u) => u.team === 'ally' && u.hp > 0);
    const enemiesAlive = this.units.some((u) => u.hp > 0 && u.team === 'enemy');

    if (!enemiesAlive) {
      this.active = false;
      this.qte = null;
      const gold = this.encounterRef.rewardGold || 65;
      const xp = this.encounterRef.isBoss ? 240 : 75;
      const scrap = this.encounterRef.rewardScrap || 3;
      this.game.onCombatVictory(this.encounterRef, gold, xp, scrap);
      return true;
    }
    if (!alliesAlive) {
      this.active = false;
      this.qte = null;
      this.game.onCombatDefeat();
      return true;
    }
    return false;
  }

  addPopup(col, row, text, color) {
    const pos = this.tileToScreen(col, row);
    this.floatingTexts.push({ x: pos.x, y: pos.y - 58, text, color, life: 1.4 });
  }

  update(dt) {
    if (!this.active) return;
    this.syncVisualCoords(false);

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

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.y -= 28 * dt;
      ft.life -= dt;
      if (ft.life <= 0) this.floatingTexts.splice(i, 1);
    }
  }

  render(ctx, w, h) {
    const is8BitZone = !!window.GAME_DB.zones[this.game.currentZoneId].is8Bit;
    const skyGrad = ctx.createLinearGradient(0, 0, 0, h * 0.44);
    if (this.timeFartActive > 0) {
      skyGrad.addColorStop(0, '#2e1065'); skyGrad.addColorStop(1, '#7e22ce');
    } else if (is8BitZone) {
      skyGrad.addColorStop(0, '#14532d'); skyGrad.addColorStop(1, '#22c55e');
    } else if (this.game.era === 'hero') {
      skyGrad.addColorStop(0, '#0f172a'); skyGrad.addColorStop(1, '#1e3a8a');
    } else {
      skyGrad.addColorStop(0, '#3b0764'); skyGrad.addColorStop(1, '#9333ea');
    }
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, h * 0.44);

    // Mountains
    ctx.fillStyle = is8BitZone ? '#166534' : '#334155';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.42); ctx.lineTo(w * 0.2, h * 0.18); ctx.lineTo(w * 0.42, h * 0.42);
    ctx.lineTo(w * 0.68, h * 0.15); ctx.lineTo(w * 0.9, h * 0.42); ctx.lineTo(w, h * 0.28); ctx.lineTo(w, h * 0.44);
    ctx.closePath();
    ctx.fill();

    // Battlefield Floor
    const floorGrad = ctx.createLinearGradient(0, h * 0.39, 0, h);
    floorGrad.addColorStop(0, is8BitZone ? '#86efac' : '#e2e8f0');
    floorGrad.addColorStop(1, is8BitZone ? '#4ade80' : '#cbd5e1');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, h * 0.39, w, h * 0.61);

    // 6x3 Grid
    const m = this.getGridMetrics(w, h);
    const hoveredAffected = (this.currentUnit && this.currentUnit.team === 'ally' && this.selectedAbility && this.hoverTile)
      ? this.getAffectedTiles(this.currentUnit, this.selectedAbility, this.hoverTile.col, this.hoverTile.row)
      : [];

    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const x = m.startX + c * m.cellW + 3;
        const y = m.startY + r * m.cellH + 3;
        const cw = m.cellW - 6;
        const ch = m.cellH - 6;

        let fill = 'rgba(15, 23, 42, 0.14)';
        let stroke = 'rgba(51, 65, 85, 0.38)';

        if (this.currentUnit && this.currentUnit.team === 'ally' && !this.qte) {
          if (this.currentUnit.col === c && this.currentUnit.row === r) {
            fill = 'rgba(250, 204, 21, 0.35)'; stroke = '#eab308';
          } else if (this.canMoveTo(this.currentUnit, c, r)) {
            fill = 'rgba(56, 189, 248, 0.28)'; stroke = '#0284c7';
          }
          if (hoveredAffected.some((t) => t.col === c && t.row === r)) {
            fill = this.selectedAbility.isHeal ? 'rgba(52, 211, 153, 0.44)' : 'rgba(239, 68, 68, 0.44)';
            stroke = this.selectedAbility.isHeal ? '#10b981' : '#dc2626';
          }
        }

        ctx.fillStyle = fill;
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(x, y, cw, ch, is8BitZone ? 0 : 8);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Units
    const sorted = [...this.units].filter((u) => u.hp > 0).sort((a, b) => a.visualY - b.visualY);
    sorted.forEach((u) => {
      if (this.currentUnit === u) {
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(u.visualX, u.visualY + 4, 28, 11, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      window.PaperArt.drawCharacter(ctx, {
        x: u.visualX, y: u.visualY, id: u.id,
        era: u.team === 'ally' ? this.game.era : 'hero',
        facing: u.team === 'ally' ? 1 : -1,
        isMoving: false,
        scale: u.isBoss ? 1.3 : 1.05,
        hurtFlash: u.hurtFlash,
        statuses: u.statuses,
        is8Bit: u.is8Bit,
        customColor: this.game.customSuitColor
      });

      const bw = 66;
      const bx = u.visualX - bw * 0.5;
      const by = u.visualY - (u.isBoss ? 94 : 76);
      ctx.fillStyle = 'rgba(9, 9, 11, 0.85)';
      ctx.fillRect(bx - 1, by - 1, bw + 2, 9);
      const pct = Math.max(0, u.hp / u.maxHp);
      ctx.fillStyle = u.team === 'ally' ? '#22c55e' : '#ef4444';
      ctx.fillRect(bx, by, bw * pct, 7);
      if (u.shield > 0) {
        const spct = Math.min(1, u.shield / u.maxHp);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(bx, by - 3, bw * spct, 3);
      }
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${u.name} (${u.hp})`, u.visualX, by - 5);
    });

    // Summon Cinematic Flash Banner
    if (this.summonBanner) {
      ctx.save();
      ctx.fillStyle = 'rgba(9, 9, 11, 0.88)';
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(w * 0.5 - 240, 86, 480, 48, 16);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.font = '900 18px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(this.summonBanner.text, w * 0.5, 117);
      ctx.restore();
    }

    // Shrinking Gold QTE Ring
    if (this.qte) {
      const q = this.qte;
      const outerR = Math.max(16, 68 * (1 - q.progress * 0.75));
      const targetR = 26;
      ctx.save();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(q.x, q.y, targetR, 0, Math.PI * 2); ctx.stroke();

      const inSweetSpot = q.progress >= q.windowStart && q.progress <= q.windowEnd;
      ctx.strokeStyle = inSweetSpot ? '#4ade80' : '#ffffff';
      ctx.lineWidth = inSweetSpot ? 5 : 3;
      ctx.beginPath(); ctx.arc(q.x, q.y, outerR, 0, Math.PI * 2); ctx.stroke();

      ctx.fillStyle = inSweetSpot ? '#16a34a' : '#dc2626';
      ctx.beginPath(); ctx.roundRect(q.x - 56, q.y - 62, 112, 24, 12); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(inSweetSpot ? '⚡ NOW! ⚡' : q.label, q.x, q.y - 46);
      ctx.restore();
    }

    // Popups
    this.floatingTexts.forEach((ft) => {
      ctx.save();
      ctx.font = '900 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#09090b';
      ctx.lineWidth = 3.5;
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    });
  }
}

window.HybridCombatEngine = HybridCombatEngine;
