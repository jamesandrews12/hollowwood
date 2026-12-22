// Ground mist and drifting cloud shadow for every material at once, by extending three.js's own fog and light code.
import * as THREE from 'three';
// [time, ground level near you, mist strength, ground wetness]. A typed array is shared, not copied, between materials.
export const atmos = new Float32Array([0, 0, 0.4, 0]);
for (const k of Object.keys(THREE.ShaderLib)) if (THREE.ShaderLib[k].uniforms?.fogDensity) THREE.ShaderLib[k].uniforms.uMist = { value: atmos };
const C = THREE.ShaderChunk;
C.fog_pars_vertex = C.fog_pars_vertex.replace('varying float vFogDepth;', 'varying float vFogDepth;\n varying vec3 vFogW;');
C.fog_vertex = C.fog_vertex.replace('vFogDepth = - mvPosition.z;', 'vFogDepth = - mvPosition.z;\n vFogW = (inverse(viewMatrix) * mvPosition).xyz;');
C.fog_pars_fragment = C.fog_pars_fragment.replace('varying float vFogDepth;', `varying float vFogDepth;
  varying vec3 vFogW; uniform vec4 uMist;
  float hwHash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float hwNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(hwHash(i),hwHash(i+vec2(1,0)),f.x), mix(hwHash(i+vec2(0,1)),hwHash(i+vec2(1,1)),f.x), f.y); }
  float hwFbm(vec2 p){ return hwNoise(p)*0.55 + hwNoise(p*2.1+7.3)*0.29 + hwNoise(p*4.3+1.7)*0.16; }`);
C.fog_fragment = C.fog_fragment.replace('gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );', `
  float mH = exp(-max(vFogW.y - uMist.y, 0.0) * 0.42);
  float mN = smoothstep(0.30, 0.75, hwFbm(vFogW.xz * 0.045 + vec2(uMist.x * 0.05, uMist.x * 0.03)));
  float mD = 1.0 - exp(-max(vFogDepth - 5.0, 0.0) * 0.045);
  float mist = clamp(uMist.z * mH * mD * (0.25 + 0.9 * mN), 0.0, 0.85);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * 1.12, mist);
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );`);
const L = 'getDirectionalLightInfo( directionalLight, directLight );';
if (!C.lights_fragment_begin.includes(L)) console.warn('cloud shadow hook not found');
C.lights_fragment_begin = C.lights_fragment_begin.replace(L, L + `
  #ifdef USE_FOG
    { // sunlight arrives in moving pools between clouds and canopy
      float cs = hwFbm(vFogW.xz * 0.021 + vec2(uMist.x * 0.02, uMist.x * 0.012)), cd = hwFbm(vFogW.xz * 0.13 + 31.0);
      directLight.color *= 0.16 + 0.98 * smoothstep(0.36, 0.60, cs + (cd - 0.5) * 0.28);
    }
  #endif`);
