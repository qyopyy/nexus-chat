// Palm Harbor — an original coastal city. Not Grand Theft Auto and not Vice City.

export type Tile = "water" | "sand" | "grass" | "road" | "build" | "house" | "garage" | "palm";

export const CITY_W = 36;
export const CITY_H = 36;

export type CarId = "harbor" | "reef" | "night";
export const CARS: { id: CarId; name: string; cost: number; speed: number; color: string }[] = [
  { id: "harbor", name: "Harbor", cost: 0, speed: 4.2, color: "#f8fafc" },
  { id: "reef", name: "Reef", cost: 400, speed: 5.4, color: "#fb7185" },
  { id: "night", name: "Night", cost: 900, speed: 6.4, color: "#38bdf8" },
];

export type Look = { skin: string; hair: string; shirt: string; pants: string };
export const LOOKS = {
  skin: ["#f3d2b3", "#e0ac7a", "#c68642", "#8d5524", "#4a2c1a"],
  hair: ["#1c1917", "#7c4a1e", "#eab308", "#94a3b8", "#be185d"],
  shirt: ["#f97316", "#22d3ee", "#a3e635", "#e879f9", "#f8fafc"],
  pants: ["#1e293b", "#44403c", "#1d4ed8", "#14532d", "#111827"],
};

export type Save = {
  xp: number;
  cash: number;
  look: Look;
  owned: CarId[];
  car: CarId;
};

export const emptySave = (): Save => ({
  xp: 0,
  cash: 120,
  look: { skin: LOOKS.skin[1], hair: LOOKS.hair[0], shirt: LOOKS.shirt[0], pants: LOOKS.pants[0] },
  owned: ["harbor"],
  car: "harbor",
});

export function levelOf(xp: number) {
  return 1 + Math.floor(Math.max(0, xp) / 80);
}

export function carOf(id: CarId) {
  return CARS.find((c) => c.id === id) ?? CARS[0];
}

const at = (g: Tile[], x: number, y: number) => (x < 0 || y < 0 || x >= CITY_W || y >= CITY_H ? "water" : g[y * CITY_W + x]);

export function makeCity(): Tile[] {
  const g: Tile[] = Array(CITY_W * CITY_H).fill("water");
  const put = (x: number, y: number, t: Tile) => {
    if (x > 0 && y > 0 && x < CITY_W - 1 && y < CITY_H - 1) g[y * CITY_W + x] = t;
  };
  for (let y = 4; y < CITY_H - 4; y++) for (let x = 4; x < CITY_W - 4; x++) put(x, y, "grass");
  for (let y = 6; y < 14; y++) for (let x = 5; x < 14; x++) put(x, y, "sand");
  for (let x = 5; x < CITY_W - 5; x++) put(x, 18, "road");
  for (let y = 5; y < CITY_H - 5; y++) put(16, y, "road");
  for (let x = 8; x < 28; x++) put(x, 26, "road");
  const blocks: [number, number, number, number][] = [
    [8, 20, 4, 3],
    [20, 8, 5, 4],
    [22, 21, 5, 3],
    [9, 28, 4, 3],
    [26, 12, 4, 3],
  ];
  for (const [x0, y0, w, h] of blocks) for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) put(x, y, "build");
  for (let i = 0; i < 8; i++) put(6 + (i % 4), 8 + Math.floor(i / 4) * 2, "palm");
  put(20, 17, "house");
  put(22, 17, "garage");
  return g;
}

export function blocked(g: Tile[], x: number, y: number) {
  const t = at(g, Math.floor(x), Math.floor(y));
  return t === "water" || t === "build";
}

export function nearTile(g: Tile[], x: number, y: number, tile: Tile) {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (at(g, cx + dx, cy + dy) === tile) return true;
  return false;
}

export const BEACONS = [
  { x: 10.5, y: 18.5 },
  { x: 16.5, y: 8.5 },
  { x: 27.5, y: 26.5 },
];
