// Ocean: PBR water with depth-based Caribbean colours, animated normals,
// shoreline foam bands and subsurface glow.
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { WORLD_HALF } from './layout.js';
import { NOISE_GLSL } from '../render/glsl.js';

export class Water {
  constructor(scene, hm, normalTex) {
    const N = hm.N;
    const depth = new Uint8Array(N * N);
    for (let k = 0; k < N * N; k++) depth[k] = Math.max(0, Math.min(255, (-hm.h[k] / 40) * 255));
    const dTex = new THREE.DataTexture(depth, N, N, THREE.RedFormat, THREE.UnsignedByteType);
    dTex.minFilter = dTex.magFilter = THREE.LinearFilter; dTex.needsUpdate = true;
    normalTex.wrapS = normalTex.wrapT = THREE.RepeatWrapping;
    this.uniforms = {
      uDepth: { value: dTex }, uWN: { value: normalTex }, uHalf: { value: WORLD_HALF }, uTime: { value: 0 },
      uSunI: { value: 1 }, uStorm: { value: 0 },
    };
    const U = this.uniforms;
    const mat = new THREE.MeshStandardMaterial({ color: 0x0a4a6a, roughness: 0.06, metalness: 0.0, transparent: true, side: THREE.DoubleSide });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
uniform sampler2D uDepth; uniform sampler2D uWN; uniform float uHalf; uniform float uTime; uniform float uSunI; uniform float uStorm;
varying vec3 vWP;
${NOISE_GLSL}`)
        .replace('#include <map_fragment>', `
vec2 tuv = (vWP.xz + uHalf) / (uHalf * 2.0);
float inside = step(0.0, tuv.x) * step(tuv.x, 1.0) * step(0.0, tuv.y) * step(tuv.y, 1.0);
float depth = mix(40.0, texture2D(uDepth, clamp(tuv, 0.0, 1.0)).r * 40.0, inside);
float camD = length(vWP - cameraPosition);
vec2 P = vWP.xz;
float t = uTime;
// animated normals (two layers + large swell)
float amp = 1.0 + uStorm * 1.5;
vec3 n1 = texture2D(uWN, P / 22.0 + vec2(t * 0.012, t * 0.008)).xyz * 2.0 - 1.0;
vec3 n2 = texture2D(uWN, P / 9.0 - vec2(t * 0.02, -t * 0.015)).xyz * 2.0 - 1.0;
vec3 n3 = texture2D(uWN, P / 90.0 + vec2(-t * 0.004, t * 0.006)).xyz * 2.0 - 1.0;
vec3 wn = n1 * 0.5 + n2 * 0.35 + n3 * 0.6;
float fade = 1.0 - smoothstep(60.0, 900.0, camD) * 0.8;
vec3 Nw = normalize(vec3(wn.x * 0.22 * fade * amp, 1.0, wn.y * 0.22 * fade * amp));
// colour by depth: crystal turquoise shallows -> deep sapphire
vec3 shallow = vec3(0.10, 0.80, 0.78);
vec3 mid = vec3(0.02, 0.42, 0.62);
vec3 deep = vec3(0.004, 0.06, 0.20);
vec3 wc = mix(shallow, mid, smoothstep(0.5, 6.0, depth));
wc = mix(wc, deep, smoothstep(5.0, 28.0, depth));
wc = mix(wc, wc * vec3(0.55, 0.6, 0.62), uStorm * 0.6);
// shoreline foam
float fn = fbm(P * 0.45 + vec2(t * 0.15, 0.0), 3);
float shoreFoam = smoothstep(0.9, 0.0, depth + (fn - 0.5) * 0.8);
float bands = smoothstep(0.75, 1.0, sin(depth * 4.5 - t * 1.6 + fn * 3.0)) * smoothstep(3.0, 0.4, depth);
float foam = clamp(shoreFoam * 0.9 + bands * 0.6 * fn, 0.0, 1.0);
float whitecap = smoothstep(0.78, 0.95, fbm(P * 0.08 + t * 0.05, 4)) * uStorm * 0.7 * smoothstep(5.0, 15.0, depth);
foam = max(foam, whitecap);
diffuseColor.rgb = mix(wc * 0.35, vec3(0.95), foam);
float alpha = mix(0.5, 1.0, smoothstep(0.0, 4.0, depth));
alpha = max(alpha, foam);
alpha *= smoothstep(-0.02, 0.12, depth + 0.1);
diffuseColor.a = alpha;
`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.035 + uStorm * 0.05, 0.7, foam);')
        .replace('#include <normal_fragment_begin>', 'float faceDirection = gl_FrontFacing ? 1.0 : -1.0; vec3 normal = normalize((viewMatrix * vec4(Nw * vec3(1.0, faceDirection, 1.0), 0.0)).xyz); vec3 nonPerturbedNormal = normal;')
        .replace('#include <normal_fragment_maps>', '')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
float sss = (1.0 - smoothstep(0.0, 9.0, depth)) * (1.0 - foam);
totalEmissiveRadiance += shallow * sss * 0.16 * uSunI + wc * 0.05 * uSunI;`);
    };
    mat.customProgramCacheKey = () => 'water-v1';
    this.material = mat;
    const geo = new THREE.PlaneGeometry(9000, 9000, 1, 1);
    geo.rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.renderOrder = 2;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  update(camPos) {
    this.uniforms.uTime.value = G.time;
    const sky = G.sky;
    if (sky) {
      this.uniforms.uSunI.value = Math.max(0.05, Math.min(1, sky.sunDir.y * 2 + 0.2)) * (1 - sky.storm * 0.5);
      this.uniforms.uStorm.value = sky.storm;
    }
    this.mesh.position.set(Math.round(camPos.x / 50) * 50, 0, Math.round(camPos.z / 50) * 50);
  }
}
