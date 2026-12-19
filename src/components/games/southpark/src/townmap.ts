import { GAME_DB } from './data/db';
import type { Game } from './sim';

const SHORT: Record<string, string> = {
  neighborhood: 'Neighborhood',
  main_street: 'Main Street',
  school_grounds: 'School',
  sodosopa: 'SoDoSoPa',
  mephesto_lab: 'Mephesto',
  starks_pond: "Stark's Pond",
  canada: 'Canada'
};

const CELL_W = 168;
const CELL_H = 50;
const ORIGIN_X = 36;
const ORIGIN_Y = 28;
const COL_GAP = 214;
const ROW_GAP = 60;

type Zone = (typeof GAME_DB.zones)[keyof typeof GAME_DB.zones];

function zones(): Zone[] {
  return Object.values(GAME_DB.zones);
}

function cell(z: Zone) {
  return {
    x: ORIGIN_X + z.mapCol * COL_GAP,
    y: ORIGIN_Y + z.mapRow * ROW_GAP,
    w: CELL_W,
    h: CELL_H
  };
}

export function districtAt(x: number, y: number): string | null {
  for (const z of zones()) {
    const c = cell(z);
    if (x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h) return z.id;
  }
  return null;
}

export function paintTownMap(canvas: HTMLCanvasElement, game: Game, selected: string | null) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#f4efe4';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#0b1020';
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, w - 12, h - 12);

  ctx.fillStyle = '#0b1020';
  ctx.font = '800 16px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('South Park', 22, 20);

  const byId = new Map(zones().map((z) => [z.id, z]));
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  for (const z of zones()) {
    const a = cell(z);
    const ax = a.x + a.w / 2;
    const ay = a.y + a.h / 2;
    for (const next of [z.northZone, z.southZone, z.eastZone, z.westZone]) {
      if (!next || !byId.has(next)) continue;
      const b = cell(byId.get(next)!);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(b.x + b.w / 2, b.y + b.h / 2);
      ctx.stroke();
    }
  }

  const tracked = game.getTracked();
  const objective = game.customWaypointZone || tracked.targetZone;

  for (const z of zones()) {
    const c = cell(z);
    const known = !!game.discoveredZones[z.id];
    const here = z.id === game.currentZoneId;
    ctx.fillStyle = !known ? '#cbd5e1' : here ? '#fde047' : z.id === selected ? '#bae6fd' : '#fffaf1';
    ctx.strokeStyle = '#0b1020';
    ctx.lineWidth = here || z.id === selected ? 4 : 3;
    round(ctx, c.x, c.y, c.w, c.h, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#0b1020';
    ctx.font = '800 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(SHORT[z.id] || z.name, c.x + c.w / 2, c.y + 26);
    ctx.font = '600 11px sans-serif';
    ctx.fillText(here ? 'You are here' : known ? 'Discovered' : 'Walk to uncover', c.x + c.w / 2, c.y + 44);
    if (known && z.id === objective) pin(ctx, c.x + c.w - 16, c.y + 14, '#ca8a04');
    if (known && game.customWaypointZone === z.id) pin(ctx, c.x + 16, c.y + 14, '#0284c7');
  }

  paintLocal(ctx, game, 22, 214, w - 44, h - 224);
}

function paintLocal(ctx: CanvasRenderingContext2D, game: Game, x: number, y: number, w: number, h: number) {
  const z = GAME_DB.zones[game.currentZoneId as keyof typeof GAME_DB.zones];
  ctx.fillStyle = '#0b1020';
  ctx.font = '800 14px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(z.name, x, y);
  const top = y + 10;
  const mapH = h - 18;
  ctx.fillStyle = z.bgSnow || '#e2e8f0';
  ctx.strokeStyle = '#0b1020';
  ctx.lineWidth = 3;
  round(ctx, x, top, w, mapH, 10);
  ctx.fill();
  ctx.stroke();

  const sx = w / z.width;
  const sy = mapH / z.height;
  const roadY = top + (z.roadY || 690) * sy;
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(x + 4, roadY - 7, w - 8, 14);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(x + w / 2 - 6, top + 4, 12, mapH - 8);

  for (const b of z.buildings) {
    ctx.fillStyle = b.color;
    ctx.fillRect(x + b.x * sx, top + b.y * sy, Math.max(8, b.w * sx), Math.max(8, b.h * sy));
    ctx.strokeStyle = '#0b1020';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + b.x * sx, top + b.y * sy, Math.max(8, b.w * sx), Math.max(8, b.h * sy));
    if (b.label && b.w * sx > 36) {
      ctx.fillStyle = '#0b1020';
      ctx.font = '700 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(b.label).split(' ')[0].slice(0, 10), x + (b.x + b.w / 2) * sx, top + (b.y + b.h / 2) * sy + 3);
    }
  }

  ctx.fillStyle = '#38bdf8';
  z.npcs.forEach((n, i) => {
    const stroll = game.stroll[n.id];
    const lane = ((i * 5) % 3 - 1) * 64;
    const nx = n.x + (stroll?.ox || 0) + lane;
    const ny = n.y + (stroll?.oy || 0) + ((i % 2) * 40 - 20);
    ctx.beginPath();
    ctx.arc(x + nx * sx, top + ny * sy, 3.5, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.fillStyle = '#ef4444';
  for (const e of game.enemyStates) {
    ctx.fillRect(x + e.curX * sx - 3, top + e.curY * sy - 3, 6, 6);
  }

  const tracked = game.getTracked();
  if (tracked.targetZone === game.currentZoneId && tracked.targetX) {
    pin(ctx, x + tracked.targetX * sx, top + (tracked.targetY || z.roadY || 690) * sy, '#ca8a04');
  }

  const px = x + game.player.x * sx;
  const py = top + game.player.y * sy;
  ctx.fillStyle = '#facc15';
  ctx.strokeStyle = '#0b1020';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(px + game.player.facing * 8, py);
  ctx.lineTo(px - game.player.facing * 5, py - 6);
  ctx.lineTo(px - game.player.facing * 5, py + 6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#0b1020';
  ctx.font = '700 11px sans-serif';
  ctx.textAlign = 'left';
  if (z.westZone) ctx.fillText('W', x + 8, roadY + 4);
  if (z.eastZone) {
    ctx.textAlign = 'right';
    ctx.fillText('E', x + w - 8, roadY + 4);
  }
  ctx.textAlign = 'center';
  if (z.northZone) ctx.fillText('N', x + w / 2, top + 16);
  if (z.southZone) ctx.fillText('S', x + w / 2, top + mapH - 8);
}

function pin(ctx: CanvasRenderingContext2D, x: number, y: number, color: string) {
  ctx.fillStyle = color;
  ctx.strokeStyle = '#0b1020';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(x, y, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

function round(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
