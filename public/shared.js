// Shared between server and client: world size, terrain, weather, game constants.
export const WORLD = 520;          // world is WORLD x WORLD, centred on 0,0
export const HALF = WORLD / 2;
export const WATER = -5.5;         // lake water level

// ---------- deterministic noise ----------
function hash(ix, iz) { const h = Math.sin(ix * 127.1 + iz * 311.7 + 17.3) * 43758.5453; return h - Math.floor(h); }
function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, z, oct = 5) {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x * f, z * f); n += a; a *= 0.5; f *= 2.03; }
  return s / n;
}
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function height(x, z) {
  const d = Math.hypot(x, z);
  const hills = (fbm(x * 0.012, z * 0.012) - 0.5) * 26;
  const ridge = 1 - Math.abs(fbm(x * 0.007 + 40, z * 0.007 - 20, 4) * 2 - 1);
  const mask = smooth(70, 190, d + (fbm(x * 0.01 + 9, z * 0.01) - 0.5) * 90);
  const mountains = Math.pow(ridge, 2.2) * 75 * mask;
  const detail = (fbm(x * 0.08, z * 0.08, 3) - 0.5) * 2.2;
  const border = smooth(HALF - 35, HALF, Math.max(Math.abs(x), Math.abs(z))) * 60;
  // rock shelves: noise thresholds give sudden steps, i.e. cliff walls around clearings
  const c = fbm(x * 0.018 + 100, z * 0.018 - 60, 4);
  const cliffs = (smooth(0.54, 0.575, c) * 9 + smooth(0.62, 0.65, c) * 8) * smooth(30, 70, d);
  return (hills + mountains + detail + cliffs) * smooth(14, 48, d) + border;
}

// ---------- weather ----------
// wet/cold: per-second effect on players · dmg: hp per second · rest is visuals
export const WEATHERS = {
  clear:     { label: 'Clear',        wet: -6,  cold: 0,    dmg: 0,   fog: 0.004, rain: 0,   snow: 0, sand: 0, wind: 0.3, dark: 0,    tint: 0x9fc3dd },
  cloudy:    { label: 'Overcast',     wet: -3,  cold: 0.3,  dmg: 0,   fog: 0.008, rain: 0,   snow: 0, sand: 0, wind: 0.7, dark: 0.3,  tint: 0x7f8c96 },
  rain:      { label: 'Heavy Rain',   wet: 9,   cold: 0.9,  dmg: 0,   fog: 0.015, rain: 0.6, snow: 0, sand: 0, wind: 1.1, dark: 0.5,  tint: 0x56626c },
  storm:     { label: 'Thunderstorm', wet: 15,  cold: 1.3,  dmg: 0,   fog: 0.02,  rain: 1,   snow: 0, sand: 0, wind: 2.2, dark: 0.75, tint: 0x2f3740 },
  fog:       { label: 'Dense Fog',    wet: 1,   cold: 0.5,  dmg: 0,   fog: 0.045, rain: 0,   snow: 0, sand: 0, wind: 0.1, dark: 0.35, tint: 0xa9b0b3 },
  sandstorm: { label: 'Sandstorm',    wet: -12, cold: -0.4, dmg: 1.6, fog: 0.06,  rain: 0,   snow: 0, sand: 1, wind: 3.2, dark: 0.4,  tint: 0xc79a5b },
  blizzard:  { label: 'Blizzard',     wet: 5,   cold: 3.2,  dmg: 0,   fog: 0.05,  rain: 0,   snow: 1, sand: 0, wind: 2.8, dark: 0.45, tint: 0xd5dde4 },
};

export const MONSTERS = {
  wolf:   { hp: 30,  speed: 9,   dmg: 8,  range: 2.2, cd: 0.9, aggro: 45, size: 1.0, xp: 1 },
  goblin: { hp: 40,  speed: 6.5, dmg: 10, range: 2.0, cd: 1.1, aggro: 40, size: 0.9, xp: 1 },
  troll:  { hp: 160, speed: 3.8, dmg: 28, range: 3.2, cd: 2.0, aggro: 35, size: 2.2, xp: 4 },
  witch:  { hp: 55,  speed: 5,   dmg: 14, range: 22,  cd: 2.2, aggro: 50, size: 1.1, xp: 2, ranged: true },
  ogre:   { hp: 600, speed: 4.5, dmg: 40, range: 4.2, cd: 2.4, aggro: 70, size: 3.6, xp: 15, boss: true },
};

// Costs in wood / stone / fibre. Fibre comes from ferns (idea from the Alderwild prototype).
export const RECIPES = {
  axe:      { wood: 2,  stone: 2,  fibre: 1, label: 'Axe (+1 wood per chop)' },
  sword:    { wood: 6,  stone: 4,  fibre: 1, label: 'Iron Sword (+damage)' },
  armor:    { wood: 2,  stone: 12, fibre: 2, label: 'Stone Armor (+health, warmth)' },
  campfire: { wood: 10, stone: 4,  fibre: 0, label: 'Campfire (warms, dries, heals)' },
  wall:     { wood: 6,  stone: 0,  fibre: 0, label: 'Wooden Wall (blocks monsters)' },
  shelter:  { wood: 7,  stone: 0,  fibre: 3, label: 'Shelter (keeps off rain, snow, sand)' },
};
export const YIELD = { tree: 'wood', rock: 'stone', fern: 'fibre' };

export const DAY_LENGTH = 240; // seconds for a full day/night cycle
