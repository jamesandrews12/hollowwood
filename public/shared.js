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

function baseHeight(x, z) {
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
  let h = (hills + mountains + detail + cliffs) * smooth(14, 48, d) + border;
  // V3: carve the river valley, its lakes and the waterfall steps
  const bank = riverDist(x, z), wl = riverLevel(z);
  if (bank < 60) {
    h = h + (wl + 1.6 - h) * (1 - smooth(4, 55, bank)) * (h > wl ? 1 : 0.5);   // valley slopes down to the water
    const bed = wl - 2.2 - (1 - smooth(-12, 0, bank)) * 1.6;                     // deeper in the middle
    h = h + (bed - h) * (1 - smooth(-1.5, 3, bank));
  }
  return h;
}

// ---------- V3 wilderness: river, lakes, waterfalls and biomes (from James's Hollowwood V3 script) ----------
export function riverX(z) { return 70 + Math.sin(z / 57) * 31 + (vnoise(3.7, z / 74) - 0.5) * 28; }
export function riverWidth(z) { return 5 + smooth(0.42, 1, Math.cos((z - 90) / 51)) * 18; }   // widens into lakes
export function riverDist(x, z) { return Math.abs(x - riverX(z)) - riverWidth(z); }        // < 0 means in the water
// the river steps down from north to south; each step is a waterfall
export function riverLevel(z) {
  const t = (z + HALF) / 130, f = Math.floor(t);
  return 4 - 3.2 * (f + smooth(0.93, 1, t - f));
}
// water surface at a point (river or the lowland lakes)
export function waterAt(x, z) {
  return riverDist(x, z) < 1.5 ? Math.max(WATER, riverLevel(z)) : WATER;
}
export function biome(x, z, h = height(x, z)) {
  if (h < waterAt(x, z)) return 'water';
  if (h > 60) return 'snow';
  const slope = Math.abs(height(x + 1.5, z) - h) + Math.abs(height(x, z + 1.5) - h);
  if (slope > 2.6 || h > 42) return 'rock';
  const bank = riverDist(x, z);
  if (bank < 3) return 'riverbank';
  const temp = fbm(x * 0.0024 + 300, z * 0.0024, 3) - h * 0.002;
  const wet = fbm(x * 0.0038 - 200, z * 0.0038 + 50, 4) + (1 - smooth(0, 55, bank)) * 0.25;
  if (wet > 0.72 && bank < 32) return 'swamp';
  if (temp < 0.4) return 'pine';
  if (wet < 0.5) return 'grassland';
  if (temp > 0.52 && wet > 0.5) return 'autumn';
  if (vnoise(x / 180 + 45, z / 180) > 0.78 && wet > 0.5) return 'haunted';
  return 'ancient';
}
// ---------- The King's Road (from James's Timber Villages script): road, plots, bridge and castle ground ----------
const sm = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const mix = (a, b, t) => a + (b - a) * t;
export const JUNCTION = -20, CASTLE_X = -108, CROFT_X = -48;
// house plots: [x, side of the road (1 = north, -1 = south), house style]
export const LOTS = [[18, 1, 0], [34, 1, 1], [-36, 1, 2], [17, -1, 3], [33, -1, 1], [-32, -1, 0], [-5, 1, 0], [-5, -1, 2]];
export function roadZ(x) {
  return sm((Math.abs(x) - 7) / 28) * sm((-x - 8) / 26) * (4 * Math.sin(x / 19) + 1.8 * Math.sin(x / 9)) + sm((x - 148) / 25) * 4 * Math.sin(x / 22);
}
export const BRIDGE = { mid: riverX(0), span: Math.ceil(riverWidth(0)) + 10, y: riverLevel(0) + 2.6 };
const rawCache = new Map(), pathCache = new Map();
const rawAt = t => { if (!rawCache.has(t)) rawCache.set(t, baseHeight(t, roadZ(t))); return rawCache.get(t); };
const pathAt = t => { if (!pathCache.has(t)) pathCache.set(t, t === 0 ? roadProfile(JUNCTION) : baseHeight(JUNCTION, t)); return pathCache.get(t); };
// height of the road surface along its length
export function roadProfile(x) {
  const d = Math.abs(x - BRIDGE.mid) - BRIDGE.span;
  if (d < 0) return BRIDGE.y;
  const a = Math.floor(x / 28) * 28;
  return mix(BRIDGE.y, mix(rawAt(a), rawAt(a + 28), (x - a) / 28), sm(d / 34));
}
const PLOTS = LOTS.map(([X, f]) => ({ X, Z: roadZ(X) - f * 12, y: roadProfile(X) }));
const CASTLE = { x: CASTLE_X, z: roadZ(CASTLE_X) - 21, y: roadProfile(CASTLE_X) }, CROFT = { x: CROFT_X, z: roadZ(CROFT_X) + 11, y: roadProfile(CROFT_X) };
// distance to the nearest levelled plot and its height
function pad(x, z) {
  for (const p of PLOTS) {
    if (Math.abs(x - p.X) > 11) continue;
    const d = Math.max(Math.abs(x - p.X) - 5.3, Math.abs(z - p.Z) - 6.65);
    if (d < 4.6) return [d * 1.53, p.y];
  }
  const c = Math.max(Math.abs(x - CASTLE.x), Math.abs(z - CASTLE.z)); if (c < 23) return [c - 15, CASTLE.y];
  const k = Math.max(Math.abs(x - CROFT.x), Math.abs(z - CROFT.z)); if (k < 15) return [k - 8, CROFT.y];
  return [Infinity, 0];
}
// true where nothing should grow: road, plots, castle drive and the forest track
export function reserved(x, z, r = 0) {
  if (z > 45 || z < -165) return false;
  // village green: bell tower, common table, workshop
  if (Math.hypot(x - 6, z - 14) < 4 + r || Math.hypot(x - 5, z + 8) < 4 + r || Math.hypot(x - 26, z + 7) < 3 + r) return true;
  return Math.abs(z - roadZ(x)) < 3.35 + r || pad(x, z)[0] < r + 1 || (z >= -160 && z <= 4 && Math.abs(x - JUNCTION) < 3 + r)
    || (Math.abs(x - CASTLE_X) < 4 + r && z < 8 && z > -24);
}
export const onBridge = (x, z) => Math.abs(z) <= 2.22 && Math.abs(x - BRIDGE.mid) <= BRIDGE.span + 1;
export const roadDist = (x, z) => Math.min(Math.abs(z - roadZ(x)), z >= -160 && z <= 0 ? Math.abs(x - JUNCTION) : Infinity);
export function height(x, z) {
  let h = baseHeight(x, z);
  if (Math.abs(z) < 55) {
    const [d, y] = pad(x, z);
    if (d < 7) h = mix(y, h, sm(d / 7));
    const dz = Math.abs(z - roadZ(x));
    if (dz < 9) h = mix(h, roadProfile(x), sm((Math.abs(x - BRIDGE.mid) - BRIDGE.span + 5) / 4) * (1 - sm((dz - 3) / 6)));
  }
  if (z <= 0 && z >= -160 && Math.abs(x - JUNCTION) < 7) {
    const a = Math.min(-20, Math.floor(z / 20) * 20);
    h = mix(h, mix(pathAt(a), pathAt(a + 20), (z - a) / 20), 1 - sm((Math.abs(x - JUNCTION) - 2) / 5));
  }
  return h;
}
// what you stand on: the bridge deck where there is one, otherwise the ground
export const groundAt = (x, z) => onBridge(x, z) ? BRIDGE.y : height(x, z);

// solid walls as flat rectangles [x0, z0, x1, z1], used by players and monsters alike
export const SOLIDS = [];
{
  const box = (x, z, sx, sz) => SOLIDS.push([x - sx / 2, z - sz / 2, x + sx / 2, z + sz / 2]);
  LOTS.forEach(([X, f, v], i) => {
    const Z = PLOTS[i].Z, wide = v === 0 ? 4.55 : 3.82, deep = v === 1 ? 3.7 : 4.18;
    box(X, Z, (wide - 0.52) * 2, (deep - 0.55) * 2); SOLIDS.at(-1).house = true;   // players may walk in; monsters may not
    if (v === 1 || v === 3) for (const k of [-1, 1]) box(X + k * wide, Z + f * (deep + 2.24), 0.3, 0.3);
  });
  for (const a of [-1, 1]) for (const b of [-1, 1]) box(6 + a * 1.5, 14 + b * 1.5, 0.4, 0.4);   // bell tower legs
  for (const s of [-1, 1]) box(BRIDGE.mid, s * 2.13, BRIDGE.span * 2 + 2, 0.2);
  const { x: cx, z: cz } = CASTLE;
  for (const s of [-1, 1]) { box(cx + s * 7, cz + 12, 10, 1.1); box(cx + s * 12, cz, 1.1, 24); box(cx + s * 8, cz + 8, 7, 7); }
  box(cx, cz - 12, 24, 1.1);
  for (const s of [-1, 1]) { box(cx + s * 5, cz - 7.8, 1.1, 7); box(cx + s * 2.86, cz - 9.6, 2.35, 0.24); }   // great hall and armour racks
  box(cx, cz - 8.83, 1.64, 1.23);                                                                      // throne
  const { x: hx, z: hz } = CROFT;
  for (const s of [-1, 1]) { box(hx + s * 3.5, hz - 3, 3, 0.5); box(hx + s * 5, hz, 0.5, 6); }
  box(hx, hz + 3, 10, 0.5); box(hx - 3, hz + 1, 2, 1);
}
export function solidAt(x, z, r = 0.35, player = false) {
  for (const g of GIANTS) if (Math.abs(x - g.x) < 4 && Math.hypot(x - g.x, z - g.z) < g.r + r) return true;
  if (z > 40 || z < -45) return false;
  for (const b of SOLIDS) if (!(player && b.house) && x + r > b[0] && z + r > b[1] && x - r < b[2] && z - r < b[3]) return true;
  return false;
}
// house plans, shared so the server knows who is indoors and which chest is where
export const HOUSES = LOTS.map(([X, face, v], index) => {
  const wide = v === 0 ? 4.55 : 3.82, deep = v === 1 ? 3.7 : 4.18;
  return { X, Z: PLOTS[index].Z, Y: PLOTS[index].y, face, v, index, wide, deep, a: wide - 0.52, d: deep - 0.55, floors: v === 2 ? 3 : 2 };
});
export const indoors = (x, z) => HOUSES.find(h => Math.abs(x - h.X) < h.a && (z - h.Z) * h.face > -h.d && (z - h.Z) * h.face < h.d - 0.9);
// one chest per upstairs room; what is inside depends on the trade
export const CHEST_LOOT = [
  { item: 'Silver penny', text: 'traded for 4 wood and 4 stone', wood: 4, stone: 4 }, { item: 'Iron rivets', text: '+6 stone', stone: 6 },
  { item: 'Linen', text: '+6 fibre', fibre: 6 }, { item: 'Barley', text: 'eaten: +35 health, +20 warmth', hp: 35, warmth: 20 }];
export const CHESTS = HOUSES.flatMap(h => Array.from({ length: h.floors - 1 }, (_, i) => ({ id: h.index + '/' + (i + 1), x: h.X, z: h.Z + h.face * (0.47 - h.deep), y: h.Y + 3.3 + i * 3, v: h.v })));
// giant spruces, 300 m tall, in a belt round the edge of the world and a few inland
export const GIANTS = [];
for (let i = 0, k = 0; i < 4000 && GIANTS.length < 26; i++) {
  const x = (hash(i, 61) * 2 - 1) * 212, z = (hash(i, 62) * 2 - 1) * 212, edge = Math.max(Math.abs(x), Math.abs(z));
  if (edge < 150 && (k >= 5 || roadDist(x, z) < 24 || Math.hypot(x, z) < 60)) continue;
  if (reserved(x, z, 8) || riverDist(x, z) < 9 || GIANTS.some(g => Math.hypot(g.x - x, g.z - z) < 48)) continue;
  const h = height(x, z);
  if (h < waterAt(x, z) + 1 || h > 48 || Math.abs(height(x + 3, z) - height(x - 3, z)) + Math.abs(height(x, z + 3) - height(x, z - 3)) > 7) continue;
  if (edge < 150) k++;
  GIANTS.push({ x, z, y: Math.min(h, height(x + 3, z), height(x - 3, z), height(x, z + 3), height(x, z - 3)), r: 2.6 });
}

export const BIOME_TREES = { ancient: 1.35, pine: 1.1, autumn: 1, haunted: 0.9, swamp: 0.5, grassland: 0.18, riverbank: 0, rock: 0.15, snow: 0, water: 0 };

// ---------- weather ----------
// wet/cold: per-second effect on players · dmg: hp per second · rest is visuals
export const WEATHERS = {
  clear:     { label: 'Broken Cloud',  wet: -6,  cold: 0,    dmg: 0,   fog: 0.0055, mist: 0.55, rain: 0,   snow: 0, sand: 0, wind: 0.4, dark: 0.08, tint: 0x8d948c },
  cloudy:    { label: 'Overcast',      wet: -3,  cold: 0.3,  dmg: 0,   fog: 0.009,  mist: 0.75, rain: 0,   snow: 0, sand: 0, wind: 0.8, dark: 0.48, tint: 0x5f6766 },
  rain:      { label: 'Heavy Rain',    wet: 9,   cold: 0.9,  dmg: 0,   fog: 0.015,  mist: 0.85, rain: 0.6, snow: 0, sand: 0, wind: 1.2, dark: 0.64, tint: 0x434b4e },
  storm:     { label: 'Thunderstorm',  wet: 15,  cold: 1.3,  dmg: 0,   fog: 0.019,  mist: 0.7,  rain: 1,   snow: 0, sand: 0, wind: 2.4, dark: 0.82, tint: 0x242a2f },
  fog:       { label: 'Witching Fog',  wet: 1,   cold: 0.5,  dmg: 0,   fog: 0.042,  mist: 1.2,  rain: 0,   snow: 0, sand: 0, wind: 0.1, dark: 0.45, tint: 0x7d847f },
  sandstorm: { label: 'Sandstorm',     wet: -12, cold: -0.4, dmg: 1.6, fog: 0.06,   mist: 0.6,  rain: 0,   snow: 0, sand: 1, wind: 3.2, dark: 0.5,  tint: 0x9a7444 },
  blizzard:  { label: 'Blizzard',      wet: 5,   cold: 3.2,  dmg: 0,   fog: 0.05,   mist: 0.9,  rain: 0,   snow: 1, sand: 0, wind: 2.8, dark: 0.5,  tint: 0xa3abb0 },
};

export const MONSTERS = {
  wolf:   { hp: 30,  speed: 9,   dmg: 8,  range: 2.2, cd: 0.9, aggro: 45, size: 1.0, xp: 1 },
  goblin: { hp: 40,  speed: 6.5, dmg: 10, range: 2.0, cd: 1.1, aggro: 40, size: 0.9, xp: 1 },
  barkling: { hp: 60, speed: 7, dmg: 9,  range: 1.9, cd: 1.0, aggro: 45, size: 0.8, xp: 2 },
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
