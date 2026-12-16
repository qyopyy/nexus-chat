class UIManager {
  constructor(game) {
    this.game = game;
    this.phoneOpen = false;
    this.phoneTab = 'squad'; // 'squad' | 'quests' | 'gear' | 'craft' | 'perks'
    this.mapOpen = false;
    this.shopOpen = false;
    this.currentShopId = 'city_wok';
    this.dialogueQueue = [];
    this.dialogueSpeaker = '';
  }

  init() {
    document.getElementById('btn-open-map').addEventListener('click', () => this.toggleMap());
    document.getElementById('btn-open-quests').addEventListener('click', () => {
      this.phoneTab = 'quests';
      this.togglePhone(true);
    });
    document.getElementById('btn-era-shift').addEventListener('click', () => this.game.toggleEra());
    document.getElementById('btn-open-phone').addEventListener('click', () => this.togglePhone());
    document.getElementById('btn-mute').addEventListener('click', (e) => {
      window.Sound.muted = !window.Sound.muted;
      e.currentTarget.textContent = window.Sound.muted ? '🔇' : '🔊';
    });
    document.getElementById('btn-touch-toggle').addEventListener('click', () => {
      document.getElementById('mobile-controls').classList.toggle('force-show');
    });

    document.getElementById('dialogue-box').addEventListener('click', () => this.advanceDialogue());
    document.getElementById('btn-close-phone').addEventListener('click', () => this.togglePhone(false));
    document.getElementById('btn-close-shop').addEventListener('click', () => this.toggleShop(false));
    document.getElementById('btn-close-map').addEventListener('click', () => this.toggleMap(false));

    this.setupMobileTouchControls();
    this.updateTopHUD();
  }

  setupMobileTouchControls() {
    const stickZone = document.getElementById('joystick-zone');
    const stickKnob = document.getElementById('joystick-knob');
    let activeTouchId = null;
    let centerX = 0;
    let centerY = 0;
    const maxRadius = 46;

    const resetStick = () => {
      activeTouchId = null;
      stickKnob.style.transform = `translate(0px, 0px)`;
      this.game.touchVec.x = 0;
      this.game.touchVec.y = 0;
    };

    stickZone.addEventListener('touchstart', (e) => {
      e.preventDefault();
      window.Sound.init();
      if (activeTouchId !== null) return;
      const t = e.changedTouches[0];
      activeTouchId = t.identifier;
      const rect = stickZone.getBoundingClientRect();
      centerX = rect.left + rect.width * 0.5;
      centerY = rect.top + rect.height * 0.5;
      updateKnob(t.clientX, t.clientY);
    }, { passive: false });

    stickZone.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === activeTouchId) {
          updateKnob(t.clientX, t.clientY);
          break;
        }
      }
    }, { passive: false });

    const endHandler = (e) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === activeTouchId) {
          resetStick();
          break;
        }
      }
    };
    stickZone.addEventListener('touchend', endHandler);
    stickZone.addEventListener('touchcancel', endHandler);

    const updateKnob = (cx, cy) => {
      let dx = cx - centerX;
      let dy = cy - centerY;
      const dist = Math.hypot(dx, dy);
      if (dist > maxRadius) {
        dx = (dx / dist) * maxRadius;
        dy = (dy / dist) * maxRadius;
      }
      stickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.game.touchVec.x = dx / maxRadius;
      this.game.touchVec.y = dy / maxRadius;
    };

    const bindTouchBtn = (id, fn) => {
      const btn = document.getElementById(id);
      const trigger = (e) => {
        e.preventDefault();
        window.Sound.init();
        if (navigator.vibrate) navigator.vibrate(15);
        fn();
      };
      btn.addEventListener('touchstart', trigger, { passive: false });
      btn.addEventListener('mousedown', trigger);
    };

    bindTouchBtn('mbtn-dash', () => this.game.triggerDash());
    bindTouchBtn('mbtn-strike', () => this.game.triggerInteractOrStrike());
    bindTouchBtn('mbtn-fart', () => this.game.triggerOverworldFart());
    bindTouchBtn('mbtn-shift', () => this.game.toggleEra());
  }

  updateTopHUD() {
    const g = this.game;
    const isHero = g.era === 'hero';
    const eraBadge = document.getElementById('era-badge');
    eraBadge.textContent = isHero ? '🦸 SUPERHERO (FBW)' : '👑 FANTASY (SoT)';
    eraBadge.className = isHero ? 'badge hero-mode' : 'badge fantasy-mode';

    const might = g.getEquippedArtifact().might + g.getEquippedWeapon().atk * 5 + g.level * 25;
    document.getElementById('hud-stats').textContent = `LV ${g.level} • ⚡ ${might} MIGHT • 💰 $${g.gold} • ⚙️ ${g.scrap} Scrap`;
    document.getElementById('hud-zone').textContent = `📍 ${window.GAME_DB.zones[g.currentZoneId].name}`;

    // Active Tracked Quest (Main or Side Quest!)
    const tracked = g.getTrackedQuestInfo();
    const qEl = document.getElementById('hud-quest');
    qEl.textContent = `${tracked.icon} ${tracked.title}: ${tracked.desc}`;
    qEl.style.color = tracked.isSide ? '#38bdf8' : '#fde047';
  }

  showToast(title, sub = '', color = '#fde047') {
    const box = document.getElementById('quest-toast');
    box.style.borderColor = color;
    box.innerHTML = `<div style="color:${color};font-weight:900;font-size:13px">${title}</div><div style="font-size:11.5px;color:#e2e8f0;margin-top:2px">${sub}</div>`;
    box.classList.remove('hidden');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => box.classList.add('hidden'), 3800);
  }

  showDialogue(speaker, lines, onDone = null) {
    this.dialogueSpeaker = speaker;
    this.dialogueQueue = [...lines];
    this.onDialogueDone = onDone;
    document.getElementById('dialogue-box').classList.remove('hidden');
    this.renderCurrentDialogueLine();
  }

  renderCurrentDialogueLine() {
    if (this.dialogueQueue.length === 0) {
      document.getElementById('dialogue-box').classList.add('hidden');
      if (this.onDialogueDone) {
        const cb = this.onDialogueDone;
        this.onDialogueDone = null;
        cb();
      }
      return;
    }
    document.getElementById('dialogue-speaker').textContent = this.dialogueSpeaker;
    document.getElementById('dialogue-text').textContent = this.dialogueQueue[0];
    window.Sound.playTone(340 + Math.random() * 120, 'triangle', 0.07, 0.08);
  }

  advanceDialogue() {
    if (this.dialogueQueue.length === 0) return;
    this.dialogueQueue.shift();
    this.renderCurrentDialogueLine();
  }

  // -----------------------------------------------------------------------
  // FULL-SCREEN INTERACTIVE OPEN-WORLD TOWN MAP ([M])
  // -----------------------------------------------------------------------
  toggleMap(force = null) {
    if (this.game.combat.active) return;
    if (this.phoneOpen) this.togglePhone(false);
    if (this.shopOpen) this.toggleShop(false);
    this.mapOpen = force !== null ? force : !this.mapOpen;
    document.getElementById('map-modal').classList.toggle('hidden', !this.mapOpen);
    if (this.mapOpen) {
      window.Sound.sfxMapPing();
      this.renderWorldMap();
    }
  }

  renderWorldMap() {
    const g = this.game;
    const container = document.getElementById('map-body');
    const mq = window.GAME_DB.mainQuests[Math.min(g.mainQuestStage, window.GAME_DB.mainQuests.length - 1)];

    // Build 3x3 District Grid Layout
    const gridCells = [];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const zone = Object.values(window.GAME_DB.zones).find((z) => z.mapCol === c && z.mapRow === r);
        if (!zone) {
          gridCells.push(`<div class="map-cell empty"><div class="mountain-deco">🏔️ Rocky Mountains</div></div>`);
          continue;
        }
        const isHere = g.currentZoneId === zone.id;
        const unlockedFT = g.discoveredZones[zone.id];
        const hasMainQuest = mq && mq.zone === zone.id && g.mainQuestStage < 6;

        // Count active/available Side Quests & Shops in this zone
        const shopsInZone = zone.buildings.filter((b) => b.isShop).length;
        const sideQuestsHere = Object.values(window.GAME_DB.sideQuests).filter((sq) => {
          const st = g.sideQuestState[sq.id]?.status || 'not_started';
          if (st === 'completed') return false;
          if (st === 'not_started' && sq.startZone === zone.id) return true;
          if (st === 'active' && sq.targetZone === zone.id) return true;
          if (st === 'ready_turnin' && sq.startZone === zone.id) return true;
          return false;
        });

        const chinLeft = zone.props.filter((p) => p.type === 'chinpokomon' && !g.lootedProps[p.id]).length;
        const enemiesLeft = zone.enemies.filter((e) => !g.defeatedEncounters[e.id]).length;

        gridCells.push(`
          <div class="map-cell ${isHere ? 'current' : ''} ${zone.is8Bit ? 'retro-cell' : ''}">
            <div class="map-cell-top">
              <span class="map-zone-title">${zone.is8Bit ? '🍁 ' : ''}${zone.name}</span>
              ${isHere ? '<span class="here-pill">📍 YOU ARE HERE</span>' : ''}
            </div>
            <div class="map-badges">
              ${hasMainQuest ? `<span class="m-tag gold">⭐ MAIN: ${mq.title}</span>` : ''}
              ${sideQuestsHere.map((sq) => `<span class="m-tag cyan">❗ ${sq.title}</span>`).join('')}
              ${shopsInZone > 0 ? `<span class="m-tag green">🛒 ${shopsInZone} Shop${shopsInZone > 1 ? 's' : ''}</span>` : ''}
              ${chinLeft > 0 ? `<span class="m-tag pink">🐾 ${chinLeft} Chinpokomon</span>` : ''}
              ${enemiesLeft > 0 ? `<span class="m-tag red">⚔️ ${enemiesLeft} Patrol${enemiesLeft > 1 ? 's' : ''}</span>` : '<span class="m-tag clear">✅ Area Clear</span>'}
            </div>
            <div class="map-actions">
              <button class="map-btn waypoint" data-wp="${zone.id}">🧭 Set GPS Waypoint</button>
              <button class="map-btn travel" data-ft="${zone.id}" ${isHere ? 'disabled' : ''}>
                ♿ ${isHere ? 'Current Zone' : (unlockedFT ? 'Timmy Express Travel' : 'Timmy Express (Direct)')}
              </button>
            </div>
          </div>
        `);
      }
    }

    const doneSide = Object.values(g.sideQuestState).filter((s) => s.status === 'completed').length;
    const totalSide = Object.keys(window.GAME_DB.sideQuests).length;

    container.innerHTML = `
      <div class="map-summary-bar">
        <span>🗺️ Districts Explored: <b>${Object.keys(g.discoveredZones).length}/7</b></span>
        <span>⭐ Main Campaign: <b>Ch. ${Math.min(6, g.mainQuestStage + 1)}/6</b></span>
        <span>❗ Side Quests: <b>${doneSide}/${totalSide}</b></span>
        <span>🐾 Chinpokomon: <b>${g.chinpokomon.length}/7</b></span>
        <span>🧭 Active GPS: <b style="color:#38bdf8">${g.customWaypointZone ? window.GAME_DB.zones[g.customWaypointZone].name : 'Auto Quest Target'}</b></span>
      </div>
      <div class="world-map-grid">${gridCells.join('')}</div>
      <div class="map-legend">
        <span>⭐ Gold = Main Story</span> • <span>❗ Cyan = Side Quest</span> • <span>🛒 Green = Open Shop</span> • <span>♿ Click any District to Fast-Travel via Timmy Express!</span>
      </div>
    `;

    container.querySelectorAll('[data-ft]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dest = btn.getAttribute('data-ft');
        this.toggleMap(false);
        window.Sound.sfxShift(true);
        g.loadZone(dest, 480, 695);
        g.addWorldText(480, 625, `♿ TIMMY EXPRESS -> ${window.GAME_DB.zones[dest].name}!`, '#fde047');
      });
    });

    container.querySelectorAll('[data-wp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const zId = btn.getAttribute('data-wp');
        g.customWaypointZone = g.customWaypointZone === zId ? null : zId;
        window.Sound.sfxMapPing();
        this.renderWorldMap();
      });
    });
  }

  // -----------------------------------------------------------------------
  // COONBOOK SMARTPHONE OS ([TAB]) — 5 APPS: SQUAD, QUESTS, GEAR, CRAFT, PERKS
  // -----------------------------------------------------------------------
  togglePhone(force = null) {
    if (this.game.combat.active) return;
    if (this.mapOpen) this.toggleMap(false);
    if (this.shopOpen) this.toggleShop(false);
    this.phoneOpen = force !== null ? force : !this.phoneOpen;
    document.getElementById('phone-modal').classList.toggle('hidden', !this.phoneOpen);
    if (this.phoneOpen) this.renderPhoneContent();
  }

  renderPhoneContent() {
    const g = this.game;
    const body = document.getElementById('phone-body');

    const tabs = [
      { id: 'squad', label: '👥 Squad & Summons' },
      { id: 'quests', label: '📜 Quest Journal' },
      { id: 'gear', label: '⚔️ Weapons & DNA' },
      { id: 'craft', label: '🛠️ Crafting App' },
      { id: 'perks', label: `🧬 Perk Tree (${g.perkPoints} pts)` }
    ];

    const navHtml = `
      <div class="phone-tabs">
        ${tabs.map((t) => `<button class="ptab-btn ${this.phoneTab === t.id ? 'active' : ''}" data-ptab="${t.id}">${t.label}</button>`).join('')}
      </div>
    `;

    let tabBody = '';
    if (this.phoneTab === 'squad') {
      const allBuddies = ['cartman', 'kyle', 'kenny', 'butters', 'stan', 'tweek', 'craig', 'wendy'];
      const buddyCards = allBuddies.map((bid) => {
        const h = window.GAME_DB.heroes[bid];
        const unlocked = g.unlockedHeroes.includes(bid);
        const active = g.party.includes(bid);
        const roleTitle = g.era === 'hero' ? h.hero.title : h.fantasy.title;
        return `
          <button class="phone-card ${active ? 'selected' : ''}" ${unlocked ? '' : 'disabled'} data-buddy="${bid}">
            <div class="card-title">${h.baseName} ${active ? '✅ IN SQUAD' : (unlocked ? '' : '🔒 LOCKED')}</div>
            <div class="card-sub">${unlocked ? `${roleTitle} • HP ${h.hp} • Move ${h.moveRange}` : h.unlockHint}</div>
          </button>
        `;
      }).join('');

      const sumCards = Object.values(window.GAME_DB.summons).map((s) => {
        const unlocked = g.unlockedSummons.includes(s.id);
        return `
          <div class="phone-card ${unlocked ? 'selected' : ''}" style="opacity:${unlocked ? 1 : 0.55}">
            <div class="card-title">🌟 ${s.name} ${unlocked ? '✅ READY' : '🔒 Side Quest Reward'}</div>
            <div class="card-sub">${s.desc}</div>
          </div>
        `;
      }).join('');

      tabBody = `
        <div class="phone-grid">
          <div class="phone-section">
            <h4>👥 Active 3-Hero Battle Party (Click to Swap Buddies)</h4>
            <div class="cards-wrap">${buddyCards}</div>
          </div>
          <div class="phone-section">
            <h4>🌟 Unlocked Combat Summons (1 Use Per Battle)</h4>
            <div class="cards-wrap">${sumCards}</div>
            <h4 style="margin-top:14px">💾 Save / Load Progress</h4>
            <p class="stat-line">📱 Coonstagram Followers: <b>${g.followers}</b> • 🐾 Chinpokomon: <b>${g.chinpokomon.length}/7</b></p>
            <div class="save-row">
              <button id="btn-save-game" class="action-btn green">💾 Save Game</button>
              <button id="btn-load-game" class="action-btn blue">📂 Load Save</button>
            </div>
          </div>
        </div>
      `;
    } else if (this.phoneTab === 'quests') {
      const mq = window.GAME_DB.mainQuests[Math.min(g.mainQuestStage, window.GAME_DB.mainQuests.length - 1)];
      const mainListHtml = window.GAME_DB.mainQuests.slice(0, 6).map((q) => {
        const st = g.mainQuestStage > q.stage ? '✅ COMPLETED' : (g.mainQuestStage === q.stage ? '⭐ ACTIVE CHAPTER' : '🔒 UPCOMING');
        return `
          <div class="phone-card ${g.mainQuestStage === q.stage ? 'selected' : ''}">
            <div class="card-title">${q.title} <span style="float:right;font-size:11px;color:#fde047">${st}</span></div>
            <div class="card-sub">${q.desc} (${window.GAME_DB.zones[q.zone].name})</div>
          </div>
        `;
      }).join('');

      const sideListHtml = Object.values(window.GAME_DB.sideQuests).map((sq) => {
        const state = g.sideQuestState[sq.id] || { status: 'not_started', count: 0 };
        let badge = '⚪ Available at ' + window.GAME_DB.zones[sq.startZone].name;
        if (state.status === 'active') {
          const prog = sq.needCount ? ` (${state.count || 0}/${sq.needCount})` : '';
          badge = `❗ IN PROGRESS${prog}`;
        } else if (state.status === 'ready_turnin') {
          badge = `🎁 TURN IN TO ${sq.giver.toUpperCase()}!`;
        } else if (state.status === 'completed') {
          badge = '✅ COMPLETED';
        }
        const isTracked = g.trackedSideQuestId === sq.id;
        return `
          <div class="phone-card ${isTracked ? 'selected' : ''}">
            <div class="card-title">${sq.title} <span style="float:right;font-size:10.5px;color:#38bdf8">${badge}</span></div>
            <div class="card-sub">Giver: <b>${sq.giver}</b> — ${sq.desc}</div>
            <div class="card-sub" style="color:#86efac;margin-top:3px">Reward: ${sq.rewardText}</div>
            ${state.status !== 'completed' ? `<button class="mini-track-btn" data-track-sq="${sq.id}">${isTracked ? '🧭 Tracking on HUD (Click for Main)' : '🧭 Track on HUD'}</button>` : ''}
          </div>
        `;
      }).join('');

      tabBody = `
        <div class="phone-grid">
          <div class="phone-section">
            <h4>⭐ Main Story Campaign (${Math.min(6, g.mainQuestStage)}/6 Completed)</h4>
            <div class="cards-wrap">${mainListHtml}</div>
          </div>
          <div class="phone-section">
            <h4>❗ South Park Side Quests (9 Iconic Stories)</h4>
            <div class="cards-wrap">${sideListHtml}</div>
          </div>
        </div>
      `;
    } else if (this.phoneTab === 'gear') {
      const weaponsHtml = g.ownedWeapons.map((wid) => {
        const w = window.GAME_DB.gear.weapons.find((x) => x.id === wid);
        const eq = g.equippedWeapon === wid;
        return `<button class="phone-pill ${eq ? 'selected' : ''}" data-weapon="${wid}">⚔️ ${w.name} ${eq ? '✅ EQUIPPED' : ''}</button>`;
      }).join('');

      const artifactsHtml = g.ownedArtifacts.map((aid) => {
        const a = window.GAME_DB.gear.artifacts.find((x) => x.id === aid);
        const eq = g.equippedArtifact === aid;
        return `<button class="phone-pill ${eq ? 'selected' : ''}" data-artifact="${aid}">🧬 ${a.name} ${eq ? '✅ EQUIPPED' : ''}</button>`;
      }).join('');

      const colors = ['#2563eb', '#dc2626', '#16a34a', '#9333ea', '#eab308', '#06b6d4', '#ec4899'];
      const colorHtml = colors.map((c) => `
        <button class="color-swatch ${g.customSuitColor === c ? 'active' : ''}" style="background:${c}" data-color="${c}"></button>
      `).join('');

      const invHtml = Object.values(window.GAME_DB.items).map((it) => `
        <div class="stat-line">🎒 <b>${it.name}</b>: x${g.inventory[it.id] || 0} — <span style="color:#94a3b8">${it.desc}</span></div>
      `).join('');

      tabBody = `
        <div class="phone-grid">
          <div class="phone-section">
            <h4>⚔️ Stick of Truth Weapons</h4>
            <div class="pills-wrap">${weaponsHtml}</div>
            <h4 style="margin-top:12px">🧬 Fractured But Whole Might Artifacts</h4>
            <div class="pills-wrap">${artifactsHtml}</div>
          </div>
          <div class="phone-section">
            <h4>🎨 New Kid Superhero Suit Tint</h4>
            <div class="swatch-row">${colorHtml}</div>
            <h4 style="margin-top:14px">🎒 Consumable Backpack</h4>
            ${invHtml}
          </div>
        </div>
      `;
    } else if (this.phoneTab === 'craft') {
      const recHtml = window.GAME_DB.recipes.map((r) => {
        const it = window.GAME_DB.items[r.result];
        const canAfford = g.scrap >= r.scrapCost;
        return `
          <div class="shop-item">
            <div>
              <b>🛠️ ${r.desc}</b> (Owned: ${g.inventory[r.result] || 0})<br>
              <small style="color:#94a3b8">${it.desc}</small>
            </div>
            <button class="action-btn ${canAfford ? 'green' : ''}" ${canAfford ? '' : 'disabled'} data-craft="${r.id}">
              Craft (${r.scrapCost} ⚙️)
            </button>
          </div>
        `;
      }).join('');

      tabBody = `
        <div class="phone-section">
          <h4>🛠️ Freeman & CoonTech Crafting Bench — Your Tech Scrap: <span style="color:#38bdf8">${g.scrap} ⚙️</span></h4>
          <p class="stat-line" style="color:#94a3b8;margin-bottom:10px">Collect Tech Scrap from chests, trash cans, side quests, and enemy patrols across all 7 districts!</p>
          <div class="shop-list">${recHtml}</div>
        </div>
      `;
    } else if (this.phoneTab === 'perks') {
      const perkDefs = [
        { id: 'stickMastery', name: '⚔️ Stick & Blade Mastery', max: 5, desc: '+6 Bonus Attack Damage per rank for all 3 active party members.' },
        { id: 'fartPotency', name: '💨 Dragonshout & TimeFart Potency', max: 5, desc: '+6% Faster Fart Gauge charge per hit & +14 Ultimate Damage per rank.' },
        { id: 'gridAgility', name: '👟 Tactical Grid & Knockback Mastery', max: 3, desc: 'Rank 1 grants +1 Grid Move Range to all heroes! Every rank adds +8 Wall/Collision Slam Damage.' }
      ];
      const perksHtml = perkDefs.map((pk) => {
        const cur = g.perks[pk.id] || 0;
        const canUp = g.perkPoints > 0 && cur < pk.max;
        return `
          <div class="shop-item">
            <div>
              <b>${pk.name}</b> — <span style="color:#fde047">Rank ${cur}/${pk.max}</span><br>
              <small style="color:#cbd5e1">${pk.desc}</small>
            </div>
            <button class="action-btn ${canUp ? 'blue' : ''}" ${canUp ? '' : 'disabled'} data-perk="${pk.id}">
              ${cur >= pk.max ? 'MAXED' : 'Upgrade (1 Pt)'}
            </button>
          </div>
        `;
      }).join('');

      tabBody = `
        <div class="phone-section">
          <h4>🧬 New Kid Mastery & Multi-Era Perks — Available Perk Points: <span style="color:#4ade80">${g.perkPoints}</span></h4>
          <p class="stat-line" style="color:#94a3b8;margin-bottom:10px">Earn +1 Perk Point every time you Level Up from battles, Chinpokomon, and quests!</p>
          <div class="shop-list">${perksHtml}</div>
        </div>
      `;
    }

    body.innerHTML = navHtml + tabBody;

    // Bind Tab Switchers
    body.querySelectorAll('[data-ptab]').forEach((b) => {
      b.addEventListener('click', () => {
        this.phoneTab = b.getAttribute('data-ptab');
        window.Sound.sfxStep();
        this.renderPhoneContent();
      });
    });

    // Squad Swapping
    body.querySelectorAll('[data-buddy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const bid = btn.getAttribute('data-buddy');
        if (!g.unlockedHeroes.includes(bid) || g.party.includes(bid)) return;
        g.party = ['newkid', g.party[2] || 'cartman', bid];
        if (g.party[1] === g.party[2]) g.party[1] = 'cartman';
        window.Sound.sfxCoin();
        this.renderPhoneContent();
      });
    });

    // Side Quest Tracker
    body.querySelectorAll('[data-track-sq]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sqId = btn.getAttribute('data-track-sq');
        g.trackedSideQuestId = g.trackedSideQuestId === sqId ? null : sqId;
        window.Sound.sfxMapPing();
        this.updateTopHUD();
        this.renderPhoneContent();
      });
    });

    // Gear & Suit Color
    body.querySelectorAll('[data-weapon]').forEach((btn) => {
      btn.addEventListener('click', () => {
        g.equippedWeapon = btn.getAttribute('data-weapon');
        window.Sound.sfxCoin();
        this.updateTopHUD();
        this.renderPhoneContent();
      });
    });
    body.querySelectorAll('[data-artifact]').forEach((btn) => {
      btn.addEventListener('click', () => {
        g.equippedArtifact = btn.getAttribute('data-artifact');
        window.Sound.sfxCoin();
        this.updateTopHUD();
        this.renderPhoneContent();
      });
    });
    body.querySelectorAll('[data-color]').forEach((btn) => {
      btn.addEventListener('click', () => {
        g.customSuitColor = btn.getAttribute('data-color');
        this.renderPhoneContent();
      });
    });

    // Crafting
    body.querySelectorAll('[data-craft]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rec = window.GAME_DB.recipes.find((x) => x.id === btn.getAttribute('data-craft'));
        if (rec && g.scrap >= rec.scrapCost) {
          g.scrap -= rec.scrapCost;
          g.inventory[rec.result] = (g.inventory[rec.result] || 0) + rec.qty;
          window.Sound.sfxCoin();
          this.updateTopHUD();
          this.renderPhoneContent();
        }
      });
    });

    // Perks
    body.querySelectorAll('[data-perk]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pid = btn.getAttribute('data-perk');
        if (g.perkPoints > 0) {
          g.perks[pid] = (g.perks[pid] || 0) + 1;
          g.perkPoints--;
          window.Sound.sfxQuest();
          this.renderPhoneContent();
        }
      });
    });

    // Save / Load
    const saveBtn = document.getElementById('btn-save-game');
    if (saveBtn) {
      saveBtn.addEventListener('click', () => {
        g.saveGame();
        this.showToast('💾 GAME SAVED!', 'Open-world progress, quests & squad saved.', '#4ade80');
      });
    }
    const loadBtn = document.getElementById('btn-load-game');
    if (loadBtn) {
      loadBtn.addEventListener('click', () => {
        if (g.loadGame()) {
          this.togglePhone(false);
          this.updateTopHUD();
          this.showToast('📂 SAVE LOADED!', 'Welcome back to South Park, Butt-Lord!', '#38bdf8');
        } else {
          this.showToast('⚠️ NO SAVE FOUND', 'Save your progress first!', '#fb923c');
        }
      });
    }
  }

  // -----------------------------------------------------------------------
  // SPECIALTY SHOPS SYSTEM (6 DISTINCT MERCHANTS ACROSS TOWN & CANADA)
  // -----------------------------------------------------------------------
  openShopById(shopId) {
    this.currentShopId = shopId || 'city_wok';
    this.toggleShop(true);
  }

  toggleShop(force = null) {
    this.shopOpen = force !== null ? force : !this.shopOpen;
    document.getElementById('shop-modal').classList.toggle('hidden', !this.shopOpen);
    if (this.shopOpen) this.renderShop();
  }

  renderShop() {
    const g = this.game;
    const shop = window.GAME_DB.shops[this.currentShopId] || window.GAME_DB.shops.city_wok;
    document.getElementById('shop-title').textContent = shop.name;
    const container = document.getElementById('shop-body');

    let html = `
      <p style="color:#cbd5e1;font-style:italic;margin-bottom:8px">"${shop.greeting}"</p>
      <p style="margin-bottom:12px">Your Wallet: <b style="color:#facc15">$${g.gold}</b> • Tech Scrap: <b style="color:#38bdf8">${g.scrap} ⚙️</b></p>
      <div class="shop-list">
    `;

    shop.items.forEach((itemId) => {
      const it = window.GAME_DB.items[itemId];
      html += `
        <div class="shop-item">
          <div><b>🎒 ${it.name}</b> (Owned: ${g.inventory[it.id] || 0})<br><small style="color:#94a3b8">${it.desc}</small></div>
          <button class="action-btn green" ${g.gold >= it.cost ? '' : 'disabled'} data-buy-item="${it.id}">Buy $${it.cost}</button>
        </div>
      `;
    });

    shop.weapons.forEach((wid) => {
      const w = window.GAME_DB.gear.weapons.find((x) => x.id === wid);
      const owned = g.ownedWeapons.includes(w.id);
      html += `
        <div class="shop-item">
          <div><b>⚔️ ${w.name}</b><br><small style="color:#fde047">Permanent Weapon Upgrade</small></div>
          <button class="action-btn ${owned ? '' : 'blue'}" ${(owned || g.gold < w.cost) ? 'disabled' : ''} data-buy-weapon="${w.id}">
            ${owned ? 'Owned ✅' : `Buy $${w.cost}`}
          </button>
        </div>
      `;
    });

    shop.artifacts.forEach((aid) => {
      const a = window.GAME_DB.gear.artifacts.find((x) => x.id === aid);
      const owned = g.ownedArtifacts.includes(a.id);
      html += `
        <div class="shop-item">
          <div><b>🧬 ${a.name}</b><br><small style="color:#38bdf8">Superhero DNA / Might Artifact</small></div>
          <button class="action-btn ${owned ? '' : 'blue'}" ${(owned || g.gold < a.cost) ? 'disabled' : ''} data-buy-artifact="${a.id}">
            ${owned ? 'Owned ✅' : `Buy $${a.cost}`}
          </button>
        </div>
      `;
    });

    html += `</div>`;
    container.innerHTML = html;

    container.querySelectorAll('[data-buy-item]').forEach((b) => {
      b.addEventListener('click', () => {
        const it = window.GAME_DB.items[b.getAttribute('data-buy-item')];
        if (g.gold >= it.cost) {
          g.gold -= it.cost;
          g.inventory[it.id] = (g.inventory[it.id] || 0) + 1;
          window.Sound.sfxCoin();
          this.updateTopHUD();
          this.renderShop();
        }
      });
    });

    container.querySelectorAll('[data-buy-weapon]').forEach((b) => {
      b.addEventListener('click', () => {
        const w = window.GAME_DB.gear.weapons.find((x) => x.id === b.getAttribute('data-buy-weapon'));
        if (g.gold >= w.cost && !g.ownedWeapons.includes(w.id)) {
          g.gold -= w.cost;
          g.ownedWeapons.push(w.id);
          g.equippedWeapon = w.id;
          window.Sound.sfxCoin();
          this.updateTopHUD();
          this.renderShop();
        }
      });
    });

    container.querySelectorAll('[data-buy-artifact]').forEach((b) => {
      b.addEventListener('click', () => {
        const a = window.GAME_DB.gear.artifacts.find((x) => x.id === b.getAttribute('data-buy-artifact'));
        if (g.gold >= a.cost && !g.ownedArtifacts.includes(a.id)) {
          g.gold -= a.cost;
          g.ownedArtifacts.push(a.id);
          g.equippedArtifact = a.id;
          window.Sound.sfxCoin();
          this.updateTopHUD();
          this.renderShop();
        }
      });
    });
  }

  // -----------------------------------------------------------------------
  // COMBAT BOTTOM DECK (WITH SUMMONS, ULTIMATES & ALL 5 ITEMS)
  // -----------------------------------------------------------------------
  renderCombatHUD() {
    const c = this.game.combat;
    const deck = document.getElementById('combat-hud');
    const mobileCtrl = document.getElementById('mobile-controls');

    if (!c.active) {
      deck.classList.add('hidden');
      mobileCtrl.classList.remove('combat-hide');
      return;
    }

    deck.classList.remove('hidden');
    mobileCtrl.classList.add('combat-hide');

    if (c.qte) {
      deck.innerHTML = `
        <div class="qte-banner">
          <button id="btn-qte-smash" class="qte-giant-btn">
            ${c.qte.type === 'attack' ? '⚡ TAP / PRESS SPACE WHEN RING HITS GOLD! ⚡' : '🛡️ TAP / PRESS SPACE TO PERFECT BLOCK! 🛡️'}
          </button>
        </div>
      `;
      const qbtn = document.getElementById('btn-qte-smash');
      qbtn.addEventListener('touchstart', (e) => { e.preventDefault(); c.triggerQTEPress(); }, { passive: false });
      qbtn.addEventListener('mousedown', () => c.triggerQTEPress());
      return;
    }

    const u = c.currentUnit;
    if (!u || u.team !== 'ally') {
      deck.innerHTML = `<div class="enemy-turn-banner">⚠️ Enemy Turn: <b>${u ? u.name : '...'}</b> — Get ready to Timed-Block!</div>`;
      return;
    }

    const abilities = c.getUnitAbilities(u);
    const heroInfo = window.GAME_DB.heroes[u.id];
    const roleTitle = this.game.era === 'hero' ? heroInfo.hero.title : heroInfo.fantasy.title;

    const abHtml = abilities.map((ab) => {
      const sel = c.selectedAbility && c.selectedAbility.id === ab.id;
      return `
        <button class="ability-btn ${sel ? 'selected' : ''}" data-ab="${ab.id}">
          <div class="ab-top"><b>${ab.name}</b> <span>${ab.isHeal ? '+' + ab.dmg : ab.dmg + ' DMG'}</span></div>
          <div class="ab-desc">${ab.desc}</div>
        </button>
      `;
    }).join('');

    const ultReady = c.fartMeter >= 100;
    const summonBtns = this.game.unlockedSummons.map((sid) => {
      const s = window.GAME_DB.summons[sid];
      return `<button class="item-chip summon-chip" data-summon="${sid}" ${c.usedSummonThisBattle ? 'disabled' : ''}>🌟 ${s.name.split(' ')[0]} Summon</button>`;
    }).join('');

    const itemChips = Object.values(window.GAME_DB.items).map((it) => {
      const qty = this.game.inventory[it.id] || 0;
      if (qty <= 0 && it.id !== 'poofs' && it.id !== 'taco') return '';
      return `<button class="item-chip" data-item="${it.id}" ${(qty > 0 && !c.usedItemThisTurn) ? '' : 'disabled'}>${it.name} (${qty})</button>`;
    }).join('');

    deck.innerHTML = `
      <div class="combat-bar-top">
        <div>
          <span class="turn-tag">🟢 ${u.name} (${roleTitle})</span>
          <span class="move-hint">${c.hasMovedThisTurn ? 'Moved ✔ — Click red/green target!' : 'Click blue tile to Move, then click target!'}</span>
        </div>
        <div class="ult-group">
          <span class="fart-gauge">💨 Fart: <b>${c.fartMeter}%</b></span>
          <button id="cbtn-era" class="mini-btn shift">🌀 Era (${this.game.era === 'hero' ? 'Hero' : 'Fantasy'})</button>
          <button id="cbtn-ult-sot" class="mini-btn ult" ${ultReady ? '' : 'disabled'}>💨 Nagasaki</button>
          <button id="cbtn-ult-fbw" class="mini-btn time" ${ultReady ? '' : 'disabled'}>⏳ TimeFart</button>
        </div>
      </div>
      <div class="abilities-row">${abHtml}</div>
      <div class="items-row">
        ${itemChips}
        ${summonBtns}
        <button id="cbtn-pass" class="item-chip" style="margin-left:auto">⏭️ End Turn</button>
      </div>
    `;

    deck.querySelectorAll('[data-ab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-ab');
        c.selectedAbility = abilities.find((x) => x.id === id);
        this.renderCombatHUD();
      });
    });

    deck.querySelectorAll('[data-item]').forEach((btn) => {
      btn.addEventListener('click', () => c.useQuickItem(btn.getAttribute('data-item')));
    });

    deck.querySelectorAll('[data-summon]').forEach((btn) => {
      btn.addEventListener('click', () => c.useSummon(btn.getAttribute('data-summon')));
    });

    document.getElementById('cbtn-era').addEventListener('click', () => {
      this.game.toggleEra();
      c.selectedAbility = c.getUnitAbilities(u)[0];
      this.renderCombatHUD();
    });
    document.getElementById('cbtn-ult-sot').addEventListener('click', () => c.useUltimate('nagasaki'));
    document.getElementById('cbtn-ult-fbw').addEventListener('click', () => c.useUltimate('timefart'));
    document.getElementById('cbtn-pass').addEventListener('click', () => c.nextTurn());
  }
}

window.UIManager = UIManager;
