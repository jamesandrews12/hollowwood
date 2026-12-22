import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { makeIcons, modelIcons } from './icons.js';
import { createStory, makeBarkling } from './villagers.js';
import { makeRucksack, sackMaterials } from './rucksack.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { HALF, WORLD, WATER, height, fbm, MONSTERS, RECIPES, DAY_LENGTH, WEATHERS, waterAt, biome, riverX, riverWidth, riverLevel, riverDist, reserved, roadDist, onBridge, groundAt, solidAt, LOTS, roadZ, BRIDGE, CASTLE_X, CROFT_X, GIANTS, indoors } from './shared.js';
import { atmos } from './atmosphere.js';
import { buildKingsRoad, updateKingsRoad, treeSet, buildGiants, roomAt, walkHeight, roomBlocked, nearChest, updateRooms } from './kingsroad.js';

const $ = id => document.getElementById(id);
const HIGH = (() => { try { return localStorage.getItem('hw-quality') !== 'low'; } catch { return true; } })();

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, HIGH ? 2 : 1));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x9fc3dd, 0.005);
const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.1, 900);
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); });

const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x3a3020, 0.7);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
sun.castShadow = true;
sun.shadow.mapSize.set(HIGH ? 4096 : 1024, HIGH ? 4096 : 1024);
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 300 });
scene.add(sun, sun.target);
const torch = new THREE.PointLight(0xffa040, 0, 24, 1.6);
scene.add(torch);
const flashLight = new THREE.AmbientLight(0xdfe8ff, 0);
scene.add(flashLight);

// ---------- post-processing: ambient occlusion + film-like colour grade ----------
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
if (HIGH) {
  const ao = new GTAOPass(scene, camera, innerWidth, innerHeight);
  ao.blendIntensity = 0.65;
  ao.updateGtaoMaterial({ radius: 0.5, distanceExponent: 1.4, thickness: 1, scale: 1 });
  composer.addPass(ao);
}
composer.addPass(new OutputPass());
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uSat: { value: 0.66 }, uVig: { value: 0.75 }, uContrast: { value: 1.16 }, uTime: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uSat; uniform float uVig; uniform float uContrast; uniform float uTime; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, uSat);                       // muted, washed-out colour
      c = (c - 0.5) * uContrast + 0.5;                 // deeper shadows, brighter highlights
      c += vec3(0.004, 0.006, -0.012) * (1.0 - l);     // olive-black shadows
      c *= mix(vec3(0.96, 1.0, 0.95), vec3(1.07, 1.02, 0.90), smoothstep(0.1, 0.8, l)); // bone-coloured highlights
      c += (fract(sin(dot(vUv + fract(uTime), vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.028; // film grain
      float d = distance(vUv, vec2(0.5));
      c *= 1.0 - uVig * smoothstep(0.32, 0.85, d);     // dark vignette
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`,
});
composer.addPass(grade);

// ---------- procedural textures ----------
function canvasTex(size, draw, repeat = 1) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const g = cv.getContext('2d'); draw(g, size);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function speckle(g, s, base, n, spread, alpha = 0.25) {
  g.fillStyle = base; g.fillRect(0, 0, s, s);
  for (let i = 0; i < n; i++) {
    const v = Math.floor(Math.random() * spread);
    g.fillStyle = `rgba(${v},${v},${v},${Math.random() * alpha})`;
    const r = Math.random() * 3 + 0.5; g.fillRect(Math.random() * s, Math.random() * s, r, r);
  }
}
const groundTex = canvasTex(512, (g, s) => {
  speckle(g, s, '#bdbdbd', 26000, 255, 0.3);
  for (let i = 0; i < 1400; i++) { // grass-like strokes
    g.strokeStyle = `rgba(${40 + Math.random() * 60},${70 + Math.random() * 80},30,0.35)`;
    const x = Math.random() * s, y = Math.random() * s; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.random() * 4 - 2, y - 3 - Math.random() * 6); g.stroke();
  }
}, 140);
const barkTex = canvasTex(256, (g, s) => {
  g.fillStyle = '#6b5140'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(20,12,6,${Math.random() * 0.5})`; g.fillRect(Math.random() * s, 0, 1 + Math.random() * 3, s); }
  speckle(g, s, 'rgba(0,0,0,0)', 4000, 120, 0.3);
});
barkTex.repeat.set(1, 3);
const rockTex = canvasTex(256, (g, s) => {
  speckle(g, s, '#8a8a88', 14000, 255, 0.35);
  for (let i = 0; i < 40; i++) { g.strokeStyle = 'rgba(30,30,30,0.4)'; g.beginPath(); let x = Math.random() * s, y = Math.random() * s; g.moveTo(x, y); for (let j = 0; j < 5; j++) { x += Math.random() * 30 - 15; y += Math.random() * 30 - 15; g.lineTo(x, y); } g.stroke(); }
}, 2);
const waterNormal = (() => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d');
  const img = g.createImageData(256, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const h = (a, b) => Math.sin(a * 0.15 + Math.sin(b * 0.09) * 2) + Math.sin(b * 0.11 + a * 0.05) + Math.sin((a + b) * 0.21) * 0.5;
    const dx = h(x + 1, y) - h(x - 1, y), dy = h(x, y + 1) - h(x, y - 1), i = (y * 256 + x) * 4;
    img.data[i] = 128 + dx * 40; img.data[i + 1] = 128 + dy * 40; img.data[i + 2] = 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(40, 40); return t;
})();

// photo textures: CC0 from Poly Haven (polyhaven.com), see textures/CREDITS.txt
const loader = new THREE.TextureLoader();
function photo(name, color, rx = 1, ry = rx) {
  const t = loader.load(`textures/${name}.jpg`);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const GROUND_REP = WORLD / 7;
const groundPhoto = photo('forrest_ground_01_Diffuse', true, GROUND_REP), groundNrm = photo('forrest_ground_01_nor_gl', false, GROUND_REP);
const rockPhoto = photo('rock_face_Diffuse', true), rockNrm = photo('rock_face_nor_gl', false);
const barkPhoto = photo('bark_brown_02_Diffuse', true, 1, 3), barkNrm = photo('bark_brown_02_nor_gl', false, 1, 3);

// ---------- sky ----------
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { top: { value: new THREE.Color() }, bottom: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color(1, 0.88, 0.68) }, sunAmt: { value: 1 },
    uTime: { value: 0 }, uCover: { value: 0.5 }, uFlash: { value: 0 }, moonAmt: { value: 0 } },
  vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `uniform vec3 top; uniform vec3 bottom; uniform vec3 sunDir; uniform vec3 sunCol; uniform float sunAmt; uniform float uTime; uniform float uCover; uniform float uFlash; uniform float moonAmt; varying vec3 vDir;
    float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x), mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x), f.y); }
    float fb(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 6; i++){ s += a*n2(p); p = mat2(1.6,1.2,-1.2,1.6)*p + 3.1; a *= 0.5; } return s; }
    void main(){
      vec3 d = normalize(vDir), sd = normalize(sunDir);
      float h = clamp(d.y*1.6+0.1, 0.0, 1.0);
      vec3 c = mix(bottom, top, h);
      float s = max(dot(d, sd), 0.0);
      // two sheets of ragged cloud sliding over each other
      vec2 p = d.xz / (max(d.y, 0.0) + 0.16);
      vec2 warp = vec2(fb(p*0.7 + uTime*0.006), fb(p*0.7 + 9.0 - uTime*0.005));
      float a = fb(p*0.9 + warp*1.3 + vec2(uTime*0.012, 0.0));
      float b = fb(p*2.3 - warp + vec2(uTime*0.02, 4.0));
      float cl = smoothstep(0.78 - uCover*0.62, 1.0 - uCover*0.42, a*0.75 + b*0.35 + 0.08);
      float thick = smoothstep(0.35, 0.85, a);
      vec3 lit = mix(top, bottom, 0.55) * 1.25, belly = top * 0.30;
      vec3 cc = mix(lit, belly, thick);
      cc += sunCol * pow(s, 5.0) * (1.0 - thick) * 0.55 * sunAmt;            // silver linings round the sun
      c += sunCol * (pow(s,900.0)*4.0 + pow(s,10.0)*0.30) * sunAmt;
      float m = max(dot(d, normalize(vec3(-sd.x, 0.6, -sd.z))), 0.0);        // a pale moon behind the cloud
      c += vec3(0.75,0.82,0.95) * (smoothstep(0.9990, 0.9994, m)*0.8 + pow(m,60.0)*0.10) * moonAmt;
      cc += vec3(0.30,0.34,0.42) * pow(m, 24.0) * (1.0 - thick) * 0.35 * moonAmt;
      c = mix(c, cc, cl * smoothstep(-0.02, 0.22, d.y));
      c += vec3(0.55,0.62,0.8) * uFlash * (0.25 + 0.75*b);                   // lightning inside the clouds
      gl_FragColor = vec4(c,1.0); }`,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(800, 32, 16), skyMat);
scene.add(sky);
const stars = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(
  Array.from({ length: 3000 }, () => { const v = new THREE.Vector3().randomDirection(); v.y = Math.abs(v.y); return v.multiplyScalar(700).toArray(); }).flat(), 3)),
  new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, fog: false }));
scene.add(stars);

// ---------- terrain ----------
const SEG = HIGH ? 320 : 180;
const terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: groundPhoto, normalMap: groundNrm, normalScale: new THREE.Vector2(1.9, 1.9), roughness: 0.95, metalness: 0 });
// blend in rock (projected from three sides so cliffs aren't stretched) and snow
terrainMat.onBeforeCompile = sh => {
  sh.uniforms.rockMap = { value: rockPhoto };
  sh.vertexShader = 'attribute float aRock; attribute float aSnow; varying float vRock; varying float vSnow; varying vec3 vWPos; varying vec3 vWNrm;\n' +
    sh.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
      vRock = aRock; vSnow = aSnow; vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vWNrm = normalize(mat3(modelMatrix) * objectNormal);`);
  sh.fragmentShader = 'uniform sampler2D rockMap; varying float vRock; varying float vSnow; varying vec3 vWPos; varying vec3 vWNrm;\n' +
    sh.fragmentShader.replace('#include <map_fragment>', `
      // forest floor: the photo is sampled at three sizes and angles so it never visibly repeats
      vec2 gu = vMapUv; mat2 gr = mat2(0.80, 0.60, -0.60, 0.80);
      vec3 g1 = texture2D(map, gu).rgb, g2 = texture2D(map, gr * gu * 0.43 + 0.37).rgb, g3 = texture2D(map, gr * gu * 2.7).rgb;
      float nA = hwFbm(vWPos.xz * 0.045), nB = hwFbm(vWPos.xz * 0.23 + 17.0), nC = hwNoise(vWPos.xz * 1.9);
      vec3 gnd = mix(g1, g2, smoothstep(0.35, 0.65, nB)) * (0.62 + 0.76 * dot(g3, vec3(0.333)) * 1.6);
      float lum = dot(gnd, vec3(0.333));
      // trodden bare earth, damp leaf litter and moss, each settling into the texture's own hollows
      float bare = smoothstep(0.42, 0.58, nA + (nB - 0.5) * 0.6);
      gnd = mix(gnd, vec3(0.40, 0.315, 0.22) * (0.55 + lum * 1.5), bare * 0.8);
      float leaves = smoothstep(0.52, 0.72, nB + (nC - 0.5) * 0.5) * (1.0 - bare * 0.5);
      gnd = mix(gnd, mix(vec3(0.33, 0.19, 0.09), vec3(0.46, 0.34, 0.16), nC) * (0.45 + lum * 1.9), leaves * 0.55);
      float mossy = smoothstep(0.55, 0.40, nA) * smoothstep(0.62, 0.30, lum + (nC - 0.5) * 0.3);
      gnd = mix(gnd, vec3(0.17, 0.19, 0.07) * (0.6 + lum * 1.8), mossy * 0.6);
      gnd *= 0.72 + 0.5 * hwFbm(vWPos.xz * 0.11 + 5.0);          // broad light and dark patches
      diffuseColor.rgb *= gnd;
      float wetPatch = smoothstep(0.55, 0.35, nB) * (1.0 - vRock);
      diffuseColor.rgb *= 1.0 - wetPatch * (0.18 + 0.35 * uMist.w);  // damp hollows are darker
      vec3 bw = pow(abs(vWNrm), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
      float rs = 0.11;
      vec3 rock = (0.55 + 0.7 * hwFbm(vWPos.xz * 0.06 + vWPos.y * 0.09)) * (texture2D(rockMap, vWPos.zy * rs).rgb * bw.x + texture2D(rockMap, vWPos.xz * rs).rgb * bw.y + texture2D(rockMap, vWPos.xy * rs).rgb * bw.z);
      diffuseColor.rgb = mix(diffuseColor.rgb, rock, vRock);`)
    .replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.94, 0.97), vSnow);`)
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, 0.32, wetPatch * (0.15 + 0.6 * uMist.w));`);
};
const BIOME_TINT = {
  ancient: new THREE.Color(0.9, 1.0, 0.85), pine: new THREE.Color(0.8, 0.9, 0.82), grassland: new THREE.Color(1.15, 1.12, 0.8),
  swamp: new THREE.Color(0.7, 0.72, 0.55), autumn: new THREE.Color(1.25, 0.95, 0.6), haunted: new THREE.Color(0.62, 0.7, 0.66),
  riverbank: new THREE.Color(1.15, 1.05, 0.85), rock: new THREE.Color(1, 1, 1), snow: new THREE.Color(1.1, 1.12, 1.15), water: new THREE.Color(0.7, 0.68, 0.6),
};
{
  const geo = new THREE.PlaneGeometry(WORLD, WORLD, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, height(pos.getX(i), pos.getZ(i)));
  geo.computeVertexNormals();
  const nrm = geo.attributes.normal, colors = [], rockA = [], snowA = [];
  // vertex colours now only tint the photo texture: mossy green, bare earth, dark mud
  const moss = new THREE.Color(1.12, 1.1, 0.88), earth = new THREE.Color(1.3, 1.16, 0.98), mud = new THREE.Color(0.45, 0.4, 0.34), dirt = new THREE.Color(1.55, 1.22, 0.92), c = new THREE.Color();
  const S = THREE.MathUtils.smoothstep;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), ny = nrm.getY(i);
    c.copy(moss).lerp(earth, S(fbm(x * 0.04 + 50, z * 0.04, 3), 0.42, 0.62));
    // V3 biomes tint the forest floor, blended softly with a few neighbours
    const bt = new THREE.Color(0, 0, 0);
    for (const [ox, oz] of [[0, 0], [6, 0], [-6, 0], [0, 6], [0, -6]]) bt.add(BIOME_TINT[biome(x + ox, z + oz)] || BIOME_TINT.ancient);
    c.multiply(bt.multiplyScalar(0.2));
    const wl = waterAt(x, z);
    if (y < wl + 1.2) c.lerp(mud, THREE.MathUtils.clamp((wl + 1.2 - y) / 1.2, 0, 1));
    const rk = Math.min(1, S(1 - ny, 0.12, 0.3) + S(y, 26, 36) * 0.8);
    c.lerp(new THREE.Color(0.95, 0.95, 0.92), rk);
    // packed dirt on the King's Road and the forest track
    const rd = 1 - S(roadDist(x, z) - fbm(x * 0.33, z * 0.33, 2), 1.4, 3.1);
    if (rd > 0 && !onBridge(x, z)) c.lerp(dirt, rd * 0.94);
    colors.push(c.r, c.g, c.b);
    rockA.push(rk);
    snowA.push(S(y, 44, 54) * S(ny, 0.6, 0.85));
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('aRock', new THREE.Float32BufferAttribute(rockA, 1));
  geo.setAttribute('aSnow', new THREE.Float32BufferAttribute(snowA, 1));
  const ground = new THREE.Mesh(geo, terrainMat);
  ground.receiveShadow = true;
  scene.add(ground);
}
buildKingsRoad(scene); buildGiants(scene, HIGH);
// lakes
const tmpMat4 = new THREE.Matrix4();
const waterMat = new THREE.MeshStandardMaterial({ color: 0x1a3540, roughness: 0.08, metalness: 0.55, normalMap: waterNormal, normalScale: new THREE.Vector2(0.6, 0.6), transparent: true, opacity: 0.88 });
const water = new THREE.Mesh(new THREE.PlaneGeometry(WORLD, WORLD), waterMat);
water.rotation.x = -Math.PI / 2; water.position.y = WATER; scene.add(water);
// V3 river: a ribbon that follows the winding course, widening into lakes and dropping over waterfalls
const riverFoam = [];
{
  const ACROSS = 14, pos = [], idx = [], STEP = 1.5;
  const rows = Math.floor((WORLD - 20) / STEP);
  for (let r = 0; r <= rows; r++) {
    const z = -HALF + 10 + r * STEP, cx = riverX(z), w = riverWidth(z) + 2.5, y = riverLevel(z);
    for (let a = 0; a <= ACROSS; a++) pos.push(cx - w + (a / ACROSS) * w * 2, y, z);
    if (Math.abs(riverLevel(z + STEP) - y) > 0.15) for (let k = 0; k < 6; k++) riverFoam.push({ x: cx + (Math.random() * 2 - 1) * riverWidth(z), z: z + Math.random() * 3, y: y - Math.random() * 3 });
  }
  for (let r = 0; r < rows; r++) for (let a = 0; a < ACROSS; a++) {
    const i = r * (ACROSS + 1) + a; idx.push(i, i + ACROSS + 1, i + 1, i + 1, i + ACROSS + 1, i + ACROSS + 2);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const uv = []; for (let i = 0; i < pos.length; i += 3) uv.push(pos[i] * 0.05, pos[i + 2] * 0.05); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const riverMat = waterMat.clone(); riverMat.color.set(0x24464a); riverMat.side = THREE.DoubleSide;
  const river = new THREE.Mesh(g, riverMat); river.receiveShadow = true; scene.add(river);
  // white water and mist at each waterfall
  const foam = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 7, 5), new THREE.MeshStandardMaterial({ color: 0xe8f0f0, roughness: 0.6, transparent: true, opacity: 0.7, depthWrite: false }), riverFoam.length || 1);
  riverFoam.forEach((f, i) => foam.setMatrixAt(i, tmpMat4.compose(new THREE.Vector3(f.x, f.y, f.z), new THREE.Quaternion(), new THREE.Vector3(1.2 + Math.random(), 0.5, 1 + Math.random()))));
  foam.count = riverFoam.length; scene.add(foam);
  window.__riverFoam = foam;
}

// puddles: in small dips of the ground, filled by rain
const puddleMat = new THREE.MeshStandardMaterial({ color: 0x2a3036, roughness: 0.04, metalness: 0.8, transparent: true, opacity: 0, normalMap: waterNormal, normalScale: new THREE.Vector2(0.15, 0.15), polygonOffset: true, polygonOffsetFactor: -4 });
const puddleSpots = [];
for (let x = -HALF + 40; x < HALF - 40; x += 5) for (let z = -HALF + 40; z < HALF - 40; z += 5) {
  const h = height(x, z);
  if (h < waterAt(x, z) + 0.4 || h > 25 || Math.hypot(x, z) < 6 || reserved(x, z, 1) || fbm(x * 0.3, z * 0.3, 2) > 0.42) continue;
  if (h < height(x + 3, z) && h < height(x - 3, z) && h < height(x, z + 3) && h < height(x, z - 3)) puddleSpots.push({ x, z, y: h + 0.06, r: 1 + Math.random() * 2.4 });
}
const puddles = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2), puddleMat, Math.max(1, puddleSpots.length));
puddles.receiveShadow = true; scene.add(puddles);
let groundWet = 0, lastPuddleScale = -1;
function updatePuddles() {
  const s = groundWet;
  if (Math.abs(s - lastPuddleScale) < 0.02) return; lastPuddleScale = s;
  const m = new THREE.Matrix4();
  puddleSpots.forEach((p, i) => { const r = p.r * (0.2 + s * 0.9); m.makeScale(r, 1, r).setPosition(p.x, p.y, p.z); puddles.setMatrixAt(i, m); });
  puddles.instanceMatrix.needsUpdate = true;
  puddleMat.opacity = Math.min(0.92, s * 1.3);
}

// ---------- materials & helpers ----------
const M = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra });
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
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false, fog: false }));
  s.scale.set(3, 0.75, 1); return s;
}
function hpBar(width) {
  const g = new THREE.Group();
  const bg = new THREE.Mesh(new THREE.PlaneGeometry(width, 0.16), new THREE.MeshBasicMaterial({ color: 0x220000, depthTest: false, fog: false }));
  const fg = new THREE.Mesh(new THREE.PlaneGeometry(width, 0.16), new THREE.MeshBasicMaterial({ color: 0xe74c3c, depthTest: false, fog: false }));
  fg.position.z = 0.001; g.add(bg, fg); g.userData.fg = fg; g.userData.w = width; bg.renderOrder = 10; fg.renderOrder = 11;
  return g;
}
function setBar(bar, r) { const fg = bar.userData.fg; r = Math.max(0, r); fg.scale.x = r || 0.001; fg.position.x = -(1 - r) * bar.userData.w / 2; }

// ---------- characters ----------
function makePlayer(hue, name, isMe) {
  const g = new THREE.Group();
  const col = new THREE.Color().setHSL(hue / 360, 0.45, 0.35);
  const cloth = M(col, { roughness: 0.95 });
  const body = mesh(new THREE.CapsuleGeometry(0.38, 0.55, 4, 10), cloth, 0, 1.2, 0);
  const head = mesh(new THREE.SphereGeometry(0.27, 16, 12), M(0xd9a987, { roughness: 0.6 }), 0, 1.95, 0);
  const hood = mesh(new THREE.ConeGeometry(0.36, 0.6, 14), M(col.clone().multiplyScalar(0.7), { roughness: 1 }), 0, 2.2, -0.04);
  const cloak = mesh(new THREE.ConeGeometry(0.55, 1.3, 14, 1, true), M(col.clone().multiplyScalar(0.6), { roughness: 1, side: THREE.DoubleSide }), 0, 1.05, -0.05);
  const legL = mesh(new THREE.CapsuleGeometry(0.13, 0.5, 3, 8), M(0x3b2f2a), -0.18, 0.38, 0);
  const legR = legL.clone(); legR.position.x = 0.18;
  const armL = new THREE.Group(); armL.position.set(-0.48, 1.55, 0);
  armL.add(mesh(new THREE.CapsuleGeometry(0.1, 0.55, 3, 8), cloth, 0, -0.35, 0));
  const armR = new THREE.Group(); armR.position.set(0.48, 1.55, 0);
  armR.add(mesh(new THREE.CapsuleGeometry(0.1, 0.55, 3, 8), cloth, 0, -0.35, 0));
  const tool = new THREE.Group(); tool.position.set(0, -0.7, 0.15);
  const axe = new THREE.Group();
  axe.add(mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.8), M(0x6b4423), 0, 0, 0.3).rotateX(Math.PI / 2));
  axe.add(mesh(new THREE.BoxGeometry(0.05, 0.28, 0.22), M(0x5c6064, { metalness: 0.7, roughness: 0.6 }), 0, 0.1, 0.65));
  const sword = new THREE.Group();
  sword.add(mesh(new THREE.BoxGeometry(0.07, 0.03, 1.3), M(0xdfe6ee, { metalness: 0.95, roughness: 0.2 }), 0, 0, 0.75));
  sword.add(mesh(new THREE.BoxGeometry(0.4, 0.06, 0.06), M(0xc9a227, { metalness: 0.9, roughness: 0.3 }), 0, 0, 0.1));
  sword.visible = false;
  tool.add(axe, sword); armR.add(tool);
  const armor = mesh(new THREE.CylinderGeometry(0.44, 0.4, 0.6, 12), M(0x8a8d91, { metalness: 0.6, roughness: 0.5 }), 0, 1.4, 0); armor.visible = false;
  g.add(body, head, hood, cloak, legL, legR, armL, armR, armor);
  if (!isMe) { const l = label(name); l.position.y = 3; g.add(l); }
  g.userData = { armL, armR, legL, legR, sword, axe, armor, swing: 0, walk: 0, hue, isMe };
  scene.add(g); dressRanger(g);
  return g;
}

// ---------- animated monster models (Quaternius via Poly Pizza, see models/CREDITS.txt) ----------
// height: target size in world units; clips: which animation plays for each state
const MODEL_DEFS = {
  wolf:   { file: 'wolf',   height: 1.5, clips: { idle: 'Idle', walk: 'Walk', run: 'Gallop', attack: 'Attack', death: 'Death' } },
  goblin: { file: 'goblin', height: 1.5, clips: { idle: 'Idle', walk: 'Walk', run: 'Run', attack: 'Weapon', death: 'Death' } },
  troll:  { file: 'troll',  height: 3.6, clips: { idle: 'Idle', walk: 'Walk', run: 'Run', attack: 'Punch', death: 'Death' } },
  witch:  { file: 'witch',  height: 2.0, clips: { idle: 'Idle', walk: 'Walk', run: 'Run', attack: 'Spell1', death: 'Death' } },
  ogre:   { file: 'ogre_king', height: 6.2, procedural: true, rig: true, clips: { idle: 'Idle', walk: 'Walk', run: 'Run', attack: 'Punch', death: 'Death' } },
};
const models = {};
// ---------- auto-rig for a model with no skeleton (James's Ogre King) ----------
// Builds hips, spine, head, shoulders, elbows, thighs and knees, and skins every vertex to them by body region.
const OGRE_JOINTS = {
  hips: [null, 0, 1.15, 0], spine: ['hips', 0, 1.3, 0], head: ['spine', 0, 2.15, 0],
  armR: ['spine', 0.72, 2.05, 0], foreR: ['armR', 0.95, 1.55, 0.05], armL: ['spine', -0.6, 2.05, 0],
  thighL: ['hips', -0.4, 1.1, 0], shinL: ['thighL', -0.55, 0.55, 0.05],
  thighR: ['hips', 0.4, 1.1, 0], shinR: ['thighR', 0.55, 0.55, 0.05],
};
const sstep = (a, b, x) => { const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function autoRig(root) {
  const src = []; root.traverse(o => { if (o.isMesh && !o.isSkinnedMesh) src.push(o); });
  for (const mesh of src) {
    const geo = mesh.geometry.clone(); geo.applyMatrix4(mesh.matrixWorld);
    const names = Object.keys(OGRE_JOINTS), bones = {}, list = [];
    for (const n of names) { const b = new THREE.Bone(); b.name = 'rig_' + n; bones[n] = b; list.push(b); }
    for (const n of names) {
      const [par, x, y, z] = OGRE_JOINTS[n], b = bones[n];
      if (par) { const [, px, py, pz] = OGRE_JOINTS[par]; b.position.set(x - px, y - py, z - pz); bones[par].add(b); }
      else b.position.set(x, y, z);
    }
    const idx = n => names.indexOf(n);
    const pos = geo.attributes.position, N = pos.count;
    const si = new Uint16Array(N * 4), sw = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      let a = 'hips', b = 'spine', w = sstep(1.0, 1.4, y); // default: torso blends hips -> spine
      if (x < -0.37 && y > 2.35) { a = 'armL'; b = 'spine'; w = 1; }                                  // club head on the shoulder
      else if (x < -0.5 && y > 1.55) { a = 'armL'; b = 'spine'; w = sstep(-0.42, -0.68, x); }          // club arm
      else if (x > 0.62 && y > 0.7) {                                                                // free arm
        if (y < 1.6) { a = 'foreR'; b = 'armR'; w = sstep(1.68, 1.45, y); } else { a = 'armR'; b = 'spine'; w = sstep(0.6, 0.85, x); }
      }
      else if (y > 2.1 && Math.abs(x) < 0.55) { a = 'head'; b = 'spine'; w = sstep(2.08, 2.3, y); }
      else if (y < 1.2 && Math.abs(x) > 0.08) {                                                      // legs
        const s = x < 0 ? 'L' : 'R';
        if (y < 0.62) { a = 'shin' + s; b = 'thigh' + s; w = sstep(0.68, 0.45, y); }
        else { a = 'thigh' + s; b = 'hips'; w = sstep(1.25, 0.95, y) * sstep(0.08, 0.22, Math.abs(x)); }
      }
      si[i * 4] = idx(a); si[i * 4 + 1] = idx(b); sw[i * 4] = w; sw[i * 4 + 1] = 1 - w;
    }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    const sk = new THREE.SkinnedMesh(geo, mesh.material); sk.name = mesh.name;
    sk.add(bones.hips); sk.bind(new THREE.Skeleton(list));
    mesh.parent.add(sk); mesh.parent.remove(mesh);
  }
}
// running / idle poses for the rigged model; p = stride phase, run = 0 idle .. 1 walk .. 1.6 charge
const ease = t => t * t * (3 - 2 * t);
const seg = (t, a, b) => ease(THREE.MathUtils.clamp((t - a) / (b - a), 0, 1));
function poseRig(B, p, run, atk, now) {
  const s = Math.sin(p), c = Math.cos(p), r = Math.min(run, 1), ch = Math.max(0, run - 1) / 0.6;
  B.thighL.rotation.set(-s * (0.55 + ch * 0.35) * r, 0, 0);   B.thighR.rotation.set(s * (0.55 + ch * 0.35) * r, 0, 0);
  B.shinL.rotation.set((0.12 + Math.max(0, c) * (1.0 + ch * 0.4)) * r, 0, 0); B.shinR.rotation.set((0.12 + Math.max(0, -c) * (1.0 + ch * 0.4)) * r, 0, 0);
  B.hips.rotation.set(0, s * 0.12 * r, s * (0.08 - ch * 0.03) * r);   // heavy side-to-side weight shift when lumbering
  B.spine.rotation.set(0.12 * r + ch * 0.25 + Math.sin(now / 900) * 0.03 * (1 - r), -s * 0.18 * r, 0);
  // idle: head scans around, sizing you up
  B.head.rotation.set(-0.1 * r - ch * 0.15 + Math.sin(now / 1300) * 0.05 * (1 - r), s * 0.12 * r + Math.sin(now / 1700) * 0.45 * (1 - r), 0);
  B.armR.rotation.set(-s * (0.55 + ch * 0.3) * r, 0, 0.12 + 0.1 * r);
  B.foreR.rotation.set(-(0.35 + Math.max(0, -s) * 0.6) * r - 0.1, 0, 0);
  B.armL.rotation.set(s * 0.15 * r + Math.sin(now / 600) * 0.05 * (1 - r), 0, 0);   // club resting on the shoulder
  if (atk) poseAttack(B, atk.kind, atk.t);
}
// four attacks, t = 0..1 over about a second; the club is skinned to the left arm, so it swings with the hand
function poseAttack(B, kind, t) {
  const wind = seg(t, 0, 0.4), hit = seg(t, 0.4, 0.52), rec = seg(t, 0.7, 1);
  const k = x => x * (1 - rec);  // blend back to normal at the end
  if (kind === 'smash') {        // rear back, then bring the club crashing down in front
    B.armL.rotation.x = k(-0.6 * wind + 2.1 * hit);
    B.armL.rotation.z = k(-0.3 * wind + 1.6 * hit);
    B.spine.rotation.x = k(-0.35 * wind + 1.25 * hit);
    B.head.rotation.x = k(-0.2 * wind + 0.3 * hit);
    B.thighL.rotation.x = k(-0.5 * hit); B.shinL.rotation.x = k(0.6 * hit); B.thighR.rotation.x = k(0.35 * hit);
  } else if (kind === 'sweep') { // twist away, then sweep the club across in a wide arc
    B.armL.rotation.x = k(-1.5 * wind - 0.2 * hit);
    B.armL.rotation.y = k(0.4 * wind - 1.6 * hit);
    B.armL.rotation.z = k(-0.9 * wind + 0.5 * hit);
    B.spine.rotation.y = k(0.85 * wind - 1.7 * hit);
    B.spine.rotation.x = k(0.15 + 0.2 * hit);
    B.hips.rotation.y = k(0.3 * wind - 0.6 * hit);
    B.thighR.rotation.x = k(-0.3 * wind); B.shinR.rotation.x = k(0.4 * wind);
  } else if (kind === 'stomp') { // raise a huge foot and slam it down, club held high
    const lift = seg(t, 0, 0.45), slam = seg(t, 0.45, 0.55);
    B.thighR.rotation.x = k(-1.25 * lift + 1.25 * slam);
    B.shinR.rotation.x = k(1.3 * lift - 1.1 * slam);
    B.spine.rotation.x = k(-0.25 * lift + 0.45 * slam);
    B.armL.rotation.x = k(-0.9 * lift); B.armR.rotation.x = k(-0.8 * lift); B.armR.rotation.z = k(0.7 * lift);
    B.head.rotation.x = k(0.35 * slam);
  } else {                       // barge: drop the shoulder and drive forward
    B.spine.rotation.x = k(0.25 * wind + 0.35 * hit);
    B.spine.rotation.y = k(-0.6 * wind);
    B.armR.rotation.x = k(-0.6 * wind - 0.4 * hit); B.armR.rotation.z = k(0.5);
    B.armL.rotation.x = k(0.4 * wind);
    B.thighL.rotation.x = k(-0.7 * hit); B.shinL.rotation.x = k(0.4 * hit); B.thighR.rotation.x = k(0.5 * hit); B.shinR.rotation.x = k(0.5 * hit);
    B.head.rotation.x = k(0.3 * hit);
  }
}
const gltfLoader = new GLTFLoader();
for (const [type, d] of Object.entries(MODEL_DEFS)) {
  gltfLoader.load(`models/${d.file}.glb`, gltf => {
    const root = gltf.scene;
    root.updateMatrixWorld(true);
    if (d.rig) { autoRig(root); root.updateMatrixWorld(true); }
    const box = new THREE.Box3().setFromObject(root, true);
    const size = box.getSize(new THREE.Vector3());
    const scale = d.height / Math.max(size.y, 1e-4);
    root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; if (o.material) o.material.roughness = Math.max(0.7, o.material.roughness ?? 1); } });
    models[type] = { scene: root, animations: gltf.animations, scale, lift: -box.min.y * scale };
  }, undefined, err => console.warn('Could not load model', d.file, err));
}
// ---------- the ranger: a skinned, animated player (Quaternius outfits and movements) ----------
const rangers = [];
['ranger_m', 'ranger_f'].forEach((file, i) => gltfLoader.load(`models/${file}.glb`, gltf => {
  gltf.scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
  rangers[i] = gltf;
  if (i === 0) iconsReady.then(() => modelIcons(gltf.scene));
  if (me) dressRanger(me);
  for (const o of others.values()) dressRanger(o.mesh);
  if (lastQuest) story.set(lastQuest);
}, undefined, err => console.warn('Could not load model', file, err)));
const PLAYER_CLIPS = { idle: 'Idle_Loop', walk: 'Walk_Loop', jog: 'Jog_Fwd_Loop', sprint: 'Sprint_Loop', crouch: 'Crouch_Idle_Loop', sneak: 'Crouch_Fwd_Loop', jump: 'Jump_Loop', roll: 'Roll', tread: 'Swim_Idle_Loop', swim: 'Swim_Fwd_Loop', death: 'Death01' };
const PLAYER_STATES = Object.keys(PLAYER_CLIPS);            // sent over the network as an index
const CLIP_SPEED = { walk: 1.6, jog: 4.4, sprint: 7.2, sneak: 1.5, swim: 2.2 };   // ground speed each clip was made for
const UPPER = /^(spine_02|spine_03|neck|Head|clavicle|upperarm|lowerarm|hand|index|middle|ring|pinky|thumb)/, GRIP = /^(index|middle|ring|pinky|thumb).*_r\./;
const partClip = (clip, re) => { const c = clip.clone(); c.tracks = c.tracks.filter(t => re.test(t.name)); return c; };
function clothify(m, cloth) {
  m.onBeforeCompile = sh => {
    sh.uniforms.uCloth = { value: cloth };
    sh.fragmentShader = 'uniform vec3 uCloth;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      float hwL = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)), hwG = smoothstep(0.0, 0.22, (diffuseColor.g - max(diffuseColor.r, diffuseColor.b)) / (hwL + 0.01));
      diffuseColor.rgb = mix(diffuseColor.rgb * 1.35, uCloth * hwL * 7.0, hwG);`);
  };
  m.customProgramCacheKey = () => 'ranger';
}
function dressRanger(g) {
  const u = g.userData, src = rangers[Math.round(u.hue) % 2];
  if (!src || u.mixer) return;
  const body = SkeletonUtils.clone(src.scene), old = [...g.children.filter(c => !c.isSprite)];
  body.scale.setScalar(1.08);
  // every player gets their own cloth colour; leather and metal keep theirs
  const cloth = new THREE.Color().setHSL(u.hue / 360, 0.42, 0.3), mats = new Map();
  let shoulder = null;
  body.traverse(o => {
    if (!o.isMesh) return;
    if (/Pauldron/i.test(o.name)) shoulder = o;
    if (/Beard/.test(o.name)) o.visible = Math.round(u.hue) % 3 !== 0;
    if (!mats.has(o.material)) {
      const m = o.material.clone(); m.envMapIntensity = 1.3;
      const seed = Math.round(u.hue);
      if (m.name === 'MI_Skin') m.color.set(SKINS[(seed >> 1) % SKINS.length]);
      if (m.name === 'MI_Hair') m.color.set(HAIRS[(seed * 7 >> 2) % HAIRS.length]);
      if (/Skin|Eyes|Hair/.test(m.name)) { m.emissive.copy(m.color); m.emissiveMap = m.map; m.emissiveIntensity = FACE_FILL; }   // soft fill so faces read inside the hood
      if (m.name === 'MI_Ranger') clothify(m, cloth);
      faceMats.add(m); mats.set(o.material, m);
    }
    o.material = mats.get(o.material);
  });
  const mixer = new THREE.AnimationMixer(body), actions = {};
  for (const [k, n] of Object.entries(PLAYER_CLIPS)) actions[k] = mixer.clipAction(findClip(src.animations, n));
  for (const k of ['death', 'roll']) { actions[k].setLoop(THREE.LoopOnce); actions[k].clampWhenFinished = true; }
  const strikeClip = findClip(src.animations, 'Sword_Attack');
  // these sit on top of the legs: a heavy weight makes them win on the bones they touch
  const strike = mixer.clipAction(partClip(strikeClip, UPPER)); strike.setLoop(THREE.LoopOnce); strike.clampWhenFinished = true;
  const flinch = mixer.clipAction(partClip(findClip(src.animations, 'Hit_Chest'), UPPER)); flinch.setLoop(THREE.LoopOnce);
  const gripClip = partClip(strikeClip, GRIP); gripClip.name = 'grip';
  const grip = mixer.clipAction(gripClip); grip.play(); grip.paused = true; grip.setEffectiveWeight(30);
  actions.idle.play();
  // weapons in the right hand
  const hold = new THREE.Group(); hold.scale.setScalar(1 / 1.08);
  hold.position.set(...HOLD.pos); hold.rotation.set(...HOLD.rot);
  hold.add(u.sword, u.axe); body.getObjectByName('hand_r').add(hold);
  u.sword.position.z = 0; u.axe.position.z = -0.12;
  if (shoulder) { shoulder.visible = u.armor.visible; u.armor = shoulder; }     // the steel shoulder plate shows when you wear armour
  // leather rucksack on the back, moving with the chest
  const sack = makeRucksack(), chest = body.getObjectByName('spine_03'), at = new THREE.Vector3(0, chest.getWorldPosition(new THREE.Vector3()).y / 1.08 + 0.02, 0);
  body.updateMatrixWorld(true);
  sack.position.set(0, at.y, SACK_Z[Math.round(u.hue) % 2]); const place = new THREE.Matrix4().multiplyMatrices(chest.matrixWorld.clone().invert(), body.matrixWorld);
  sack.updateMatrix(); sack.applyMatrix4(place); chest.add(sack); u.sack = sack;
  for (const m of sackMaterials()) faceMats.add(m);
  for (const c of old) g.remove(c);
  const tag = g.children.find(c => c.isSprite); if (tag) tag.position.y = 2.35;
  g.add(body);
  Object.assign(u, { mixer, actions, current: 'idle', body, strike, flinch, strikeW: 0, strikeT: 0, flinchT: 0, speed: 0 });
}
const SACK_Z = [-0.1, -0.13];
const HOLD = { pos: [-0.03, 0.085, 0], rot: [0, 0, 0] };
const FACE_FILL = 0.3, faceMats = new Set();
const SKINS = [0xffffff, 0xe6bfa4, 0xd0a080, 0xaa7a5c, 0x8c6048], HAIRS = [0x2a1c14, 0x4d3220, 0x7a3f1e, 0x9a7a48, 0x8a8680, 0x15110f];
// which movement suits what the player is doing
function playerState(moving) {
  if (mv.swimming) return moving ? 'swim' : 'tread';
  if (mv.rollT > 0) return 'roll';
  if (mv.climb || (!mv.grounded && (mv.yOff > 0.25 || mv.vy > 1))) return 'jump';
  if (mv.slideT > 0) return 'crouch';
  if (mv.crouch) return moving ? 'sneak' : 'crouch';
  return !moving ? 'idle' : mv.sprint ? 'sprint' : 'jog';
}
function animateRanger(g, state, speed, dt) {
  const u = g.userData;
  if (state === 'jog' && speed < 2.6) state = 'walk';
  playState(u, state, state === 'roll' || state === 'jump' ? 0.08 : 0.18);
  u.speed += (speed - u.speed) * Math.min(1, dt * 10);
  const a = u.actions[state];
  a.timeScale = CLIP_SPEED[state] ? Math.min(1.9, Math.max(0.6, u.speed / CLIP_SPEED[state])) : state === 'roll' ? a.getClip().duration / 0.62 : 1;
  if (u.swing > 0) { u.swing = 0; u.strikeT = 0.62; u.strike.reset(); u.strike.time = 0.12; u.strike.timeScale = 1.9; u.strike.play(); }
  if (u.ouch) { u.ouch = false; u.flinchT = 0.3; u.flinch.reset().play(); }
  u.strikeT = state === 'death' ? 0 : u.strikeT - dt; u.flinchT -= dt;
  const fade = (t, d) => t > d ? 1 : Math.max(0, t / d);
  u.strike.setEffectiveWeight(30 * fade(u.strikeT, 0.16) ** 2); u.flinch.setEffectiveWeight(u.strikeT > 0 ? 0 : 3 * fade(u.flinchT, 0.15));
  const swim = state === 'swim' || state === 'tread';
  u.body.position.y += ((state === 'swim' ? SWIM_LIFT : 0) - u.body.position.y) * Math.min(1, dt * 8);
  u.mixer.update(dt);
}
const SWIM_LIFT = 1.15;
const findClip = (anims, name) => anims.find(a => a.name === name || a.name.endsWith('|' + name));

function makeModelMonster(type) {
  const src = models[type], d = MODEL_DEFS[type];
  const g = new THREE.Group();
  const body = SkeletonUtils.clone(src.scene);
  body.scale.setScalar(src.scale); body.position.y = src.lift;
  g.add(body);
  const mixer = new THREE.AnimationMixer(body);
  const actions = {};
  for (const [state, name] of Object.entries(d.clips)) {
    const clip = findClip(src.animations, name); if (!clip) continue;
    actions[state] = mixer.clipAction(clip);
    if (state === 'attack' || state === 'death') { actions[state].setLoop(THREE.LoopOnce); actions[state].clampWhenFinished = true; }
  }
  (actions.idle || Object.values(actions)[0])?.play();
  return { g, mixer, actions, current: actions.idle ? 'idle' : null, body };
}
function playState(u, state, fade = 0.2) {
  if (!u.actions?.[state] || u.current === state) return;
  const next = u.actions[state], prev = u.actions[u.current];
  next.reset().play();
  if (prev) next.crossFadeFrom(prev, fade, false);
  u.current = state;
}

function makeMonster(type) {
  const def = MONSTERS[type];
  if (models[type]) {
    const { g, mixer, actions, current, body } = makeModelMonster(type);
    const bar = hpBar(Math.max(1, def.size * 0.9));
    bar.position.y = MODEL_DEFS[type].height + 0.4;
    g.add(bar);
    if (def.boss) { const l = label('OGRE KING', '#f1c40f'); l.position.y = bar.position.y + 0.8; l.scale.set(5, 1.25, 1); g.add(l); }
    g.userData = { bar, parts: { legs: [] }, flash: 0, mixer, actions, current, body, procedural: !!MODEL_DEFS[type].procedural, baseLift: body.position.y, run: 0,
      rig: MODEL_DEFS[type].rig ? Object.fromEntries(Object.keys(OGRE_JOINTS).map(n => [n, body.getObjectByName('rig_' + n)])) : null };
    scene.add(g);
    return g;
  }
  // fallback: simple shapes until the model file has loaded
  const g = new THREE.Group();
  const eye = glow(type === 'witch' ? 0x7dff4a : 0xff2a1a);
  const parts = { legs: [] };
  if (type === 'barkling') { const b = makeBarkling(barkMat); g.add(b); parts.legs = b.userData.legs; }
  if (type === 'wolf') {
    const fur = M(0x46464c, { roughness: 1 });
    g.add(mesh(new THREE.CapsuleGeometry(0.36, 1.0, 4, 10).rotateX(Math.PI / 2), fur, 0, 0.95, 0));
    g.add(mesh(new THREE.SphereGeometry(0.3, 12, 10), fur, 0, 1.25, 0.95));
    g.add(mesh(new THREE.ConeGeometry(0.15, 0.5, 8).rotateX(Math.PI / 2), M(0x2e2e33), 0, 1.15, 1.35));
    g.add(mesh(new THREE.ConeGeometry(0.09, 0.3, 4), fur, -0.15, 1.55, 0.9), mesh(new THREE.ConeGeometry(0.09, 0.3, 4), fur, 0.15, 1.55, 0.9));
    g.add(mesh(new THREE.SphereGeometry(0.05), eye, -0.12, 1.32, 1.18), mesh(new THREE.SphereGeometry(0.05), eye, 0.12, 1.32, 1.18));
    const tail = mesh(new THREE.ConeGeometry(0.12, 0.8, 8), fur, 0, 1.05, -0.95); tail.rotation.x = -2.2; g.add(tail);
    for (const [x, z] of [[-0.22, 0.5], [0.22, 0.5], [-0.22, -0.5], [0.22, -0.5]]) {
      const l = mesh(new THREE.CapsuleGeometry(0.08, 0.5, 3, 6), fur, x, 0.35, z); g.add(l); parts.legs.push(l);
    }
  } else if (type === 'goblin' || type === 'troll' || type === 'ogre') {
    const skin = M(type === 'goblin' ? 0x5e7c31 : type === 'troll' ? 0x5f6b52 : 0x7d5f44, { roughness: 0.85 });
    const s = def.size;
    const inner = new THREE.Group(); inner.scale.setScalar(s); g.add(inner);
    inner.add(mesh(new THREE.CapsuleGeometry(0.4, 0.35, 4, 10), skin, 0, 1.05, 0));
    inner.add(mesh(new THREE.CylinderGeometry(0.44, 0.48, 0.35, 12), M(type === 'goblin' ? 0x4a301a : 0x3d2b1f, { roughness: 1 }), 0, 0.7, 0));
    inner.add(mesh(new THREE.SphereGeometry(0.32, 14, 12), skin, 0, 1.7, 0.08));
    inner.add(mesh(new THREE.SphereGeometry(0.05), eye, -0.11, 1.76, 0.36), mesh(new THREE.SphereGeometry(0.05), eye, 0.11, 1.76, 0.36));
    if (type === 'goblin') {
      const ear = new THREE.ConeGeometry(0.09, 0.5, 6);
      const e1 = mesh(ear, skin, -0.4, 1.75, 0); e1.rotation.z = 1.3;
      const e2 = mesh(ear, skin, 0.4, 1.75, 0); e2.rotation.z = -1.3; inner.add(e1, e2);
      inner.add(mesh(new THREE.BoxGeometry(0.04, 0.04, 0.6), M(0x888888, { metalness: 0.8, roughness: 0.4 }), 0.5, 0.8, 0.4));
    } else {
      inner.add(mesh(new THREE.ConeGeometry(0.06, 0.2, 6), M(0xe8e0c8), -0.12, 1.5, 0.36).rotateX(-2.8));
      inner.add(mesh(new THREE.ConeGeometry(0.06, 0.2, 6), M(0xe8e0c8), 0.12, 1.5, 0.36).rotateX(-2.8));
      const club = mesh(new THREE.CylinderGeometry(0.14, 0.06, 1.1, 8), M(0x5b3a1e, { roughness: 1 }), 0.55, 0.6, 0.35); club.rotation.x = 1.0; inner.add(club);
    }
    if (type === 'ogre') inner.add(mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.2, 8, 1, true), M(0xf1c40f, { metalness: 1, roughness: 0.25, side: THREE.DoubleSide }), 0, 2.02, 0.08));
    for (const x of [-0.22, 0.22]) { const l = mesh(new THREE.CapsuleGeometry(0.13, 0.35, 3, 8), skin, x, 0.3, 0); inner.add(l); parts.legs.push(l); }
    for (const x of [-0.55, 0.55]) inner.add(mesh(new THREE.CapsuleGeometry(0.12, 0.6, 3, 8), skin, x, 1.0, 0));
  } else if (type === 'witch') {
    const robe = M(0x2d1745, { roughness: 1, side: THREE.DoubleSide });
    parts.float = true;
    g.add(mesh(new THREE.ConeGeometry(0.55, 1.6, 16, 1, true), robe, 0, 0.9, 0));
    g.add(mesh(new THREE.SphereGeometry(0.26, 14, 12), M(0x8fae70), 0, 1.85, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.04, 20), M(0x151515), 0, 2.05, 0));
    const hat = mesh(new THREE.ConeGeometry(0.26, 0.85, 14), M(0x151515), 0, 2.45, -0.05); hat.rotation.x = -0.25; g.add(hat);
    g.add(mesh(new THREE.SphereGeometry(0.045), eye, -0.09, 1.9, 0.23), mesh(new THREE.SphereGeometry(0.045), eye, 0.09, 1.9, 0.23));
    const orb = mesh(new THREE.SphereGeometry(0.12), glow(0x7dff4a), 0.5, 1.3, 0.3); orb.add(new THREE.PointLight(0x7dff4a, 1.2, 6)); g.add(orb);
  }
  const bar = hpBar(Math.max(1, def.size * 0.9));
  bar.position.y = (type === 'wolf' ? 2.0 : type === 'barkling' ? 1.6 : 2.3 * def.size) + 0.3;
  if (type === 'witch') bar.position.y = 3.1;
  g.add(bar);
  if (def.boss) { const l = label('OGRE KING', '#f1c40f'); l.position.y = bar.position.y + 0.8; l.scale.set(5, 1.25, 1); g.add(l); }
  g.userData = { bar, parts, flash: 0 };
  scene.add(g);
  return g;
}

// ---------- trees & rocks (instanced for performance) ----------
const MAX_RES = 1400;
function jitter(geo, amt) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + (Math.random() - 0.5) * amt, p.getY(i) + (Math.random() - 0.5) * amt, p.getZ(i) + (Math.random() - 0.5) * amt);
  geo.computeVertexNormals(); return geo;
}
const pineFoliageGeo = mergeGeometries(Array.from({ length: 8 }, (_, i) => jitter(new THREE.ConeGeometry(2.5 - i * 0.29, 2.2, 16, 3, true).rotateY(i * 0.7).translate(0, 3.4 + i * 1.15, 0), 0.32)));
const pineTrunkGeo = new THREE.CylinderGeometry(0.12, 0.42, 9.5, 10).translate(0, 4.75, 0);
const oakFoliageGeo = mergeGeometries([[0, 4.6, 0, 1.9], [1.2, 4.0, 0.4, 1.4], [-1.1, 4.2, -0.3, 1.5], [0.2, 5.6, -0.6, 1.3], [-0.4, 4.0, 1.1, 1.3]]
  .concat([[0.9, 5.2, 0.9, 1.1], [-1.0, 5.0, 0.8, 1.0], [1.0, 4.8, -1.0, 1.1]])
  .map(([x, y, z, r]) => jitter(new THREE.IcosahedronGeometry(r, 3).translate(x, y, z), 0.5)));
const oakTrunkGeo = new THREE.CylinderGeometry(0.28, 0.5, 4.2, 8).translate(0, 2.1, 0);
const fernGeo = mergeGeometries(Array.from({ length: 9 }, (_, i) => {
  const g = new THREE.ConeGeometry(0.16, 1.5, 4).scale(1, 1, 0.25).translate(0, 0.75, 0);
  g.rotateX(0.75 + (i % 3) * 0.12); g.rotateY(i / 9 * Math.PI * 2 + (i % 2) * 0.2); return g;
}));
{ const n = fernGeo.attributes.normal; for (let i = 0; i < n.count; i++) { n.setXYZ(i, n.getX(i) * 0.3, 1, n.getZ(i) * 0.3); } fernGeo.normalizeNormals?.(); }
const fernMat = new THREE.MeshStandardMaterial({ color: 0x4f7d34, roughness: 0.9, side: THREE.DoubleSide });
fernMat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);'); };
const rockGeo = jitter(new THREE.IcosahedronGeometry(1.1, 1), 0.45).scale(1, 0.7, 1).translate(0, 0.35, 0);
const barkMat = new THREE.MeshStandardMaterial({ map: barkPhoto, normalMap: barkNrm, roughness: 1 });
const pineMat = new THREE.MeshStandardMaterial({ color: 0x263f26, roughness: 0.95, side: THREE.DoubleSide, map: (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#7a8f6a'; x.fillRect(0, 0, 128, 128); for (let i = 0; i < 1400; i++) { x.strokeStyle = `hsl(${95 + Math.random() * 30},${25 + Math.random() * 25}%,${20 + Math.random() * 45}%)`; x.lineWidth = 1; const a = Math.random() * 128, b = Math.random() * 128; x.beginPath(); x.moveTo(a, b); x.lineTo(a + (Math.random() - 0.5) * 10, b + 6 + Math.random() * 8); x.stroke(); } const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4, 2); t.colorSpace = THREE.SRGBColorSpace; return t; })() });
const oakMat = new THREE.MeshStandardMaterial({ color: 0x4a6a2c, roughness: 0.95, map: pineMat.map });
const rockMat = new THREE.MeshStandardMaterial({ map: rockPhoto, normalMap: rockNrm, normalScale: new THREE.Vector2(1.5, 1.5), roughness: 0.9 });
function inst(geo, mat) { const m = new THREE.InstancedMesh(geo, mat, MAX_RES); m.count = 0; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; scene.add(m); return m; }
const SPRUCE = treeSet('spruce'), SCOTS = treeSet('pine'), BIRCH = treeSet('birch');
const IM = { pineT: inst(SPRUCE.trunk, SPRUCE.bark), pineF: inst(SPRUCE.leaf, SPRUCE.mat), scotsT: inst(SCOTS.trunk, SCOTS.bark), scotsF: inst(SCOTS.leaf, SCOTS.mat),
  oakT: inst(BIRCH.trunk, BIRCH.bark), oakF: inst(BIRCH.leaf, BIRCH.mat), rock: inst(rockGeo, rockMat), fern: inst(fernGeo, fernMat) };
const resData = new Map(), resSlots = new Map();
const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3(), tmpP = new THREE.Vector3(), tmpC = new THREE.Color();
function resMatrix(r, extraTilt = 0) {
  tmpQ.setFromEuler(new THREE.Euler(extraTilt, r.id * 2.399, extraTilt * 0.5));
  tmpS.setScalar(r.gone ? 0 : r.s); tmpP.set(r.x, height(r.x, r.z) - 0.15, r.z);
  return tmpM.compose(tmpP, tmpQ, tmpS);
}
function addRes(r) {
  resData.set(r.id, r);
  const keys = r.type === 'rock' ? ['rock'] : r.type === 'fern' ? ['fern'] : (r.id % 3 === 0 ? ['oakT', 'oakF'] : r.id % 3 === 1 ? ['pineT', 'pineF'] : ['scotsT', 'scotsF']);
  const slot = { keys, idx: [] };
  for (const k of keys) {
    const im = IM[k], i = im.count++;
    im.setMatrixAt(i, resMatrix(r));
    if (scanned[k]) tmpC.setScalar(0.85 + (r.id % 7) / 50); else tmpC.setHSL(k === 'rock' ? 0 : k === 'fern' ? 0.26 + (r.id % 5) * 0.015 : 0.28 + (r.id % 7) * 0.012, k === 'rock' ? 0 : 0.25, k.endsWith('F') || k === 'fern' ? 0.75 + (r.id % 5) * 0.06 : 0.85 + (r.id % 4) * 0.05);
    if (k.endsWith('T')) tmpC.set(k === 'oakT' ? 0xfff8eb : k === 'pineT' ? 0x796859 : 0xa16e50);
    if (k.endsWith('F')) { // V3 biome foliage: autumn golds and reds, grim haunted woods, dark highland pines
      const b = biome(r.x, r.z);
      if (b === 'autumn' && k === 'oakF') tmpC.setHSL(0.04 + (r.id % 5) * 0.02, 0.6, 0.55 + (r.id % 3) * 0.06);
      else if (b === 'haunted') tmpC.setHSL(0.3, 0.12, 0.42);
      else if (b === 'pine') tmpC.multiplyScalar(0.85);
    }
    im.setColorAt(i, tmpC);
    slot.idx.push(i);
    im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
  }
  resSlots.set(r.id, slot);
}
function refreshRes(id, tilt = 0) {
  const r = resData.get(id), slot = resSlots.get(id); if (!r || !slot) return;
  slot.keys.forEach((k, j) => { IM[k].setMatrixAt(slot.idx[j], resMatrix(r, tilt)); IM[k].instanceMatrix.needsUpdate = true; });
}
const shaking = new Map();

// ---------- scanned assets (Poly Haven, CC0): real rocks, ferns, stumps, logs + forest sky light ----------
const envMats = new Set();
let envTex = null;
new RGBELoader().load('textures/mossy_forest_1k.hdr', t => {
  const pm = new THREE.PMREMGenerator(renderer);
  envTex = pm.fromEquirectangular(t).texture; t.dispose(); pm.dispose();
  scene.environment = envTex;
});
function collectEnvMats() { scene.traverse(o => { if (o.material && !o.material.isShaderMaterial && !o.material.isPointsMaterial && !o.material.isLineBasicMaterial && !o.material.isSpriteMaterial) envMats.add(o.material); }); }
setInterval(() => { collectEnvMats(); envMats.delete(grassMat); }, 2000);
const scanLoader = new GLTFLoader();
function loadScan(name, cb) { scanLoader.load(`models/${name}/${name}.gltf`, g => {
  const meshes = {}; g.scene.traverse(o => { if (o.isMesh) meshes[o.name] = o; }); cb(meshes);
}, undefined, e => console.warn('scan failed', name, e)); }
// centre a scanned mesh on x/z, sit its base on y=0 and scale it to a target width
function prepScan(mesh, width, sink = 0) {
  const geo = mesh.geometry.clone(); geo.computeBoundingBox();
  const b = geo.boundingBox, c = b.getCenter(new THREE.Vector3()), sz = b.getSize(new THREE.Vector3());
  geo.translate(-c.x, -b.min.y - sink * sz.y, -c.z);
  const k = width / Math.max(sz.x, sz.z); geo.scale(k, k, k);
  const mat = mesh.material; mat.side = THREE.DoubleSide; mat.envMapIntensity = 1;
  return { geo, mat };
}
function swapInstanced(im, geo, mat, light = 0.85) {
  im.geometry = geo; im.material = mat;
  for (let i = 0; i < im.count; i++) im.setColorAt(i, tmpC.setScalar(light + ((i * 37) % 10) / 70));
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
}
const scanned = {};
loadScan('rock_moss_set_01', m => {
  const r = prepScan(m.rock_moss_set_01_rock03, 2.3, 0.08);
  scanned.rock = true; swapInstanced(IM.rock, r.geo, r.mat, 0.9);
});
loadScan('fern_02', m => {
  const big = prepScan(m.fern_02_b, 1.9), small = prepScan(m.fern_02_a, 1.4);
  big.mat.alphaTest = Math.max(big.mat.alphaTest || 0, 0.5);
  scanned.fern = true; swapInstanced(IM.fern, big.geo, big.mat, 0.9);
  decoFerns.geometry = small.geo; decoFerns.material = big.mat;
  for (let i = 0; i < decoFerns.count; i++) decoFerns.setColorAt(i, tmpC.setScalar(0.75 + ((i * 13) % 10) / 40));
  if (decoFerns.instanceColor) decoFerns.instanceColor.needsUpdate = true;
});
// fallen logs and stumps scattered through the forest (decoration, seeded so every player sees the same)
{
  let seed = 9173; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const spots = n => { const out = []; for (let i = 0; i < n * 20 && out.length < n; i++) {
    const x = (rnd() * 2 - 1) * (HALF - 30), z = (rnd() * 2 - 1) * (HALF - 30), h = height(x, z);
    if (h < waterAt(x, z) + 0.6 || h > 30 || Math.hypot(x, z) < 12 || reserved(x, z, 2)) continue;
    if (Math.abs(height(x + 1.5, z) - h) > 0.7 || fbm(x * 0.02 + 7, z * 0.02, 2) < 0.45) continue;
    out.push({ x, z, h, r: rnd() * 6.28, s: 0.8 + rnd() * 0.5 }); } return out; };
  const place = (name, n, width) => loadScan(name, m => {
    const { geo, mat } = prepScan(Object.values(m)[0], width, 0.12);
    const pts = spots(n), im = new THREE.InstancedMesh(geo, mat, pts.length);
    pts.forEach((p, i) => im.setMatrixAt(i, tmpM.compose(tmpP.set(p.x, p.h, p.z), tmpQ.setFromEuler(new THREE.Euler(0, p.r, 0)), tmpS.setScalar(p.s))));
    im.castShadow = HIGH; im.receiveShadow = true; scene.add(im);
  });
  place('tree_stump_01', HIGH ? 45 : 18, 1.6);
  place('dead_tree_trunk', HIGH ? 28 : 10, 5.5);
}

// ---------- grass (swaying in the wind) ----------
const GRASS = HIGH ? 60000 : 16000, GRASS_R = HIGH ? 70 : 50;
const grassUniforms = { uTime: { value: 0 }, uWind: { value: 0.3 } };
const grassMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, side: THREE.DoubleSide });
grassMat.onBeforeCompile = sh => {
  Object.assign(sh.uniforms, grassUniforms);
  sh.vertexShader = 'uniform float uTime; uniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
    float k = uv.y * uv.y;
    transformed.x += (sin(uTime * 2.3 + ip.x * 0.35 + ip.z * 0.2) * 0.5 + 0.6) * uWind * k * 0.35;
    transformed.z += cos(uTime * 1.7 + ip.z * 0.3) * uWind * k * 0.15;`);
  sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);').replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= 0.55 + 0.45 * vGrassH;')
    .replace('void main() {', 'varying float vGrassH;\nvoid main() {');
  sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying float vGrassH;\nvoid main() {\n vGrassH = uv.y;');
};
const bladeGeo = mergeGeometries(Array.from({ length: HIGH ? 7 : 4 }, (_, i) => {
  const len = 0.34 + ((i * 37) % 10) * 0.032, bend = 0.10 + ((i * 53) % 10) * 0.018, a = i * 2.4, r = 0.03 + (i % 3) * 0.05;
  const g = new THREE.PlaneGeometry(0.026, len, 1, 3).translate(0, len / 2, 0), p = g.attributes.position;
  for (let k = 0; k < p.count; k++) { const t = p.getY(k) / len; p.setX(k, p.getX(k) * (1 - t * 0.92)); p.setZ(k, bend * t * t); p.setY(k, p.getY(k) * (1 - 0.15 * t)); }
  g.rotateY(a).translate(Math.sin(a) * r, 0, Math.cos(a) * r);
  const n = g.attributes.normal; for (let k = 0; k < n.count; k++) n.setXYZ(k, 0, 1, 0);
  return g;
}));
const grass = new THREE.InstancedMesh(bladeGeo, grassMat, GRASS);
grass.frustumCulled = false; grass.receiveShadow = true; scene.add(grass);
// undergrowth near the player: ferns with red berries, pebbles and small stones
const UNDER = HIGH ? 2600 : 900, PEBBLES = HIGH ? 2500 : 800;
const deco = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.castShadow = HIGH; m.receiveShadow = true; m.count = 0; scene.add(m); return m; };
const decoFerns = deco(fernGeo, fernMat, UNDER);
const berryGeo = mergeGeometries([[0.25, 0.45, 0.2], [0.33, 0.5, 0.28], [0.2, 0.52, 0.32], [-0.3, 0.4, -0.2], [-0.24, 0.47, -0.3]].map(([x, y, z]) => new THREE.SphereGeometry(0.042, 8, 6).translate(x, y, z)));
const berries = deco(berryGeo, new THREE.MeshStandardMaterial({ color: 0xa3121b, roughness: 0.35 }), UNDER);
const pebbleGeo = jitter(new THREE.IcosahedronGeometry(0.16, 1), 0.07).scale(1, 0.55, 1);
const pebbleMat = rockMat.clone(); pebbleMat.color.setRGB(2.3, 2.25, 2.1);
const pebbles = deco(pebbleGeo, pebbleMat, PEBBLES);
function placeUnder(cx, cz) {
  const e = new THREE.Euler(), c = new THREE.Color();
  let nf = 0, np = 0;
  for (let i = 0; i < (UNDER + PEBBLES) * 3 && (nf < UNDER || np < PEBBLES); i++) {
    const x = cx + (Math.random() * 2 - 1) * GRASS_R, z = cz + (Math.random() * 2 - 1) * GRASS_R;
    const h = height(x, z);
    if (h < waterAt(x, z) + 0.3 || h > 34 || reserved(x, z, -0.6)) continue;
    const steep = Math.abs(height(x + 0.8, z) - h) > 0.55;
    if (!steep && nf < UNDER && fbm(x * 0.07 + 30, z * 0.07, 2) > 0.5) {
      const s = 0.6 + Math.random() * 0.7;
      tmpM.compose(tmpP.set(x, h - 0.05, z), tmpQ.setFromEuler(e.set(0, Math.random() * 6.3, 0)), tmpS.setScalar(s));
      decoFerns.setMatrixAt(nf, tmpM); decoFerns.setColorAt(nf, c.setHSL(0.24 + Math.random() * 0.06, 0.4, 0.6 + Math.random() * 0.25));
      berries.setMatrixAt(nf, Math.random() < 0.1 ? tmpM : tmpM.clone().scale(tmpS.setScalar(0)));
      nf++;
    } else if (np < PEBBLES && (steep || fbm(x * 0.1 - 40, z * 0.1, 2) > 0.52)) {
      tmpM.compose(tmpP.set(x, h - 0.03, z), tmpQ.setFromEuler(e.set(Math.random(), Math.random() * 6.3, Math.random())), tmpS.setScalar(0.5 + Math.random() * Math.random() * 3));
      pebbles.setMatrixAt(np++, tmpM);
    }
  }
  decoFerns.count = berries.count = nf; pebbles.count = np;
  for (const m of [decoFerns, berries, pebbles]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
}

let grassCenter = null;
function placeGrass(cx, cz) {
  placeUnder(cx, cz);
  grassCenter = { x: cx, z: cz };
  const e = new THREE.Euler(), c = new THREE.Color();
  let n = 0;
  for (let i = 0; i < GRASS * 1.6 && n < GRASS; i++) {
    const x = cx + (Math.random() * 2 - 1) * GRASS_R, z = cz + (Math.random() * 2 - 1) * GRASS_R;
    const h = height(x, z);
    if (h < waterAt(x, z) + 0.5 || h > 30 || reserved(x, z, -0.6)) continue;
    if (Math.abs(height(x + 0.8, z) - h) > 0.55) continue;
    const dens = fbm(x * 0.04, z * 0.04, 3); if (dens < 0.42 || fbm(x * 0.23 + 17, z * 0.23, 2) > 0.62) continue;
    e.set((Math.random() - 0.5) * 0.4, Math.random() * Math.PI, (Math.random() - 0.5) * 0.4);
    const tall = Math.random() < 0.25 ? 1.8 : 1;
    { const w = 1 + Math.random() * 0.8; tmpS.set(w, (0.6 + Math.random() * 0.9 * dens * 1.6) * tall, w); }
    tmpM.compose(tmpP.set(x, h - 0.05, z), tmpQ.setFromEuler(e), tmpS);
    grass.setMatrixAt(n, tmpM);
    if (Math.random() < 0.3) c.setHSL(0.11 + Math.random() * 0.03, 0.34, 0.24 + Math.random() * 0.12); // dry straw
    else c.setHSL(0.19 + Math.random() * 0.05, 0.32 + Math.random() * 0.14, 0.12 + Math.random() * 0.1);
    grass.setColorAt(n++, c);
  }
  grass.count = n;
  grass.instanceMatrix.needsUpdate = true; grass.instanceColor.needsUpdate = true;
}

// ---------- builds ----------
const buildMeshes = new Map(); const buildData = new Map();
function addBuild(b) {
  const g = new THREE.Group();
  if (b.type === 'campfire') {
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; g.add(mesh(new THREE.DodecahedronGeometry(0.25), rockMat, Math.cos(a) * 0.8, 0.12, Math.sin(a) * 0.8)); }
    for (let i = 0; i < 4; i++) { const l = mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.3, 6), barkMat, 0, 0.35, 0); l.rotation.set(1.1, i * Math.PI / 2, 0); g.add(l); }
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.3, 10), new THREE.MeshBasicMaterial({ color: 0xff8a1f, transparent: true, opacity: 0.85 }));
    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.9, 10), new THREE.MeshBasicMaterial({ color: 0xffe08a }));
    flame.position.y = 0.8; inner.position.y = 0.6; g.add(flame, inner);
    const light = new THREE.PointLight(0xff8a2a, 6, 22, 1.4); light.position.y = 1.5; light.castShadow = HIGH; g.add(light);
    g.userData = { flame, light };
  } else if (b.type === 'shelter') {
    // A-frame lean-to: two sloped roofs on posts, a log back wall and a floor
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x8d6a3f, roughness: 1 });
    for (const side of [-1, 1]) {
      const roof = mesh(new THREE.BoxGeometry(1.6, 0.12, 3.2), roofMat, side * 0.62, 1.65, 0); roof.rotation.z = side * -0.75; g.add(roof);
      for (const z of [-1.4, 1.4]) g.add(mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.2, 6), barkMat, side * 1.1, 1.1, z));
    }
    for (let i = 0; i < 6; i++) g.add(mesh(new THREE.CylinderGeometry(0.11, 0.11, 2.1, 6).rotateZ(Math.PI / 2), barkMat, 0, 0.15 + i * 0.3 * (1 - i * 0.08), -1.55));
    g.add(mesh(new THREE.BoxGeometry(2.2, 0.06, 3), M(0x6e5434, { roughness: 1 }), 0, 0.03, 0));
    g.rotation.y = b.ry;
  } else {
    for (let i = -2; i <= 2; i++) g.add(mesh(new THREE.CylinderGeometry(0.2, 0.22, 2.6 + (i % 2) * 0.2, 7), barkMat, i * 0.42, 1.3, 0));
    g.add(mesh(new THREE.BoxGeometry(2.3, 0.15, 0.12), barkMat, 0, 1.7, 0.22));
    g.add(mesh(new THREE.BoxGeometry(2.3, 0.15, 0.12), barkMat, 0, 0.7, 0.22));
    g.rotation.y = b.ry + Math.PI / 2;
  }
  g.traverse(o => { o.receiveShadow = true; });
  g.position.set(b.x, height(b.x, b.z), b.z);
  scene.add(g); buildMeshes.set(b.id, g); buildData.set(b.id, b);
}

// ---------- particles ----------
const particles = [];
const partGeo = new THREE.BoxGeometry(0.12, 0.12, 0.12);
function burst(x, y, z, color, n = 10, speed = 5) {
  for (let i = 0; i < n; i++) {
    const p = new THREE.Mesh(partGeo, new THREE.MeshBasicMaterial({ color, transparent: true }));
    p.position.set(x, y, z);
    p.userData = { v: new THREE.Vector3((Math.random() - 0.5) * speed, Math.random() * speed, (Math.random() - 0.5) * speed), life: 0.8 };
    scene.add(p); particles.push(p);
  }
}

// ---------- weather effects ----------
const BOX = 60, BOXH = 40;
const RAIN_N = HIGH ? 9000 : 3500;
const rainPos = new Float32Array(RAIN_N * 6);
for (let i = 0; i < RAIN_N; i++) { const x = (Math.random() - 0.5) * BOX * 2, y = Math.random() * BOXH, z = (Math.random() - 0.5) * BOX * 2; rainPos.set([x, y, z, x, y - 0.7, z], i * 6); }
const rainGeo = new THREE.BufferGeometry(); rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0xaebfcc, transparent: true, opacity: 0.45 }));
rain.frustumCulled = false; scene.add(rain);
function flakes(n, color, size) {
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) pos.set([(Math.random() - 0.5) * BOX * 2, Math.random() * BOXH, (Math.random() - 0.5) * BOX * 2], i * 3);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ color, size, transparent: true, opacity: 0.9, depthWrite: false }));
  p.frustumCulled = false; scene.add(p); return p;
}
const snow = flakes(HIGH ? 7000 : 2500, 0xffffff, 0.16);
const sand = flakes(HIGH ? 9000 : 3000, 0xc79a5b, 0.12);
let boltMesh = null, boltT = 0;
function lightningStrike(x, z) {
  const y0 = height(x, z), pts = [];
  let px = x, pz = z;
  for (let y = 120; y > y0; y -= 6) { pts.push(new THREE.Vector3(px, y, pz)); px += (Math.random() - 0.5) * 5; pz += (Math.random() - 0.5) * 5; }
  pts.push(new THREE.Vector3(x, y0, z));
  if (boltMesh) scene.remove(boltMesh);
  boltMesh = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xeef4ff, fog: false }));
  scene.add(boltMesh); boltT = 0.35;
  burst(x, y0 + 0.5, z, 0xffffcc, 25, 9);
  const d = Math.hypot(x - myState.x, z - myState.z);
  setTimeout(() => audio.thunder(Math.max(0.15, 1 - d / 120)), d * 6);
}

// ---------- audio (generated, no files) ----------
const audio = (() => {
  let ctx, rainG, windG, windF;
  function noise() {
    const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.start(); return s;
  }
  return {
    start() {
      if (ctx) return;
      try { ctx = new AudioContext(); } catch { return; }
      const r = noise(), rf = ctx.createBiquadFilter(); rf.type = 'highpass'; rf.frequency.value = 900;
      rainG = ctx.createGain(); rainG.gain.value = 0; r.connect(rf).connect(rainG).connect(ctx.destination);
      const w = noise(); windF = ctx.createBiquadFilter(); windF.type = 'bandpass'; windF.frequency.value = 350; windF.Q.value = 0.8;
      windG = ctx.createGain(); windG.gain.value = 0; w.connect(windF).connect(windG).connect(ctx.destination);
    },
    set(rainAmt, windAmt, t) {
      if (!ctx) return;
      rainG.gain.setTargetAtTime(rainAmt * 0.22, ctx.currentTime, 0.5);
      windG.gain.setTargetAtTime(Math.min(1, windAmt / 3) * 0.35, ctx.currentTime, 0.5);
      windF.frequency.setTargetAtTime(250 + Math.sin(t * 0.7) * 120 + windAmt * 60, ctx.currentTime, 0.3);
    },
    bell(vol) {   // the uneven partials of a cast bronze bell
      if (!ctx) return; const t = ctx.currentTime;
      for (const [f, a, d] of [[82, .5, 7], [164, .6, 5.5], [197, .45, 4.5], [246, .3, 3.4], [329, .35, 2.8], [493, .16, 1.8], [662, .1, 1.1], [905, .07, .6]]) {
        const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = f * (1 + (Math.random() - .5) * .002);
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a * vol * .22, t + .006); g.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + d + .1);
      }
    },
    thunder(vol) {
      if (!ctx) return;
      const s = noise(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      f.type = 'lowpass'; f.frequency.value = 180;
      g.gain.setValueAtTime(vol, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 3.5);
      s.connect(f).connect(g).connect(ctx.destination); s.stop(ctx.currentTime + 3.6);
    },
  };
})();

// ---------- networking ----------
let ws, myId = 0, me = null;
const others = new Map(), mons = new Map(), boltMeshes = new Map();
let serverClock = 0, serverDay = 1, lastState = null;
const dying = [];
let weather = { type: 'clear', prev: 'clear', blend: 1, wind: 0 };
const myState = { x: 0, z: 0, ry: 0, hp: 100, maxHp: 100, dead: false, warmth: 100, wet: 0, sick: 0 };

function connect(name) {
  ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host);
  ws.onopen = () => ws.send(JSON.stringify({ t: 'join', name }));
  ws.onclose = () => { log('Lost connection to the server.'); banner('Disconnected'); };
  ws.onmessage = e => handle(JSON.parse(e.data));
}
const send = m => ws && ws.readyState === 1 && ws.send(JSON.stringify(m));

function handle(m) {
  switch (m.t) {
    case 'welcome': myId = m.id; m.resources.forEach(addRes); m.builds.forEach(addBuild); break;
    case 'state': applyState(m); break;
    case 'msg': log(m.text); if (m.big) banner(m.text); break;
    case 'res': {
      const r = resData.get(m.r.id); if (!r) break;
      Object.assign(r, m.r); refreshRes(r.id);
      if (m.r.gone) burst(r.x, height(r.x, r.z) + 1.5, r.z, ({ tree: 0x6b4423, rock: 0x888888, fern: 0x5f8f3a })[r.type], 16);
      break;
    }
    case 'chop': {
      const r = resData.get(m.id); if (!r) break;
      shaking.set(m.id, 0.25);
      burst(r.x, height(r.x, r.z) + 1.2, r.z, ({ tree: 0x8b5a2b, rock: 0x999999, fern: 0x6fa045 })[r.type], 5, 3);
      break;
    }
    case 'build': addBuild(m.b); break;
    case 'unbuild': { const g = buildMeshes.get(m.id); if (g) { scene.remove(g); burst(g.position.x, g.position.y + 1, g.position.z, 0x553311, 12); } buildMeshes.delete(m.id); buildData.delete(m.id); break; }
    case 'swing': { const p = m.id === myId ? me : others.get(m.id)?.mesh; if (p) p.userData.swing = 1; break; }
    case 'mswing': { const mm = mons.get(m.mid); if (mm) { mm.mesh.userData.lunge = 1; if (m.kind) mm.mesh.userData.atk = { kind: m.kind, t: 0 }; } break; }
    case 'hit': { const mm = mons.get(m.mid); if (mm) { mm.mesh.userData.flash = 0.15; burst(m.x, height(m.x, m.z) + 1.2, m.z, 0x8a0000, 8); } break; }
    case 'die': {
      const mm = mons.get(m.mid);
      if (mm) {
        mons.delete(m.mid);
        const u = mm.mesh.userData;
        if (u.actions?.death || u.procedural) { playState(u, 'death', 0.1); dying.push({ mesh: mm.mesh, t: 2.2 }); }
        else scene.remove(mm.mesh);
      }
      burst(m.x, height(m.x, m.z) + 1, m.z, 0x5a0a0a, 22, 7); break;
    }
    case 'ouch': if (me) me.userData.ouch = true; $('hurt').style.boxShadow = 'inset 0 0 160px rgba(200,0,0,0.7)'; setTimeout(() => $('hurt').style.boxShadow = 'inset 0 0 160px rgba(200,0,0,0)', 180); break;
    case 'respawn': myState.x = m.x; myState.z = m.z; mv.feet = undefined; mv.yOff = 0; mv.vy = 0; mv.climb = null; break;
    case 'quest': lastQuest = m.q; story.set(m.q); break;
    case 'bell': story.bell(m.n); break;
    case 'lightning': lightningStrike(m.x, m.z); break;
  }
}

function applyState(s) {
  serverClock = s.clock; serverDay = s.day; lastState = s; weather = s.weather;
  const seen = new Set();
  for (const p of s.players) {
    seen.add(p.id);
    if (p.id === myId) {
      if (!me) { me = makePlayer(p.color, p.name, true); myState.x = p.x; myState.z = p.z; }
      Object.assign(myState, { hp: p.hp, maxHp: p.maxHp, dead: p.dead, warmth: p.warmth, wet: p.wet, sick: p.sick });
      me.userData.sword.visible = p.sword; me.userData.axe.visible = !p.sword; me.userData.armor.visible = p.armor;
      me.userData.sack?.userData.fill(p.wood, p.stone, p.fibre);
      updateHud(p);
      continue;
    }
    let o = others.get(p.id);
    if (!o) { o = { mesh: makePlayer(p.color, p.name, false), x: p.x, z: p.z, ry: p.ry }; others.set(p.id, o); }
    Object.assign(o, { tx: p.x, tz: p.z, ty: p.y, tr: p.ry, anim: p.anim, pose: p.pose, dead: p.dead });
    o.mesh.visible = !p.dead || !!o.mesh.userData.mixer;
    o.mesh.userData.sword.visible = p.sword; o.mesh.userData.axe.visible = !p.sword; o.mesh.userData.armor.visible = p.armor;
    o.mesh.userData.sack?.userData.fill(p.wood, p.stone, p.fibre);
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
      g.add(new THREE.PointLight(0x7dff4a, 2, 8));
      scene.add(g); o = { mesh: g, x: b.x, z: b.z }; boltMeshes.set(b.id, o);
    }
    o.tx = b.x; o.tz = b.z;
  }
  for (const [id, o] of boltMeshes) if (!bseen.has(id)) { scene.remove(o.mesh); boltMeshes.delete(id); }
}

// ---------- HUD ----------
function updateHud(p) {
  $('hptext').textContent = Math.round(p.hp);
  $('warmval').textContent = Math.round(p.warmth); $('wetval').textContent = Math.round(p.wet); $('sickval').textContent = Math.round(p.sick);
  $('v-hp').classList.toggle('low', p.hp / p.maxHp < 0.3); $('v-warm').classList.toggle('low', p.warmth < 25);
  $('v-sick').classList.toggle('low', p.sick > 60); $('v-wet').classList.toggle('low', p.wet > 80);
  lastMe = p;
  $('hpbar').style.width = (p.hp / p.maxHp * 100) + '%';
  $('warmbar').style.width = p.warmth + '%';
  $('wetbar').style.width = p.wet + '%';
  $('sickbar').style.width = p.sick + '%';
  $('status').textContent = p.warmth <= 0 ? 'FREEZING TO DEATH' : p.sick > 70 ? 'Gravely ill' : p.sick > 40 ? 'Feverish' : p.warmth < 35 ? 'Shivering' : p.wet > 60 ? 'Soaked' : '';
  $('wood').textContent = p.wood; $('stone').textContent = p.stone; $('fibre').textContent = p.fibre; $('kills').textContent = p.kills;
  $('gear').textContent = [p.sword ? 'Iron Sword' : 'Hand Axe', p.axe ? 'Felling Axe' : null, p.armor ? 'Stone Armour' : null, p.camp ? 'Camp made' : null].filter(Boolean).join(' · ');
  $('dead').style.display = p.dead ? 'flex' : 'none';
  document.querySelectorAll('#crafts button').forEach(b => {
    const r = RECIPES[b.dataset.item];
    const owned = p[b.dataset.item] === true;
    b.classList.toggle('owned', owned); b.classList.toggle('off', !owned && ( p.wood < r.wood || p.stone < r.stone || p.fibre < r.fibre));
  });
$('roster').innerHTML = lastState.players.map(q => `<span class="${q.dead ? 'gone' : ''}">${q.name.replace(/[<>&]/g, '')}</span> ${q.kills}`).join('<br>');
}
let lastMe = null;
const ico = k => `<i class="ico ${k}"></i>`;
const iconsReady = makeIcons().catch(e => console.warn('Icons failed', e));
function buildCraftPanel() {
  $('crafts').innerHTML = Object.entries(RECIPES).map(([k, r], i) =>
    `<button data-item="${k}">${ico(k)}<b>${i + 1}</b><span class="tip">${r.label}<br>${['wood', 'stone', 'fibre'].filter(m => r[m]).map(m => ico(m) + r[m]).join(' ')}</span></button>`).join('');
  $('crafts').querySelectorAll('button').forEach(b => b.onclick = () => send({ t: 'craft', item: b.dataset.item }));
}
function log(text) {
  const d = document.createElement('div'); d.textContent = text; $('log').append(d);
  while ($('log').children.length > 7) $('log').firstChild.remove();
}
let bannerT;
function banner(text) { $('banner').textContent = text; $('banner').style.opacity = 1; clearTimeout(bannerT); bannerT = setTimeout(() => $('banner').style.opacity = 0, 4000); }

// ---------- input ----------
const keys = {};
let yaw = 0, pitch = 0.3, chatting = false, story = null, lastQuest = null, promptText = '';
addEventListener('keydown', e => {
  if (chatting) {
    if (e.key === 'Enter') { send({ t: 'chat', text: $('chat').value }); $('chat').value = ''; $('chat').style.display = 'none'; chatting = false; }
    else if (e.key === 'Escape') { $('chat').style.display = 'none'; chatting = false; }
    return;
  }
  if (!myId) return;
  if (e.code === 'Tab') { e.preventDefault(); return; }
  if (story.key(e)) return;
  if (e.key === 'Enter') { chatting = true; $('chat').style.display = 'block'; $('chat').focus(); document.exitPointerLock(); e.preventDefault(); return; }
  keys[e.code] = true;
  if (e.code === 'Space') { mv.jumpBuf = 0.15; e.preventDefault(); }
  if (e.code === 'KeyE') tryClimb();
  if (e.code === 'KeyM' && !e.repeat) toggleMap();
  if (e.code === 'KeyF' && !e.repeat && me && !myState.dead) { const c = nearChest(myState.x, mv.feet, myState.z); if (c && !story.near) send({ t: 'loot', id: c.id }); else story.interact(); }
  if (e.code === 'ControlLeft') e.preventDefault();
  const items = Object.keys(RECIPES); const n = parseInt(e.key);
  if (n >= 1 && n <= items.length) send({ t: 'craft', item: items[n - 1] });
});
addEventListener('keyup', e => keys[e.code] = false);
renderer.domElement.addEventListener('mousedown', e => {
  if (!myId) return;
  if (document.pointerLockElement !== renderer.domElement) { try { renderer.domElement.requestPointerLock()?.catch?.(() => {}); } catch {} $('hint').style.display = 'none'; return; }
  if (e.button === 0) send({ t: 'attack' });
});
// look around: mouse lock when the browser allows it, otherwise hold a mouse button and drag
let dragLook = false;
renderer.domElement.addEventListener('mousedown', () => { dragLook = true; });
addEventListener('mouseup', () => { dragLook = false; });
renderer.domElement.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mousemove', e => {
  const locked = document.pointerLockElement === renderer.domElement;
  if (!locked && !dragLook) return;
  const k = locked ? 0.0028 : 0.005;
  yaw -= e.movementX * k;
  pitch = Math.max(-1.0, Math.min(1.35, pitch + e.movementY * k)); // up to the sky, down over your shoulder
});

// ---------- collision ----------
function blocked(x, z) {
  for (const r of resData.values()) {
    if (r.gone || r.type === 'fern' || Math.abs(r.x - x) > 3 || Math.abs(r.z - z) > 3) continue;
    const rad = (r.type === 'tree' ? 0.5 : 1.0) * r.s;
    if (Math.hypot(r.x - x, r.z - z) < rad + 0.35) return true;
  }
  for (const b of buildData.values()) if (b.type === 'wall' && Math.hypot(b.x - x, b.z - z) < 1.6) return true;
  // houses, castle walls and bridge rails (if you are somehow inside one, let you walk out)
  if (solidAt(x, z, 0.35, true) && !solidAt(myState.x, myState.z, 0.35, true)) return true;
  const fy = mv.feet ?? groundAt(myState.x, myState.z);
  if (roomBlocked(x, fy, z) && !roomBlocked(myState.x, fy, myState.z)) return true;
  return false;
}

// ---------- day / night + weather mixing ----------
const C = h => new THREE.Color(h);
const SKY = { dayTop: C(0x46525a), dayBot: C(0x9a9d90), duskTop: C(0x1c1e28), duskBot: C(0x9a4f2c), nightTop: C(0x0b1018), nightBot: C(0x1e2731) };
const W = k => { const a = WEATHERS[weather.prev] || WEATHERS.clear, b = WEATHERS[weather.type] || WEATHERS.clear; return a[k] * (1 - weather.blend) + b[k] * weather.blend; };
function weatherTint() { const a = C((WEATHERS[weather.prev] || WEATHERS.clear).tint), b = C((WEATHERS[weather.type] || WEATHERS.clear).tint); return a.lerp(b, weather.blend); }
const top = new THREE.Color(), bot = new THREE.Color(); let cloudT = Math.random() * 500;
function lighting(dt, now) {
  const t = (serverClock % DAY_LENGTH) / DAY_LENGTH;
  const ang = t * Math.PI * 2 - Math.PI * 0.32;
  const sunY = Math.sin(ang);
  const dayness = THREE.MathUtils.clamp(sunY * 2.2 + 0.25, 0, 1);
  const dusk = Math.max(0, 1 - Math.abs(sunY) * 4) * (sunY > -0.2 ? 1 : 0);
  top.copy(SKY.nightTop).lerp(SKY.dayTop, dayness).lerp(SKY.duskTop, dusk * 0.4);
  bot.copy(SKY.nightBot).lerp(SKY.dayBot, dayness).lerp(SKY.duskBot, dusk * 0.7);
  const storminess = THREE.MathUtils.clamp((W('fog') - 0.004) / 0.03, 0, 1);
  const tint = weatherTint().multiplyScalar(0.25 + dayness * 0.75);
  top.lerp(tint, storminess); bot.lerp(tint, storminess);
  const dark = W('dark');
  top.multiplyScalar(1 - dark * 0.55); bot.multiplyScalar(1 - dark * 0.45);
  skyMat.uniforms.top.value.copy(top); skyMat.uniforms.bottom.value.copy(bot);
  const sd = new THREE.Vector3(Math.cos(ang) * 0.8, sunY, Math.sin(ang) * 0.6).normalize();
  skyMat.uniforms.sunDir.value.copy(sd);
  skyMat.uniforms.sunAmt.value = (1 - storminess) * (sunY > -0.05 ? 1 : 0);
  stars.material.opacity = (1 - dayness) * (1 - storminess);
  scene.fog.color.copy(bot);
  scene.fog.density = W('fog') + (1 - dayness) * 0.004;
  sun.intensity = Math.pow(Math.max(0, sunY), 0.7) * 5.6 * (1 - dark * 0.9) + 0.05;
  sun.color.setHSL(0.105, 0.55, 0.6 + Math.min(0.28, sunY));
  hemi.intensity = (envTex ? 0.55 : 1) * (0.8 - dayness * 0.05 - dark * dayness * 0.2);
  const envI = (0.07 + dayness * 0.36) * (1 - dark * 0.5);
  for (const m of envMats) m.envMapIntensity = envI;
  for (const m of faceMats) { m.envMapIntensity = envI * 1.3; m.emissiveIntensity = m.emissiveMap ? FACE_FILL * Math.min(1, envI + 0.08) : 1; }
  grassMat.envMapIntensity = envI * 0.6;
  // clouds, ground mist and drifting cloud shadow
  const cover = 0.42 + dark * 0.75, windy = W('wind');
  cloudT += dt * (0.6 + windy);
  Object.assign(skyMat.uniforms.uTime, { value: cloudT }); skyMat.uniforms.uCover.value = Math.min(1, cover);
  skyMat.uniforms.uFlash.value = flashLight.intensity * 0.22; skyMat.uniforms.moonAmt.value = (1 - dayness) * (1 - storminess);
  grade.uniforms.uTime.value = (now / 1000) % 10;
  atmos[0] = cloudT; atmos[1] += (height(myState.x, myState.z) - atmos[1]) * Math.min(1, dt * 1.5);
  atmos[2] = W('mist') * (0.75 + 0.5 * dusk + 0.25 * (1 - dayness)); atmos[3] = groundWet;
  hemi.color.copy(top).lerp(C(0xffffff), 0.4);
  torch.intensity = (1 - dayness * (1 - dark * 0.6)) * 6;
  sky.position.copy(camera.position); stars.position.copy(camera.position);
  const cx = myState.x, cz = myState.z;
  const lightDir = sunY > 0.05 ? sd : new THREE.Vector3(-sd.x, 0.6, -sd.z).normalize(); // moonlight
  sun.position.set(cx + lightDir.x * 120, height(cx, cz) + lightDir.y * 120, cz + lightDir.z * 120);
  sun.target.position.set(cx, height(cx, cz), cz);
  if (sunY <= 0.05) { sun.intensity = 1.5 * (1 - storminess * 0.7); sun.color.set(0x8fa6c8); }
  // lightning flash
  if (boltT > 0) { boltT -= dt; flashLight.intensity = boltT > 0.2 ? 4 : boltT > 0.1 ? 0.5 : boltT > 0 ? 3 : 0; if (boltT <= 0 && boltMesh) { scene.remove(boltMesh); boltMesh = null; flashLight.intensity = 0; } }
  // wet ground: puddles fill, surfaces get glossy, grass bends in wind
  const raining = W('rain'), snowing = W('snow');
  updateKingsRoad(dt, 1 - dayness * (1 - dark * 0.6));
  groundWet = THREE.MathUtils.clamp(groundWet + (raining > 0.2 ? raining * 0.05 : -0.012) * dt * 4, 0, 1);
  updatePuddles();
  terrainMat.roughness = 0.95 - groundWet * 0.45;
  terrainMat.color.setScalar(1 - groundWet * 0.3);
  grassMat.color.setRGB(1, 1, 1).lerp(C(0xdde6ee), snowing * 0.35);
  grassUniforms.uTime.value = now / 1000; grassUniforms.uWind.value = 0.25 + W('wind') * 0.6;
  waterNormal.offset.x += dt * 0.02 * (1 + W('wind')); waterNormal.offset.y += dt * 0.013;
  const hours = Math.floor(((t * 24) + 6) % 24);
  $('clock').textContent = `Day ${serverDay} · ${String(hours).padStart(2, '0')}:00 · ${(WEATHERS[weather.type] || WEATHERS.clear).label}`;
}

function weatherParticles(dt) {
  const cx = camera.position.x, cy = camera.position.y - 10, cz = camera.position.z;
  const wa = weather.wind, wind = W('wind'), wxv = Math.cos(wa) * wind, wzv = Math.sin(wa) * wind;
  const rAmt = W('rain'), sAmt = W('snow'), dAmt = W('sand');
  const roofed = !!indoors(myState.x, myState.z);   // no weather under a roof
  rain.visible = rAmt > 0.02 && !roofed; snow.visible = sAmt > 0.02 && !roofed; sand.visible = dAmt > 0.02 && !roofed;
  const wrap = (v, c, r) => { while (v < c - r) v += r * 2; while (v > c + r) v -= r * 2; return v; };
  if (rain.visible) {
    rainGeo.setDrawRange(0, Math.floor(RAIN_N * rAmt) * 2);
    const p = rainPos, fall = 38 * dt;
    for (let i = 0; i < RAIN_N * rAmt; i++) {
      const o = i * 6;
      let x = p[o] + wxv * 3 * dt, y = p[o + 1] - fall, z = p[o + 2] + wzv * 3 * dt;
      if (y < cy) y += BOXH;
      x = wrap(x, cx, BOX); z = wrap(z, cz, BOX); if (y > cy + BOXH) y -= BOXH;
      p[o] = x; p[o + 1] = y; p[o + 2] = z; p[o + 3] = x - wxv * 0.15; p[o + 4] = y - 0.8; p[o + 5] = z - wzv * 0.15;
    }
    rainGeo.attributes.position.needsUpdate = true;
  }
  const move = (pts, amt, fallSp, windMul, swirl) => {
    const a = pts.geometry.attributes.position, p = a.array, n = Math.floor(a.count * amt);
    pts.geometry.setDrawRange(0, n);
    for (let i = 0; i < n; i++) {
      const o = i * 3;
      let x = p[o] + (wxv * windMul + Math.sin(i + p[o + 1]) * swirl) * dt, y = p[o + 1] - fallSp * dt, z = p[o + 2] + (wzv * windMul + Math.cos(i) * swirl) * dt;
      if (y < cy) y += BOXH; if (y > cy + BOXH) y -= BOXH;
      p[o] = wrap(x, cx, BOX); p[o + 1] = y; p[o + 2] = wrap(z, cz, BOX);
    }
    a.needsUpdate = true;
  };
  if (snow.visible) move(snow, sAmt, 3.5, 4, 1.5);
  if (sand.visible) move(sand, dAmt, 0.6, 11, 3);
  $('frost').style.opacity = THREE.MathUtils.clamp((40 - myState.warmth) / 40, 0, 1) * 0.9;
  $('sandtint').style.opacity = dAmt * 0.35;
  audio.set(rAmt, wind, performance.now() / 1000);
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

// ---------- player movement V2 (from James's Hollowwood Advanced Movement script, adapted to this third-person game) ----------
const mv = { vx: 0, vz: 0, vy: 0, yOff: 0, grounded: true, coyote: 0, jumpBuf: 0, crouch: false, sprint: false, h: 1, bob: 0, bobAmt: 0, climb: null,
  stamina: 100, exhausted: false, regenDelay: 0, slideT: 0, slideCd: 0, sdx: 0, sdz: 0, dodgeT: 0, dodgeCd: 0, ddx: 0, ddz: 0,
  rollT: 0, rollWindow: 0, impact: 0, lean: 0, swimming: false, wy: 0, oxygen: 100, drownT: 0, lastGround: 0, fallFrom: 0 };
const pressed = {}; // keys pressed this frame
addEventListener('keydown', e => { if (!e.repeat) pressed[e.code] = true; if (e.code === 'AltLeft' || e.code === 'AltRight') e.preventDefault(); });
function useStamina(n) { if (mv.exhausted || mv.stamina < n) return false; mv.stamina -= n; mv.regenDelay = 1; if (mv.stamina <= 0.2) mv.exhausted = true; return true; }
function selfHurt(amount, cause) { if (amount > 0) send({ t: 'selfhurt', amount, cause }); }
// find a ledge ahead: rise between minRise and maxRise with a fairly flat top
// the floor under the player: knows about storeys and stairs
const standAt = (x, z) => walkHeight(x, z, mv.feet ?? groundAt(x, z));
function findLedge(minRise, maxRise, dists) {
  const fxd = Math.sin(myState.ry), fzd = Math.cos(myState.ry), h0 = standAt(myState.x, myState.z) + mv.yOff;
  for (const d of dists) {
    const nx = myState.x + fxd * d, nz = myState.z + fzd * d, lh = standAt(nx, nz), rise = lh - h0;
    if (rise < minRise || rise > maxRise || blocked(nx, nz)) continue;
    if (Math.abs(standAt(nx + 0.5, nz) - lh) + Math.abs(standAt(nx, nz + 0.5) - lh) > 0.6) continue;
    return { sx: myState.x, sz: myState.z, sy: h0, tx: nx, tz: nz, ty: lh + 0.02 };
  }
  return null;
}
function beginClimb(c, dur, cost) { if (!c || !useStamina(cost)) return false; mv.climb = { ...c, t: 0, dur }; mv.vx = mv.vz = mv.vy = 0; mv.jumpBuf = 0; mv.grounded = false; return true; }
// E: climb a ledge 0.4–2.4 m high straight ahead
function tryClimb() { if (mv.climb || !me || myState.dead || mv.slideT > 0 || mv.dodgeT > 0 || mv.swimming) return; beginClimb(findLedge(0.4, 2.4, [0.8, 1.3, 1.7]), 0.55, 18); }

function updateMovement(dt, now) {
  let fx = 0, fz = 0;
  const free = !chatting && !story.open;
  if (free) { if (keys.KeyW) fz += 1; if (keys.KeyS) fz -= 1; if (keys.KeyA) fx += 1; if (keys.KeyD) fx -= 1; }
  const ground = standAt(myState.x, myState.z);
  const WL = waterAt(myState.x, myState.z), depth = WL - ground;
  const lim = HALF - 30;
  for (const t of ['slideT', 'slideCd', 'dodgeT', 'dodgeCd', 'rollT', 'rollWindow', 'jumpBuf', 'regenDelay']) mv[t] = Math.max(0, mv[t] - dt);
  // stamina
  if (mv.stamina <= 0.2) mv.exhausted = true;
  if (mv.stamina >= 20) mv.exhausted = false;
  if (mv.regenDelay <= 0 && !mv.climb) mv.stamina = Math.min(100, mv.stamina + 20 * dt);
  let moving = false;

  if (mv.climb) {
    const c = mv.climb; c.t = Math.min(1, c.t + dt / c.dur);
    const sm = v => v * v * (3 - 2 * v);
    const up = sm(Math.min(1, c.t / 0.6)), over = sm(Math.max(0, Math.min(1, (c.t - 0.45) / 0.5)));
    myState.x = c.sx + (c.tx - c.sx) * over; myState.z = c.sz + (c.tz - c.sz) * over;
    mv.yOff = (c.sy + (c.ty - c.sy) * up) - standAt(myState.x, myState.z);
    if (c.t >= 1) { mv.climb = null; mv.yOff = 0; mv.vy = 0; mv.grounded = true; }
    return true;
  }

  // swimming: deep water floats you; Space swims up, C dives
  const wasSwimming = mv.swimming;
  mv.swimming = depth > 1.15;
  if (mv.swimming && !wasSwimming) { mv.wy = ground + mv.yOff; mv.vy = 0; }
  const crouchKey = free && (keys.KeyC || keys.ControlLeft || keys.ControlRight);
  const crouchPressed = free && (pressed.KeyC || pressed.ControlLeft || pressed.ControlRight);

  // actions: slide, landing roll, dodge
  if (!mv.swimming) {
    const speedNow = Math.hypot(mv.vx, mv.vz);
    if (crouchPressed && !mv.grounded) mv.rollWindow = 0.25;
    if (crouchPressed && mv.grounded && speedNow >= 6 && mv.slideCd <= 0 && mv.dodgeT <= 0 && useStamina(12)) {
      mv.slideT = 0.75; mv.slideCd = 1.2; mv.sdx = mv.vx / speedNow; mv.sdz = mv.vz / speedNow;
    }
    if (free && (pressed.AltLeft || pressed.AltRight) && mv.dodgeCd <= 0 && mv.grounded && mv.slideT <= 0 && (fx || fz) && useStamina(20)) {
      const len = Math.hypot(fx, fz);
      mv.ddx = (Math.sin(yaw) * fz + Math.cos(yaw) * fx) / len; mv.ddz = (Math.cos(yaw) * fz - Math.sin(yaw) * fx) / len;
      mv.dodgeT = 0.2; mv.dodgeCd = 0.85;
    }
  }
  mv.crouch = !mv.swimming && (crouchKey || mv.slideT > 0 || mv.rollT > 0);
  mv.h += ((mv.crouch ? 0.6 : 1) - mv.h) * (1 - Math.exp(-16 * dt));

  // walking, sprinting, crouching, swimming speeds
  mv.sprint = free && (keys.ShiftLeft || keys.ShiftRight) && fz > 0 && !mv.crouch && !mv.exhausted && !mv.swimming && mv.dodgeT <= 0 && myState.sick < 50;
  let sp = mv.swimming ? 3.5 : mv.crouch ? 2.5 : mv.sprint ? 11 : 6.5;
  if (mv.sprint && mv.grounded) {
    mv.stamina = Math.max(0, mv.stamina - 14 * dt); mv.regenDelay = 1;
    if (fz > 0 && beginClimb(findLedge(0.5, 1.05, [0.9, 1.2]), 0.38, 10)) return true; // auto-vault low ledges at a sprint
  }
  if (myState.sick > 50) sp *= 0.75;
  if (!mv.swimming && depth > 0.3) sp *= 0.65;      // wading
  sp *= 1 - W('snow') * 0.25;                       // snow
  sp *= 1 - W('sand') * 0.2;                        // sand
  let accel = 14, decel = 18;
  if (W('rain') > 0.5 && !mv.swimming) { sp *= 0.85; accel *= 0.6; }   // mud in heavy rain
  if (W('snow') > 0.6 && myState.warmth < 40) { accel = 2; decel = 0.8; } // icy ground

  if (mv.slideT > 0) { const v = 12 * (mv.slideT / 0.75); mv.vx = mv.sdx * v; mv.vz = mv.sdz * v; }
  else if (mv.dodgeT > 0) { mv.vx = mv.ddx * 13; mv.vz = mv.ddz * 13; }
  else if (mv.rollT > 0) { mv.vx = Math.sin(myState.ry) * 5; mv.vz = Math.cos(myState.ry) * 5; }
  else {
    let tx = 0, tz = 0;
    if (fx || fz) { const len = Math.hypot(fx, fz); tx = (Math.sin(yaw) * fz + Math.cos(yaw) * fx) / len * sp; tz = (Math.cos(yaw) * fz - Math.sin(yaw) * fx) / len * sp; }
    let rate = (fx || fz) ? accel : decel;
    if (!mv.grounded && !mv.swimming) rate = (fx || fz) ? 3 : 0.4;
    const k = 1 - Math.exp(-rate * dt);
    mv.vx += (tx - mv.vx) * k; mv.vz += (tz - mv.vz) * k;
  }
  const dx = mv.vx * dt, dz = mv.vz * dt;
  moving = Math.hypot(mv.vx, mv.vz) > 0.2;
  const prevFeet = ground + mv.yOff;
  const climbable = (nx, nz) => !mv.grounded || mv.swimming || standAt(nx, nz) - ground < 0.9 * Math.max(Math.hypot(dx, dz), 0.12) * 4 || standAt(nx, nz) < ground;
  if (!blocked(myState.x + dx, myState.z) && climbable(myState.x + dx, myState.z)) myState.x = Math.max(-lim, Math.min(lim, myState.x + dx)); else mv.vx = 0;
  if (!blocked(myState.x, myState.z + dz) && climbable(myState.x, myState.z + dz)) myState.z = Math.max(-lim, Math.min(lim, myState.z + dz)); else mv.vz = 0;
  if (mv.slideT <= 0 && mv.dodgeT <= 0) {
    if (fx || fz) myState.ry = lerpAngle(myState.ry, Math.atan2(mv.vx, mv.vz), Math.min(1, dt * 12));
    else if (document.pointerLockElement) myState.ry = lerpAngle(myState.ry, yaw, Math.min(1, dt * 8));
  }
  const g2 = standAt(myState.x, myState.z);

  if (mv.swimming) {
    // float near the surface; Space up, C down
    let target = THREE.MathUtils.clamp((WL - 1.45 - mv.wy) * 5, -2, 2);
    if (free && keys.Space) target = 3.5;
    if (crouchKey) target = -3;
    mv.vy += (target - mv.vy) * (1 - Math.exp(-8 * dt));
    mv.wy = Math.max(g2, Math.min(WL - 1.2, mv.wy + mv.vy * dt));
    mv.yOff = mv.wy - g2; mv.grounded = false; mv.coyote = 0; mv.jumpBuf = 0;
    mv.slideT = mv.dodgeT = mv.rollT = 0;
  } else {
    // walking off a drop makes you fall instead of snapping down
    if (mv.grounded && prevFeet - g2 > 0.8) { mv.grounded = false; mv.vy = 0; }
    mv.yOff = mv.grounded ? 0 : prevFeet + mv.vy * 0 - g2;
    // jump with coyote time and a jump buffer
    mv.coyote = mv.grounded ? 0.12 : Math.max(0, mv.coyote - dt);
    if (mv.jumpBuf > 0 && mv.coyote > 0 && mv.dodgeT <= 0 && mv.rollT <= 0) {
      mv.vy = mv.crouch ? 5.2 : 8; mv.grounded = false; mv.jumpBuf = 0; mv.coyote = 0; mv.slideT = 0;
    }
    if (!mv.grounded) {
      mv.vy = Math.max(mv.vy - 22 * dt, -40);
      mv.yOff += mv.vy * dt;
      if (mv.yOff <= 0) { // landed
        let speed = -mv.vy; mv.yOff = 0; mv.vy = 0; mv.grounded = true;
        mv.impact = Math.min(speed * 0.015, 0.25);
        if (mv.rollWindow > 0 && speed > 8 && useStamina(15)) { speed *= 0.55; mv.rollT = 0.5; mv.rollWindow = 0; }
        if (speed > 12) selfHurt(Math.round(Math.pow(speed - 12, 1.5) * 1.5), 'fall');
      }
    }
  }

  // oxygen: head under water drains it, then you drown
  const feet = g2 + mv.yOff; mv.feet = feet; const underwater = feet + 1.65 * mv.h < waterAt(myState.x, myState.z);
  if (underwater) {
    mv.oxygen = Math.max(0, mv.oxygen - 5 * dt);
    if (mv.oxygen <= 0 && (mv.drownT += dt) >= 1) { mv.drownT -= 1; selfHurt(8, 'drowning'); }
  } else { mv.oxygen = Math.min(100, mv.oxygen + 25 * dt); mv.drownT = 0; }
  $('underwater').style.opacity = underwater ? 1 : 0;

  // lean with Q / R
  const leanT = free ? ((keys.KeyR ? 1 : 0) - (keys.KeyQ ? 1 : 0)) * 0.35 : 0;
  mv.lean += (leanT - mv.lean) * (1 - Math.exp(-12 * dt));
  mv.impact += (0 - mv.impact) * (1 - Math.exp(-10 * dt));
  return moving;
}
// ---------- map (from James's village interiors script) ----------
const mapCv = $('map'), mapG = mapCv.getContext('2d'); let mapFull = false, mapNext = 0;
function toggleMap() { mapFull = !mapFull; $('mapbox').classList.toggle('full', mapFull); mapNext = 0; }
function drawMap(now) {
  if (!me || now < mapNext) return; mapNext = now + 120;
  const g = mapG, N = mapCv.width, range = mapFull ? WORLD : 130, k = N / range;
  const x0 = (mapFull ? 0 : myState.x) - range / 2, z0 = (mapFull ? 0 : myState.z) - range / 2, X = x => (x - x0) * k, Z = z => (z - z0) * k;
  g.fillStyle = '#1c2b24'; g.fillRect(0, 0, N, N);
  for (const r of resData.values()) {
    if (r.gone || r.type === 'fern') continue;
    const x = X(r.x), z = Z(r.z); if (x < -9 || z < -9 || x > N + 9 || z > N + 9) continue;
    g.fillStyle = r.type === 'tree' ? '#365942' : '#5d6058'; g.beginPath(); g.arc(x, z, Math.max(1.5, (r.type === 'tree' ? 1.7 : 0.8) * k), 0, 7); g.fill();
  }
  g.fillStyle = '#6d8f60'; for (const t of GIANTS) { g.beginPath(); g.arc(X(t.x), Z(t.z), 6 * k, 0, 7); g.fill(); }
  g.fillStyle = '#44747c'; g.beginPath();
  for (const s of [-1, 1]) for (let j = 0; j <= 120; j++) { const z = z0 + range * (s < 0 ? j : 120 - j) / 120; g.lineTo(X(riverX(z) + s * riverWidth(z)), Z(z)); }
  g.closePath(); g.fill();
  g.strokeStyle = '#b99d6a'; g.lineWidth = Math.max(3, k * 3.8);
  g.beginPath(); g.moveTo(X(-20), Z(-160)); g.lineTo(X(-20), Z(0)); g.stroke();
  g.beginPath(); for (let j = 0; j <= 120; j++) { const x = x0 + range * j / 120; g.lineTo(X(x), Z(roadZ(x))); } g.stroke();
  g.fillStyle = '#795139'; g.fillRect(X(BRIDGE.mid - BRIDGE.span), Z(-2.3), 2 * BRIDGE.span * k, 4.6 * k);
  g.fillStyle = '#a5a796'; g.fillRect(X(CASTLE_X - 12), Z(roadZ(CASTLE_X) - 33), 24 * k, 24 * k);
  g.fillStyle = '#a5835f'; g.fillRect(X(CROFT_X - 5), Z(roadZ(CROFT_X) + 8), 10 * k, 6 * k);
  g.textAlign = 'center'; g.font = `bold ${Math.round(N * 0.045)}px Georgia`;
  for (const [x, f, v] of LOTS) {
    const cx = X(x), cz = Z(roadZ(x) - f * 12);
    g.fillStyle = '#e2bc82'; g.fillRect(cx - 4 * k, cz - 4 * k, 8 * k, 8 * k); g.fillStyle = '#874d38'; g.fillRect(cx - 3 * k, cz - 3 * k, 6 * k, 6 * k);
    if (!mapFull) { g.fillStyle = '#fff1cf'; g.fillText('ISMB'[v], cx, cz + N * 0.016); }
  }
  g.fillStyle = '#ff9a3c'; for (const b of buildData.values()) if (b.type === 'campfire') { g.beginPath(); g.arc(X(b.x), Z(b.z), 6, 0, 7); g.fill(); }
  g.fillStyle = '#7fd0ff'; for (const o of others.values()) { g.beginPath(); g.arc(X(o.x), Z(o.z), 8, 0, 7); g.fill(); }
  story.map(g, X, Z, N);
  g.save(); g.translate(X(myState.x), Z(myState.z)); g.rotate(Math.PI - yaw);
  g.fillStyle = '#fffce6'; g.strokeStyle = '#12241b'; g.lineWidth = 4; g.beginPath(); g.moveTo(0, -18); g.lineTo(12, 14); g.lineTo(0, 8); g.lineTo(-12, 14); g.closePath(); g.stroke(); g.fill(); g.restore();
  const b = roomAt(myState.x, myState.z), dy = b ? (mv.feet || 0) - b.Y : 0;
  $('maplabel').textContent = b && indoors(myState.x, myState.z) ? `${['Inn', 'Smithy', 'Merchant', 'Brewery'][b.v]} · Floor ${dy > 6 ? 3 : dy > 3 ? 2 : 1}` : mapFull ? 'M · Close map' : "King's Road · M";
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;

  if (me && !myState.dead) {
    const moving = updateMovement(dt, now);
    // sandstorms shove you around
    const push = W('sand') * 1.6 * dt;
    if (push > 0 && !blocked(myState.x + Math.cos(weather.wind) * push, myState.z + Math.sin(weather.wind) * push)) { myState.x += Math.cos(weather.wind) * push; myState.z += Math.sin(weather.wind) * push; }
    const py = standAt(myState.x, myState.z) + mv.yOff;
    me.position.set(myState.x, py, myState.z);
    me.rotation.y = myState.ry;
    const rigged = !!me.userData.mixer;
    me.scale.set(1, rigged ? 1 : mv.h, 1);
    // head bob and sprint field of view
    const bobbing = moving && mv.grounded && !mv.climb && mv.slideT <= 0 && mv.rollT <= 0;
    if (bobbing) mv.bob += dt * (mv.sprint ? 17 : 12) * (mv.crouch ? 0.65 : 1);
    mv.bobAmt += ((bobbing ? (mv.sprint ? 1.4 : mv.crouch ? 0.35 : 1) : 0) - mv.bobAmt) * (1 - Math.exp(-12 * dt));
    let fovT = mv.swimming ? 60 : mv.slideT > 0 ? 80 : mv.sprint && moving ? 75 : 65; if (mv.dodgeT > 0) fovT += 6;
    camera.fov += (fovT - camera.fov) * (1 - Math.exp(-8 * dt)); camera.updateProjectionMatrix();
    // body tilts for slides, rolls and leaning
    me.rotation.x = mv.slideT > 0 ? -0.5 : rigged ? 0 : mv.rollT > 0 ? (1 - mv.rollT / 0.5) * Math.PI * 2 : mv.swimming ? 1.1 : 0;
    me.rotation.z = -mv.lean * 0.6;
    $('stambar').style.width = mv.stamina + '%'; $('v-stam').classList.toggle('low', mv.exhausted);
    $('v-oxy').style.display = mv.oxygen < 99.5 ? '' : 'none'; $('oxybar').style.width = mv.oxygen + '%';
    // shivering
    if (myState.warmth < 30) me.position.x += Math.sin(now / 20) * 0.02;
    const pose = playerState(moving);
    if (rigged) animateRanger(me, pose, mv.swimming || moving ? Math.hypot(mv.vx, mv.vz) : 0, dt); else animateBody(me, moving, dt);
    sendT -= dt;
    for (const k in pressed) delete pressed[k];
    if (sendT <= 0) { sendT = 1 / 15; send({ t: 'move', x: myState.x, z: myState.z, y: +(mv.feet || 0).toFixed(2), ry: myState.ry, moving: !!moving, pose: PLAYER_STATES.indexOf(pose) }); }
    if (!grassCenter || Math.hypot(myState.x - grassCenter.x, myState.z - grassCenter.z) > GRASS_R * 0.4) placeGrass(myState.x, myState.z);
  }

  else if (me?.userData.mixer) animateRanger(me, 'death', 0, dt);

  // camera follows behind, never below ground
  const cx = myState.x, cz = myState.z, cy = me ? me.position.y : groundAt(cx, cz);
  let camD = 6 - (1 - mv.h) * 1.5;
  const room = roomAt(cx, cz), inside = room && indoors(cx, cz);
  let roof = Infinity;
  if (inside) {
    // indoors the camera stays within the walls and under the ceiling
    const dy = cy - room.Y, up = dy > 2.9; roof = room.Y + (dy > 6 ? 9.1 : up ? 6.1 : 3.05);
    const lx = (up ? room.wide : room.a) - 0.4, lz = (up ? room.deep : room.d) - 0.4;
    for (let d = 0.25; d < camD; d += 0.25) {
      const h = d * Math.cos(pitch);
      if (Math.abs(cx - Math.sin(yaw) * h - room.X) > lx || Math.abs(cz - Math.cos(yaw) * h - room.Z) > lz) { camD = Math.max(0.05, d - 0.25); break; }
    }
  } else for (let d = 1; d < camD; d += 0.5) { // pull the camera in when a house or castle wall is behind you
    const h = d * Math.cos(pitch), x = cx - Math.sin(yaw) * h, z = cz - Math.cos(yaw) * h;
    if (!onBridge(x, z) && Math.sin(pitch) * d < 7 && solidAt(x, z, 0.8) && !solidAt(cx, cz, 0.3)) { camD = Math.max(1.2, d - 0.5); break; }
  }
  if (me) me.visible = (!myState.dead || !!me.userData.mixer) && camD > 1.1;   // too tight for a camera behind you: look through your own eyes
  const bobY = Math.sin(mv.bob) * 0.09 * mv.bobAmt, bobX = Math.cos(mv.bob * 0.5) * 0.045 * mv.bobAmt;
  camera.position.set(cx - Math.sin(yaw) * Math.cos(pitch) * camD, cy + 2 + Math.sin(pitch) * camD, cz - Math.cos(yaw) * Math.cos(pitch) * camD);
  if (!inside) camera.position.y = Math.max(camera.position.y, groundAt(camera.position.x, camera.position.z) + 0.6, waterAt(camera.position.x, camera.position.z) + 0.3);
  camera.position.y = Math.min(camera.position.y, roof);
  const side = bobX + mv.lean * 1.2;
  camera.position.y += bobY - mv.impact; camera.position.x -= side * Math.cos(yaw); camera.position.z += side * Math.sin(yaw);
  const lookUp = Math.max(0, -pitch) * 14; // looking up tilts the view towards the treetops and sky
  camera.lookAt(cx - side * Math.cos(yaw) + Math.sin(yaw) * lookUp * 0.6, cy + 2 * mv.h + bobY - mv.impact + lookUp, cz + side * Math.sin(yaw) + Math.cos(yaw) * lookUp * 0.6);
  camera.rotation.z += -mv.lean * 0.15;
  if (myState.sick > 40) { camera.rotation.z += Math.sin(now / 900) * 0.02 * (myState.sick / 100); }
  torch.position.set(cx, cy + 3, cz);

  const k = Math.min(1, dt * 10);
  for (const o of others.values()) {
    o.x += (o.tx - o.x) * k; o.z += (o.tz - o.z) * k; o.ry = lerpAngle(o.ry, o.tr, k);
    // feet height as their own game reports it, so jumps, stairs and swimming all show
    const gy = roomAt(o.x, o.z) ? walkHeight(o.x, o.z, o.ty) : Math.max(groundAt(o.x, o.z), waterAt(o.x, o.z) - 1.1);
    const wantY = Number.isFinite(o.ty) && o.ty > gy + 0.25 && o.ty < gy + 12 ? o.ty : gy;
    o.y = o.y === undefined ? wantY : o.y + (wantY - o.y) * Math.min(1, dt * 14);
    o.mesh.position.set(o.x, o.y, o.z); o.mesh.rotation.y = o.ry;
    if (o.mesh.userData.mixer) animateRanger(o.mesh, o.dead ? 'death' : PLAYER_STATES[o.pose] || (o.anim ? 'jog' : 'idle'), Math.min(12, Math.hypot(o.tx - o.x, o.tz - o.z) * 10), dt);
    else animateBody(o.mesh, o.anim, dt);
  }
  for (const o of mons.values()) {
    o.x += (o.tx - o.x) * k; o.z += (o.tz - o.z) * k; o.ry = lerpAngle(o.ry, o.tr, k);
    const u = o.mesh.userData;
    let y = groundAt(o.x, o.z);
    if (u.parts.float) y += 0.4 + Math.sin(now / 300 + o.x) * 0.2;
    u.walk = (u.walk || 0) + dt * (o.anim ? 12 : 0);
    u.parts.legs.forEach((l, i) => l.rotation.x = o.anim ? Math.sin(u.walk + i * Math.PI) * 0.6 : 0);
    u.lunge = Math.max(0, (u.lunge || 0) - dt * 3);
    let lunge = Math.sin(u.lunge * Math.PI) * 0.8;
    if (u.mixer) {
      lunge *= 0.3;
      const speed = Math.hypot(o.tx - o.x, o.tz - o.z) / Math.max(dt, 1e-3);
      if (u.lunge > 0.3) playState(u, 'attack', 0.1);
      else if (!o.anim) playState(u, 'idle');
      else playState(u, speed > MONSTERS[o.type].speed * 0.45 && MONSTERS[o.type].speed > 6 ? 'run' : 'walk');
      u.mixer.update(dt);
      if (u.procedural) {
        const runT = o.anim === 2 ? 1.6 : o.anim ? 1 : 0;
        u.run += (runT - u.run) * Math.min(1, dt * 4);
        u.walk = (u.walk || 0) + dt * (1.5 + u.run * 3.6);
        if (u.atk) { u.atk.t += dt / 1.05; if (u.atk.t >= 1) u.atk = null; }
        if (u.rig) {
          poseRig(u.rig, u.walk, u.atk ? u.run * 0.2 : u.run, u.atk, now);
          const stompShake = u.atk && u.atk.kind !== 'sweep' ? Math.max(0, 1 - Math.abs(u.atk.t - 0.5) * 12) : 0;
          if (stompShake > 0 && Math.hypot(o.x - myState.x, o.z - myState.z) < 25) mv.impact = Math.max(mv.impact, 0.25 * stompShake);
          u.body.position.y = u.baseLift + Math.abs(Math.cos(u.walk)) * 0.22 * Math.min(1, u.run); // lifts on each stride
        } else {
          u.body.position.y = u.baseLift + Math.abs(Math.sin(u.walk)) * 0.25 * u.run;
          u.body.rotation.x = Math.sin(u.lunge * Math.PI) * 0.35;
        }
      }
    }
    o.mesh.position.set(o.x + Math.sin(o.ry) * lunge, y, o.z + Math.cos(o.ry) * lunge);
    o.mesh.rotation.y = o.ry;
    u.bar.quaternion.copy(camera.quaternion).premultiply(o.mesh.quaternion.clone().invert());
    if (u.flash > 0) { u.flash -= dt; o.mesh.scale.setScalar(1.12); } else o.mesh.scale.setScalar(1);
  }
  for (let i = dying.length - 1; i >= 0; i--) {
    const d = dying[i]; d.t -= dt; d.mesh.userData.mixer.update(dt);
    if (d.mesh.userData.procedural) d.mesh.userData.body.rotation.x = Math.min(Math.PI / 2, d.mesh.userData.body.rotation.x + dt * 2);
    d.mesh.userData.bar.visible = false;
    if (d.t < 0.5) d.mesh.position.y -= dt * 1.5; // sink into the ground
    if (d.t <= 0) { scene.remove(d.mesh); dying.splice(i, 1); }
  }
  for (const o of boltMeshes.values()) {
    o.x += (o.tx - o.x) * k; o.z += (o.tz - o.z) * k;
    o.mesh.position.set(o.x, groundAt(o.x, o.z) + 1.4, o.z);
  }
  for (const [id, t] of shaking) {
    const nt = t - dt;
    if (nt <= 0) { shaking.delete(id); refreshRes(id); } else { shaking.set(id, nt); refreshRes(id, Math.sin(now / 25) * 0.06 * (nt / 0.25)); }
  }
  for (const g of buildMeshes.values()) if (g.userData.flame) {
    const f = 1 + Math.sin(now / 90) * 0.15 + Math.random() * 0.05;
    g.userData.flame.scale.set(f, f * 1.1, f); g.userData.light.intensity = 5 + Math.random() * 1.5;
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i], u = p.userData;
    u.life -= dt; u.v.y -= 12 * dt; p.position.addScaledVector(u.v, dt); p.material.opacity = u.life / 0.8;
    if (u.life <= 0) { scene.remove(p); particles.splice(i, 1); }
  }
  updateRooms(dt, cx, cy, cz, [{ x: cx, y: cy, z: cz }, ...[...others.values()].map(o => ({ x: o.x, y: o.ty || 0, z: o.z }))]);
  story.update(dt, now, myState.x, mv.feet ?? cy, myState.z, lastMe, myState.dead);
  const by = story.near, chest = !by && nearChest(myState.x, mv.feet, myState.z);
  const ask = story.open || myState.dead ? '' : by ? (by.act ? by.label : by.id === 'barkling' ? 'Face it' : 'Talk to ' + by.name) : chest ? 'Open chest' : '';
  if (ask !== promptText) { promptText = ask; $('prompt').innerHTML = ask ? `<b>F</b> ${ask}` : ''; }
  drawMap(now);
  lighting(dt, now);
  weatherParticles(dt);
  composer.render();
}

// ---------- start ----------
story = createStory({ scene, loader: gltfLoader, rangers, send, label, audio, clothify, barkMat, faceMats,
  onOpen() { document.exitPointerLock?.(); dragLook = false; for (const k in keys) keys[k] = false; } });
try { $('name').value = localStorage.getItem('hw-name') || ''; $('quality').value = HIGH ? 'high' : 'low'; } catch {}
$('name').focus();
$('quality').onchange = () => { try { localStorage.setItem('hw-quality', $('quality').value); } catch {} location.reload(); };
function start() {
  const name = $('name').value.trim() || 'Wanderer';
  try { localStorage.setItem('hw-name', name); } catch {}
  $('join').style.display = 'none'; $('hud').style.display = 'block';
  audio.start();
  buildCraftPanel();
  connect(name);
}
$('play').onclick = start;
$('name').addEventListener('keydown', e => { if (e.key === 'Enter') { e.stopPropagation(); start(); } });
placeGrass(0, 0);
requestAnimationFrame(frame);
