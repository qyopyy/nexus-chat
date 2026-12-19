import { Game } from './sim';
import { View, detectQuality, type QualityName } from './view';
import { UI, loadSettings } from './ui';
import { sound } from './audio';
import { online } from './online';

window.addEventListener('error', (event) => {
  const node = document.createElement('pre');
  node.id = 'boot-error';
  node.textContent = event.message;
  document.body.appendChild(node);
});

const canvas = document.getElementById('view') as HTMLCanvasElement;
const overlay = document.getElementById('overlay') as HTMLCanvasElement;
const game = new Game();
const view = new View(canvas, overlay);
const ui = new UI(game, applySettings);
const settings = loadSettings();
applySettings();
ui.applySettings(settings);

function applySettings() {
  const s = loadSettings();
  sound.musicVolume = s.music;
  sound.sfxVolume = s.sfx;
  sound.muted = s.muted;
  view.reduceMotion = s.reduceMotion;
  const q: QualityName = s.quality === 'auto' ? detectQuality() : s.quality;
  view.setQuality(q);
}

let last = performance.now();
let acc = 0;
const STEP = 1 / 120;

window.addEventListener('resize', () => view.resize());
view.resize();

window.addEventListener('keydown', (e) => {
  sound.init();
  const k = e.key.toLowerCase();
  game.keys[k] = true;
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  if (k === 'escape') {
    e.preventDefault();
    if (ui.mode === 'play') ui.open('pause');
    else if (ui.mode !== 'title' && ui.mode !== 'loading') ui.closePanel();
    return;
  }
  if (ui.mode === 'dialogue' && (k === 'e' || k === 'enter' || k === ' ')) {
    e.preventDefault();
    ui.advance();
    return;
  }
  if (k === 'm' && ui.mode === 'map') { e.preventDefault(); ui.open('play'); return; }
  if (ui.mode !== 'play') return;
  if (k === 'm') { e.preventDefault(); ui.open('map'); }
  else if (k === 'j' || k === 'tab') { e.preventDefault(); ui.open('phone'); }
  else if (k === ' ') { e.preventDefault(); if (game.combat.active) game.combat.triggerQTEPress(); else game.triggerDash(); }
  else if (k === 'e' || k === 'enter') { if (game.combat.active) game.combat.triggerQTEPress(); else game.interact(); }
  else if (k === 'q') game.triggerFart();
  else if (k === 'r') game.toggleEra();
});
window.addEventListener('keyup', (e) => { game.keys[e.key.toLowerCase()] = false; });

function pointer(ev: PointerEvent) {
  if (ui.mode !== 'play') return;
  if (view.minimapHit(ev.clientX, ev.clientY) && !game.combat.active) {
    ui.open('map');
    return;
  }
  if (game.combat.active) {
    const tile = view.pickTile(ev.clientX, ev.clientY);
    if (tile) {
      game.combat.hoverTile = tile;
      game.combat.clickTile(tile.col, tile.row);
    }
  }
}
overlay.style.pointerEvents = 'auto';
overlay.addEventListener('pointerdown', pointer);
overlay.addEventListener('pointermove', (ev) => {
  if (!game.combat.active) return;
  const tile = view.pickTile(ev.clientX, ev.clientY);
  game.combat.hoverTile = tile;
});

function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const t0 = performance.now();
  if (game.hitstop <= 0 && game.playing && ui.mode === 'play' && !game.combat.active) {
    acc += dt;
    let guard = 0;
    while (acc >= STEP && guard < 8) {
      game.fixedUpdate(STEP);
      acc -= STEP;
      guard++;
    }
  } else if (game.combat.active && ui.mode === 'play') {
    game.pollGamepad();
  }
  game.update(dt);
  if (online.status === 'live' && game.playing) {
    online.sendPose({
      name: game.look.name,
      look: game.look,
      x: game.player.x,
      y: game.player.y,
      zone: game.currentZoneId,
      facing: game.player.facing
    });
  }
  const menu = ui.mode === 'title' || ui.mode === 'pause' || ui.mode === 'settings' || ui.mode === 'slots';
  view.frame(game, dt, menu || ui.mode === 'title');
  view.drawOverlay(game);
  ui.tick();
  view.noteFrame(performance.now() - t0);
  requestAnimationFrame(frame);
}

game.loadZone('neighborhood', 900, 700);
game.playing = false;
requestAnimationFrame(frame);
