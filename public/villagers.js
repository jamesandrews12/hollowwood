// What the player sees of the story: villagers, props, conversations, the quest tracker and the journal.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { groundAt } from './shared.js';
import { people, points, talk, objective, journal, EXAMINE, TOWER, COMMON, WORKSHOP, LANTERNS, ROOT, actor } from './story.js';

const $ = id => document.getElementById(id), esc = s => String(s).replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]));
// model, outfit tint, skin, hair colour, hair pieces shown
const LOOKS = {
  edda:     { file: 'villager_f', cloth: 0x8fa0b8, skin: 0xe6bfa4, hair: 0xb9b4aa, show: ['HairBuns'] },
  mere:     { file: 'villager_f', cloth: 0xc98a6a, skin: 0xaa7a5c, hair: 0x4d3220, show: ['HairBuns'] },
  tove:     { file: 'villager_m', cloth: 0xc9b07a, skin: 0xd0a080, hair: 0x7a3f1e, show: ['HairShort'] },
  stranger: { file: 'villager_f', cloth: 0x4a5a68, skin: 0xf0dcd0, hair: 0x15110f, show: ['HairLong'] },
  warden:   { ranger: 0, cloth: 0x20242e, skin: 0xd0a080, hair: 0x8a8680, plate: true },
  guard:    { ranger: 0, cloth: 0x4a1f1c, skin: 0xe6bfa4, hair: 0x4d3220, plate: true, beard: true },
};
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...o });
const box = (g, m, sx, sy, sz, x, y, z, rx = 0, ry = 0, rz = 0) => put(g, new THREE.BoxGeometry(sx, sy, sz), m, x, y, z, rx, ry, rz);
function put(g, geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = o.receiveShadow = true; g.add(o); return o; }

// a child-sized thing of twigs and bark
export function makeBarkling(barkMat) {
  const g = new THREE.Group(), dark = std(0x0b0806), eye = new THREE.MeshBasicMaterial({ color: 0xffb648 }), moss = std(0x4e6330), legs = [];
  let n = 11; const r = () => (n = (n * 16807) % 2147483647) / 2147483647;
  const twig = (p, a, b, w) => { const v = b.clone().sub(a), o = put(p, new THREE.CylinderGeometry(w * 0.55, w, v.length(), 6), barkMat); o.position.copy(a).addScaledVector(v, 0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize()); return o; };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; twig(g, V(Math.cos(a) * 0.12, 0.42, Math.sin(a) * 0.1), V(Math.cos(a + 0.5) * 0.17, 0.92 + r() * 0.12, Math.sin(a + 0.5) * 0.13), 0.035); }
  for (const s of [-1, 1]) {
    const leg = new THREE.Group(); leg.position.set(s * 0.09, 0.46, 0); g.add(leg); legs.push(leg);
    twig(leg, V(0, 0, 0), V(s * 0.05, -0.24, 0.05), 0.04); twig(leg, V(s * 0.05, -0.24, 0.05), V(s * 0.03, -0.46, -0.02), 0.032); for (const q of [-0.05, 0, 0.05]) twig(leg, V(s * 0.03, -0.44, 0), V(s * 0.03 + q, -0.46, 0.13), 0.014);
    twig(g, V(s * 0.15, 0.94, 0), V(s * 0.3, 0.66, 0.05), 0.032); twig(g, V(s * 0.3, 0.66, 0.05), V(s * 0.27, 0.36, 0.16), 0.026); for (const q of [-0.05, 0, 0.05]) twig(g, V(s * 0.27, 0.37, 0.16), V(s * 0.27 + q, 0.2, 0.2), 0.011);
    put(g, new THREE.SphereGeometry(0.026, 10, 8), eye, s * 0.065, 1.2, 0.15); twig(g, V(s * 0.06, 1.3, 0), V(s * 0.2, 1.62, -0.05), 0.022); twig(g, V(s * 0.13, 1.45, -0.02), V(s * 0.28, 1.52, 0.04), 0.013);
  }
  const head = put(g, new THREE.IcosahedronGeometry(0.17, 2), barkMat, 0, 1.17, 0); head.scale.set(0.95, 1.15, 0.95);
  put(g, new THREE.SphereGeometry(0.05, 12, 8), dark, 0, 1.08, 0.135).scale.set(0.8, 1.2, 0.6);
  for (let i = 0; i < 9; i++) put(g, new THREE.IcosahedronGeometry(0.05 + r() * 0.04, 1), moss, (r() - 0.5) * 0.3, 0.88 + r() * 0.12, -0.08 - r() * 0.06).scale.y = 0.6;
  g.userData.legs = legs; return g;
}

export function createStory({ scene, loader, rangers, send, label, audio, clothify, barkMat, onOpen, faceMats }) {
  let q = null, me = { wood: 0, stone: 0, fibre: 0 }, open = null, sentAt = 0, tolls = 0, nextToll = 0, swing = 0, near = null;
  const models = {}, actors = new Map();
  for (const f of ['villager_m', 'villager_f']) loader.load(`models/${f}.glb`, g => { g.scene.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; } }); models[f] = g; sync(); }, undefined, e => console.warn('Could not load', f, e));

  // ----- the people -----
  function build(p) {
    const g = new THREE.Group(), L = LOOKS[p.look];
    if (p.look === 'barkling') { g.add(makeBarkling(barkMat)); return { g, h: 1.75 }; }
    const src = L.ranger !== undefined ? rangers[L.ranger] : models[L.file]; if (!src) return null;
    const body = SkeletonUtils.clone(src.scene), mats = new Map(); body.scale.setScalar(p.look === 'tove' ? 1.04 : 1.07);
    body.traverse(o => {
      if (!o.isMesh) return;
      if (L.show && /Hair/.test(o.name)) o.visible = L.show.some(s => o.name.includes(s));
      if (/Beard/.test(o.name)) o.visible = !!L.beard; if (/Pauldron/i.test(o.name)) o.visible = !!L.plate;
      if (!mats.has(o.material)) {
        const m = o.material.clone();
        if (/Skin/.test(m.name)) m.color.set(L.skin); else if (/Hair/.test(m.name)) m.color.set(L.hair); else if (m.name === 'MI_Ranger') clothify(m, new THREE.Color(L.cloth)); else if (/Peasant/.test(m.name)) m.color.set(L.cloth).multiplyScalar(1.25);
        if (/Skin|Eyes|Hair/.test(m.name)) { m.emissive.copy(m.color); m.emissiveMap = m.map; }
        if (p.look === 'stranger') m.roughness *= 0.45;           // soaked through
        faceMats.add(m); mats.set(o.material, m);
      }
      o.material = mats.get(o.material);
    });
    const mixer = new THREE.AnimationMixer(body), clip = n => src.animations.find(c => c.name === n), act = {};
    for (const [k, n] of [['idle', 'Idle_Loop'], ['talk', 'Idle_Talking_Loop']]) if (clip(n)) act[k] = mixer.clipAction(clip(n));
    act.idle.play(); act.idle.time = Math.random() * 2; g.add(body);
    return { g, h: 2.25, mixer, act, now: 'idle', mats: [...mats.values()] };
  }
  function drop(id) { const a = actors.get(id); if (!a) return; scene.remove(a.g); a.mixer?.stopAllAction(); for (const m of a.mats || []) { faceMats.delete(m); m.dispose(); } actors.delete(id); }
  function sync() {
    if (!q) return;
    const list = people(q), ids = new Set(list.map(p => p.id));
    for (const id of [...actors.keys()]) if (!ids.has(id)) drop(id);
    for (const p of list) {
      let a = actors.get(p.id);
      if (!a) { a = build(p); if (!a) continue; const t = label(p.name, '#f0dfb8'); t.scale.set(1.7, 0.42, 1); t.position.y = a.h; a.g.add(t); a.tag = t; scene.add(a.g); actors.set(p.id, a); a.g.rotation.y = p.ry; }
      a.p = p; a.g.position.set(p.x, p.y, p.z);
    }
    dress(); track();
  }

  // ----- the places -----
  const wood = std(0x5b4430, { map: barkMat.map }), plank = std(0x8a6a48), iron = std(0x2c2e31, { metalness: 0.7, roughness: 0.5 }), brass = std(0x9c7433, { metalness: 0.85, roughness: 0.38 }), glowMat = new THREE.MeshStandardMaterial({ color: 0x6b3f16, emissive: 0xffa040, emissiveIntensity: 1 }), cold = std(0x2a2420);
  const props = {}, group = (name, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); scene.add(g); return props[name] = g; };
  const bell = new THREE.Group();
  { const g = group('tower', TOWER.x, groundAt(TOWER.x, TOWER.z) - 0.25, TOWER.z);
    for (const a of [-1, 1]) for (const b of [-1, 1]) { box(g, wood, 0.32, 6.6, 0.32, a * 1.5, 3.3, b * 1.5); box(g, plank, 0.6, 0.35, 0.6, a * 1.5, 0.2, b * 1.5); const l = box(g, glowMat, 0.2, 0.28, 0.2, a * 1.75, 2.5, b * 1.75); l.name = 'lantern'; }
    for (const s of [-1, 1]) { for (const y of [2.9, 6.3]) { box(g, wood, 3.2, 0.24, 0.22, 0, y, s * 1.5); box(g, wood, 0.22, 0.24, 3.2, s * 1.5, y, 0); } for (const k of [-1, 1]) { box(g, wood, 0.14, 2.3, 0.14, k * 0.85, 3.9, s * 1.5, 0, 0, k * 0.72); box(g, wood, 0.14, 2.3, 0.14, s * 1.5, 3.9, k * 0.85, -k * 0.72); } }
    const roof = put(g, new THREE.ConeGeometry(3, 2.5, 4, 1), std(0x4a3430, { flatShading: true }), 0, 7.6, 0, 0, Math.PI / 4); roof.castShadow = true; put(g, new THREE.CylinderGeometry(0.03, 0.05, 1, 6), iron, 0, 9.2, 0);
    box(g, wood, 3.1, 0.26, 0.26, 0, 5.7, 0);
    bell.position.set(0, 5.6, 0); g.add(bell);
    const pts = [[0.02, 0], [0.22, -0.02], [0.32, -0.15], [0.37, -0.55], [0.48, -0.9], [0.68, -1.12], [0.7, -1.2], [0.62, -1.2], [0.42, -0.92], [0.31, -0.5], [0.02, -0.16]].map(p => new THREE.Vector2(...p));
    put(bell, new THREE.LatheGeometry(pts, 36), Object.assign(brass, { side: THREE.DoubleSide }), 0, -0.1, 0); for (const y of [-0.72, -1.14]) put(bell, new THREE.TorusGeometry(y < -1 ? 0.7 : 0.42, 0.022, 6, 36), brass, 0, y - 0.1, 0, Math.PI / 2);
    put(bell, new THREE.CylinderGeometry(0.03, 0.03, 1, 6), iron, 0, -0.7, 0); put(bell, new THREE.SphereGeometry(0.11, 12, 10), iron, 0, -1.25, 0); put(g, new THREE.CylinderGeometry(0.018, 0.018, 3.2, 5), std(0xa58a5c), 0.2, 2.7, 0); }
  { const g = group('workshop', WORKSHOP.x, groundAt(WORKSHOP.x, WORKSHOP.z), WORKSHOP.z);
    for (const s of [-0.8, 0.8]) for (const k of [-1, 1]) box(g, wood, 0.09, 0.95, 0.09, s, 0.42, k * 0.2, k * -0.32); for (let i = 0; i < 3; i++) box(g, plank, 2.4, 0.06, 0.2, 0, 0.88 + (i === 2 ? 0.06 : 0), i === 2 ? 0.02 : -0.12 + i * 0.24); for (let i = 0; i < 6; i++) box(g, plank, 2.6, 0.08, 0.26, 2.5, 0.1 + Math.floor(i / 2) * 0.1, -0.2 + (i % 2) * 0.32, 0, 0.1 * (i % 3));
    const w = props.sails = new THREE.Group(); w.position.set(-0.75, 1.45, 0); g.add(w); for (let i = 0; i < 4; i++) { const a = new THREE.Group(); a.rotation.z = i * Math.PI / 2; w.add(a); box(a, plank, 0.05, 0.3, 0.012, 0.01, 0.17, 0); } box(g, wood, 0.12, 0.5, 0.12, -0.75, 1.17, -0.1); }
  { const g = group('common', COMMON.x, groundAt(COMMON.x, COMMON.z), COMMON.z);
    box(g, plank, 3.6, 0.1, 0.95, 0, 0.8, 0); for (const s of [-1, 1]) { box(g, wood, 0.14, 0.78, 0.8, s * 1.4, 0.39, 0); box(g, plank, 3.4, 0.08, 0.35, 0, 0.46, s * 0.85); for (const k of [-1, 1]) box(g, wood, 0.1, 0.45, 0.3, k * 1.4, 0.22, s * 0.85); }
    for (let i = 0; i < 6; i++) { put(g, new THREE.CylinderGeometry(0.13, 0.1, 0.04, 16), std(0x9b8260), -1.25 + (i % 3) * 1.25, 0.87, i < 3 ? -0.27 : 0.27); put(g, new THREE.CylinderGeometry(0.045, 0.04, 0.12, 10), wood, -1 + (i % 3) * 1.25, 0.91, i < 3 ? -0.22 : 0.22); } for (const x of [-0.65, 0.65]) { box(g, glowMat, 0.14, 0.2, 0.14, x, 0.95, 0); box(g, iron, 0.18, 0.03, 0.18, x, 1.06, 0); } put(g, new THREE.SphereGeometry(0.16, 16, 10), std(0x9a6532), 0, 0.92, 0).scale.set(1.3, 0.7, 1); }
  { const k = points({ node: 'bell', clues: [] }).find(p => p.id === 'key'), g = group('door', k.x + 0.42, k.y, k.z);   // bricked up two hundred years ago
    const brick = [std(0x6d4438), std(0x7c5144), std(0x59382f)]; box(g, std(0x8d8272), 0.05, 1.98, 0.98, 0, 1, 0); for (let r = 0; r < 13; r++) for (let i = 0; i < 4; i++) { const z = -0.37 + i * 0.25 + (r % 2 ? 0.06 : -0.05); if (Math.abs(z) < 0.46) box(g, brick[(r * 3 + i) % 3], 0.07, 0.125, 0.22, -0.02, 0.09 + r * 0.15, z); }
    for (const s of [-1, 1]) box(g, wood, 0.14, 2.1, 0.13, -0.02, 1.05, s * 0.55); box(g, wood, 0.14, 0.15, 1.24, -0.02, 2.1, 0); put(g, new THREE.CylinderGeometry(0.06, 0.06, 0.03, 14), brass, -0.075, 1, -0.33, 0, 0, Math.PI / 2); box(g, iron, 0.03, 0.05, 0.015, -0.09, 1, -0.33); }
  { const c = { x: ROOT.x - 0.6, z: ROOT.z - 3.9 }, g = group('coat', c.x, groundAt(c.x, c.z), c.z), wool = std(0x3d4a5c), root = [];
    for (let i = 0; i < 5; i++) { const cv = new THREE.CatmullRomCurve3([[-1.3 + i * 0.5, 0.05, 1.8], [-0.9 + i * 0.45, 0.42, 0.9], [-0.7 + i * 0.4, 0.3, 0.1], [-0.9 + i * 0.55, -0.12, -0.8]].map(p => new THREE.Vector3(...p))); put(g, new THREE.TubeGeometry(cv, 18, 0.13 - i * 0.012, 7), barkMat); }
    put(g, new THREE.BoxGeometry(0.62, 0.1, 0.46, 4, 1, 4), wool, 0.05, 0.47, 0.35, 0.12, 0.3); put(g, new THREE.BoxGeometry(0.56, 0.08, 0.4), wool, 0.06, 0.55, 0.35, 0.12, 0.36); put(g, new THREE.TorusGeometry(0.13, 0.04, 8, 16, 4), wool, 0.06, 0.61, 0.26, 1.5); for (const x of [-0.08, 0.06, 0.2]) put(g, new THREE.SphereGeometry(0.018, 8, 6), brass, x, 0.6, 0.45); }
  { const m = points({ node: 'bridge', clues: [], lanterns: [], mode: '' }).find(p => p.id === 'mend'), g = group('planks', m.x, m.y, m.z);
    for (let i = 0; i < 9; i++) box(g, plank, 2.2, 0.07, 0.24, (i % 2) * 0.12, 0.06 + Math.floor(i / 3) * 0.08, -0.3 + (i % 3) * 0.28, 0, (i * 0.7 % 0.3) - 0.12); box(g, wood, 0.1, 0.9, 0.1, 1.5, 0.4, 0, 0.3); }
  LANTERNS.forEach((l, i) => { const g = group('lan' + i, l.x, l.y - 0.1, l.z); box(g, wood, 0.13, 2.7, 0.13, 0, 1.35, 0); box(g, wood, 0.6, 0.1, 0.1, -0.24, 2.6, 0); const c = box(g, cold, 0.24, 0.32, 0.24, -0.45, 2.28, 0); c.name = 'lamp'; box(g, iron, 0.3, 0.05, 0.3, -0.45, 2.46, 0); box(g, iron, 0.28, 0.04, 0.28, -0.45, 2.1, 0);
    const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo(), color: 0xffa348, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); h.position.set(-0.45, 2.28, 0); h.scale.setScalar(3.4); h.name = 'halo'; g.add(h); });
  function halo() { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, '#fff'); r.addColorStop(0.25, '#fff6'); r.addColorStop(1, '#0000'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); }
  function dress() {
    const n = q.node, late = !['start', 'prep'].includes(n);
    props.tower.children.forEach(o => { if (o.name === 'lantern') o.visible = late; });
    props.common.visible = q.choice === 'sanctuary'; props.coat.visible = ['root', 'barkling', 'hunt', 'bridge', 'return', 'done'].includes(n); props.planks.visible = n === 'bridge';
    LANTERNS.forEach((_, i) => { const lit = q.lanterns.includes(i), g = props['lan' + i]; g.getObjectByName('lamp').material = lit ? glowMat : cold; g.getObjectByName('halo').visible = lit; });
  }
  // a small gold marker floats over whatever is next
  const marks = Array.from({ length: 4 }, () => { const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.13).scale(0.7, 1.35, 0.7), new THREE.MeshBasicMaterial({ color: 0xe3b75a, fog: false })); m.visible = false; scene.add(m); return m; });

  // ----- tracker and journal -----
  function track() {
    const o = objective(q);
    $('quest').innerHTML = o.title ? `<b>${esc(o.title)}</b>` + o.steps.map(s => `<div class="${s.done ? 'done' : ''}">${esc(s.t)}</div>`).join('') + '<i id="qdist"></i>' : '';
    if ($('journal').classList.contains('open')) page();
  }
  function page() { const j = journal(q); $('journal').innerHTML = '<h3>Journal</h3>' + (j.length ? j.map(t => `<p>${esc(t)}</p>`).join('') : '<p>Nothing written yet.</p>') + '<small>J · Close</small>'; }

  // ----- conversations -----
  const box2 = $('talk');
  function start(id, name, lines, options = []) { open = { id, name, lines, options, i: 0, ask: null, node: q.node, choice: q.choice }; onOpen(); draw(); }
  function close() { open = null; box2.classList.remove('show'); }
  function draw() {
    const o = open, last = o.i >= o.lines.length - 1, [who, text] = o.lines[o.i] || ['', ''];
    let h = o.ask ? `<div class="who">Are you sure?</div><p>${esc(o.ask.confirm)}</p><small class="perm">This choice is permanent for everyone in this world.</small>` : `${who ? `<div class="who">${esc(who)}</div>` : ''}<p class="${who ? '' : 'nar'}">${esc(text)}</p>`;
    o.shown = o.ask ? [{ t: 'Yes, do it', yes: true }, { t: 'Go back', no: true }] : last ? (o.options.length ? o.options : [{ t: 'Leave' }]) : [{ t: 'Continue', next: true }];
    h += '<div class="opts">' + o.shown.map((p, i) => `<button data-i="${i}" ${p.need === false ? 'disabled' : ''}><b>${o.shown.length > 1 ? i + 1 : 'F'}</b>${esc(p.t)}${p.need === false ? ` <em>${esc(p.why)}</em>` : ''}</button>`).join('') + '</div>';
    box2.innerHTML = h; box2.classList.add('show');
    box2.querySelectorAll('button').forEach(b => b.onclick = () => pick(+b.dataset.i));
  }
  function pick(i) {
    const o = open, p = o?.shown[i]; if (!p || p.need === false) return;
    if (p.next) { o.i++; return draw(); }
    if (p.no) { o.ask = null; return draw(); }
    if (p.confirm && !o.ask) { o.ask = p; return draw(); }
    const c = p.yes ? o.ask : p;
    if (c.act) { sentAt = performance.now(); send({ t: 'story', act: c.act }); }
    if (c.say) { o.lines = c.say; o.i = 0; o.ask = null; o.options = c.act ? [] : talk(o.id, q, me).options.filter(x => x !== c && x.t !== c.t); return draw(); }
    close();
  }
  function findNear(x, y, z) {
    let best = null, bd = 3;
    for (const p of [...people(q), ...points(q)]) { const d = Math.hypot(p.x - x, p.z - z); if (d < bd && Math.abs(p.y - y) < 1.8) { bd = d; best = p; } }
    return best && { ...best, d: bd };
  }
  return {
    get open() { return !!open; },
    get near() { return near; },
    set(n) {
      const old = q; q = n; sync();
      // someone else moved the story on while you were reading
      if (open && old && (old.node !== q.node || old.choice !== q.choice) && performance.now() - sentAt > 1500) close();
    },
    bell(n) { tolls = n; nextToll = 0; },
    interact() {
      if (open) return pick(0);
      if (!near) return false;
      if (!near.act) { const t = talk(near.id, q, me); start(near.id, near.name, t.say, t.options); return true; }
      sentAt = performance.now(); send({ t: 'story', act: near.act });
      const text = EXAMINE[near.id]; if (text) start(near.id, '', [['', text]]);
      return true;
    },
    // returns true when the key was used by a conversation
    key(e) {
      if (e.code === 'KeyJ' && !open && q) { const j = $('journal'); j.classList.toggle('open'); page(); return true; }
      if (!open) return false;
      if (e.code === 'Escape') close(); else if (e.code === 'KeyF' || e.code === 'Space') { if (!e.repeat && open.shown.length === 1) pick(0); } else if (/^Digit[1-9]$/.test(e.code)) pick(+e.code.slice(5) - 1);
      e.preventDefault(); return true;
    },
    map(g, X, Z, N) {
      if (!q) return; g.fillStyle = '#ffd35a'; g.strokeStyle = '#2a1a08'; g.lineWidth = 3;
      for (const t of objective(q).to) { const x = Math.max(16, Math.min(N - 16, X(t.x))), y = Math.max(16, Math.min(N - 16, Z(t.z))); g.save(); g.translate(x, y); g.rotate(Math.PI / 4); g.fillRect(-9, -9, 18, 18); g.strokeRect(-9, -9, 18, 18); g.restore(); }
    },
    update(dt, now, x, y, z, stats, dead) {
      if (!q) return; if (stats) me = stats; if (dead && open) close();
      near = dead ? null : findNear(x, y, z);
      if (open && !(EXAMINE[open.id] && !open.lines[0]?.[0])) { const a = actor(q, open.id); if (a && Math.hypot(a.x - x, a.z - z) > 5) close(); }
      for (const [id, a] of actors) {
        const d = Math.hypot(a.p.x - x, a.p.z - z); a.g.visible = d < 90; if (d > 90) continue; a.tag.visible = d < 9;
        const want = d < 5 ? Math.atan2(x - a.p.x, z - a.p.z) : a.p.ry, turn = Math.atan2(Math.sin(want - a.g.rotation.y), Math.cos(want - a.g.rotation.y)); a.g.rotation.y += turn * Math.min(1, dt * 4);
        const st = open?.id === id ? 'talk' : 'idle'; if (a.act?.[st] && a.now !== st) { a.act[st].reset().play().crossFadeFrom(a.act[a.now], 0.3); a.now = st; } a.mixer?.update(dt);
      }
      const to = objective(q).to; let best = Infinity;
      marks.forEach((m, i) => { const t = to[i]; m.visible = !!t; if (!t) return; best = Math.min(best, Math.hypot(t.x - x, t.z - z)); m.position.set(t.x, (t.y ?? groundAt(t.x, t.z)) + (t.look ? (t.look === 'barkling' ? 2.1 : 2.65) : 1.7) + Math.sin(now / 420) * 0.06, t.z); m.rotation.y = now / 900; });
      const dd = $('qdist'); if (dd) dd.textContent = best < Infinity && best > 6 ? `${Math.round(best)} m` : '';
      props.sails.rotation.z += dt * 0.9; brass.roughness = 0.38;
      if (tolls > 0 && now > nextToll) { tolls--; nextToll = now + 1700; swing = 1; audio.bell(Math.max(0.12, 1 - Math.hypot(TOWER.x - x, TOWER.z - z) / 160)); }
      swing *= Math.exp(-dt * 0.55); bell.rotation.x = Math.sin(now / 270) * 0.5 * swing;
    },
  };
}
