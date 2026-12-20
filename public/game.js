import * as THREE from 'three';
import { HALF, WORLD, height, MONSTERS, RECIPES, DAY_LENGTH } from './shared.js';

const $ = id => document.getElementById(id);

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x8fb3c9, 30, 150);
const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.1, 400);
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x2a3b1c, 0.7);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1d6, 1.4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -50, right: 50, top: 50, bottom: -50, near: 1, far: 200 });
scene.add(sun, sun.target);
const torch = new THREE.PointLight(0xffa040, 0, 22, 1.6);
scene.add(torch);

// ---------- terrain ----------
{
  const geo = new THREE.PlaneGeometry(WORLD, WORLD, 160, 160);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, colors = [];
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), y = height(x, z);
    pos.setY(i, y);
    const n = Math.sin(x * 0.3) * Math.cos(z * 0.27) * 0.04;
    c.setHSL(0.27 + n, 0.42, 0.22 + y * 0.012 + n);
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const ground = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  ground.receiveShadow = true;
  scene.add(ground);
  // dark forest edge
  const edge = new THREE.Mesh(new THREE.BoxGeometry(WORLD + 40, 30, WORLD + 40),
    new THREE.MeshBasicMaterial({ color: 0x0a120a, side: THREE.BackSide }));
  edge.position.y = 10; scene.add(edge);
}

// ---------- materials & helpers ----------
const M = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });
const glow = color => new THREE.MeshBasicMaterial({ color });
function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; return m;
}
function label(text, color = '#fff') {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64;
  const g = cv.getContext('2d');
  g.font = 'bold 30px Georgia'; g.textAlign = 'center'; g.fillStyle = 'rgba(0,0,0,0.5)';
  g.fillRect(128 - g.measureText(text).width / 2 - 10, 12, g.measureText(text).width + 20, 40);
  g.fillStyle = color; g.fillText(text, 128, 43);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false }));
  s.scale.set(3, 0.75, 1); return s;
}
function hpBar(width) {
  const g = new THREE.Group();
  const bg = new THREE.Mesh(new THREE.PlaneGeometry(width, 0.16), new THREE.MeshBasicMaterial({ color: 0x220000, depthTest: false }));
  const fg = new THREE.Mesh(new THREE.PlaneGeometry(width, 0.16), new THREE.MeshBasicMaterial({ color: 0xe74c3c, depthTest: false }));
  fg.position.z = 0.001; g.add(bg, fg); g.userData.fg = fg; g.userData.w = width; g.renderOrder = 10; fg.renderOrder = 11;
  return g;
}
function setBar(bar, r) { const fg = bar.userData.fg; r = Math.max(0, r); fg.scale.x = r || 0.001; fg.position.x = -(1 - r) * bar.userData.w / 2; }

// ---------- characters ----------
function makePlayer(hue, name, isMe) {
  const g = new THREE.Group();
  const col = new THREE.Color().setHSL(hue / 360, 0.55, 0.45);
  const body = mesh(new THREE.BoxGeometry(0.8, 1.0, 0.45), M(col), 0, 1.15, 0);
  const head = mesh(new THREE.SphereGeometry(0.3, 12, 10), M(0xf1c9a5), 0, 1.95, 0);
  const hood = mesh(new THREE.ConeGeometry(0.36, 0.55, 10), M(col.clone().multiplyScalar(0.7)), 0, 2.25, -0.02);
  const legL = mesh(new THREE.BoxGeometry(0.28, 0.65, 0.3), M(0x3b2f2a), -0.2, 0.33, 0);
  const legR = legL.clone(); legR.position.x = 0.2;
  const armL = new THREE.Group(); armL.position.set(-0.52, 1.55, 0);
  armL.add(mesh(new THREE.BoxGeometry(0.22, 0.75, 0.22), M(col), 0, -0.35, 0));
  const armR = new THREE.Group(); armR.position.set(0.52, 1.55, 0);
  armR.add(mesh(new THREE.BoxGeometry(0.22, 0.75, 0.22), M(col), 0, -0.35, 0));
  const tool = new THREE.Group(); tool.position.set(0, -0.7, 0.15);
  const axe = new THREE.Group();
  axe.add(mesh(new THREE.BoxGeometry(0.07, 0.07, 0.8), M(0x6b4423), 0, 0, 0.3));
  axe.add(mesh(new THREE.BoxGeometry(0.06, 0.3, 0.22), M(0x9aa0a6), 0, 0.1, 0.65));
  const sword = new THREE.Group();
  sword.add(mesh(new THREE.BoxGeometry(0.08, 0.06, 1.3), M(0xdfe6ee, { emissive: 0x223344 }), 0, 0, 0.75));
  sword.add(mesh(new THREE.BoxGeometry(0.4, 0.08, 0.08), M(0xc9a227), 0, 0, 0.1));
  sword.visible = false;
  tool.add(axe, sword); armR.add(tool);
  const armor = mesh(new THREE.BoxGeometry(0.9, 0.6, 0.55), M(0x8a8d91), 0, 1.4, 0); armor.visible = false;
  g.add(body, head, hood, legL, legR, armL, armR, armor);
  if (!isMe) { const l = label(name); l.position.y = 3; g.add(l); }
  g.userData = { armL, armR, legL, legR, sword, axe, armor, swing: 0, walk: 0 };
  scene.add(g);
  return g;
}

function makeMonster(type) {
  const g = new THREE.Group();
  const def = MONSTERS[type];
  const eye = glow(type === 'witch' ? 0x7dff4a : 0xff2a1a);
  const parts = { legs: [] };
  if (type === 'wolf') {
    const fur = M(0x4a4a52);
    g.add(mesh(new THREE.BoxGeometry(0.7, 0.7, 1.6), fur, 0, 0.9, 0));
    g.add(mesh(new THREE.BoxGeometry(0.5, 0.5, 0.7), fur, 0, 1.2, 1.0));
    g.add(mesh(new THREE.BoxGeometry(0.3, 0.25, 0.4), M(0x333338), 0, 1.08, 1.45));
    g.add(mesh(new THREE.ConeGeometry(0.1, 0.3, 4), fur, -0.17, 1.55, 0.9), mesh(new THREE.ConeGeometry(0.1, 0.3, 4), fur, 0.17, 1.55, 0.9));
    g.add(mesh(new THREE.SphereGeometry(0.06), eye, -0.13, 1.3, 1.36), mesh(new THREE.SphereGeometry(0.06), eye, 0.13, 1.3, 1.36));
    const tail = mesh(new THREE.BoxGeometry(0.15, 0.15, 0.7), fur, 0, 1.05, -1.0); tail.rotation.x = 0.6; g.add(tail);
    for (const [x, z] of [[-0.25, 0.55], [0.25, 0.55], [-0.25, -0.55], [0.25, -0.55]]) {
      const l = mesh(new THREE.BoxGeometry(0.18, 0.6, 0.18), fur, x, 0.3, z); g.add(l); parts.legs.push(l);
    }
  } else if (type === 'goblin' || type === 'troll' || type === 'ogre') {
    const skin = M(type === 'goblin' ? 0x5e8c31 : type === 'troll' ? 0x6b7a5a : 0x8a6a4a);
    const s = def.size;
    const inner = new THREE.Group(); inner.scale.setScalar(s); g.add(inner);
    inner.add(mesh(new THREE.BoxGeometry(0.8, 0.8, 0.55), skin, 0, 1.0, 0));
    inner.add(mesh(new THREE.BoxGeometry(0.85, 0.35, 0.6), M(type === 'goblin' ? 0x5a3a1a : 0x3d2b1f), 0, 0.65, 0));
    inner.add(mesh(new THREE.SphereGeometry(0.34, 10, 8), skin, 0, 1.68, 0.05));
    inner.add(mesh(new THREE.SphereGeometry(0.05), eye, -0.12, 1.75, 0.34), mesh(new THREE.SphereGeometry(0.05), eye, 0.12, 1.75, 0.34));
    if (type === 'goblin') {
      const ear = new THREE.ConeGeometry(0.09, 0.5, 4);
      const e1 = mesh(ear, skin, -0.4, 1.75, 0); e1.rotation.z = 1.3;
      const e2 = mesh(ear, skin, 0.4, 1.75, 0); e2.rotation.z = -1.3; inner.add(e1, e2);
      inner.add(mesh(new THREE.BoxGeometry(0.06, 0.06, 0.6), M(0x888888), 0.5, 0.8, 0.4));
    } else {
      inner.add(mesh(new THREE.BoxGeometry(0.22, 0.4, 0.22), M(0xe8e0c8), -0.12, 1.45, 0.32).rotateX(-0.2));
      const club = mesh(new THREE.CylinderGeometry(0.12, 0.06, 1.1, 6), M(0x5b3a1e), 0.55, 0.6, 0.35); club.rotation.x = 1.0; inner.add(club);
    }
    if (type === 'ogre') {
      const crown = mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.2, 8, 1, true), M(0xf1c40f, { emissive: 0x553300, side: THREE.DoubleSide }), 0, 2.02, 0.05);
      inner.add(crown);
    }
    for (const x of [-0.25, 0.25]) { const l = mesh(new THREE.BoxGeometry(0.28, 0.55, 0.3), skin, x, 0.28, 0); inner.add(l); parts.legs.push(l); }
    for (const x of [-0.55, 0.55]) { const a = mesh(new THREE.BoxGeometry(0.24, 0.8, 0.24), skin, x, 1.0, 0); inner.add(a); }
  } else if (type === 'witch') {
    const robe = M(0x3d1f5c);
    parts.float = true;
    g.add(mesh(new THREE.ConeGeometry(0.55, 1.6, 10), robe, 0, 0.9, 0));
    g.add(mesh(new THREE.SphereGeometry(0.28, 10, 8), M(0x9bbf7a), 0, 1.85, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.05, 14), M(0x1a1a1a), 0, 2.05, 0));
    g.add(mesh(new THREE.ConeGeometry(0.28, 0.8, 10), M(0x1a1a1a), 0, 2.45, 0));
    g.add(mesh(new THREE.SphereGeometry(0.05), eye, -0.1, 1.9, 0.25), mesh(new THREE.SphereGeometry(0.05), eye, 0.1, 1.9, 0.25));
    g.add(mesh(new THREE.SphereGeometry(0.12), glow(0x7dff4a), 0.5, 1.3, 0.3));
  }
  const bar = hpBar(Math.max(1, def.size * 0.9));
  bar.position.y = (type === 'wolf' ? 2.0 : 2.3 * def.size) + 0.3;
  if (type === 'witch') bar.position.y = 3.1;
  g.add(bar);
  if (def.boss) { const l = label('OGRE KING', '#f1c40f'); l.position.y = bar.position.y + 0.8; l.scale.set(5, 1.25, 1); g.add(l); }
  g.userData = { bar, parts, flash: 0 };
  scene.add(g);
  return g;
}

// ---------- resources & builds ----------
const trunkGeo = new THREE.CylinderGeometry(0.25, 0.38, 2.4, 7);
const leafGeo = new THREE.ConeGeometry(1.6, 3.6, 8);
const rockGeo = new THREE.DodecahedronGeometry(1.1, 0);
const trunkMat = M(0x5a3d22), leafMats = [M(0x234d2a), M(0x2d5e2f), M(0x1d3f24)], rockMat = M(0x7c7f83, { flatShading: true });
const resMeshes = new Map(); const resData = new Map();
function addRes(r) {
  const g = new THREE.Group();
  if (r.type === 'tree') {
    g.add(mesh(trunkGeo, trunkMat, 0, 1.2, 0));
    const l1 = mesh(leafGeo, leafMats[r.id % 3], 0, 3.6, 0); const l2 = mesh(leafGeo, leafMats[(r.id + 1) % 3], 0, 5.0, 0); l2.scale.setScalar(0.72);
    g.add(l1, l2);
  } else {
    const rk = mesh(rockGeo, rockMat, 0, 0.5, 0); rk.rotation.set(r.id, r.id * 2, 0); rk.receiveShadow = true; g.add(rk);
  }
  g.scale.setScalar(r.s);
  g.position.set(r.x, height(r.x, r.z) - 0.1, r.z);
  g.visible = !r.gone;
  scene.add(g); resMeshes.set(r.id, g); resData.set(r.id, r);
}
const buildMeshes = new Map(); const buildData = new Map();
function addBuild(b) {
  const g = new THREE.Group();
  if (b.type === 'campfire') {
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; g.add(mesh(new THREE.DodecahedronGeometry(0.3), rockMat, Math.cos(a) * 0.8, 0.15, Math.sin(a) * 0.8)); }
    const l1 = mesh(new THREE.BoxGeometry(0.2, 0.2, 1.4), trunkMat, 0, 0.2, 0); l1.rotation.y = 0.6;
    const l2 = l1.clone(); l2.rotation.y = -0.6; g.add(l1, l2);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.2, 8), new THREE.MeshBasicMaterial({ color: 0xff8a1f, transparent: true, opacity: 0.9 }));
    flame.position.y = 0.75; g.add(flame);
    const light = new THREE.PointLight(0xff8a2a, 2.5, 18, 1.5); light.position.y = 1.5; g.add(light);
    g.userData = { flame, light };
  } else {
    for (let i = -1; i <= 1; i++) g.add(mesh(new THREE.CylinderGeometry(0.25, 0.25, 2.4, 6), trunkMat, i * 0.75, 1.2, 0));
    g.add(mesh(new THREE.BoxGeometry(2.4, 0.2, 0.15), M(0x4a321c), 0, 1.6, 0.25));
    g.rotation.y = b.ry + Math.PI / 2;
  }
  g.position.set(b.x, height(b.x, b.z), b.z);
  scene.add(g); buildMeshes.set(b.id, g); buildData.set(b.id, b);
}

// ---------- particles ----------
const particles = [];
function burst(x, y, z, color, n = 10, speed = 5) {
  for (let i = 0; i < n; i++) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 0.15), new THREE.MeshBasicMaterial({ color, transparent: true }));
    p.position.set(x, y, z);
    p.userData = { v: new THREE.Vector3((Math.random() - 0.5) * speed, Math.random() * speed, (Math.random() - 0.5) * speed), life: 0.8 };
    scene.add(p); particles.push(p);
  }
}

// ---------- networking ----------
let ws, myId = 0, me = null;
const others = new Map(), mons = new Map(), boltMeshes = new Map();
let serverClock = 0, serverDay = 1, lastState = null;
const myState = { x: 0, z: 0, ry: 0, hp: 100, maxHp: 100, dead: false };

function connect(name) {
  ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host);
  ws.onopen = () => ws.send(JSON.stringify({ t: 'join', name }));
  ws.onclose = () => { log('Lost connection to the server.'); banner('Disconnected'); };
  ws.onmessage = e => handle(JSON.parse(e.data));
}
const send = m => ws && ws.readyState === 1 && ws.send(JSON.stringify(m));

function handle(m) {
  switch (m.t) {
    case 'welcome':
      myId = m.id; m.resources.forEach(addRes); m.builds.forEach(addBuild); break;
    case 'state': applyState(m); break;
    case 'msg': log(m.text); if (m.big) banner(m.text); break;
    case 'res': {
      const g = resMeshes.get(m.r.id); if (g) g.visible = !m.r.gone;
      resData.set(m.r.id, m.r);
      if (m.r.gone) burst(m.r.x, height(m.r.x, m.r.z) + 1.5, m.r.z, m.r.type === 'tree' ? 0x6b4423 : 0x888888, 16);
      break;
    }
    case 'chop': {
      const g = resMeshes.get(m.id); if (!g) break;
      g.userData.shake = 0.25;
      const r = resData.get(m.id); burst(r.x, height(r.x, r.z) + 1.2, r.z, r.type === 'tree' ? 0x8b5a2b : 0x999999, 5, 3);
      break;
    }
    case 'build': addBuild(m.b); break;
    case 'unbuild': { const g = buildMeshes.get(m.id); if (g) { scene.remove(g); burst(g.position.x, g.position.y + 1, g.position.z, 0x553311, 12); } buildMeshes.delete(m.id); buildData.delete(m.id); break; }
    case 'swing': { const p = m.id === myId ? me : others.get(m.id)?.mesh; if (p) p.userData.swing = 1; break; }
    case 'mswing': { const mm = mons.get(m.mid); if (mm) mm.mesh.userData.lunge = 1; break; }
    case 'hit': { const mm = mons.get(m.mid); if (mm) { mm.mesh.userData.flash = 0.15; burst(m.x, height(m.x, m.z) + 1.2, m.z, 0xaa0000, 8); } break; }
    case 'die': { const mm = mons.get(m.mid); if (mm) { scene.remove(mm.mesh); mons.delete(m.mid); } burst(m.x, height(m.x, m.z) + 1, m.z, 0x222222, 22, 7); break; }
    case 'ouch': $('hurt').style.boxShadow = 'inset 0 0 160px rgba(200,0,0,0.7)'; setTimeout(() => $('hurt').style.boxShadow = 'inset 0 0 160px rgba(200,0,0,0)', 180); break;
    case 'respawn': myState.x = m.x; myState.z = m.z; break;
  }
}

function applyState(s) {
  serverClock = s.clock; serverDay = s.day; lastState = s;
  const seen = new Set();
  for (const p of s.players) {
    seen.add(p.id);
    if (p.id === myId) {
      if (!me) { me = makePlayer(p.color, p.name, true); myState.x = p.x; myState.z = p.z; }
      Object.assign(myState, { hp: p.hp, maxHp: p.maxHp, dead: p.dead });
      me.userData.sword.visible = p.sword; me.userData.axe.visible = !p.sword; me.userData.armor.visible = p.armor;
      me.visible = !p.dead;
      updateHud(p);
      continue;
    }
    let o = others.get(p.id);
    if (!o) { o = { mesh: makePlayer(p.color, p.name, false), x: p.x, z: p.z, ry: p.ry }; others.set(p.id, o); }
    Object.assign(o, { tx: p.x, tz: p.z, tr: p.ry, anim: p.anim });
    o.mesh.visible = !p.dead;
    o.mesh.userData.sword.visible = p.sword; o.mesh.userData.axe.visible = !p.sword; o.mesh.userData.armor.visible = p.armor;
  }
  for (const [id, o] of others) if (!seen.has(id)) { scene.remove(o.mesh); others.delete(id); }

  const mseen = new Set();
  for (const m of s.monsters) {
    mseen.add(m.id);
    let o = mons.get(m.id);
    if (!o) { o = { mesh: makeMonster(m.type), x: m.x, z: m.z, ry: m.ry, type: m.type }; mons.set(m.id, o); }
    Object.assign(o, { tx: m.x, tz: m.z, tr: m.ry, anim: m.anim });
    setBar(o.mesh.userData.bar, m.hp / m.maxHp);
  }
  for (const [id, o] of mons) if (!mseen.has(id)) { scene.remove(o.mesh); mons.delete(id); }

  const bseen = new Set();
  for (const b of s.bolts) {
    bseen.add(b.id);
    let o = boltMeshes.get(b.id);
    if (!o) {
      const g = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), glow(0x7dff4a));
      g.add(new THREE.PointLight(0x7dff4a, 1.5, 6));
      scene.add(g); o = { mesh: g, x: b.x, z: b.z }; boltMeshes.set(b.id, o);
    }
    o.tx = b.x; o.tz = b.z;
  }
  for (const [id, o] of boltMeshes) if (!bseen.has(id)) { scene.remove(o.mesh); boltMeshes.delete(id); }
}

// ---------- HUD ----------
function updateHud(p) {
  $('hptext').textContent = `Health ${p.hp} / ${p.maxHp}`;
  $('hpbar').style.width = (p.hp / p.maxHp * 100) + '%';
  $('wood').textContent = p.wood; $('stone').textContent = p.stone; $('kills').textContent = p.kills;
  $('gear').textContent = [p.sword ? 'Iron Sword' : 'Hand Axe', p.armor ? 'Stone Armour' : null].filter(Boolean).join(' · ');
  $('dead').style.display = p.dead ? 'flex' : 'none';
  document.querySelectorAll('#crafts button').forEach(b => {
    const r = RECIPES[b.dataset.item];
    const owned = (b.dataset.item === 'sword' && p.sword) || (b.dataset.item === 'armor' && p.armor);
    b.classList.toggle('off', owned || p.wood < r.wood || p.stone < r.stone);
  });
  $('roster').innerHTML = '<b>Survivors</b><br>' + lastState.players.map(q =>
    `${q.dead ? '☠' : '●'} ${q.name.replace(/[<>&]/g, '')} — ${q.kills}`).join('<br>');
}
function buildCraftPanel() {
  $('crafts').innerHTML = '<b style="font-size:14px">Crafting</b>' + Object.entries(RECIPES).map(([k, r], i) =>
    `<button data-item="${k}"><b>${i + 1}</b> ${r.label}<br><span style="opacity:.7">🪵 ${r.wood} 🪨 ${r.stone}</span></button>`).join('');
  $('crafts').querySelectorAll('button').forEach(b => b.onclick = () => send({ t: 'craft', item: b.dataset.item }));
}
function log(text) {
  const d = document.createElement('div'); d.textContent = text; $('log').append(d);
  while ($('log').children.length > 7) $('log').firstChild.remove();
}
let bannerT;
function banner(text) { $('banner').textContent = text; $('banner').style.opacity = 1; clearTimeout(bannerT); bannerT = setTimeout(() => $('banner').style.opacity = 0, 3500); }

// ---------- input ----------
const keys = {};
let yaw = 0, pitch = 0.35, chatting = false;
addEventListener('keydown', e => {
  if (chatting) {
    if (e.key === 'Enter') { send({ t: 'chat', text: $('chat').value }); $('chat').value = ''; $('chat').style.display = 'none'; chatting = false; }
    else if (e.key === 'Escape') { $('chat').style.display = 'none'; chatting = false; }
    return;
  }
  if (!myId) return;
  if (e.key === 'Enter') { chatting = true; $('chat').style.display = 'block'; $('chat').focus(); document.exitPointerLock(); e.preventDefault(); return; }
  keys[e.code] = true;
  if (e.code === 'Space') { send({ t: 'attack' }); e.preventDefault(); }
  const items = Object.keys(RECIPES); const n = parseInt(e.key);
  if (n >= 1 && n <= items.length) send({ t: 'craft', item: items[n - 1] });
});
addEventListener('keyup', e => keys[e.code] = false);
renderer.domElement.addEventListener('mousedown', e => {
  if (!myId) return;
  if (document.pointerLockElement !== renderer.domElement) { renderer.domElement.requestPointerLock(); $('hint').style.display = 'none'; return; }
  if (e.button === 0) send({ t: 'attack' });
});
addEventListener('mousemove', e => {
  if (document.pointerLockElement !== renderer.domElement) return;
  yaw -= e.movementX * 0.0028;
  pitch = Math.max(-0.2, Math.min(1.2, pitch + e.movementY * 0.0028));
});

// ---------- collision ----------
function blocked(x, z) {
  for (const r of resData.values()) {
    if (r.gone) continue;
    const rad = (r.type === 'tree' ? 0.55 : 1.0) * r.s;
    if (Math.abs(r.x - x) < 3 && Math.abs(r.z - z) < 3 && Math.hypot(r.x - x, r.z - z) < rad + 0.35) return true;
  }
  for (const b of buildData.values()) if (b.type === 'wall' && Math.hypot(b.x - x, b.z - z) < 1.6) return true;
  return false;
}

// ---------- day / night ----------
const daySky = new THREE.Color(0x8fb3c9), duskSky = new THREE.Color(0xc0704a), nightSky = new THREE.Color(0x070a16);
function lighting() {
  const t = (serverClock % DAY_LENGTH) / DAY_LENGTH; // 0..1
  const a = t * Math.PI * 2 - Math.PI / 2;           // sun angle
  const sunUp = Math.sin(t * Math.PI * 2 * 1 - Math.PI * 0.16) ; // >0 is day
  const dayness = THREE.MathUtils.clamp(sunUp * 2 + 0.3, 0, 1);
  const sky = nightSky.clone().lerp(duskSky, Math.min(1, dayness * 2)).lerp(daySky, Math.max(0, dayness * 2 - 1));
  scene.background = sky; scene.fog.color.copy(sky);
  scene.fog.far = 60 + dayness * 90;
  sun.intensity = 0.1 + dayness * 1.3;
  hemi.intensity = 0.15 + dayness * 0.6;
  torch.intensity = (1 - dayness) * 3;
  const cx = myState.x, cz = myState.z;
  sun.position.set(cx + Math.cos(a) * 60, 50, cz + Math.sin(a) * 40);
  sun.target.position.set(cx, 0, cz);
  const hours = Math.floor(((t * 24) + 6) % 24);
  $('clock').textContent = `Day ${serverDay} · ${dayness > 0.4 ? '☀' : '☾'} ${String(hours).padStart(2, '0')}:00`;
}

// ---------- main loop ----------
let sendT = 0, lastT = performance.now();
const lerpAngle = (a, b, t) => { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return a + d * t; };

function animateBody(g, moving, dt) {
  const u = g.userData;
  u.walk += dt * (moving ? 10 : 0);
  const s = moving ? Math.sin(u.walk) * 0.6 : 0;
  u.legL.rotation.x = s; u.legR.rotation.x = -s; u.armL.rotation.x = -s * 0.8;
  u.swing = Math.max(0, u.swing - dt * 4);
  u.armR.rotation.x = u.swing > 0 ? -Math.sin(u.swing * Math.PI) * 2.0 : s * 0.8;
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;

  if (me && !myState.dead) {
    let fx = 0, fz = 0;
    if (!chatting) {
      if (keys.KeyW) fz += 1; if (keys.KeyS) fz -= 1; if (keys.KeyA) fx += 1; if (keys.KeyD) fx -= 1;
    }
    const moving = fx || fz;
    if (moving) {
      const len = Math.hypot(fx, fz);
      const sp = (keys.ShiftLeft ? 11 : 6.5) * dt;
      const dx = (Math.sin(yaw) * fz + Math.cos(yaw) * fx) / len * sp;
      const dz = (Math.cos(yaw) * fz - Math.sin(yaw) * fx) / len * sp;
      const lim = HALF - 2;
      if (!blocked(myState.x + dx, myState.z)) myState.x = Math.max(-lim, Math.min(lim, myState.x + dx));
      if (!blocked(myState.x, myState.z + dz)) myState.z = Math.max(-lim, Math.min(lim, myState.z + dz));
      myState.ry = lerpAngle(myState.ry, Math.atan2(dx, dz), Math.min(1, dt * 12));
    } else if (document.pointerLockElement) {
      myState.ry = lerpAngle(myState.ry, yaw, Math.min(1, dt * 8)); // face where you look
    }
    me.position.set(myState.x, height(myState.x, myState.z), myState.z);
    me.rotation.y = myState.ry;
    animateBody(me, moving, dt);
    sendT -= dt;
    if (sendT <= 0) { sendT = 1 / 15; send({ t: 'move', x: myState.x, z: myState.z, ry: myState.ry, moving: !!moving }); }
  }

  // camera follows behind
  const cx = myState.x, cz = myState.z, cy = height(cx, cz);
  const camD = 9;
  camera.position.set(cx - Math.sin(yaw) * Math.cos(pitch) * camD, cy + 2 + Math.sin(pitch) * camD, cz - Math.cos(yaw) * Math.cos(pitch) * camD);
  camera.position.y = Math.max(camera.position.y, height(camera.position.x, camera.position.z) + 0.5);
  camera.lookAt(cx, cy + 2, cz);
  torch.position.set(cx, cy + 3, cz);

  const k = Math.min(1, dt * 10);
  for (const o of others.values()) {
    o.x += (o.tx - o.x) * k; o.z += (o.tz - o.z) * k; o.ry = lerpAngle(o.ry, o.tr, k);
    o.mesh.position.set(o.x, height(o.x, o.z), o.z); o.mesh.rotation.y = o.ry;
    animateBody(o.mesh, o.anim, dt);
  }
  for (const o of mons.values()) {
    o.x += (o.tx - o.x) * k; o.z += (o.tz - o.z) * k; o.ry = lerpAngle(o.ry, o.tr, k);
    const u = o.mesh.userData;
    let y = height(o.x, o.z);
    if (u.parts.float) y += 0.4 + Math.sin(now / 300 + o.x) * 0.2;
    u.walk = (u.walk || 0) + dt * (o.anim ? 12 : 0);
    u.parts.legs.forEach((l, i) => l.rotation.x = o.anim ? Math.sin(u.walk + i * Math.PI) * 0.6 : 0);
    u.lunge = Math.max(0, (u.lunge || 0) - dt * 3);
    const lunge = Math.sin(u.lunge * Math.PI) * 0.8;
    o.mesh.position.set(o.x + Math.sin(o.ry) * lunge, y, o.z + Math.cos(o.ry) * lunge);
    o.mesh.rotation.y = o.ry;
    u.bar.quaternion.copy(camera.quaternion).premultiply(o.mesh.quaternion.clone().invert());
    if (u.flash > 0) { u.flash -= dt; o.mesh.scale.setScalar(1.12); } else o.mesh.scale.setScalar(1);
  }
  for (const o of boltMeshes.values()) {
    o.x += (o.tx - o.x) * k; o.z += (o.tz - o.z) * k;
    o.mesh.position.set(o.x, height(o.x, o.z) + 1.4, o.z);
  }
  for (const g of resMeshes.values()) if (g.userData.shake > 0) {
    g.userData.shake -= dt; g.rotation.z = Math.sin(now / 25) * 0.08 * (g.userData.shake / 0.25);
    if (g.userData.shake <= 0) g.rotation.z = 0;
  }
  for (const g of buildMeshes.values()) if (g.userData.flame) {
    const f = 1 + Math.sin(now / 90) * 0.15 + Math.random() * 0.05;
    g.userData.flame.scale.set(f, f * 1.1, f); g.userData.light.intensity = 2.2 + Math.random() * 0.6;
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i], u = p.userData;
    u.life -= dt; u.v.y -= 12 * dt; p.position.addScaledVector(u.v, dt); p.material.opacity = u.life / 0.8;
    if (u.life <= 0) { scene.remove(p); particles.splice(i, 1); }
  }
  lighting();
  renderer.render(scene, camera);
}

// ---------- start ----------
$('name').value = (() => { try { return localStorage.getItem('hw-name') || ''; } catch { return ''; } })();
$('name').focus();
function start() {
  const name = $('name').value.trim() || 'Wanderer';
  try { localStorage.setItem('hw-name', name); } catch {}
  $('join').style.display = 'none'; $('hud').style.display = 'block';
  buildCraftPanel();
  connect(name);
}
$('play').onclick = start;
$('name').addEventListener('keydown', e => { if (e.key === 'Enter') { e.stopPropagation(); start(); } });
requestAnimationFrame(frame);
