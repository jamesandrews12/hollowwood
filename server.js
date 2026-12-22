// Hollowwood — online co-op survival server.
// Serves the client from /public and runs the authoritative world over WebSockets.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { makeQuest } from './quest.js';
import { HOUSES, HALF, MONSTERS, RECIPES, YIELD, DAY_LENGTH, WEATHERS, WATER, height, waterAt, biome, BIOME_TREES, reserved, solidAt, groundAt, indoors, CHESTS, CHEST_LOOT } from './public/shared.js';

const PORT = process.env.PORT || 3000;
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png' };

const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  const file = path.join(ROOT, url === '/' ? 'index.html' : url);
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});
const wss = new WebSocketServer({ server });

// ---------- world state ----------
let nextId = 1;
const players = new Map();   // id -> player
const monsters = new Map();
const chestAt = new Map();   // chest id -> time it refills
const bolts = new Map();
const resources = new Map(); // trees / rocks
const builds = new Map();    // campfires / walls
let clock = DAY_LENGTH * 0.3; // start in the morning
let day = 1;
let bossAlive = false;
const weather = { type: 'clear', prev: 'clear', blend: 1, timer: 70, wind: Math.random() * Math.PI * 2 };
const wx = k => WEATHERS[weather.prev][k] * (1 - weather.blend) + WEATHERS[weather.type][k] * weather.blend;
function pickWeather() {
  const n = isNight();
  const w = { clear: 4, cloudy: 3, rain: 2.5, fog: 1.2 };
  if (day >= 2 || clock > DAY_LENGTH * 0.9) Object.assign(w, { storm: n ? 3 : 1.8, sandstorm: 1.4, blizzard: n ? 2.2 : 1.2 });
  delete w[weather.type];
  let r = Math.random() * Object.values(w).reduce((a, b) => a + b, 0);
  for (const [k, v] of Object.entries(w)) { r -= v; if (r <= 0) return k; }
  return 'clear';
}
const WARN = { storm: 'A thunderstorm rolls in. Lightning strikes the high ground!', sandstorm: 'A SANDSTORM is coming! Hide behind walls!',
  blizzard: 'A BLIZZARD descends. Find a fire or freeze!', rain: 'Heavy rain. You will soak through and catch a chill.', fog: 'A thick fog creeps through the trees…' };

const rand = (a, b) => a + Math.random() * (b - a);
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const clampW = v => Math.max(-HALF + 2, Math.min(HALF - 2, v));
const isNight = () => { const t = (clock % DAY_LENGTH) / DAY_LENGTH; return t > 0.62 || t < 0.08; };

function spawnResources() {
  for (let i = 0; i < 2600 && resources.size < 1100; i++) {
    const x = rand(-HALF + 30, HALF - 30), z = rand(-HALF + 30, HALF - 30);
    if (Math.hypot(x, z) < 14 || reserved(x, z, 1.5) || solidAt(x, z, 3)) continue;
    const h = height(x, z);
    if (h < waterAt(x, z) + 0.6) continue;
    const slope = Math.abs(height(x + 1, z) - h) + Math.abs(height(x, z + 1) - h);
    const roll = Math.random(), b = biome(x, z, h);
    // biomes decide the mix: dense ancient forest, open grassland, ferny swamps, bare rock
    const treeChance = 0.6 * Math.min(1.4, BIOME_TREES[b] ?? 1) / 1.4 + 0.1;
    const fernChance = b === 'swamp' || b === 'ancient' ? 0.3 : b === 'grassland' ? 0.08 : 0.18;
    const type = (h > 34 || slope > 1.1 || b === 'rock') ? 'rock' : roll < treeChance ? 'tree' : roll < treeChance + fernChance ? 'fern' : 'rock';
    if (type === 'tree' && Math.random() > (BIOME_TREES[b] ?? 1) / 1.35) continue;
    const id = nextId++;
    resources.set(id, { id, type, x, z, hp: { tree: 5, rock: 7, fern: 2 }[type], gone: 0, s: rand(0.8, 1.4) });
  }
}
spawnResources();

function send(ws, msg) { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); }
function broadcast(msg) { const s = JSON.stringify(msg); for (const p of players.values()) if (p.ws.readyState === 1) p.ws.send(s); }
const resInfo = r => ({ id: r.id, type: r.type, x: r.x, z: r.z, s: r.s, gone: r.gone > 0 });
const buildInfo = b => ({ id: b.id, type: b.type, x: b.x, z: b.z, ry: b.ry, hp: b.hp, owner: b.owner });

// ---------- story ----------
const quest = makeQuest({
  send, broadcast, players, monsters, save: () => saveWorld(),
  stormyNight() {
    const hour = (clock % DAY_LENGTH) / DAY_LENGTH; if (!isNight()) clock += (0.64 - hour) * DAY_LENGTH;
    weather.prev = weather.type; weather.type = 'storm'; weather.blend = 0; weather.timer = 150;
  },
  spawnAt(type, x, z, tag) { const id = nextId++, d = MONSTERS[type]; monsters.set(id, { id, type, x, z, ry: 0, hp: d.hp, maxHp: d.hp, cd: 0, target: 0, wx: x, wz: z, wanderT: 0, anim: 0, quest: tag }); },
});

// ---------- connections ----------
wss.on('connection', ws => {
  let me = null;
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'join' && !me) {
      const id = nextId++;
      me = { id, ws, name: String(m.name || 'Wanderer').slice(0, 16), color: Math.floor(rand(0, 360)),
        x: rand(-5, 5), z: rand(-5, 5), ry: 0, hp: 100, maxHp: 100, dmg: 12,
        wood: 0, stone: 0, fibre: 0, axe: false, camp: false, warmth: 100, wet: 0, sick: 0, sword: false, armor: false, dead: 0, atkCd: 0, kills: 0, anim: 0 };
      restoreProfile(me);
      players.set(id, me);
      send(ws, { t: 'welcome', id, resources: [...resources.values()].map(resInfo), builds: [...builds.values()].map(buildInfo), day });
      quest.greet(me);
      broadcast({ t: 'msg', text: `${me.name} has entered Hollowwood.` });
      return;
    }
    if (!me) return;
    if (m.t === 'move' && !me.dead) {
      // trust client movement but clamp speed and bounds
      const nx = clampW(+m.x || 0), nz = clampW(+m.z || 0);
      if (Math.hypot(nx - me.x, nz - me.z) < 6) { me.x = nx; me.z = nz; }
      me.ry = +m.ry || 0; me.anim = m.moving ? 1 : 0; me.pose = Math.max(0, Math.min(15, m.pose | 0));
      me.y = Number.isFinite(+m.y) ? Math.max(-60, Math.min(120, +m.y)) : 0;   // feet height, so others see you upstairs
    } else if (m.t === 'story') {
      quest.act(me, String(m.act || ''));
    } else if (m.t === 'loot' && !me.dead) {
      const c = CHESTS.find(c => c.id === m.id);
      if (!c || Math.hypot(c.x - me.x, c.z - me.z) > 2.6 || Math.abs((me.y || 0) - c.y) > 2) return;
      if ((chestAt.get(c.id) || 0) > Date.now()) return send(ws, { t: 'msg', text: 'The chest is empty. Come back later.' });
      chestAt.set(c.id, Date.now() + 300000);   // refills after five minutes
      const l = CHEST_LOOT[c.v];
      for (const k of ['wood', 'stone', 'fibre']) me[k] += l[k] || 0;
      me.hp = Math.min(me.maxHp, me.hp + (l.hp || 0)); me.warmth = Math.min(100, me.warmth + (l.warmth || 0));
      send(ws, { t: 'msg', text: `${l.item}: ${l.text}` });
    } else if (m.t === 'selfhurt' && !me.dead && (m.cause === 'fall' || m.cause === 'drowning')) {
      // fall and drowning damage worked out by the client's movement; capped so it can't be abused
      const now = Date.now(); if (now - (me.lastSelfHurt || 0) < 400) return; me.lastSelfHurt = now;
      hurtPlayer(me, Math.min(60, Math.max(0, +m.amount || 0)), { type: m.cause === 'fall' ? 'a bad fall' : 'drowning' });
    } else if (m.t === 'attack' && !me.dead && me.atkCd <= 0) {
      me.atkCd = 0.45;
      playerAttack(me);
    } else if (m.t === 'craft') {
      craft(me, m.item);
    } else if (m.t === 'chat') {
      const text = String(m.text || '').slice(0, 120).trim();
      // testing aid, only when the server is started with HW_DEBUG=1
      if (process.env.HW_DEBUG && text.startsWith('/weather ') && WEATHERS[text.slice(9)]) {
        weather.prev = weather.type; weather.type = text.slice(9); weather.blend = 0.99; weather.timer = 300; return;
      }
      if (process.env.HW_DEBUG && text.startsWith('/quest ')) return quest.debug(text.slice(7));
      if (process.env.HW_DEBUG && text === '/give') { me.wood += 30; me.stone += 30; me.fibre += 30; return; }
      if (process.env.HW_DEBUG && /^\/time \d+$/.test(text)) { // hour of day, 0-23
        clock = (day - 1) * DAY_LENGTH + (((+text.slice(6) - 6 + 24) % 24) / 24) * DAY_LENGTH; return;
      }
      if (process.env.HW_DEBUG && /^\/tp -?\d+ -?\d+$/.test(text)) { const [, a, b] = text.split(' '); me.x = clampW(+a); me.z = clampW(+b); send(me.ws, { t: 'respawn', x: me.x, z: me.z }); return; }
      if (process.env.HW_DEBUG && /^\/spawn \w+$/.test(text) && MONSTERS[text.slice(7)]) { // appears 30 m in front of you
        const before = new Set(monsters.keys()); spawnMonster(text.slice(7), me);
        for (const m of monsters.values()) if (!before.has(m.id)) { m.x = me.x + Math.sin(me.ry) * 30; m.z = me.z + Math.cos(me.ry) * 30; }
        return;
      }
      if (text) broadcast({ t: 'msg', text: `${me.name}: ${text}` });
    }
  });
  ws.on('close', () => {
    if (!me) return;
    storeProfile(me);
    players.delete(me.id);
    broadcast({ t: 'msg', text: `${me.name} left.` });
  });
});

function playerAttack(p) {
  broadcast({ t: 'swing', id: p.id });
  const fx = Math.sin(p.ry), fz = Math.cos(p.ry);
  const inFront = (o, reach) => {
    const dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz);
    return d < reach && (d < 1 || (dx * fx + dz * fz) / d > 0.35);
  };
  // hit monsters first
  let hitSomething = false;
  if (!indoors(p.x, p.z)) for (const m of monsters.values()) {
    if (inFront(m, 2.8 + MONSTERS[m.type].size * 0.6)) {
      m.hp -= p.sick > 50 ? p.dmg * 0.7 : p.dmg; hitSomething = true;
      m.target = p.id;
      // knockback
      const d = dist(m, p) || 1;
      m.x += (m.x - p.x) / d * (MONSTERS[m.type].boss ? 0.3 : 1.2);
      m.z += (m.z - p.z) / d * (MONSTERS[m.type].boss ? 0.3 : 1.2);
      broadcast({ t: 'hit', x: m.x, z: m.z, mid: m.id });
      if (m.hp <= 0) killMonster(m, p);
    }
  }
  if (hitSomething) return;
  // otherwise gather a resource
  let best = null, bd = 1e9;
  for (const r of resources.values()) {
    if (r.gone > 0) continue;
    const d = dist(r, p);
    if (d < bd && inFront(r, 3.4)) { best = r; bd = d; }
  }
  if (best) {
    best.hp -= 1;
    const item = YIELD[best.type];
    p[item] += item === 'wood' && p.axe ? 2 : 1;
    broadcast({ t: 'chop', id: best.id });
    if (best.hp <= 0) {
      best.gone = 60; // respawn after 60 s
      p[item] += item === 'fibre' ? 1 : 2;
      broadcast({ t: 'res', r: resInfo(best) });
    }
  }
}

function killMonster(m, killer) {
  monsters.delete(m.id); if (m.quest) quest.killed(m);
  const def = MONSTERS[m.type];
  killer.kills += def.xp;
  killer.wood += def.boss ? 20 : Math.floor(rand(0, 2));
  killer.stone += def.boss ? 20 : Math.floor(rand(0, 2));
  if (def.boss) { bossAlive = false; broadcast({ t: 'msg', text: `The Ogre King has fallen to ${killer.name}!`, big: true }); }
  broadcast({ t: 'die', mid: m.id, x: m.x, z: m.z });
}

function craft(p, item) {
  const r = RECIPES[item]; if (!r || p.dead) return;
  if (item === 'sword' && p.sword) return;
  if (item === 'armor' && p.armor) return;
  if (item === 'axe' && p.axe) return send(p.ws, { t: 'msg', text: 'You already have an axe.' });
  const missing = ['wood', 'stone', 'fibre'].filter(k => p[k] < r[k]).map(k => `${r[k] - p[k]} ${k}`);
  if (missing.length) return send(p.ws, { t: 'msg', text: `Need ${missing.join(', ')} more.` });
  p.wood -= r.wood; p.stone -= r.stone; p.fibre -= r.fibre;
  if (item === 'axe') p.axe = true;
  else if (item === 'sword') { p.sword = true; p.dmg = 26; }
  else if (item === 'armor') { p.armor = true; p.maxHp = 170; p.hp = Math.min(p.maxHp, p.hp + 70); }
  else {
    const id = nextId++;
    const b = { id, type: item, x: p.x + Math.sin(p.ry) * 3, z: p.z + Math.cos(p.ry) * 3, ry: p.ry,
      hp: item === 'wall' ? 150 : item === 'shelter' ? 220 : 300, owner: p.name };
    builds.set(id, b);
    broadcast({ t: 'build', b: buildInfo(b) });
    // camp goal: a campfire and a shelter of your own close together
    if (!p.camp && (item === 'campfire' || item === 'shelter')) {
      const other = item === 'campfire' ? 'shelter' : 'campfire';
      if ([...builds.values()].some(o => o.type === other && o.owner === p.name && Math.hypot(o.x - b.x, o.z - b.z) < 14)) {
        p.camp = true; p.wood += 5; p.stone += 5;
        broadcast({ t: 'msg', text: `${p.name} has made camp! (+5 wood, +5 stone)`, big: true });
      }
    }
  }
  send(p.ws, { t: 'msg', text: `Crafted ${r.label.split(' (')[0]}.` });
}

// ---------- monster AI ----------
function spawnMonster(type, near) {
  const a = rand(0, Math.PI * 2), r = rand(55, 85);
  const x = clampW(near.x + Math.cos(a) * r), z = clampW(near.z + Math.sin(a) * r);
  for (const b of builds.values()) if (b.type === 'campfire' && Math.hypot(b.x - x, b.z - z) < 14) return;
  if (solidAt(x, z, 2)) return;
  const id = nextId++;
  const def = MONSTERS[type];
  monsters.set(id, { id, type, x, z, ry: 0, hp: def.hp, maxHp: def.hp, cd: 0, target: 0,
    wx: x, wz: z, wanderT: 0, anim: 0 });
}

function pickType() {
  const n = isNight();
  const roll = Math.random();
  if (day >= 2 && roll < (n ? 0.12 : 0.04)) return 'troll';
  if (day >= 2 && roll < (n ? 0.25 : 0.1)) return 'witch';
  return Math.random() < 0.55 ? 'wolf' : 'goblin';
}

let spawnTimer = 0;
function tick(dt) {
  const prevNight = isNight();
  quest.tick(dt);
  clock += dt;
  if (clock >= DAY_LENGTH * day + DAY_LENGTH * 0.3) {
    day++;
    broadcast({ t: 'msg', text: `Dawn of day ${day}. The monsters grow bolder…`, big: true });
  }
  if (!prevNight && isNight()) {
    broadcast({ t: 'msg', text: 'Night falls. They are coming.', big: true });
    // every 3rd night: the Ogre King
    const alive = [...players.values()].filter(p => !p.dead);
    if (day % 3 === 0 && !bossAlive && alive.length) {
      bossAlive = true; spawnMonster('ogre', alive[0]);
      broadcast({ t: 'msg', text: 'The ground shakes… the Ogre King hunts tonight!', big: true });
    }
  }

  const alive = [...players.values()].filter(p => !p.dead);

  // weather
  weather.blend = Math.min(1, weather.blend + dt / 12);
  weather.wind += (Math.random() - 0.5) * dt * 0.2;
  weather.timer -= dt;
  if (weather.timer <= 0) {
    weather.prev = weather.type; weather.type = pickWeather(); weather.blend = 0;
    weather.timer = weather.type === 'clear' || weather.type === 'cloudy' ? rand(60, 120) : rand(45, 90);
    if (WARN[weather.type]) broadcast({ t: 'msg', text: WARN[weather.type], big: weather.type !== 'rain' && weather.type !== 'fog' });
  }
  if (weather.type === 'storm' && weather.blend > 0.5 && alive.length && Math.random() < dt * 0.45) {
    const p = alive[Math.floor(Math.random() * alive.length)];
    const a = rand(0, Math.PI * 2), r = rand(4, 30);
    const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
    broadcast({ t: 'lightning', x, z });
    for (const q of alive) if (Math.hypot(q.x - x, q.z - z) < 5) hurtPlayer(q, 45, { type: 'lightning bolt' });
    for (const m of monsters.values()) if (Math.hypot(m.x - x, m.z - z) < 5) { m.hp -= 80; if (m.hp <= 0) { monsters.delete(m.id); if (m.quest) quest.killed(m); broadcast({ t: 'die', mid: m.id, x: m.x, z: m.z }); } }
  }

  // spawning
  spawnTimer -= dt;
  const cap = Math.min(60, (isNight() ? 10 : 4) * Math.max(1, alive.length) + day * 2);
  if (spawnTimer <= 0 && alive.length && monsters.size < cap) {
    spawnTimer = isNight() ? 1.2 : 3.5;
    const near = alive[Math.floor(Math.random() * alive.length)];
    const type = pickType();
    const pack = type === 'wolf' ? Math.floor(rand(2, 4)) : 1;
    for (let i = 0; i < pack; i++) spawnMonster(type, near);
  }

  const fires = [...builds.values()].filter(b => b.type === 'campfire');
  const walls = [...builds.values()].filter(b => b.type === 'wall' || b.type === 'shelter');
  const shelters = [...builds.values()].filter(b => b.type === 'shelter');

  for (const m of monsters.values()) {
    const def = MONSTERS[m.type];
    m.cd -= dt;
    // find target
    let tgt = players.get(m.target);
    if (!tgt || tgt.dead || dist(tgt, m) > def.aggro * 1.8) {
      tgt = null; let bd = (isNight() ? 1.6 : 0.55) * def.aggro;
      for (const p of alive) { const d = dist(p, m); if (d < bd) { bd = d; tgt = p; } }
      m.target = tgt ? tgt.id : 0;
    }
    let mx = 0, mz = 0, speed = def.speed;
    if (tgt) {
      const d = dist(tgt, m);
      m.ry = Math.atan2(tgt.x - m.x, tgt.z - m.z);
      const want = def.ranged ? def.range * 0.7 : def.range * 0.8;
      if (d > want) { mx = (tgt.x - m.x) / d; mz = (tgt.z - m.z) / d; }
      if (def.boss) {
        // the Ogre King varies its approach: lumbering walk, sudden charges, and pauses to size you up
        m.moodT = (m.moodT ?? 0) - dt;
        if (m.moodT <= 0) {
          const r = Math.random();
          m.mood = d > 6 && d < 18 && r < 0.3 ? 'pause' : r < 0.65 ? 'walk' : 'charge';
          m.moodT = m.mood === 'pause' ? rand(1, 2) : rand(2, 4);
        }
        if (m.swingT > 0) { m.swingT -= dt; mx = mz = 0; }           // plants its feet while attacking
        else if (m.mood === 'pause') { mx = mz = 0; }
        else speed *= m.mood === 'charge' ? 1.5 : 0.6;
      }
      else if (def.ranged && d < want * 0.5) { mx = -(tgt.x - m.x) / d; mz = -(tgt.z - m.z) / d; }
      if (d <= def.range && m.cd <= 0) {
        m.cd = def.cd;
        if (def.ranged) {
          const id = nextId++;
          bolts.set(id, { id, x: m.x, z: m.z, vx: (tgt.x - m.x) / d * 16, vz: (tgt.z - m.z) / d * 16, life: 2.5, dmg: def.dmg });
        } else {
          if (def.boss) {
            // four attack types; damage lands when the club (or foot, or shoulder) hits
            const kind = ['smash', 'sweep', 'stomp', 'barge'][Math.floor(Math.random() * 4)];
            m.swingT = 1.1;
            broadcast({ t: 'mswing', mid: m.id, kind });
            setTimeout(() => {
              if (!monsters.has(m.id)) return;
              const reach = kind === 'stomp' ? 6.5 : kind === 'sweep' ? def.range + 1.5 : def.range + 0.8;
              const mult = { smash: 1.25, sweep: 0.9, stomp: 0.7, barge: 1 }[kind];
              for (const p of players.values()) if (!p.dead && dist(p, m) <= reach && (kind === 'stomp' || p === tgt)) hurtPlayer(p, def.dmg * mult, m);
            }, kind === 'stomp' ? 600 : 520);
          } else {
            hurtPlayer(tgt, def.dmg, m);
            broadcast({ t: 'mswing', mid: m.id });
          }
        }
      }
    } else {
      // wander
      m.wanderT -= dt;
      if (m.wanderT <= 0) { m.wanderT = rand(3, 8); m.wx = clampW(m.x + rand(-20, 20)); m.wz = clampW(m.z + rand(-20, 20)); }
      const d = Math.hypot(m.wx - m.x, m.wz - m.z);
      if (d > 1) { mx = (m.wx - m.x) / d; mz = (m.wz - m.z) / d; speed *= 0.4; m.ry = Math.atan2(mx, mz); }
    }
    // campfires repel (except the boss)
    for (const f of fires) {
      const d = Math.hypot(m.x - f.x, m.z - f.z);
      if (d < 9 && !def.boss) { mx += (m.x - f.x) / d * 2; mz += (m.z - f.z) / d * 2; }
    }
    const len = Math.hypot(mx, mz);
    if (len > 0) {
      // houses and walls are solid: try straight on, then feel a way round (keeping to one side)
      const rad = 0.35 + def.size * 0.3, stuck = solidAt(m.x, m.z, rad), a0 = Math.atan2(mx, mz), step = speed * dt;
      m.side ??= Math.random() < 0.5 ? 1 : -1;
      if (m.sideT > 0) m.sideT -= dt;
      for (const turn of [0, 0.6, 1.2, 1.7, 2.3, -0.6, -1.2, -1.7, -2.3]) {
        const a = a0 + turn * m.side, nx = m.x + Math.sin(a) * step, nz = m.z + Math.cos(a) * step;
        if (!stuck && solidAt(nx, nz, rad)) continue;
        if (turn < 0 && !(m.sideT > 0)) { m.side = -m.side; m.sideT = 3; }
        m.x = nx; m.z = nz; break;
      }
    }
    // walls block and get damaged
    for (const w of walls) {
      const d = Math.hypot(m.x - w.x, m.z - w.z), r = 2.2 + def.size * 0.4;
      if (d < r) {
        m.x = w.x + (m.x - w.x) / (d || 1) * r; m.z = w.z + (m.z - w.z) / (d || 1) * r;
        if (m.cd <= 0) { m.cd = def.cd; w.hp -= def.dmg; if (w.hp <= 0) { builds.delete(w.id); broadcast({ t: 'unbuild', id: w.id }); } }
      }
    }
    m.x = clampW(m.x); m.z = clampW(m.z);
    m.anim = len > 0 ? (def.boss && m.mood === 'charge' ? 2 : 1) : 0;
  }
  // monsters don't stack
  const ms = [...monsters.values()];
  for (let i = 0; i < ms.length; i++) for (let j = i + 1; j < ms.length; j++) {
    const a = ms[i], b = ms[j], r = (MONSTERS[a.type].size + MONSTERS[b.type].size) * 0.6;
    const d = dist(a, b);
    if (d < r && d > 0.001) { const push = (r - d) / 2; a.x += (a.x - b.x) / d * push; a.z += (a.z - b.z) / d * push; b.x -= (a.x - b.x) / d * push; b.z -= (a.z - b.z) / d * push; }
  }
  // despawn far-away monsters
  for (const m of monsters.values()) {
    if (!alive.some(p => dist(p, m) < 140) && !MONSTERS[m.type].boss) monsters.delete(m.id);
  }

  // witch bolts
  for (const b of bolts.values()) {
    b.x += b.vx * dt; b.z += b.vz * dt; b.life -= dt;
    for (const p of alive) if (Math.hypot(p.x - b.x, p.z - b.z) < 1.2) { hurtPlayer(p, b.dmg); b.life = 0; break; }
    if (b.life <= 0 || solidAt(b.x, b.z, 0)) bolts.delete(b.id);
  }

  // players: cooldowns, campfire healing, respawn
  for (const p of players.values()) {
    p.atkCd -= dt;
    if (p.dead) {
      p.dead -= dt;
      if (p.dead <= 0) { p.dead = 0; p.hp = p.maxHp; p.warmth = 100; p.wet = 0; p.sick = 0; if (quest.safehouse(p)) { p.x = HOUSES[0].X + 0.6; p.z = HOUSES[0].Z + HOUSES[0].face * 1.6; } else { p.x = rand(-5, 5); p.z = rand(-5, 5); } send(p.ws, { t: 'respawn', x: p.x, z: p.z }); }
      continue;
    }
    const nearFire = fires.some(f => Math.hypot(f.x - p.x, f.z - p.z) < 7);
    const underRoof = !!indoors(p.x, p.z) || shelters.some(s => Math.hypot(s.x - p.x, s.z - p.z) < 2.6);
    const sheltered = underRoof || walls.some(w => Math.hypot(w.x - p.x, w.z - p.z) < 4);
    const inWater = groundAt(p.x, p.z) < waterAt(p.x, p.z);
    // wetness
    p.wet += (nearFire ? -15 : inWater ? 25 : underRoof ? Math.min(-2, wx('wet')) : wx('wet') * (sheltered ? 0.4 : 1)) * dt;
    p.wet = Math.max(0, Math.min(100, p.wet));
    // body warmth
    const cold = wx('cold') * (underRoof ? 0.25 : sheltered ? 0.6 : 1) + (isNight() ? 0.8 : 0) + p.wet / 100 * 1.4 - (p.armor ? 0.5 : 0);
    if (nearFire) p.warmth += 12 * dt;
    else if (cold > 0.25) p.warmth -= cold * 0.6 * dt;
    else p.warmth += 1.2 * dt;
    p.warmth = Math.max(0, Math.min(100, p.warmth));
    // illness from cold and soaking
    if (p.warmth < 35) p.sick += (35 - p.warmth) / 35 * 3 * dt;
    if (p.wet > 70) p.sick += 0.5 * dt;
    if (p.warmth > 60 && p.wet < 30) p.sick -= (nearFire ? 4 : 1.2) * dt;
    p.sick = Math.max(0, Math.min(100, p.sick));
    // health
    if (p.sick < 40) p.hp = Math.min(p.maxHp, p.hp + dt * (nearFire ? 8 : 0.8));
    let drain = 0;
    if (p.warmth <= 0) drain += 3;
    if (p.sick > 70) drain += 0.8;
    if (!sheltered) drain += wx('dmg');
    if (drain > 0) { p.hp -= drain * dt; if (p.hp <= 0) hurtPlayer(p, 1, { type: p.warmth <= 0 ? 'the cold' : p.sick > 70 ? 'sickness' : 'the sandstorm' }); }
  }
  // resources respawn
  for (const r of resources.values()) if (r.gone > 0) {
    r.gone -= dt;
    if (r.gone <= 0) { r.gone = 0; r.hp = r.type === 'tree' ? 5 : 7; broadcast({ t: 'res', r: resInfo(r) }); }
  }
  // campfires burn down slowly
  for (const f of fires) { f.hp -= dt * 0.5; if (f.hp <= 0) { builds.delete(f.id); broadcast({ t: 'unbuild', id: f.id }); } }
}

function hurtPlayer(p, dmg, from) {
  if (p.dead) return;
  if (from && MONSTERS[from.type] && !MONSTERS[from.type].boss && indoors(p.x, p.z)) return;   // walls keep out everything but the Ogre King
  p.hp -= p.armor ? dmg * 0.7 : dmg;
  send(p.ws, { t: 'ouch' });
  if (p.hp <= 0) {
    p.hp = 0; p.dead = 8;
    p.wood = Math.floor(p.wood / 2); p.stone = Math.floor(p.stone / 2); p.fibre = Math.floor(p.fibre / 2);
    broadcast({ t: 'msg', text: `${p.name} was slain${from ? ' by ' + (MONSTERS[from.type] ? 'a ' : '') + from.type : ''}! Respawning…` });
  }
}

// ---------- loops ----------
let last = Date.now();
setInterval(() => {
  const now = Date.now(); const dt = Math.min(0.1, (now - last) / 1000); last = now;
  tick(dt);
}, 1000 / 30);

setInterval(() => {
  const r1 = v => Math.round(v * 100) / 100;
  broadcast({
    t: 'state', clock: r1(clock), day, weather: { type: weather.type, prev: weather.prev, blend: r1(weather.blend), wind: r1(weather.wind) },
    players: [...players.values()].map(p => ({ id: p.id, name: p.name, color: p.color, x: r1(p.x), z: r1(p.z), y: r1(p.y || 0), ry: r1(p.ry),
      hp: Math.round(p.hp), maxHp: p.maxHp, wood: p.wood, stone: p.stone, fibre: p.fibre, axe: p.axe, camp: p.camp, warmth: Math.round(p.warmth), wet: Math.round(p.wet), sick: Math.round(p.sick), sword: p.sword, armor: p.armor, dead: p.dead > 0, kills: p.kills, anim: p.anim, pose: p.pose || 0 })),
    monsters: [...monsters.values()].map(m => ({ id: m.id, type: m.type, x: r1(m.x), z: r1(m.z), ry: r1(m.ry), hp: Math.round(m.hp), maxHp: m.maxHp, anim: m.anim })),
    bolts: [...bolts.values()].map(b => ({ id: b.id, x: r1(b.x), z: r1(b.z) })),
  });
}, 1000 / 15);

// ---------- saving ----------
// World and players are saved to a JSON file every 30 s and on shutdown.
// Players are remembered by name (case-insensitive).
const SAVE_FILE = process.env.SAVE_FILE || path.join(path.dirname(fileURLToPath(import.meta.url)), 'hollowwood-save.json');
const profiles = new Map();
const KEEP = ['x', 'z', 'hp', 'maxHp', 'dmg', 'wood', 'stone', 'fibre', 'axe', 'camp', 'sword', 'armor', 'kills', 'warmth', 'wet', 'sick'];
const keyOf = name => name.trim().toLowerCase();
function storeProfile(p) {
  const d = {}; for (const k of KEEP) d[k] = p[k];
  if (p.dead) { d.hp = d.maxHp; d.x = 0; d.z = 0; d.warmth = 100; d.wet = 0; d.sick = 0; }
  profiles.set(keyOf(p.name), d);
}
function restoreProfile(p) {
  const d = profiles.get(keyOf(p.name)); if (!d) return;
  for (const k of KEEP) if (typeof d[k] === typeof p[k] && (typeof d[k] !== 'number' || Number.isFinite(d[k]))) p[k] = d[k];
  p.x = clampW(p.x); p.z = clampW(p.z); p.hp = Math.max(1, Math.min(p.maxHp, p.hp));
  for (const k of ['wood', 'stone', 'fibre', 'kills']) p[k] = Math.max(0, Math.floor(p[k]));
  setTimeout(() => send(p.ws, { t: 'msg', text: `Welcome back, ${p.name}. Your progress was restored.` }), 500);
  setTimeout(() => send(p.ws, { t: 'respawn', x: p.x, z: p.z }), 50);
}
function saveWorld() {
  for (const p of players.values()) storeProfile(p);
  const data = { version: 1, savedAt: new Date().toISOString(), clock, day, weather: weather.type, quest: quest.dump(),
    builds: [...builds.values()], profiles: Object.fromEntries(profiles) };
  return writeSave(JSON.stringify(data)).catch(e => console.error('Save failed:', e.message));
}

// Storage: a free Upstash Redis database when UPSTASH_REDIS_REST_URL and
// UPSTASH_REDIS_REST_TOKEN are set (survives Render restarts), otherwise a local file.
const DB_URL = (process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/$/, '');
const DB_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || '';
const DB_KEY = process.env.SAVE_KEY || 'hollowwood-save';
const useDb = /^https?:\/\//.test(DB_URL) && DB_TOKEN;
async function db(cmd, body) {
  const r = await fetch(`${DB_URL}/${cmd}/${encodeURIComponent(DB_KEY)}`, {
    method: body === undefined ? 'GET' : 'POST', body, headers: { Authorization: `Bearer ${DB_TOKEN}` },
    signal: AbortSignal.timeout(8000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || `database replied ${r.status}`);
  return j.result;
}
async function writeSave(text) {
  if (useDb) return db('set', text);
  fs.writeFileSync(SAVE_FILE + '.tmp', text);
  fs.renameSync(SAVE_FILE + '.tmp', SAVE_FILE);
}
async function readSave() {
  if (useDb) return db('get');
  try { return fs.readFileSync(SAVE_FILE, 'utf8'); } catch { return null; }
}
async function loadWorld() {
  console.log(useDb ? 'Saving to the Upstash database.' : `Saving to ${SAVE_FILE}`);
  let d, text;
  try { text = await readSave(); } catch (e) {
    // never start a blank world over a save we merely failed to read
    console.error('Could not reach the save database:', e.message); process.exit(1);
  }
  if (!text) return console.log('No save found, starting a new world.');
  try { d = JSON.parse(text); } catch { return console.log('Save is unreadable, starting a new world.'); }
  if (d.version !== 1) return console.log('Unknown save version, starting a new world.');
  if (Number.isFinite(d.clock)) clock = d.clock;
  if (Number.isInteger(d.day) && d.day > 0) day = d.day;
  if (WEATHERS[d.weather]) weather.type = weather.prev = d.weather;
  for (const b of d.builds || []) {
    if (!RECIPES[b.type] || !Number.isFinite(b.x) || !Number.isFinite(b.z)) continue;
    const id = nextId++;
    builds.set(id, { id, type: b.type, x: clampW(b.x), z: clampW(b.z), ry: +b.ry || 0, hp: +b.hp || 100, owner: String(b.owner || '') });
  }
  quest.load(d.quest);
  for (const [k, v] of Object.entries(d.profiles || {})) if (v && typeof v === 'object') profiles.set(k, v);
  console.log(`Loaded save: day ${day}, ${builds.size} builds, ${profiles.size} players.`);
}
await loadWorld();
setInterval(saveWorld, 30000);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { await saveWorld(); console.log('World saved.'); process.exit(0); });

server.listen(PORT, () => {
  console.log(`Hollowwood running: http://localhost:${PORT}`);
  console.log('Friends on your network can join with your PC\'s IP address and the same port.');
});
