class FracturedStickGame {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.ctx = this.canvas.getContext('2d', { alpha: false });
    this.logicalW = 1280;
    this.logicalH = 720;

    // Progression & Open-World RPG State
    this.era = 'fantasy'; // 'fantasy' (Stick of Truth) | 'hero' (Fractured But Whole)
    this.level = 1;
    this.xp = 0;
    this.gold = 75;
    this.scrap = 4;
    this.perkPoints = 1;
    this.perks = { stickMastery: 0, fartPotency: 0, gridAgility: 0 };

    // Quests & World Discovery
    this.mainQuestStage = 0; // 0..6
    this.sideQuestState = {}; // { [sqId]: { status: 'not_started'|'active'|'ready_turnin'|'completed', count: 0 } }
    this.trackedSideQuestId = null;
    this.customWaypointZone = null;
    this.discoveredZones = { neighborhood: true };

    // Party, Unlocks & Inventory
    this.unlockedHeroes = ['newkid', 'cartman', 'kyle', 'kenny', 'butters', 'stan'];
    this.party = ['newkid', 'cartman', 'kyle'];
    this.unlockedSummons = [];
    this.ownedWeapons = ['wooden_twig'];
    this.equippedWeapon = 'wooden_twig';
    this.ownedArtifacts = ['tinfoil_core'];
    this.equippedArtifact = 'tinfoil_core';
    this.customSuitColor = '#2563eb';
    this.inventory = { poofs: 3, kung_pao: 1, coffee: 2, taco: 1, quesadilla: 0 };
    this.followers = 120;
    this.selfies = [];
    this.chinpokomon = [];
    this.defeatedEncounters = {};
    this.lootedProps = {};

    // Day / Night Open-World Cycle (0..1, smooth ambient shift)
    this.timeOfDay = 0.22;

    // 120Hz Physics & Movement State
    this.currentZoneId = 'neighborhood';
    this.player = {
      x: 340, y: 700,
      vx: 0, vy: 0,
      radius: 17,
      facing: 1,
      walkPhase: 0,
      isMoving: false,
      dashTimer: 0,
      dashCooldown: 0,
      strikeTimer: 0,
      fartWaveTimer: 0
    };

    this.trail = [];
    this.followersPos = [
      { x: 300, y: 700, facing: 1, isMoving: false, walkPhase: 0 },
      { x: 260, y: 700, facing: 1, isMoving: false, walkPhase: 0 }
    ];

    this.cam = { x: 0, y: 0, shake: 0 };
    this.hitstop = 0;
    this.shiftFlash = 0;

    this.keys = {};
    this.touchVec = { x: 0, y: 0 };

    this.particles = [];
    this.snowflakes = [];
    this.worldTexts = [];
    this.enemyStates = [];

    this.combat = new window.HybridCombatEngine(this);
    this.ui = new window.UIManager(this);

    this.initSnow();
    this.loadZone('neighborhood', 340, 700);
    this.bindInputs();
    this.handleResize();
    window.addEventListener('resize', () => this.handleResize());
    this.ui.init();

    setTimeout(() => {
      this.ui.showDialogue('Open-World Edition — Narrator', [
        "Welcome to SOUTH PARK: THE FRACTURED STICK (OPEN-WORLD EDITION)!",
        "Explore 7 interconnected districts (including Main Street Shops, SoDoSoPa, Elementary & Church, Dr. Mephesto's Lab, Stark's Pond, and 8-Bit Canada)!",
        "Press [M] anytime for the Interactive Town Map & Fast Travel, [J / TAB] for your Quest Journal, Crafting & Perks, and [R] to shift between Fantasy & Superhero Eras!"
      ]);
    }, 350);

    this.lastTime = performance.now();
    this.accumulator = 0;
    this.FIXED_DT = 1 / 120;
    requestAnimationFrame((t) => this.loop(t));
  }

  handleResize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.logicalW = window.innerWidth;
    this.logicalH = window.innerHeight;
    this.canvas.width = Math.floor(this.logicalW * dpr);
    this.canvas.height = Math.floor(this.logicalH * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  initSnow() {
    this.snowflakes = [];
    for (let i = 0; i < 95; i++) {
      this.snowflakes.push({
        x: Math.random() * 2300,
        y: Math.random() * 1150,
        r: 1.4 + Math.random() * 2.5,
        vx: -18 - Math.random() * 25,
        vy: 32 + Math.random() * 48
      });
    }
  }

  bindInputs() {
    window.addEventListener('keydown', (e) => {
      window.Sound.init();
      const k = e.key.toLowerCase();
      this.keys[k] = true;

      if (k === 'm') {
        e.preventDefault();
        this.ui.toggleMap();
        return;
      }
      if (k === 'j') {
        e.preventDefault();
        this.ui.phoneTab = 'quests';
        this.ui.togglePhone(true);
        return;
      }
      if (k === 'tab') {
        e.preventDefault();
        this.ui.togglePhone();
        return;
      }
      if (k === 'escape') {
        if (this.ui.mapOpen) this.ui.toggleMap(false);
        if (this.ui.phoneOpen) this.ui.togglePhone(false);
        if (this.ui.shopOpen) this.ui.toggleShop(false);
        return;
      }
      if (!document.getElementById('dialogue-box').classList.contains('hidden')) {
        if (k === ' ' || k === 'e' || k === 'enter') {
          e.preventDefault();
          this.ui.advanceDialogue();
        }
        return;
      }
      if (this.combat.active) {
        if (k === ' ' || k === 'enter') {
          e.preventDefault();
          this.combat.triggerQTEPress();
        } else if (k === 'r') {
          this.toggleEra();
          if (this.combat.currentUnit && this.combat.currentUnit.team === 'ally') {
            this.combat.selectedAbility = this.combat.getUnitAbilities(this.combat.currentUnit)[0];
          }
          this.ui.renderCombatHUD();
        }
        return;
      }

      if (k === ' ') {
        e.preventDefault();
        this.triggerDash();
      } else if (k === 'e' || k === 'enter') {
        this.triggerInteractOrStrike();
      } else if (k === 'q') {
        this.triggerOverworldFart();
      } else if (k === 'r') {
        this.toggleEra();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys[e.key.toLowerCase()] = false;
    });

    this.canvas.addEventListener('mousemove', (e) => {
      if (!this.combat.active) return;
      const rect = this.canvas.getBoundingClientRect();
      this.combat.hoverTile = this.combat.screenToTile(e.clientX - rect.left, e.clientY - rect.top);
    });

    this.canvas.addEventListener('mousedown', (e) => {
      window.Sound.init();
      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      // Click bottom-right live radar minimap to open full World Map!
      if (!this.combat.active && sx > this.logicalW - 195 && sy > this.logicalH - 155) {
        this.ui.toggleMap(true);
        return;
      }
      if (this.combat.active) {
        this.combat.handleCanvasClick(sx, sy);
      }
    });

    this.canvas.addEventListener('touchstart', (e) => {
      window.Sound.init();
      if (this.combat.active && e.changedTouches.length > 0) {
        const t = e.changedTouches[0];
        const rect = this.canvas.getBoundingClientRect();
        this.combat.hoverTile = this.combat.screenToTile(t.clientX - rect.left, t.clientY - rect.top);
        this.combat.handleCanvasClick(t.clientX - rect.left, t.clientY - rect.top);
      }
    }, { passive: true });
  }

  pollGamepad() {
    if (!navigator.getGamepads) return { x: 0, y: 0, sprint: false };
    const pads = navigator.getGamepads();
    const gp = pads && pads[0];
    if (!gp) return { x: 0, y: 0, sprint: false };
    const ax = Math.abs(gp.axes[0]) > 0.16 ? gp.axes[0] : 0;
    const ay = Math.abs(gp.axes[1]) > 0.16 ? gp.axes[1] : 0;
    if (gp.buttons[0] && gp.buttons[0].pressed && !this._gpA) {
      this._gpA = true;
      if (this.combat.active) this.combat.triggerQTEPress();
      else this.triggerInteractOrStrike();
    } else if (!gp.buttons[0]?.pressed) this._gpA = false;

    if (gp.buttons[1] && gp.buttons[1].pressed && !this._gpB) {
      this._gpB = true;
      if (!this.combat.active) this.triggerDash();
    } else if (!gp.buttons[1]?.pressed) this._gpB = false;

    if (gp.buttons[3] && gp.buttons[3].pressed && !this._gpY) {
      this._gpY = true;
      this.toggleEra();
    } else if (!gp.buttons[3]?.pressed) this._gpY = false;

    if (gp.buttons[8] && gp.buttons[8].pressed && !this._gpSel) {
      this._gpSel = true;
      this.ui.toggleMap();
    } else if (!gp.buttons[8]?.pressed) this._gpSel = false;

    return { x: ax, y: ay, sprint: !!(gp.buttons[5]?.pressed || gp.buttons[7]?.pressed) };
  }

  loadZone(zoneId, spawnX, spawnY) {
    this.currentZoneId = zoneId;
    this.discoveredZones[zoneId] = true;
    if (this.customWaypointZone === zoneId) {
      this.customWaypointZone = null;
    }
    const z = window.GAME_DB.zones[zoneId];
    this.player.x = spawnX;
    this.player.y = spawnY;
    this.player.vx = 0;
    this.player.vy = 0;

    this.trail = [];
    for (let i = 0; i < 40; i++) {
      this.trail.push({ x: spawnX - i * 1.5, y: spawnY, facing: this.player.facing });
    }
    this.followersPos.forEach((f, idx) => {
      f.x = spawnX - (idx + 1) * 42;
      f.y = spawnY;
    });

    this.enemyStates = z.enemies
      .filter((e) => !this.defeatedEncounters[e.id])
      .map((e) => ({
        ...e,
        curX: e.x,
        curY: e.y,
        dir: 1,
        stunTimer: 0,
        walkPhase: Math.random() * 6
      }));

    window.Sound.startMusic(z.music || 'town');
    if (this.ui) {
      this.ui.updateTopHUD();
      this.ui.showToast(`📍 ${z.name}`, z.is8Bit ? '8-Bit Retro Pixel Dimension Active!' : 'Press [M] for World Map & Fast Travel', z.is8Bit ? '#4ade80' : '#38bdf8');
    }
  }

  toggleEra() {
    this.era = this.era === 'fantasy' ? 'hero' : 'fantasy';
    this.shiftFlash = 0.35;
    window.Sound.sfxShift(this.era === 'hero');
    this.spawnBurst(this.player.x, this.player.y - 25, this.era === 'hero' ? '#38bdf8' : '#c084fc', 22);
    this.addWorldText(
      this.player.x,
      this.player.y - 72,
      this.era === 'hero' ? '🦸 SUPERHERO SHIFT!' : '👑 FANTASY STICK SHIFT!',
      this.era === 'hero' ? '#38bdf8' : '#fde047'
    );
    if (this.combat.active) {
      const is8Bit = !!window.GAME_DB.zones[this.currentZoneId].is8Bit;
      if (!is8Bit) window.Sound.startMusic(this.era === 'hero' ? 'combat_hero' : 'combat_fantasy');
    }
    this.ui.updateTopHUD();
  }

  triggerDash() {
    if (this.combat.active || this.ui.phoneOpen || this.ui.shopOpen || this.ui.mapOpen) return;
    const p = this.player;
    if (p.dashCooldown > 0) return;

    p.dashTimer = 0.20;
    p.dashCooldown = 0.62;
    let dx = p.vx;
    let dy = p.vy;
    const mag = Math.hypot(dx, dy);
    if (mag < 10) { dx = p.facing; dy = 0; }
    else { dx /= mag; dy /= mag; }
    p.vx = dx * 740;
    p.vy = dy * 740;
    window.Sound.sfxFart(false);
    this.addShake(4);
    this.spawnBurst(p.x - dx * 16, p.y - 10, '#84cc16', 16);
    this.addWorldText(p.x, p.y - 56, '💨 FART DASH!', '#a3e635');
  }

  triggerOverworldFart() {
    if (this.combat.active || this.ui.phoneOpen || this.ui.shopOpen || this.ui.mapOpen) return;
    const p = this.player;
    p.fartWaveTimer = 0.45;
    window.Sound.sfxFart(true);
    this.addShake(7);
    this.spawnBurst(p.x, p.y - 18, '#a3e635', 26);

    let stunned = 0;
    this.enemyStates.forEach((en) => {
      if (Math.hypot(en.curX - p.x, en.curY - p.y) < 210) {
        en.stunTimer = 4.8;
        stunned++;
        this.addWorldText(en.curX, en.curY - 65, '🤢 STUNNED 4.8s!', '#a3e635');
      }
    });
    if (stunned === 0) {
      this.addWorldText(p.x, p.y - 60, '💨 TIME-STUN BLAST!', '#84cc16');
    }
  }

  triggerInteractOrStrike() {
    if (this.combat.active || this.ui.phoneOpen || this.ui.shopOpen || this.ui.mapOpen) return;
    if (!document.getElementById('dialogue-box').classList.contains('hidden')) {
      this.ui.advanceDialogue();
      return;
    }

    const p = this.player;
    const z = window.GAME_DB.zones[this.currentZoneId];
    p.strikeTimer = 0.24;
    window.Sound.sfxLaser();

    const reachX = p.x + p.facing * 44;
    const reachY = p.y;

    // 1. Check NPCs (Main Quests, Side Quests, Shops, Selfies)
    for (const npc of z.npcs) {
      if (Math.hypot(npc.x - p.x, npc.y - p.y) < 100) {
        this.interactWithNPC(npc);
        return;
      }
    }

    // 2. Check Props (Fast Travel Opens Full World Map, Quest Pickups, Chests, Chinpokomon)
    for (const prop of z.props) {
      if (this.lootedProps[prop.id]) continue;
      if (Math.hypot(prop.x - p.x, prop.y - p.y) < 92) {
        if (prop.type === 'fast_travel') {
          this.ui.toggleMap(true);
          return;
        }
        if (prop.type === 'quest_pickup') {
          this.handleQuestPickup(prop);
          return;
        }
        this.lootedProps[prop.id] = true;
        window.Sound.sfxCoin();
        this.spawnBurst(prop.x, prop.y - 14, '#facc15', 18);
        if (prop.type === 'chinpokomon') {
          this.chinpokomon.push(prop.name);
          this.xp += 55;
          this.followers += 40;
          this.addWorldText(prop.x, prop.y - 52, `🐾 CHINPOKOMON: ${prop.name}! (+55 XP)`, '#f472b6');
        } else {
          this.gold += prop.gold || 30;
          this.scrap += prop.scrap || 2;
          if (prop.item) this.inventory[prop.item] = (this.inventory[prop.item] || 0) + 1;
          this.addWorldText(prop.x, prop.y - 52, `💰 +$${prop.gold} • +${prop.scrap || 2}⚙️`, '#fde047');
        }
        this.checkLevelUp();
        this.ui.updateTopHUD();
        return;
      }
    }

    // 3. Pre-emptive Strike Ambush on Roaming Enemies
    for (const en of this.enemyStates) {
      if (Math.hypot(en.curX - reachX, en.curY - reachY) < 96) {
        window.Sound.sfxHit(true);
        this.addShake(9);
        this.combat.startEncounter(en, true);
        return;
      }
    }
  }

  interactWithNPC(npc) {
    // Selfie bonus
    if (npc.selfieId && !this.selfies.includes(npc.selfieId)) {
      this.selfies.push(npc.selfieId);
      this.followers += 95;
      this.addWorldText(npc.x, npc.y - 82, '📸 COONSTAGRAM SELFIE! +95 FOLLOWERS', '#38bdf8');
    }

    // Main Quest Trigger
    if (typeof npc.mainQuestAdvanceFrom === 'number' && this.mainQuestStage === npc.mainQuestAdvanceFrom) {
      this.mainQuestStage++;
      window.Sound.sfxQuest();
      const nextMq = window.GAME_DB.mainQuests[this.mainQuestStage];
      this.ui.showToast(`⭐ MAIN QUEST UPDATED!`, nextMq.title, '#fde047');
      this.ui.updateTopHUD();
    }

    // Side Quest Giver / Turn-In Logic
    if (npc.sideQuestId) {
      const sq = window.GAME_DB.sideQuests[npc.sideQuestId];
      const st = this.sideQuestState[sq.id] || { status: 'not_started', count: 0 };

      if (st.status === 'not_started') {
        this.sideQuestState[sq.id] = { status: 'active', count: 0 };
        this.trackedSideQuestId = sq.id;
        window.Sound.sfxQuest();
        this.ui.showToast(`❗ NEW SIDE QUEST: ${sq.title}`, sq.desc, '#38bdf8');
        this.ui.updateTopHUD();
        this.ui.showDialogue(npc.name, npc.startLines, () => {
          if (npc.shopId) this.ui.openShopById(npc.shopId);
        });
        return;
      } else if (st.status === 'ready_turnin') {
        this.completeSideQuest(sq);
        this.ui.showDialogue(npc.name, npc.turnInLines, () => {
          if (npc.shopId) this.ui.openShopById(npc.shopId);
        });
        return;
      } else if (st.status === 'active') {
        this.ui.showDialogue(npc.name, npc.activeLines, () => {
          if (npc.shopId) this.ui.openShopById(npc.shopId);
        });
        return;
      }
    }

    // Standard NPC / Merchant Dialogue -> Opens Shop if shopId present
    this.ui.showDialogue(npc.name, npc.lines, () => {
      if (npc.shopId) this.ui.openShopById(npc.shopId);
    });
  }

  handleQuestPickup(prop) {
    const sq = window.GAME_DB.sideQuests[prop.questId];
    if (!sq) return;
    let st = this.sideQuestState[sq.id];
    // Auto-start side quest if player finds quest object organically while exploring!
    if (!st || st.status === 'not_started') {
      st = { status: 'active', count: 0 };
      this.sideQuestState[sq.id] = st;
      this.trackedSideQuestId = sq.id;
    }
    this.lootedProps[prop.id] = true;
    st.count = (st.count || 0) + 1;
    window.Sound.sfxQuest();
    this.spawnBurst(prop.x, prop.y - 16, '#38bdf8', 22);

    const needed = sq.needCount || 1;
    if (st.count >= needed) {
      st.status = 'ready_turnin';
      this.addWorldText(prop.x, prop.y - 58, `✅ ${sq.title}: RETURN TO ${sq.giver.toUpperCase()}!`, '#4ade80');
      this.ui.showToast(`🎁 OBJECTIVE COMPLETE!`, `Return to ${sq.giver} in ${window.GAME_DB.zones[sq.startZone].name}!`, '#4ade80');
    } else {
      this.addWorldText(prop.x, prop.y - 58, `${prop.label} (${st.count}/${needed})`, '#38bdf8');
    }
    this.ui.updateTopHUD();
  }

  completeSideQuest(sq) {
    this.sideQuestState[sq.id] = { status: 'completed', count: sq.needCount || 1 };
    if (this.trackedSideQuestId === sq.id) this.trackedSideQuestId = null;

    this.gold += sq.rewardGold || 100;
    this.xp += sq.rewardXp || 100;
    this.scrap += sq.rewardScrap || 3;
    this.followers += 120;

    if (sq.rewardItem) {
      this.inventory[sq.rewardItem] = (this.inventory[sq.rewardItem] || 0) + 1;
    }
    if (sq.unlockHeroes) {
      sq.unlockHeroes.forEach((hid) => {
        if (!this.unlockedHeroes.includes(hid)) this.unlockedHeroes.push(hid);
      });
    }
    if (sq.unlockSummon && !this.unlockedSummons.includes(sq.unlockSummon)) {
      this.unlockedSummons.push(sq.unlockSummon);
    }

    window.Sound.sfxQuest();
    this.checkLevelUp();
    this.ui.showToast(`🏆 SIDE QUEST COMPLETE: ${sq.title}`, sq.rewardText, '#4ade80');
    this.ui.updateTopHUD();
  }

  onCombatVictory(encounter, gold, xp, scrap) {
    this.defeatedEncounters[encounter.id] = true;
    this.enemyStates = this.enemyStates.filter((e) => e.id !== encounter.id);
    this.gold += gold;
    this.xp += xp;
    this.scrap += scrap;
    this.followers += 50;

    // Advance Main Quest if encounter is a Campaign Chapter objective
    if (typeof encounter.mainQuestAdvanceFrom === 'number' && this.mainQuestStage <= encounter.mainQuestAdvanceFrom) {
      this.mainQuestStage = encounter.mainQuestAdvanceFrom + 1;
      window.Sound.sfxQuest();
      const nextMq = window.GAME_DB.mainQuests[Math.min(this.mainQuestStage, window.GAME_DB.mainQuests.length - 1)];
      this.ui.showToast(`⭐ CHAPTER COMPLETE!`, `Next: ${nextMq.title}`, '#fde047');
    }

    // Advance Side Quest if encounter is a Side Quest boss/target
    if (encounter.sideQuestCompleteReady) {
      const sqId = encounter.sideQuestCompleteReady;
      const sq = window.GAME_DB.sideQuests[sqId];
      const cur = this.sideQuestState[sqId];
      if (!cur || cur.status !== 'completed') {
        this.sideQuestState[sqId] = { status: 'ready_turnin', count: 1 };
        this.trackedSideQuestId = sqId;
        this.ui.showToast(`🎁 ${sq.title} TARGET DEFEATED!`, `Return to ${sq.giver} in ${window.GAME_DB.zones[sq.startZone].name}!`, '#38bdf8');
      }
    }

    this.checkLevelUp();
    const z = window.GAME_DB.zones[this.currentZoneId];
    window.Sound.startMusic(z.music || 'town');
    this.ui.renderCombatHUD();

    if (encounter.id === 'enc_final_boss') {
      this.mainQuestStage = 6;
      if (!this.ownedWeapons.includes('reforged_stick')) {
        this.ownedWeapons.push('reforged_stick');
        this.equippedWeapon = 'reforged_stick';
      }
      this.ui.showDialogue('🏆 MULTIVERSE SAVED! THE STICK IS REFORGED!', [
        "Cartman: Holy crap, Butt-Lord! You defeated Supreme Emperor Mitch-Chaos across all 7 districts of South Park and 8-Bit Canada!",
        "Kyle: You unlocked [The Reforged Fractured Stick (+48 ATK)]! The open world remains yours — finish any remaining Side Quests, unlock all 9 Heroes & 3 Summons, and rule South Park!"
      ]);
    } else {
      this.addWorldText(this.player.x, this.player.y - 70, `🏆 VICTORY! +$${gold} • +${xp} XP • +${scrap}⚙️`, '#4ade80');
    }
    this.ui.updateTopHUD();
  }

  onCombatDefeat() {
    const z = window.GAME_DB.zones[this.currentZoneId];
    window.Sound.startMusic(z.music || 'town');
    this.ui.renderCombatHUD();
    this.player.x = Math.max(180, this.player.x - 160);
    this.ui.showDialogue('Mysterion', [
      "Mysterion: A true hero never stays down. Visit Main Street's 4 Shops or Jimbo's Guns in SoDoSoPa for better Weapons, DNA Artifacts & Revive Tacos, or press [E] to Ambush patrols!"
    ]);
  }

  checkLevelUp() {
    let needed = this.level * 105;
    while (this.xp >= needed) {
      this.xp -= needed;
      this.level++;
      this.perkPoints++;
      needed = this.level * 105;
      window.Sound.sfxQuest();
      this.addWorldText(this.player.x, this.player.y - 92, `⭐ LEVEL ${this.level}! (+1 PERK POINT)`, '#fde047');
    }
  }

  getEquippedWeapon() {
    return window.GAME_DB.gear.weapons.find((w) => w.id === this.equippedWeapon) || window.GAME_DB.gear.weapons[0];
  }

  getEquippedArtifact() {
    return window.GAME_DB.gear.artifacts.find((a) => a.id === this.equippedArtifact) || window.GAME_DB.gear.artifacts[0];
  }

  getTrackedQuestInfo() {
    if (this.trackedSideQuestId) {
      const sq = window.GAME_DB.sideQuests[this.trackedSideQuestId];
      const st = this.sideQuestState[this.trackedSideQuestId];
      if (sq && st && st.status !== 'completed') {
        const destZone = st.status === 'ready_turnin' ? sq.startZone : sq.targetZone;
        return {
          isSide: true,
          icon: st.status === 'ready_turnin' ? '🎁' : '❗',
          title: sq.title,
          desc: st.status === 'ready_turnin' ? `Return to ${sq.giver} (${window.GAME_DB.zones[destZone].name})` : sq.desc,
          targetZone: destZone
        };
      }
    }
    const mq = window.GAME_DB.mainQuests[Math.min(this.mainQuestStage, window.GAME_DB.mainQuests.length - 1)];
    return {
      isSide: false,
      icon: '⭐',
      title: mq.title,
      desc: mq.desc,
      targetZone: mq.zone,
      targetX: mq.targetX,
      targetY: mq.targetY
    };
  }

  // Computes dynamic GPS Compass Direction toward target zone or local quest objective!
  getGPSGuidance() {
    const curZ = window.GAME_DB.zones[this.currentZoneId];
    const destZoneId = this.customWaypointZone || this.getTrackedQuestInfo().targetZone;
    if (!destZoneId) return null;

    if (destZoneId === this.currentZoneId) {
      const tq = this.getTrackedQuestInfo();
      const tx = tq.targetX || curZ.width * 0.55;
      const dx = tx - this.player.x;
      if (Math.abs(dx) < 110) return { label: '🎯 OBJECTIVE HERE!', arrow: '⬇' };
      return { label: 'Objective Nearby', arrow: dx > 0 ? '➡ EAST' : '⬅ WEST' };
    }

    const destZ = window.GAME_DB.zones[destZoneId];
    if (!destZ) return null;
    const dc = destZ.mapCol - curZ.mapCol;
    const dr = destZ.mapRow - curZ.mapRow;
    let dir = '';
    if (dr < 0 && curZ.northZone) dir = '⬆ WALK NORTH';
    else if (dr > 0 && curZ.southZone) dir = '⬇ WALK SOUTH';
    else if (dc > 0 && curZ.eastZone) dir = '➡ WALK EAST';
    else if (dc < 0 && curZ.westZone) dir = '⬅ WALK WEST';
    else if (curZ.eastZone) dir = '➡ EAST / [M] MAP';
    else if (curZ.northZone) dir = '⬆ NORTH / [M] MAP';
    else if (curZ.southZone) dir = '⬇ SOUTH / [M] MAP';
    else if (curZ.westZone) dir = '⬅ WEST / [M] MAP';

    return { label: destZ.name, arrow: dir };
  }

  saveGame() {
    const payload = {
      era: this.era, level: this.level, xp: this.xp, gold: this.gold, scrap: this.scrap,
      perkPoints: this.perkPoints, perks: this.perks,
      mainQuestStage: this.mainQuestStage, sideQuestState: this.sideQuestState,
      trackedSideQuestId: this.trackedSideQuestId, discoveredZones: this.discoveredZones,
      unlockedHeroes: this.unlockedHeroes, party: this.party, unlockedSummons: this.unlockedSummons,
      ownedWeapons: this.ownedWeapons, equippedWeapon: this.equippedWeapon,
      ownedArtifacts: this.ownedArtifacts, equippedArtifact: this.equippedArtifact,
      customSuitColor: this.customSuitColor, inventory: this.inventory,
      followers: this.followers, selfies: this.selfies, chinpokomon: this.chinpokomon,
      defeatedEncounters: this.defeatedEncounters, lootedProps: this.lootedProps,
      currentZoneId: this.currentZoneId, px: this.player.x, py: this.player.y
    };
    const jsonStr = JSON.stringify(payload);
    localStorage.setItem('sp_fractured_stick_ow_save', jsonStr);
    if (window.NexusDesktopAPI && window.NexusDesktopAPI.saveToDisk) {
      window.NexusDesktopAPI.saveToDisk(jsonStr);
    }
  }

  loadGame() {
    const raw = localStorage.getItem('sp_fractured_stick_ow_save');
    if (!raw) return false;
    try {
      const d = JSON.parse(raw);
      Object.assign(this, {
        era: d.era || 'fantasy', level: d.level || 1, xp: d.xp || 0, gold: d.gold || 75, scrap: d.scrap || 4,
        perkPoints: d.perkPoints || 0, perks: d.perks || { stickMastery: 0, fartPotency: 0, gridAgility: 0 },
        mainQuestStage: d.mainQuestStage || 0, sideQuestState: d.sideQuestState || {},
        trackedSideQuestId: d.trackedSideQuestId || null, discoveredZones: d.discoveredZones || { neighborhood: true },
        unlockedHeroes: d.unlockedHeroes || ['newkid', 'cartman', 'kyle', 'kenny', 'butters', 'stan'],
        party: d.party || ['newkid', 'cartman', 'kyle'], unlockedSummons: d.unlockedSummons || [],
        ownedWeapons: d.ownedWeapons || ['wooden_twig'], equippedWeapon: d.equippedWeapon || 'wooden_twig',
        ownedArtifacts: d.ownedArtifacts || ['tinfoil_core'], equippedArtifact: d.equippedArtifact || 'tinfoil_core',
        customSuitColor: d.customSuitColor || '#2563eb', inventory: d.inventory || { poofs: 2, taco: 1 },
        followers: d.followers || 120, selfies: d.selfies || [], chinpokomon: d.chinpokomon || [],
        defeatedEncounters: d.defeatedEncounters || {}, lootedProps: d.lootedProps || {}
      });
      this.loadZone(d.currentZoneId || 'neighborhood', d.px || 340, d.py || 700);
      return true;
    } catch (e) {
      return false;
    }
  }

  addShake(amount) { this.cam.shake = Math.min(22, this.cam.shake + amount); }
  triggerHitstop(duration) { this.hitstop = duration; }

  spawnBurst(x, y, color, count = 14) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 165;
      this.particles.push({
        x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 30,
        r: 3 + Math.random() * 5, color, life: 0.45 + Math.random() * 0.35
      });
    }
  }

  addWorldText(x, y, text, color = '#ffffff') {
    this.worldTexts.push({ x, y, text, color, life: 1.55 });
  }

  // -----------------------------------------------------------------------
  // 120Hz FIXED-TIMESTEP PHYSICS, 4-WAY SEAMLESS DISTRICT TRANSITIONS
  // -----------------------------------------------------------------------
  fixedUpdate(dt) {
    const dialogueOpen = !document.getElementById('dialogue-box').classList.contains('hidden');
    if (this.combat.active || this.ui.phoneOpen || this.ui.shopOpen || this.ui.mapOpen || dialogueOpen) {
      return;
    }

    // Gentle Day/Night cycle progression
    this.timeOfDay = (this.timeOfDay + dt * 0.0035) % 1;

    const p = this.player;
    const z = window.GAME_DB.zones[this.currentZoneId];

    if (p.dashCooldown > 0) p.dashCooldown -= dt;
    if (p.strikeTimer > 0) p.strikeTimer -= dt;
    if (p.fartWaveTimer > 0) p.fartWaveTimer -= dt;

    const gp = this.pollGamepad();

    if (p.dashTimer > 0) {
      p.dashTimer -= dt;
      if (Math.random() < 0.5) {
        this.particles.push({
          x: p.x, y: p.y - 10,
          vx: (Math.random() - 0.5) * 40, vy: -20,
          r: 5 + Math.random() * 4, color: '#84cc16', life: 0.32
        });
      }
    } else {
      let ix = 0;
      let iy = 0;
      if (this.keys['w'] || this.keys['arrowup']) iy -= 1;
      if (this.keys['s'] || this.keys['arrowdown']) iy += 1;
      if (this.keys['a'] || this.keys['arrowleft']) ix -= 1;
      if (this.keys['d'] || this.keys['arrowright']) ix += 1;

      if (Math.hypot(this.touchVec.x, this.touchVec.y) > 0.08) {
        ix = this.touchVec.x; iy = this.touchVec.y;
      } else if (Math.hypot(gp.x, gp.y) > 0.08) {
        ix = gp.x; iy = gp.y;
      }

      const mag = Math.hypot(ix, iy);
      if (mag > 1) { ix /= mag; iy /= mag; }

      const sprinting = this.keys['shift'] || gp.sprint || mag > 0.85;
      const maxSpeed = sprinting ? 355 : 245;
      const accel = 2950;
      const friction = 3450;

      if (mag > 0.05) {
        const targetVx = ix * maxSpeed * Math.min(1, mag);
        const targetVy = iy * maxSpeed * Math.min(1, mag);
        p.vx += Math.sign(targetVx - p.vx) * Math.min(Math.abs(targetVx - p.vx), accel * dt);
        p.vy += Math.sign(targetVy - p.vy) * Math.min(Math.abs(targetVy - p.vy), accel * dt);
        if (Math.abs(ix) > 0.1) p.facing = ix > 0 ? 1 : -1;
        p.isMoving = true;
      } else {
        const curSpd = Math.hypot(p.vx, p.vy);
        if (curSpd > 0) {
          const drop = Math.min(curSpd, friction * dt);
          p.vx *= (curSpd - drop) / curSpd;
          p.vy *= (curSpd - drop) / curSpd;
        }
        p.isMoving = Math.hypot(p.vx, p.vy) > 12;
      }
    }

    p.x += p.vx * dt;
    this.resolveWorldCollisions(p, z, 'x');
    p.y += p.vy * dt;
    this.resolveWorldCollisions(p, z, 'y');

    const speedNow = Math.hypot(p.vx, p.vy);
    if (speedNow > 18) {
      const prevSin = Math.sin(p.walkPhase);
      p.walkPhase += dt * (speedNow * 0.055);
      if (prevSin < 0 && Math.sin(p.walkPhase) >= 0) {
        window.Sound.sfxStep(!!z.is8Bit);
      }
    }

    // 4-WAY OPEN-WORLD BORDER TRANSITIONS (EAST / WEST / NORTH ROAD / SOUTH ROAD)
    const crossRoadX = z.width * 0.5;
    if (p.x > z.width - 24 && z.eastZone) {
      this.loadZone(z.eastZone, 70, p.y);
      return;
    }
    if (p.x < 24 && z.westZone) {
      const destZ = window.GAME_DB.zones[z.westZone];
      this.loadZone(z.westZone, destZ.width - 75, p.y);
      return;
    }
    if (z.northZone && p.y < 452 && Math.abs(p.x - crossRoadX) < 185) {
      const destZ = window.GAME_DB.zones[z.northZone];
      this.loadZone(z.northZone, destZ.width * 0.5, destZ.height - 95);
      return;
    }
    if (z.southZone && p.y > z.height - 52 && Math.abs(p.x - crossRoadX) < 220) {
      const destZ = window.GAME_DB.zones[z.southZone];
      this.loadZone(z.southZone, destZ.width * 0.5, 495);
      return;
    }

    p.x = Math.max(30, Math.min(z.width - 30, p.x));
    const minY = (z.northZone && Math.abs(p.x - crossRoadX) < 175) ? 430 : 458;
    const maxY = (z.southZone && Math.abs(p.x - crossRoadX) < 210) ? z.height - 35 : z.height - 62;
    p.y = Math.max(minY, Math.min(maxY, p.y));

    // Trailing Party Buddies
    if (Math.hypot(p.x - this.trail[0].x, p.y - this.trail[0].y) > 8) {
      this.trail.unshift({ x: p.x, y: p.y, facing: p.facing });
      if (this.trail.length > 60) this.trail.pop();
    }
    this.followersPos.forEach((f, idx) => {
      const targetNode = this.trail[Math.min(this.trail.length - 1, (idx + 1) * 7)];
      const dx = targetNode.x - f.x;
      const dy = targetNode.y - f.y;
      if (Math.hypot(dx, dy) > 4) {
        f.x += dx * Math.min(1, dt * 11);
        f.y += dy * Math.min(1, dt * 11);
        if (Math.abs(dx) > 1.5) f.facing = dx > 0 ? 1 : -1;
        f.isMoving = true;
        f.walkPhase += dt * 13;
      } else {
        f.isMoving = false;
      }
    });

    // Roaming Enemy Patrols
    for (const en of this.enemyStates) {
      if (en.stunTimer > 0) { en.stunTimer -= dt; continue; }
      en.curX += en.dir * 84 * dt;
      en.walkPhase += dt * 8;
      if (en.curX > en.x + en.patrolRange) en.dir = -1;
      if (en.curX < en.x - en.patrolRange) en.dir = 1;

      if (Math.hypot(en.curX - p.x, en.curY - p.y) < 38) {
        this.combat.startEncounter(en, p.dashTimer > 0);
        return;
      }
    }
  }

  resolveWorldCollisions(p, zone, axis) {
    const crossRoadX = zone.width * 0.5;
    for (const b of zone.buildings) {
      // Leave center North-road corridor clear if zone has a North exit
      if (zone.northZone && Math.abs((b.x + b.w * 0.5) - crossRoadX) < 110) continue;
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

  loop(now) {
    let frameDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    if (frameDt > 0.1) frameDt = 0.1;

    if (this.hitstop > 0) {
      this.hitstop -= frameDt;
      this.render();
      requestAnimationFrame((t) => this.loop(t));
      return;
    }

    this.accumulator += frameDt;
    while (this.accumulator >= this.FIXED_DT) {
      this.fixedUpdate(this.FIXED_DT);
      this.accumulator -= this.FIXED_DT;
    }

    this.combat.update(frameDt);
    if (this.cam.shake > 0) this.cam.shake = Math.max(0, this.cam.shake - frameDt * 38);
    if (this.shiftFlash > 0) this.shiftFlash = Math.max(0, this.shiftFlash - frameDt);

    const z = window.GAME_DB.zones[this.currentZoneId];
    const targetCamX = Math.max(0, Math.min(z.width - this.logicalW, this.player.x + this.player.vx * 0.16 - this.logicalW * 0.5));
    const targetCamY = Math.max(0, Math.min(z.height - this.logicalH, this.player.y - this.logicalH * 0.56));
    this.cam.x += (targetCamX - this.cam.x) * Math.min(1, frameDt * 9.5);
    this.cam.y += (targetCamY - this.cam.y) * Math.min(1, frameDt * 9.5);

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx * frameDt; pt.y += pt.vy * frameDt; pt.life -= frameDt;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.worldTexts.length - 1; i >= 0; i--) {
      const wt = this.worldTexts[i];
      wt.y -= 28 * frameDt; wt.life -= frameDt;
      if (wt.life <= 0) this.worldTexts.splice(i, 1);
    }
    this.snowflakes.forEach((s) => {
      s.x += s.vx * frameDt; s.y += s.vy * frameDt;
      if (s.y > 1180) { s.y = -10; s.x = Math.random() * z.width; }
      if (s.x < 0) s.x = z.width;
    });

    this.render();
    requestAnimationFrame((t) => this.loop(t));
  }

  render() {
    const ctx = this.ctx;
    const w = this.logicalW;
    const h = this.logicalH;

    ctx.save();
    if (this.cam.shake > 0) {
      ctx.translate((Math.random() - 0.5) * this.cam.shake, (Math.random() - 0.5) * this.cam.shake);
    }

    if (this.combat.active) {
      this.combat.render(ctx, w, h);
    } else {
      this.renderOverworld(ctx, w, h);
      this.renderLiveRadarMinimap(ctx, w, h);
    }

    if (this.shiftFlash > 0) {
      ctx.fillStyle = this.era === 'hero'
        ? `rgba(56, 189, 248, ${this.shiftFlash * 0.7})`
        : `rgba(192, 132, 252, ${this.shiftFlash * 0.7})`;
      ctx.fillRect(0, 0, w, h);
    }

    ctx.restore();
  }

  renderOverworld(ctx, w, h) {
    const z = window.GAME_DB.zones[this.currentZoneId];
    const is8Bit = !!z.is8Bit;

    const sky = ctx.createLinearGradient(0, 0, 0, 390);
    sky.addColorStop(0, z.bgTop);
    sky.addColorStop(1, z.bgSnow);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(-this.cam.x, -this.cam.y);

    // Distant Parallax Mountains
    ctx.fillStyle = z.hasRift ? '#3b0764' : (is8Bit ? '#15803d' : '#64748b');
    for (let mx = -100; mx < z.width + 300; mx += 340) {
      if (is8Bit) {
        ctx.fillRect(mx + 60, 220, 220, 210);
        ctx.fillRect(mx + 110, 155, 120, 65);
      } else {
        ctx.beginPath();
        ctx.moveTo(mx, 430); ctx.lineTo(mx + 180, 140); ctx.lineTo(mx + 360, 430);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.moveTo(mx + 180, 140); ctx.lineTo(mx + 125, 228); ctx.lineTo(mx + 235, 228);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = z.hasRift ? '#3b0764' : '#64748b';
      }
    }

    // Ground
    ctx.fillStyle = z.bgSnow;
    ctx.fillRect(0, 420, z.width, z.height - 420);

    // North & South Vertical Highway Connectors!
    const midX = z.width * 0.5;
    if (z.northZone) {
      ctx.fillStyle = '#334155';
      ctx.fillRect(midX - 85, 420, 170, z.roadY - 420);
      this.drawZoneArrow(ctx, midX, 455, `⬆ NORTH: ${window.GAME_DB.zones[z.northZone].name}`);
    }
    if (z.southZone) {
      ctx.fillStyle = '#334155';
      ctx.fillRect(midX - 95, z.roadY + 110, 190, z.height - (z.roadY + 110));
      this.drawZoneArrow(ctx, midX, z.height - 72, `⬇ SOUTH: ${window.GAME_DB.zones[z.southZone].name}`);
    }

    // Stark's Pond Frozen Ice & Swirling Reality Rift
    if (z.hasRift) {
      ctx.fillStyle = 'rgba(125, 211, 252, 0.45)';
      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(1580, 770, 420, 180, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const pulse = Math.sin(performance.now() * 0.004) * 15;
      const riftGrad = ctx.createRadialGradient(1700, 700, 12, 1700, 700, 135 + pulse);
      riftGrad.addColorStop(0, '#fde047');
      riftGrad.addColorStop(0.35, '#e879f9');
      riftGrad.addColorStop(0.75, '#7e22ce');
      riftGrad.addColorStop(1, 'rgba(88, 28, 135, 0)');
      ctx.fillStyle = riftGrad;
      ctx.beginPath();
      ctx.arc(1700, 700, 140 + pulse, 0, Math.PI * 2);
      ctx.fill();
    }

    // Main Horizontal Street
    ctx.fillStyle = is8Bit ? '#bbf7d0' : '#cbd5e1';
    ctx.fillRect(0, z.roadY - 58, z.width, 46);
    ctx.fillStyle = is8Bit ? '#ca8a04' : '#334155';
    ctx.fillRect(0, z.roadY - 12, z.width, 135);
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 3;
    ctx.setLineDash([28, 22]);
    ctx.beginPath();
    ctx.moveTo(0, z.roadY + 55); ctx.lineTo(z.width, z.roadY + 55);
    ctx.stroke();
    ctx.setLineDash([]);

    if (z.eastZone) {
      this.drawZoneArrow(ctx, z.width - 125, z.roadY + 50, `EAST ➡ ${window.GAME_DB.zones[z.eastZone].name}`);
    }
    if (z.westZone) {
      this.drawZoneArrow(ctx, 130, z.roadY + 50, `⬅ WEST ${window.GAME_DB.zones[z.westZone].name}`);
    }

    // 2.5D Y-Sorted Entities
    const drawables = [];

    for (let tx = 80; tx < z.width; tx += 250) {
      if (z.northZone && Math.abs(tx - midX) < 130) continue;
      drawables.push({ y: 428, draw: () => window.PaperArt.drawPineTree(ctx, tx, 428, 1.05, is8Bit) });
    }

    z.buildings.forEach((b) => {
      if (z.northZone && Math.abs((b.x + b.w * 0.5) - midX) < 110) return;
      drawables.push({ y: b.y + b.h, draw: () => window.PaperArt.drawBuilding(ctx, b, is8Bit) });
    });

    z.props.forEach((pr) => {
      if (this.lootedProps[pr.id]) return;
      drawables.push({ y: pr.y, draw: () => this.drawProp(ctx, pr) });
    });

    z.npcs.forEach((npc) => {
      drawables.push({
        y: npc.y,
        draw: () => {
          window.PaperArt.drawCharacter(ctx, {
            x: npc.x, y: npc.y, id: npc.charId, era: this.era, facing: -1, is8Bit
          });
          let tagIcon = '💬';
          let tagCol = '#fde047';
          if (npc.shopId) { tagIcon = '🛒'; tagCol = '#4ade80'; }
          if (npc.sideQuestId) {
            const st = this.sideQuestState[npc.sideQuestId]?.status || 'not_started';
            if (st === 'not_started') { tagIcon = '❗'; tagCol = '#38bdf8'; }
            else if (st === 'ready_turnin') { tagIcon = '🎁'; tagCol = '#4ade80'; }
          }
          this.drawOverheadTag(ctx, npc.x, npc.y - 76, `${tagIcon} ${npc.name} [E]`, tagCol);
        }
      });
    });

    this.enemyStates.forEach((en) => {
      drawables.push({
        y: en.curY,
        draw: () => {
          window.PaperArt.drawCharacter(ctx, {
            x: en.curX, y: en.curY, id: en.charId, era: 'hero',
            facing: en.dir, walkPhase: en.walkPhase, isMoving: en.stunTimer <= 0,
            scale: en.isBoss ? 1.3 : 1.0,
            statuses: en.stunTimer > 0 ? ['gross'] : [],
            is8Bit
          });
          this.drawOverheadTag(
            ctx, en.curX, en.curY - (en.isBoss ? 96 : 76),
            en.stunTimer > 0 ? '🤢 STUNNED — STRIKE [E]!' : `⚔️ ${en.label}`,
            en.isBoss ? '#f43f5e' : '#fb923c'
          );
        }
      });
    });

    [1, 2].forEach((slotIdx, i) => {
      const heroId = this.party[slotIdx];
      if (!heroId) return;
      const fp = this.followersPos[i];
      drawables.push({
        y: fp.y,
        draw: () => window.PaperArt.drawCharacter(ctx, {
          x: fp.x, y: fp.y, id: heroId, era: this.era,
          facing: fp.facing, walkPhase: fp.walkPhase, isMoving: fp.isMoving, scale: 0.96, is8Bit
        })
      });
    });

    drawables.push({
      y: this.player.y,
      draw: () => {
        const p = this.player;
        if (p.fartWaveTimer > 0) {
          ctx.strokeStyle = `rgba(163, 230, 53, ${p.fartWaveTimer * 2})`;
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.arc(p.x, p.y - 16, (0.45 - p.fartWaveTimer) * 440, 0, Math.PI * 2);
          ctx.stroke();
        }
        window.PaperArt.drawCharacter(ctx, {
          x: p.x, y: p.y, id: 'newkid', era: this.era,
          facing: p.facing, walkPhase: p.walkPhase, isMoving: p.isMoving,
          customColor: this.customSuitColor, is8Bit
        });
        if (p.strikeTimer > 0) {
          ctx.strokeStyle = this.era === 'hero' ? '#38bdf8' : '#fde047';
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.arc(p.x + p.facing * 26, p.y - 22, 34, -0.9, 0.9, false);
          ctx.stroke();
        }
      }
    });

    drawables.sort((a, b) => a.y - b.y);
    drawables.forEach((d) => d.draw());

    this.particles.forEach((pt) => {
      ctx.fillStyle = pt.color;
      ctx.globalAlpha = Math.max(0, Math.min(1, pt.life * 2));
      ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2); ctx.fill();
    });
    ctx.globalAlpha = 1;

    this.worldTexts.forEach((wt) => {
      ctx.font = '900 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#09090b';
      ctx.lineWidth = 3.5;
      ctx.strokeText(wt.text, wt.x, wt.y);
      ctx.fillStyle = wt.color;
      ctx.fillText(wt.text, wt.x, wt.y);
    });

    if (!is8Bit) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
      this.snowflakes.forEach((s) => {
        ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
      });
    }

    ctx.restore();

    // Subtle Dynamic Dusk / Night Ambient Tint
    const nightAlpha = Math.max(0, Math.sin(this.timeOfDay * Math.PI * 2 - 1.2) * 0.24);
    if (nightAlpha > 0.01 && !is8Bit) {
      ctx.fillStyle = `rgba(15, 23, 42, ${nightAlpha})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  // -----------------------------------------------------------------------
  // LIVE INTERACTIVE RADAR MINIMAP + GPS COMPASS OVERLAY (Bottom-Right)
  // -----------------------------------------------------------------------
  renderLiveRadarMinimap(ctx, w, h) {
    // Hide radar on narrow mobile screens when virtual action buttons occupy bottom-right
    if (w < 780) return;

    const z = window.GAME_DB.zones[this.currentZoneId];
    const mw = 176;
    const mh = 104;
    const mx = w - mw - 16;
    const my = h - mh - 16;

    ctx.save();
    ctx.fillStyle = 'rgba(9, 9, 11, 0.86)';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(mx, my - 26, mw, mh + 26, 12);
    ctx.fill();
    ctx.stroke();

    // GPS Compass Header inside Minimap
    const gps = this.getGPSGuidance();
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(gps ? `🧭 ${gps.arrow}` : '🗺️ RADAR [M]', mx + 8, my - 10);
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'right';
    ctx.fillText('[M] Map', mx + mw - 8, my - 10);

    // Map road strip
    const sx = mw / z.width;
    const sy = mh / z.height;
    ctx.fillStyle = 'rgba(51, 65, 85, 0.85)';
    ctx.fillRect(mx + 2, my + z.roadY * sy - 4, mw - 4, 12);

    // Buildings & Shops (Green = Shop, Slate = Building)
    z.buildings.forEach((b) => {
      ctx.fillStyle = b.isShop ? '#22c55e' : '#64748b';
      ctx.fillRect(mx + b.x * sx, my + b.y * sy, Math.max(5, b.w * sx), Math.max(5, b.h * sy * 0.6));
    });

    // NPCs / Quests (Gold/Cyan dots)
    z.npcs.forEach((n) => {
      ctx.fillStyle = n.sideQuestId ? '#38bdf8' : (n.shopId ? '#4ade80' : '#fde047');
      ctx.beginPath(); ctx.arc(mx + n.x * sx, my + n.y * sy, 3.2, 0, Math.PI * 2); ctx.fill();
    });

    // Quest Pickups
    z.props.forEach((pr) => {
      if (this.lootedProps[pr.id]) return;
      if (pr.type === 'quest_pickup' || pr.type === 'chinpokomon') {
        ctx.fillStyle = pr.type === 'chinpokomon' ? '#f472b6' : '#38bdf8';
        ctx.beginPath(); ctx.arc(mx + pr.x * sx, my + pr.y * sy, 3, 0, Math.PI * 2); ctx.fill();
      }
    });

    // Roaming Enemies (Red dots)
    this.enemyStates.forEach((e) => {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath(); ctx.arc(mx + e.curX * sx, my + e.curY * sy, e.isBoss ? 4.5 : 3, 0, Math.PI * 2); ctx.fill();
    });

    // Player Pulse Dot
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(mx + this.player.x * sx, my + this.player.y * sy, 4.2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.restore();
  }

  drawProp(ctx, pr) {
    ctx.save();
    ctx.translate(pr.x, pr.y);
    if (pr.type === 'chest') {
      ctx.fillStyle = '#ca8a04';
      ctx.fillRect(-18, -22, 36, 22);
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 2;
      ctx.strokeRect(-18, -22, 36, 22);
      this.drawOverheadTag(ctx, 0, -30, '🎁 Loot [E]', '#fde047');
    } else if (pr.type === 'chinpokomon') {
      const bob = Math.sin(performance.now() * 0.006) * 4;
      ctx.fillStyle = '#f472b6';
      ctx.beginPath(); ctx.arc(0, -14 + bob, 11, 0, Math.PI * 2); ctx.fill();
      this.drawOverheadTag(ctx, 0, -32 + bob, `🐾 ${pr.name} [E]`, '#f472b6');
    } else if (pr.type === 'quest_pickup') {
      const bob = Math.sin(performance.now() * 0.007) * 5;
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath(); ctx.arc(0, -15 + bob, 12, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
      this.drawOverheadTag(ctx, 0, -34 + bob, `${pr.label} [E]`, '#38bdf8');
    } else if (pr.type === 'fast_travel') {
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -46); ctx.stroke();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath(); ctx.moveTo(0, -46); ctx.lineTo(30, -36); ctx.lineTo(0, -26); ctx.closePath(); ctx.fill();
      this.drawOverheadTag(ctx, 0, -54, '♿ World Map & Travel [E / M]', '#38bdf8');
    }
    ctx.restore();
  }

  drawOverheadTag(ctx, x, y, text, color) {
    ctx.save();
    ctx.font = 'bold 11px system-ui, sans-serif';
    const tw = ctx.measureText(text).width + 14;
    ctx.fillStyle = 'rgba(9, 9, 11, 0.84)';
    ctx.beginPath();
    ctx.roundRect(x - tw * 0.5, y - 13, tw, 18, 6);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  drawZoneArrow(ctx, x, y, label) {
    ctx.save();
    ctx.font = 'bold 12px system-ui, sans-serif';
    const tw = ctx.measureText(label).width + 22;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(x - tw * 0.5, y - 16, tw, 24, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e0f2fe';
    ctx.textAlign = 'center';
    ctx.fillText(label, x, y);
    ctx.restore();
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.Game = new FracturedStickGame();
});
