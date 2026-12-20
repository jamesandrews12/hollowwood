// Shared between server and client: world size, terrain height, game constants.
export const WORLD = 360;          // world is WORLD x WORLD, centred on 0,0
export const HALF = WORLD / 2;

export function height(x, z) {
  // Rolling hills, flattened near the centre (the starting clearing).
  let h = 5 * Math.sin(x * 0.021) * Math.cos(z * 0.018)
        + 2.5 * Math.sin(x * 0.053 + z * 0.041)
        + 1.2 * Math.cos(x * 0.11 - z * 0.09);
  const d = Math.hypot(x, z);
  const flat = Math.min(1, d / 40);
  return h * flat;
}

export const MONSTERS = {
  wolf:   { hp: 30,  speed: 9,   dmg: 8,  range: 2.2, cd: 0.9, aggro: 45, size: 1.0, xp: 1 },
  goblin: { hp: 40,  speed: 6.5, dmg: 10, range: 2.0, cd: 1.1, aggro: 40, size: 0.9, xp: 1 },
  troll:  { hp: 160, speed: 3.8, dmg: 28, range: 3.2, cd: 2.0, aggro: 35, size: 2.2, xp: 4 },
  witch:  { hp: 55,  speed: 5,   dmg: 14, range: 22,  cd: 2.2, aggro: 50, size: 1.1, xp: 2, ranged: true },
  ogre:   { hp: 600, speed: 4.5, dmg: 40, range: 4.2, cd: 2.4, aggro: 70, size: 3.6, xp: 15, boss: true },
};

export const RECIPES = {
  sword:    { wood: 6,  stone: 4,  label: 'Iron Sword (+damage)' },
  armor:    { wood: 2,  stone: 12, label: 'Stone Armor (+health)' },
  campfire: { wood: 10, stone: 4,  label: 'Campfire (heals, scares monsters)' },
  wall:     { wood: 6,  stone: 0,  label: 'Wooden Wall' },
};

export const DAY_LENGTH = 240; // seconds for a full day/night cycle
