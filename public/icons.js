// Interface icons: small photographs of real 3D objects, rendered once when the game starts.
import * as THREE from 'three';
const tex = (l, f) => l.loadAsync('textures/' + f).then(t => { t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }).catch(() => null);
const S = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...o });
const add = (g, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); return m; };
const lathe = (pts, n = 32) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), n);
const sheet = document.createElement('style'); document.head.append(sheet);

let studio;
function shoot(name, obj, turn = [0.35, -0.6, 0]) {
  const { r, scene, cam } = studio, g = new THREE.Group(); g.add(obj); g.rotation.set(...turn); scene.add(g); g.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(g, true), c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3()), k = Math.max(s.x, s.y) / 2 * 1.08;
  cam.left = -k; cam.right = k; cam.top = k; cam.bottom = -k; cam.position.set(c.x, c.y, c.z + 20); cam.updateProjectionMatrix();
  r.render(scene, cam); scene.remove(g);
  sheet.textContent += `.ico.${name}{background-image:url(${r.domElement.toDataURL()})}`;
}
function openStudio() {
  const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }); r.setSize(128, 128); r.setClearColor(0, 0);
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.15;
  const scene = new THREE.Scene(); scene.add(new THREE.HemisphereLight(0xdfe6ee, 0x4a3826, 1.6));
  for (const [c, i, x, y, z] of [[0xfff0d8, 4.2, -3, 5, 5], [0x9db8d6, 1.8, 5, 1, -2]]) { const l = new THREE.DirectionalLight(c, i); l.position.set(x, y, z); scene.add(l); }
  // a soft grey room for metal and wet things to reflect
  const room = new THREE.Scene(); room.background = new THREE.Color(0x4c4a46); const p = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.MeshBasicMaterial({ color: 0xffffff })); p.position.set(-3, 5, 3); p.lookAt(0, 0, 0); room.add(p);
  const pm = new THREE.PMREMGenerator(r); scene.environment = pm.fromScene(room, 0.04).texture;
  studio = { r, scene, cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 60) };
}
const closeStudio = () => { studio.r.dispose(); studio.r.forceContextLoss(); studio = null; };

export async function makeIcons() {
  const l = new THREE.TextureLoader(), [bark, rock] = await Promise.all([tex(l, 'bark_brown_02_Diffuse.jpg'), tex(l, 'rock_face_Diffuse.jpg')]);
  openStudio();
  const barkM = S(0xcdb79c, { map: bark, roughness: 1 }), rockM = S(0xd8d4cc, { map: rock, roughness: 0.95 }), wood = S(0x8a5f38, { roughness: 0.8 }), pale = S(0xc99f68, { roughness: 0.9 }), dark = S(0x15100c, { roughness: 1 }),
    steel = S(0xb4babf, { metalness: 0.9, roughness: 0.32 }), iron = S(0x5d6166, { metalness: 0.85, roughness: 0.5 }), brass = S(0xb88a3c, { metalness: 0.9, roughness: 0.35 }), leather = S(0x5a3219, { roughness: 0.7 });
  let g;
  const log = (g, x, y, len = 2.4, r = 0.42) => { add(g, new THREE.CylinderGeometry(r, r * 1.05, len, 18, 1, true), barkM, x, y, 0, 0, 0, Math.PI / 2); for (const s of [-1, 1]) { add(g, new THREE.CylinderGeometry(r * 0.97, r * 0.97, 0.05, 18), pale, x + s * len / 2, y, 0, 0, 0, Math.PI / 2); for (const q of [0.7, 0.42, 0.18]) add(g, new THREE.TorusGeometry(r * q, 0.016, 4, 22), wood, x + s * (len / 2 + 0.03), y, 0, 0, Math.PI / 2); } };
  g = new THREE.Group(); log(g, 0, 0); log(g, 0.1, 0.78, 2.2, 0.38); g.children.slice(10).forEach(c => c.position.z -= 0.1); shoot('wood', g, [0.3, -0.75, 0]);
  const stone = (s, x, y, z) => { const q = new THREE.IcosahedronGeometry(s, 3), P = q.attributes.position; for (let i = 0; i < P.count; i++) { const a = P.getX(i), b = P.getY(i), c = P.getZ(i), k = 1 + 0.16 * Math.sin(a * 5 / s + x) * Math.sin(b * 4 / s + 1) + 0.09 * Math.sin(c * 9 / s); P.setXYZ(i, a * k * 1.15, b * k * 0.8, c * k); } q.computeVertexNormals(); return [q, rockM, x, y, z]; };
  g = new THREE.Group(); add(g, ...stone(1, 0, 0, 0)); add(g, ...stone(0.55, 1, -0.4, 0.5)); shoot('stone', g);
  g = new THREE.Group(); // a tied bundle of green stalks
  for (let i = 0; i < 46; i++) { const a = i * 2.4, r = 0.03 * Math.sqrt(i), sp = 1 + (i % 7) * 0.13; const cv = new THREE.QuadraticBezierCurve3(new THREE.Vector3(Math.cos(a) * r * 3, -1.3, Math.sin(a) * r * 3), new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r), new THREE.Vector3(Math.cos(a) * r * 5 * sp, 1.5 - (i % 5) * 0.12, Math.sin(a) * r * 5 * sp)); add(g, new THREE.TubeGeometry(cv, 10, 0.045, 5), S([0x6f8a3c, 0x8fa552, 0x536d2c][i % 3])); }
  for (const y of [-0.12, 0, 0.12]) add(g, new THREE.TorusGeometry(0.27, 0.06, 8, 20), pale, 0, y, 0, Math.PI / 2); shoot('fibre', g, [0.15, 0, -0.35]);
  g = new THREE.Group(); // skull
  const bone = S(0xd8cbaa, { roughness: 0.65 }); add(g, new THREE.SphereGeometry(1, 28, 20), bone, 0, 0.3, -0.1).scale.set(0.92, 0.9, 1.08); add(g, new THREE.SphereGeometry(0.62, 20, 14), bone, 0, -0.5, 0.42).scale.set(0.95, 0.8, 0.8);
  for (const s of [-1, 1]) { add(g, new THREE.SphereGeometry(0.27, 16, 12), dark, s * 0.36, 0.06, 0.8).scale.set(1, 1.05, 0.6); add(g, new THREE.SphereGeometry(0.25, 14, 10), bone, s * 0.68, -0.25, 0.45); } add(g, new THREE.ConeGeometry(0.13, 0.3, 3), dark, 0, -0.32, 0.9);
  for (let i = -3; i <= 3; i++) add(g, new THREE.BoxGeometry(0.11, 0.2, 0.08), bone, i * 0.125, -0.93, 0.86 - Math.abs(i) * 0.045); shoot('skull', g, [0.08, -0.4, 0]);
  // tools
  const haft = (g, len) => { add(g, new THREE.CylinderGeometry(0.075, 0.095, len, 12), wood); for (let i = 0; i < 6; i++) add(g, new THREE.TorusGeometry(0.1, 0.03, 6, 14), leather, 0, -len * 0.3 - i * 0.055, 0, Math.PI / 2); };
  g = new THREE.Group(); haft(g, 3); const ax = new THREE.Shape(); ax.moveTo(-0.16, 0.2); ax.lineTo(0.18, 0.2); ax.quadraticCurveTo(0.55, 0.3, 0.95, 0.62); ax.quadraticCurveTo(1.2, 0, 0.95, -0.7); ax.quadraticCurveTo(0.6, -0.28, 0.18, -0.2); ax.lineTo(-0.16, -0.2);
  const axG = new THREE.ExtrudeGeometry(ax, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 3 }); axG.translate(0, 1.12, -0.05); add(g, axG, steel); shoot('axe', g, [0.1, -0.35, -0.5]);
  g = new THREE.Group(); const bl = new THREE.Shape(); bl.moveTo(-0.15, 0); bl.lineTo(-0.12, 2.5); bl.lineTo(0, 2.95); bl.lineTo(0.12, 2.5); bl.lineTo(0.15, 0); add(g, new THREE.ExtrudeGeometry(bl, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 1 }), steel); add(g, new THREE.BoxGeometry(0.05, 2.1, 0.17), iron, 0, 1.1, 0.01);
  add(g, new THREE.CapsuleGeometry(0.09, 1, 4, 10), brass, 0, -0.05, 0, 0, 0, Math.PI / 2); add(g, new THREE.CylinderGeometry(0.085, 0.085, 0.75, 12), leather, 0, -0.45, 0); add(g, new THREE.SphereGeometry(0.17, 16, 12), brass, 0, -0.9, 0); shoot('sword', g, [0, -0.3, -0.75]);
  g = new THREE.Group(); // breastplate, until the ranger's own steel plate has loaded
  const bp = lathe([[0.55, -1], [0.62, -0.7], [0.8, 0.1], [0.78, 0.55], [0.5, 0.95]]); add(g, bp, steel).scale.z = 0.62; shoot('armor', g);
  g = new THREE.Group(); for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283; add(g, ...stone(0.3, Math.cos(a) * 1.15, -0.5, Math.sin(a) * 1.15)); } for (let i = 0; i < 4; i++) add(g, new THREE.CylinderGeometry(0.12, 0.15, 1.7, 9), barkM, 0, -0.15, 0, 1.05, 0, 0).rotation.set(1.05, i * 1.57, 0, 'YXZ');
  const fire = (g, y, s) => [[0xd8430c, 1], [0xff8a1e, 0.72], [0xffdc78, 0.42]].forEach(([c, k], i) => { const f = add(g, lathe([[0, -0.6], [0.5, -0.42], [0.62, -0.05], [0.4, 0.5], [0.16, 0.95], [0, 1.35]], 22), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.9 }), 0, y - i * 0.12 * s, i * 0.35); f.scale.setScalar(k * s); f.scale.z *= 0.6; });
  fire(g, 0.55, 0.95); shoot('campfire', g, [0.3, 0.3, 0]);
  g = new THREE.Group(); for (let i = -2; i <= 2; i++) { add(g, new THREE.CylinderGeometry(0.27, 0.29, 2.2 + (i & 1) * 0.15, 12), barkM, i * 0.56, 0, 0); add(g, new THREE.ConeGeometry(0.27, 0.5, 12), pale, i * 0.56, 1.33 + (i & 1) * 0.07, 0); } for (const y of [-0.5, 0.5]) add(g, new THREE.CylinderGeometry(0.1, 0.1, 2.9, 8), wood, 0, y, 0.33, 0, 0, 1.57); shoot('wall', g, [0.2, -0.4, 0]);
  g = new THREE.Group(); const hide = S(0x9a7a4e, { roughness: 1, side: THREE.DoubleSide }); for (const s of [-1, 1]) { add(g, new THREE.BoxGeometry(2, 0.07, 2.4), hide, s * 0.62, 0, 0, 0, 0, -s * 0.95); for (const z of [-1.15, 1.15]) add(g, new THREE.CylinderGeometry(0.06, 0.07, 2.6, 8), barkM, s * 0.6, 0.1, z, 0, 0, s * 0.62); } add(g, new THREE.CylinderGeometry(0.07, 0.07, 2.8, 8), barkM, 0, 0.86, 0, 1.57); shoot('shelter', g, [0.25, -0.55, 0]);
  // vitals
  const h = new THREE.Shape(); h.moveTo(0, -1.1); h.bezierCurveTo(-1.5, -0.1, -1.25, 1.1, -0.55, 1); h.bezierCurveTo(-0.2, 0.95, 0, 0.6, 0, 0.45); h.bezierCurveTo(0, 0.6, 0.2, 0.95, 0.55, 1); h.bezierCurveTo(1.25, 1.1, 1.5, -0.1, 0, -1.1);
  g = new THREE.Group(); add(g, new THREE.ExtrudeGeometry(h, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.38, bevelSize: 0.32, bevelOffset: -0.32, bevelSegments: 12, curveSegments: 24 }), new THREE.MeshPhysicalMaterial({ color: 0x7c0f0d, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.25 })); shoot('heart', g, [0.1, -0.3, 0]);
  g = new THREE.Group(); fire(g, 0, 1); shoot('flame', g, [0, 0, 0]);
  g = new THREE.Group(); add(g, lathe([[0, -1], [0.45, -0.9], [0.72, -0.5], [0.72, -0.1], [0.45, 0.45], [0.15, 1], [0, 1.35]], 36), new THREE.MeshPhysicalMaterial({ color: 0x2c6f9e, roughness: 0.08, clearcoat: 1, metalness: 0.1 })); shoot('drop', g, [0.1, 0, 0]);
  g = new THREE.Group(); add(g, lathe([[0, -1], [0.62, -0.95], [0.75, -0.6], [0.6, -0.1], [0.24, 0.3], [0.22, 0.75], [0.32, 0.82]], 36), new THREE.MeshPhysicalMaterial({ color: 0x64802a, roughness: 0.12, clearcoat: 1 })); add(g, new THREE.CylinderGeometry(0.2, 0.17, 0.42, 14), pale, 0, 0.98, 0); add(g, new THREE.TorusGeometry(0.25, 0.05, 8, 20), leather, 0, 0.42, 0, 1.57); shoot('vial', g, [0.15, 0, 0.15]);
  g = new THREE.Group(); add(g, lathe([[0, -0.9], [0.5, -0.86], [0.62, -0.4], [0.5, 0.2], [0.25, 0.6], [0.22, 0.8]], 28), leather).scale.z = 0.7; add(g, new THREE.CylinderGeometry(0.15, 0.13, 0.3, 12), pale, 0, 0.9, 0); shoot('stamina', g, [0.1, -0.3, 0]);
  g = new THREE.Group(); for (let i = 0; i < 5; i++) add(g, new THREE.SphereGeometry(0.42 - i * 0.06, 20, 14), new THREE.MeshPhysicalMaterial({ color: 0x9fc4d6, roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.75 }), Math.sin(i * 2) * 0.5, i * 0.6, 0); shoot('breath', g, [0, 0, 0]);
  closeStudio();
}
// once the ranger model is in, use its real boots and steel plate
export function modelIcons(root) {
  openStudio(); const get = re => { const g = new THREE.Group(); root.traverse(o => { if (o.isMesh && re.test(o.name)) { const m = new THREE.Mesh(o.geometry, o.material); g.add(m); } }); return g; };
  const boots = get(/Feet_Boots/), plate = get(/Pauldron/);
  if (boots.children.length) shoot('stamina', boots, [0.25, -0.7, 0]); if (plate.children.length) shoot('armor', plate, [0.1, 0.9, 0]);
  closeStudio();
}
