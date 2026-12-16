import { GAME_DB } from './data/db';
import { Game } from './sim';
import type { QualityName } from './view';

export type Settings = {
  quality: 'auto' | QualityName;
  music: number;
  sfx: number;
  muted: boolean;
  text: 'normal' | 'big' | 'bigger';
  contrast: boolean;
  reduceMotion: boolean;
  stick: number;
};

const SETTINGS_KEY = 'sp_fractured_stick_v3_settings';

export function loadSettings(): Settings {
  const defaults: Settings = { quality: 'auto', music: 0.7, sfx: 0.85, muted: false, text: 'normal', contrast: false, reduceMotion: false, stick: 1 };
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') };
  } catch {
    return defaults;
  }
}

export function saveSettings(s: Settings) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
}

type Mode = 'title' | 'loading' | 'play' | 'pause' | 'map' | 'phone' | 'shop' | 'dialogue' | 'settings' | 'slots';

export class UI {
  mode: Mode = 'title';
  phoneTab = 'squad';
  shopId = '';
  private lines: string[] = [];
  private line = 0;
  private afterDlg: (() => void) | null = null;
  private toastTimer = 0;

  constructor(private game: Game, private onChange: () => void) {
    this.game.onToast = (title, body) => {
      if (title === '__map__') return this.open('map');
      if (title === '__pause__') return this.open(this.mode === 'pause' ? 'play' : 'pause');
      if (title.startsWith('__shop__')) {
        this.shopId = title.slice(8);
        return this.open('shop');
      }
      this.toast(title, body);
    };
    this.game.onDialogue = (title, lines, after) => this.dialogue(title, lines, after);
    this.game.blocked = () => this.mode !== 'play';
    document.getElementById('btn-new')!.onclick = () => this.begin(true);
    document.getElementById('btn-continue')!.onclick = () => this.begin(false);
    document.getElementById('btn-slots')!.onclick = () => this.open('slots');
    document.getElementById('btn-settings')!.onclick = () => this.open('settings');
    document.getElementById('panel-close')!.onclick = () => this.closePanel();
    document.getElementById('dlg-next')!.onclick = () => this.advance();
    document.getElementById('qte-btn')!.onclick = () => this.game.combat.triggerQTEPress();
    document.querySelectorAll('#actions button').forEach((btn) => {
      btn.addEventListener('pointerdown', (ev) => {
        ev.preventDefault();
        const act = (btn as HTMLButtonElement).dataset.act;
        if (act === 'interact') this.game.interact();
        if (act === 'dash') this.game.triggerDash();
        if (act === 'fart') this.game.triggerFart();
        if (act === 'era') this.game.toggleEra();
        if (act === 'map') this.open('map');
        if (act === 'phone') this.open('phone');
      });
    });
    const stick = document.getElementById('stick')!;
    const knob = document.getElementById('knob')!;
    const move = (ev: PointerEvent) => {
      const r = stick.getBoundingClientRect();
      const dx = (ev.clientX - r.left - r.width / 2) / (r.width / 2);
      const dy = (ev.clientY - r.top - r.height / 2) / (r.height / 2);
      const m = Math.hypot(dx, dy) || 1;
      const k = Math.min(1, m);
      this.game.touch.x = (dx / m) * k;
      this.game.touch.y = (dy / m) * k;
      knob.style.left = `${37 + this.game.touch.x * 32}px`;
      knob.style.top = `${37 + this.game.touch.y * 32}px`;
    };
    stick.addEventListener('pointerdown', (ev) => { stick.setPointerCapture(ev.pointerId); move(ev); });
    stick.addEventListener('pointermove', (ev) => { if (ev.buttons) move(ev); });
    const reset = () => { this.game.touch.x = 0; this.game.touch.y = 0; knob.style.left = '37px'; knob.style.top = '37px'; };
    stick.addEventListener('pointerup', reset);
    stick.addEventListener('pointercancel', reset);
  }

  applySettings(s: Settings) {
    document.body.classList.toggle('contrast', s.contrast);
    document.body.classList.toggle('big', s.text === 'big');
    document.body.classList.toggle('bigger', s.text === 'bigger');
    const stick = document.getElementById('stick')!;
    stick.style.transform = `scale(${s.stick})`;
  }

  private begin(fresh: boolean) {
    const go = () => {
      this.mode = 'loading';
      this.paint();
      let p = 0;
      const bar = document.getElementById('load-bar')!;
      const step = () => {
        p += 18;
        bar.style.width = Math.min(100, p) + '%';
        if (p < 100) requestAnimationFrame(step);
        else {
          if (fresh) this.game.reset();
          this.game.playing = true;
          this.mode = 'play';
          this.paint();
          this.onChange();
          this.dialogue('Narrator', [
            'Welcome to South Park: The Fractured Stick, Open-World Edition.',
            'Seven districts: the neighborhood, school and church, Main Street, SoDoSoPa, Stark\'s Pond, Dr. Mephesto\'s lab, and 8-bit Canada.',
            'M is the map. J or Tab opens the book. R shifts eras. Space dashes. E talks or ambushes. Q is the stun fart.'
          ]);
        }
      };
      requestAnimationFrame(step);
    };
    if (!fresh) {
      if (!this.game.load(this.game.slot)) {
        this.toast('No save in this slot', 'Starting a new game.');
        this.game.reset();
      }
      this.game.playing = true;
      this.mode = 'play';
      this.paint();
      this.onChange();
      return;
    }
    go();
  }

  open(mode: Mode) {
    if (mode === 'play') {
      this.mode = 'play';
      this.paint();
      return;
    }
    this.mode = mode;
    this.paint();
  }

  closePanel() {
    if (this.mode === 'dialogue') return this.advance();
    this.mode = this.game.playing ? 'play' : 'title';
    this.paint();
  }

  dialogue(title: string, lines: string[], after?: () => void) {
    this.lines = lines.length ? lines : ['...'];
    this.line = 0;
    this.afterDlg = after || null;
    const t = document.getElementById('dlg-title')!;
    t.textContent = title;
    this.mode = 'dialogue';
    this.paint();
    this.showLine();
  }

  advance() {
    this.line++;
    if (this.line >= this.lines.length) {
      const after = this.afterDlg;
      this.afterDlg = null;
      this.mode = 'play';
      this.paint();
      after?.();
      return;
    }
    this.showLine();
  }

  private showLine() {
    document.getElementById('dlg-body')!.textContent = this.lines[this.line] || '';
  }

  toast(title: string, body: string) {
    const el = document.getElementById('toast')!;
    el.classList.remove('hidden');
    el.innerHTML = `<b>${title}</b><div>${body}</div>`;
    this.toastTimer = performance.now() + 2400;
  }

  tick() {
    if (this.toastTimer && performance.now() > this.toastTimer) {
      document.getElementById('toast')!.classList.add('hidden');
      this.toastTimer = 0;
    }
    if (this.mode === 'play') this.paintHud();
    this.paintQte();
    if (this.game.combat.active && this.mode === 'play') this.paintCombat();
    else document.getElementById('combat-hud')!.classList.add('hidden');
  }

  private paint() {
    document.getElementById('title')!.classList.toggle('hidden', this.mode !== 'title');
    document.getElementById('loading')!.classList.toggle('hidden', this.mode !== 'loading');
    document.getElementById('hud')!.classList.toggle('hidden', this.mode !== 'play' || this.game.combat.active);
    document.getElementById('dialogue')!.classList.toggle('hidden', this.mode !== 'dialogue');
    const panel = document.getElementById('panel')!;
    const show = ['pause', 'map', 'phone', 'shop', 'settings', 'slots'].includes(this.mode);
    panel.classList.toggle('hidden', !show);
    if (!show) return;
    const title = document.getElementById('panel-title')!;
    const body = document.getElementById('panel-body')!;
    if (this.mode === 'pause') {
      title.textContent = 'Paused';
      body.innerHTML = '';
      const row = document.createElement('div');
      row.className = 'row';
      const add = (label: string, fn: () => void) => {
        const b = document.createElement('button');
        b.className = 'btn';
        b.textContent = label;
        b.onclick = fn;
        row.appendChild(b);
      };
      add('Resume', () => this.open('play'));
      add('Save', () => { this.game.save(); });
      add('Map', () => this.open('map'));
      add('Book', () => this.open('phone'));
      add('Settings', () => this.open('settings'));
      add('Slots', () => this.open('slots'));
      add('Title', () => { this.game.playing = false; this.mode = 'title'; this.paint(); });
      body.appendChild(row);
    } else if (this.mode === 'map') {
      title.textContent = 'Town map';
      body.innerHTML = '<div class="map-grid" id="map-grid"></div><p>Gold pins are the chapter. Discovered districts can fast travel. Click a district to set a waypoint.</p>';
      const grid = body.querySelector('#map-grid')!;
      const cells: (string | null)[] = [null, null, null, null, null, null, null, null, null];
      Object.values(GAME_DB.zones).forEach((z) => { cells[z.mapRow * 3 + z.mapCol] = z.id; });
      cells.forEach((id) => {
        const b = document.createElement('button');
        if (!id) { b.disabled = true; b.textContent = ''; }
        else {
          const z = GAME_DB.zones[id as keyof typeof GAME_DB.zones];
          const known = !!this.game.discoveredZones[id];
          b.textContent = known ? z.name : 'Unknown';
          b.classList.toggle('here', id === this.game.currentZoneId);
          b.classList.toggle('locked', !known);
          b.onclick = () => {
            this.game.customWaypointZone = id;
            if (known && id !== this.game.currentZoneId) this.game.fastTravel(id);
            this.open('play');
          };
        }
        grid.appendChild(b);
      });
    } else if (this.mode === 'phone') {
      title.textContent = 'CoonBook';
      this.paintPhone(body);
    } else if (this.mode === 'shop') {
      const shop = GAME_DB.shops[this.shopId as keyof typeof GAME_DB.shops];
      title.textContent = shop ? shop.name : 'Shop';
      body.innerHTML = '';
      if (!shop) return;
      const p = document.createElement('p');
      p.textContent = shop.greeting;
      body.appendChild(p);
      const list = document.createElement('div');
      list.className = 'list';
      shop.items.forEach((id) => {
        const item = GAME_DB.items[id as keyof typeof GAME_DB.items];
        list.appendChild(this.row(item.name, `$${item.cost} · ${item.desc}`, 'Buy', () => { this.game.buy('item', id); this.paint(); }));
      });
      shop.weapons.forEach((id) => {
        const w = GAME_DB.gear.weapons.find((x) => x.id === id)!;
        list.appendChild(this.row(w.name, `$${w.cost}`, this.game.ownedWeapons.includes(id) ? 'Owned' : 'Buy', () => { this.game.buy('weapon', id); this.paint(); }));
      });
      shop.artifacts.forEach((id) => {
        const a = GAME_DB.gear.artifacts.find((x) => x.id === id)!;
        list.appendChild(this.row(a.name, `$${a.cost}`, this.game.ownedArtifacts.includes(id) ? 'Owned' : 'Buy', () => { this.game.buy('artifact', id); this.paint(); }));
      });
      body.appendChild(list);
    } else if (this.mode === 'settings') {
      title.textContent = 'Settings';
      body.innerHTML = '';
      const s = loadSettings();
      const form = document.createElement('div');
      form.className = 'list';
      form.appendChild(this.select('Graphics', ['auto', 'low', 'medium', 'high', 'ultra'], s.quality, (v) => { s.quality = v as Settings['quality']; saveSettings(s); this.onChange(); }));
      form.appendChild(this.slider('Music', s.music, (v) => { s.music = v; saveSettings(s); this.onChange(); }));
      form.appendChild(this.slider('Effects', s.sfx, (v) => { s.sfx = v; saveSettings(s); this.onChange(); }));
      form.appendChild(this.select('Text size', ['normal', 'big', 'bigger'], s.text, (v) => { s.text = v as Settings['text']; saveSettings(s); this.applySettings(s); }));
      form.appendChild(this.check('High contrast', s.contrast, (v) => { s.contrast = v; saveSettings(s); this.applySettings(s); }));
      form.appendChild(this.check('Reduce motion', s.reduceMotion, (v) => { s.reduceMotion = v; saveSettings(s); this.onChange(); }));
      form.appendChild(this.check('Mute', s.muted, (v) => { s.muted = v; saveSettings(s); this.onChange(); }));
      form.appendChild(this.slider('Stick size', s.stick, (v) => { s.stick = 0.7 + v * 0.8; saveSettings(s); this.applySettings(s); }));
      const help = document.createElement('p');
      help.textContent = 'Keyboard: WASD move, Shift sprint, Space dash, E talk or ambush, Q stun fart, R era, M map, J book, Esc pause. Gamepad: stick move, A talk, B dash, Y era, Back map, Start pause.';
      form.appendChild(help);
      body.appendChild(form);
    } else if (this.mode === 'slots') {
      title.textContent = 'Save slots';
      body.innerHTML = '';
      const list = document.createElement('div');
      list.className = 'list';
      for (let i = 1; i <= 3; i++) {
        const meta = Game.slotMeta(i);
        const label = meta ? `Lv ${meta.level} · Ch ${meta.chapter} · ${meta.zone}` : 'Empty';
        const row = document.createElement('div');
        row.className = 'item';
        row.innerHTML = `<div><b>Slot ${i}</b><small>${label}</small></div>`;
        const actions = document.createElement('div');
        const load = document.createElement('button');
        load.className = 'btn';
        load.textContent = 'Load';
        load.disabled = !meta;
        load.onclick = () => {
          if (this.game.load(i)) {
            this.game.playing = true;
            this.open('play');
          }
        };
        const save = document.createElement('button');
        save.className = 'btn';
        save.textContent = 'Save';
        save.disabled = !this.game.playing;
        save.onclick = () => { this.game.save(i); this.paint(); };
        actions.append(load, save);
        row.appendChild(actions);
        list.appendChild(row);
      }
      body.appendChild(list);
    }
  }

  private paintPhone(body: HTMLElement) {
    body.innerHTML = '';
    const tabs = document.createElement('div');
    tabs.className = 'tabs';
    ['squad', 'quests', 'gear', 'craft', 'perks'].forEach((id) => {
      const b = document.createElement('button');
      b.textContent = id;
      b.classList.toggle('on', this.phoneTab === id);
      b.onclick = () => { this.phoneTab = id; this.paint(); };
      tabs.appendChild(b);
    });
    body.appendChild(tabs);
    const list = document.createElement('div');
    list.className = 'list';
    if (this.phoneTab === 'squad') {
      Object.values(GAME_DB.heroes).forEach((h) => {
        const on = this.game.party.includes(h.id);
        const unlocked = this.game.unlockedHeroes.includes(h.id);
        const hint = (h as { unlockHint?: string }).unlockHint || 'Unlocked';
        list.appendChild(this.row(h.baseName, unlocked ? (on ? 'In party' : hint) : hint, on ? 'Remove' : 'Add', () => {
          if (!unlocked) return;
          let party = this.game.party.slice();
          if (on) party = party.filter((id) => id !== h.id);
          else if (party.length < 3) party.push(h.id);
          else party = [party[0], party[1], h.id];
          if (party.length === 3) this.game.setParty(party);
          this.paint();
        }));
      });
    } else if (this.phoneTab === 'quests') {
      GAME_DB.mainQuests.forEach((q) => {
        const state = q.stage < this.game.mainQuestStage ? 'Done' : q.stage === this.game.mainQuestStage ? 'Now' : 'Later';
        list.appendChild(this.row(q.title, `${state}. ${q.desc}`, state, () => {}));
      });
      Object.values(GAME_DB.sideQuests).forEach((q) => {
        const st = this.game.sideQuestState[q.id]?.status || 'not started';
        list.appendChild(this.row(q.title, `${st}. ${q.desc}`, 'Track', () => { this.game.trackedSideQuestId = q.id; this.paint(); }));
      });
    } else if (this.phoneTab === 'gear') {
      this.game.ownedWeapons.forEach((id) => {
        const w = GAME_DB.gear.weapons.find((x) => x.id === id)!;
        list.appendChild(this.row(w.name, `+${w.atk} attack`, this.game.equippedWeapon === id ? 'Equipped' : 'Equip', () => { this.game.equippedWeapon = id; this.paint(); }));
      });
      this.game.ownedArtifacts.forEach((id) => {
        const a = GAME_DB.gear.artifacts.find((x) => x.id === id)!;
        list.appendChild(this.row(a.name, `+${a.hp} HP`, this.game.equippedArtifact === id ? 'Equipped' : 'Equip', () => { this.game.equippedArtifact = id; this.paint(); }));
      });
      Object.entries(this.game.inventory).forEach(([id, n]) => {
        if (!n) return;
        const item = GAME_DB.items[id as keyof typeof GAME_DB.items];
        list.appendChild(this.row(item.name, `x${n}`, 'Hold', () => {}));
      });
    } else if (this.phoneTab === 'craft') {
      GAME_DB.recipes.forEach((r) => {
        list.appendChild(this.row(r.desc, `${r.scrapCost} scrap · you have ${this.game.scrap}`, 'Craft', () => { this.game.craft(r.id); this.paint(); }));
      });
    } else {
      const defs = [
        { id: 'stickMastery' as const, name: 'Stick mastery', max: 5, desc: '+6 attack per rank' },
        { id: 'fartPotency' as const, name: 'Fart potency', max: 5, desc: '+6 gauge and +14 ultimate per rank' },
        { id: 'gridAgility' as const, name: 'Grid agility', max: 3, desc: 'Rank 1 adds move range. Every rank adds slam damage.' }
      ];
      list.appendChild(this.row('Perk points', String(this.game.perkPoints), '', () => {}));
      defs.forEach((d) => {
        list.appendChild(this.row(d.name, `Rank ${this.game.perks[d.id]}/${d.max}. ${d.desc}`, 'Upgrade', () => { this.game.upgradePerk(d.id); this.paint(); }));
      });
    }
    body.appendChild(list);
  }

  private row(name: string, sub: string, action: string, fn: () => void) {
    const el = document.createElement('div');
    el.className = 'item';
    const text = document.createElement('div');
    text.innerHTML = `<b></b><small></small>`;
    text.querySelector('b')!.textContent = name;
    text.querySelector('small')!.textContent = sub;
    el.appendChild(text);
    if (action) {
      const b = document.createElement('button');
      b.className = 'btn';
      b.textContent = action;
      b.onclick = fn;
      el.appendChild(b);
    }
    return el;
  }

  private select(label: string, options: string[], value: string, fn: (v: string) => void) {
    const el = document.createElement('label');
    el.className = 'item';
    el.textContent = label + ' ';
    const s = document.createElement('select');
    options.forEach((o) => {
      const opt = document.createElement('option');
      opt.value = o;
      opt.textContent = o;
      if (o === value) opt.selected = true;
      s.appendChild(opt);
    });
    s.onchange = () => fn(s.value);
    el.appendChild(s);
    return el;
  }

  private slider(label: string, value: number, fn: (v: number) => void) {
    const el = document.createElement('label');
    el.className = 'item';
    el.textContent = label + ' ';
    const input = document.createElement('input');
    input.type = 'range';
    input.min = '0';
    input.max = '1';
    input.step = '0.05';
    input.value = String(Math.min(1, value));
    input.oninput = () => fn(Number(input.value));
    el.appendChild(input);
    return el;
  }

  private check(label: string, value: boolean, fn: (v: boolean) => void) {
    const el = document.createElement('label');
    el.className = 'item';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = value;
    input.onchange = () => fn(input.checked);
    el.append(label + ' ', input);
    return el;
  }

  private paintHud() {
    const z = GAME_DB.zones[this.game.currentZoneId as keyof typeof GAME_DB.zones];
    const q = this.game.getTracked();
    document.getElementById('hud-place')!.textContent = `${z.name} · ${this.game.era === 'hero' ? 'Superhero' : 'Fantasy'}`;
    document.getElementById('hud-stats')!.textContent = `Lv ${this.game.level}  $${this.game.gold}  scrap ${this.game.scrap}  XP ${this.game.xp}  followers ${this.game.followers}`;
    document.getElementById('hud-quest')!.textContent = `${q.title}: ${q.desc}`;
    const gps = this.game.gps();
    document.getElementById('hud-gps')!.textContent = gps ? `${gps.arrow} · ${gps.label}` : '';
  }

  private paintQte() {
    const q = this.game.combat.qte;
    const el = document.getElementById('qte')!;
    el.classList.toggle('hidden', !q);
    if (!q) return;
    const dot = document.getElementById('qte-dot')!;
    const ang = q.progress * Math.PI * 2;
    dot.style.transform = `translate(-50%, -50%) translate(${Math.cos(ang) * 24}px, ${Math.sin(ang) * 24}px)`;
    const hot = q.progress >= q.windowStart && q.progress <= q.windowEnd;
    dot.style.background = hot ? '#fde047' : '#dc2626';
    document.getElementById('qte-btn')!.textContent = q.label;
  }

  private paintCombat() {
    const hud = document.getElementById('combat-hud')!;
    hud.classList.remove('hidden');
    const c = this.game.combat;
    const u = c.currentUnit;
    const abilities = u && u.team === 'ally' ? c.getUnitAbilities(u) : [];
    const names = c.units.filter((x) => x.team === 'ally').map((x) => `${x.name} ${Math.ceil(x.hp)}/${x.maxHp}`).join(' · ');
    hud.innerHTML = '';
    const head = document.createElement('div');
    head.textContent = u ? `${u.team === 'ally' ? 'Your turn' : 'Enemy'}: ${u.name} · Fart ${Math.round(c.fartMeter)}%` : '';
    const sub = document.createElement('div');
    sub.textContent = names;
    const row = document.createElement('div');
    row.className = 'abilities';
    abilities.forEach((a) => {
      const b = document.createElement('button');
      b.className = 'btn';
      b.textContent = a.name;
      if (c.selectedAbility?.id === a.id) b.classList.add('primary');
      b.onclick = () => { c.selectedAbility = a; this.paintCombat(); };
      row.appendChild(b);
    });
    const extra = document.createElement('div');
    extra.className = 'combat-row';
    const end = document.createElement('button');
    end.className = 'btn';
    end.textContent = 'End turn';
    end.onclick = () => c.nextTurn();
    extra.appendChild(end);
    if (c.fartMeter >= 100) {
      const n = document.createElement('button');
      n.className = 'btn primary';
      n.textContent = 'Nagasaki';
      n.onclick = () => c.useUltimate('nagasaki');
      const t = document.createElement('button');
      t.className = 'btn primary';
      t.textContent = 'Time fart';
      t.onclick = () => c.useUltimate('time');
      extra.append(n, t);
    }
    Object.keys(this.game.inventory).forEach((id) => {
      if (!this.game.inventory[id]) return;
      const item = GAME_DB.items[id as keyof typeof GAME_DB.items];
      const b = document.createElement('button');
      b.className = 'btn';
      b.textContent = `${item.name} x${this.game.inventory[id]}`;
      b.onclick = () => { c.useItem(id); this.paintCombat(); };
      extra.appendChild(b);
    });
    this.game.unlockedSummons.forEach((id) => {
      const s = GAME_DB.summons[id as keyof typeof GAME_DB.summons];
      const b = document.createElement('button');
      b.className = 'btn';
      b.textContent = c.usedSummonThisBattle ? 'Summon used' : s.name;
      b.disabled = c.usedSummonThisBattle;
      b.onclick = () => c.useSummon(id);
      extra.appendChild(b);
    });
    if (c.summonBanner) {
      const ban = document.createElement('div');
      ban.textContent = c.summonBanner.text;
      hud.appendChild(ban);
    }
    hud.append(head, sub, row, extra);
  }
}
