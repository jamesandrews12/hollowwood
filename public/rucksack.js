// A worn leather rucksack: flap, pocket, buckled straps and a rolled blanket. It fills out as you carry more.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
let mats;
function materials() {
  if (mats) return mats;
  const c = document.createElement('canvas'), b = document.createElement('canvas'); c.width = c.height = b.width = b.height = 512;
  const g = c.getContext('2d'), h = b.getContext('2d'); g.fillStyle = '#6e4424'; g.fillRect(0, 0, 512, 512); h.fillStyle = '#808080'; h.fillRect(0, 0, 512, 512);
  let n = 7; const r = () => (n = (n * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 260; i++) { const x = r() * 512, y = r() * 512, q = 20 + r() * 90, G = g.createRadialGradient(x, y, 0, x, y, q); G.addColorStop(0, r() > .5 ? '#2c160a38' : '#b0743c26'); G.addColorStop(1, '#0000'); g.fillStyle = G; g.fillRect(x - q, y - q, q * 2, q * 2); }
  for (let i = 0; i < 9000; i++) { const x = r() * 512, y = r() * 512, q = 1.5 + r() * 3.5; h.strokeStyle = r() > .5 ? '#5a5a5a55' : '#a8a8a855'; h.beginPath(); h.arc(x, y, q, r() * 6, r() * 6 + 3); h.stroke(); g.fillStyle = r() > .5 ? '#1c0d0514' : '#d6a06a10'; g.fillRect(x, y, q, q); }
  for (let i = 0; i < 60; i++) { const x = r() * 512, y = r() * 512; g.strokeStyle = '#c08a5530'; g.lineWidth = .6 + r(); g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - .5) * 90, y + (r() - .5) * 50); g.stroke(); }
  const map = new THREE.CanvasTexture(c), bumpMap = new THREE.CanvasTexture(b); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const L = (color, o = {}) => new THREE.MeshStandardMaterial({ color, map, bumpMap, bumpScale: 1.2, roughness: .68, ...o });
  mats = { hide: L(0xffffff), flap: L(0xd8b896), strap: L(0x8a6248), stitch: new THREE.MeshStandardMaterial({ color: 0xb99a68, roughness: 1 }), brass: new THREE.MeshStandardMaterial({ color: 0x9a7434, metalness: .85, roughness: .4 }),
    wool: new THREE.MeshStandardMaterial({ color: 0x6b6250, roughness: 1, bumpMap, bumpScale: 3 }), log: new THREE.MeshStandardMaterial({ color: 0x5f4630, roughness: 1, bumpMap, bumpScale: 4 }), end: new THREE.MeshStandardMaterial({ color: 0xb48b58, roughness: .9 }) };
  return mats;
}
export const sackMaterials = () => Object.values(materials());
export function makeRucksack() {
  const m = materials(), g = new THREE.Group(), bag = new THREE.Group(); g.add(bag);
  const put = (p, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
  // body, wider at the bottom where the weight sits
  const body = new RoundedBoxGeometry(.32, .36, .17, 5, .055), P = body.attributes.position;
  for (let i = 0; i < P.count; i++) { const y = P.getY(i), k = 1 - (y / .36) * .2; P.setX(i, P.getX(i) * k); P.setZ(i, P.getZ(i) * k); } body.computeVertexNormals();
  put(bag, body, m.hide, 0, 0, -.09);
  // flap folded over the top and down the back
  put(bag, new RoundedBoxGeometry(.31, .045, .2, 4, .02), m.flap, 0, .175, -.095); put(bag, new RoundedBoxGeometry(.3, .17, .03, 4, .014), m.flap, 0, .1, -.186, .1);
  put(bag, new RoundedBoxGeometry(.21, .13, .06, 4, .024), m.hide, 0, -.085, -.2);
  put(bag, new RoundedBoxGeometry(.215, .05, .066, 4, .012), m.flap, 0, -.035, -.203);
  for (const s of [-1, 1]) { // closing straps with buckles, and a side pouch
    put(bag, new RoundedBoxGeometry(.028, .26, .012, 2, .005), m.strap, s * .085, .055, -.207, .07); put(bag, new THREE.TorusGeometry(.021, .0045, 6, 4), m.brass, s * .085, -.005, -.216, 0, 0, Math.PI / 4);
    put(bag, new RoundedBoxGeometry(.06, .15, .11, 4, .024), m.hide, s * .175, -.08, -.09); put(bag, new RoundedBoxGeometry(.064, .035, .115, 3, .01), m.flap, s * .175, -.012, -.09);
  }
  for (let i = -6; i <= 6; i++) put(bag, new THREE.BoxGeometry(.012, .0035, .004), m.stitch, i * .021, .024, -.206);
  // wool blanket strapped underneath
  put(g, new THREE.CylinderGeometry(.062, .062, .4, 18), m.wool, 0, -.245, -.1, 0, 0, Math.PI / 2);
  for (const s of [-1, 1]) { put(g, new THREE.TorusGeometry(.065, .008, 6, 20), m.strap, s * .11, -.245, -.1, 0, Math.PI / 2); for (const q of [.045, .025]) put(g, new THREE.TorusGeometry(q, .006, 5, 18), m.strap, s * .2, -.245, -.1, 0, Math.PI / 2); }
  // shoulder straps: over the shoulder, down the chest and back under the arm
  for (const s of [-1, 1]) {
    const v = [[.075, .15, -.02], [.1, .225, .06], [.115, .205, .16], [.13, .08, .225], [.165, -.06, .17], [.165, -.13, .05], [.12, -.14, -.03]].map(([x, y, z]) => new THREE.Vector3(x * s, y, z)), cv = new THREE.CatmullRomCurve3(v);
    const t = put(g, new THREE.TubeGeometry(cv, 34, .014, 6), m.strap, 0, 0, 0); t.name = 'strap';
  }
  // firewood lashed on when you carry plenty
  const logs = new THREE.Group(); g.add(logs);
  for (const [x, y, z] of [[0, .245, -.1], [.03, .285, -.06], [-.03, .3, -.13]]) { put(logs, new THREE.CylinderGeometry(.03, .033, .42, 10), m.log, x, y - .015, z, 0, 0, Math.PI / 2); for (const s of [-1, 1]) put(logs, new THREE.CylinderGeometry(.029, .029, .005, 10), m.end, x + s * .211, y - .015, z, 0, 0, Math.PI / 2); }
  g.userData.fill = (wood, stone, fibre) => { const k = Math.min(1, (wood + stone * 1.4 + fibre * .5) / 60); bag.scale.set(.94 + k * .14, .96 + k * .08, .82 + k * .5); logs.visible = wood >= 8; };
  g.userData.fill(0, 0, 0);
  return g;
}
