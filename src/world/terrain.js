// GPU-displaced, LOD-chunked terrain with height-blended splat materials.
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { WORLD_HALF, WORLD_SIZE } from './layout.js';
import { NOISE_GLSL } from '../render/glsl.js';

const CHUNK = 128;
const NC = WORLD_SIZE / CHUNK;
const LOD_SEGS = [64, 32, 16, 6];

function gridGeometry(size, segs) {
  const vRow = segs + 1;
  const pos = [], skirt = [], idx = [];
  for (let j = 0; j <= segs; j++) for (let i = 0; i <= segs; i++) { pos.push(i / segs * size, 0, j / segs * size); skirt.push(0); }
  for (let j = 0; j < segs; j++) for (let i = 0; i < segs; i++) {
    const a = j * vRow + i, b = a + 1, c = a + vRow, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  // skirts around the border
  const border = [];
  for (let i = 0; i <= segs; i++) border.push(i);                              // top row (j=0)
  for (let j = 1; j <= segs; j++) border.push(j * vRow + segs);                 // right col
  for (let i = segs - 1; i >= 0; i--) border.push(segs * vRow + i);             // bottom row
  for (let j = segs - 1; j >= 1; j--) border.push(j * vRow);                    // left col
  const base = pos.length / 3;
  for (const b of border) { pos.push(pos[b * 3], 0, pos[b * 3 + 2]); skirt.push(1); }
  for (let k = 0; k < border.length; k++) {
    const a = border[k], b = border[(k + 1) % border.length];
    const a2 = base + k, b2 = base + (k + 1) % border.length;
    idx.push(a, b, a2, b, b2, a2);
    idx.push(a, a2, b, b, a2, b2); // both windings so skirts are visible from either side
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('skirt', new THREE.Float32BufferAttribute(skirt, 1));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((v, k) => (k % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(size / 2, 80, size / 2), Math.hypot(size / 2, size / 2, 160));
  g.boundingBox = new THREE.Box3(new THREE.Vector3(0, -60, 0), new THREE.Vector3(size, 230, size));
  return g;
}

const HEIGHT_FN = /* glsl */`
uniform sampler2D uHeight; uniform float uHN; uniform float uCell; uniform float uHalf;
float terrainH(vec2 xz){
  vec2 f = (xz + uHalf) / uCell - 0.5;
  vec2 i = floor(f); vec2 t = f - i;
  float n1 = uHN - 1.0;
  ivec2 a = ivec2(clamp(i, 0.0, n1)); ivec2 b = ivec2(clamp(i + 1.0, 0.0, n1));
  float h00 = texelFetch(uHeight, ivec2(a.x, a.y), 0).r;
  float h10 = texelFetch(uHeight, ivec2(b.x, a.y), 0).r;
  float h01 = texelFetch(uHeight, ivec2(a.x, b.y), 0).r;
  float h11 = texelFetch(uHeight, ivec2(b.x, b.y), 0).r;
  return mix(mix(h00, h10, t.x), mix(h01, h11, t.x), t.y);
}
`;

export class Terrain {
  constructor(scene, hm, tex) {
    this.hm = hm;
    const N = hm.N;
    const hTex = new THREE.DataTexture(hm.h, N, N, THREE.RedFormat, THREE.FloatType);
    hTex.minFilter = hTex.magFilter = THREE.NearestFilter; hTex.needsUpdate = true;
    const splat = new THREE.DataTexture(hm.splat, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
    splat.minFilter = THREE.LinearFilter; splat.magFilter = THREE.LinearFilter; splat.needsUpdate = true;
    const nrm = new THREE.DataTexture(hm.normals, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
    nrm.minFilter = THREE.LinearFilter; nrm.magFilter = THREE.LinearFilter; nrm.needsUpdate = true;
    this.hTex = hTex; this.splatTex = splat; this.nrmTex = nrm;

    this.uniforms = {
      uHeight: { value: hTex }, uHN: { value: N }, uCell: { value: hm.cell }, uHalf: { value: WORLD_HALF },
      uSplat: { value: splat }, uNrm: { value: nrm }, uAlb: { value: tex.albedo }, uNor: { value: tex.normal },
      uWet: { value: 0 }, uTime: { value: 0 }, uFar: { value: 1 },
    };
    const U = this.uniforms;
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>\n${HEIGHT_FN}\nattribute float skirt;\nvarying vec3 vWP;`)
        .replace('#include <begin_vertex>', `vec3 transformed = vec3(position);\nvec4 wp0 = modelMatrix * vec4(position, 1.0);\ntransformed.y = terrainH(wp0.xz) - skirt * 3.0;\nvWP = vec3(wp0.x, transformed.y, wp0.z);`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
uniform sampler2D uSplat; uniform sampler2D uNrm; uniform highp sampler2DArray uAlb; uniform highp sampler2DArray uNor; uniform float uHalf; uniform float uWet; uniform float uTime; uniform float uFar;
varying vec3 vWP;
${NOISE_GLSL}
void sampleLayer(float layer, vec2 uv, vec2 uvFar, float farK, out vec4 alb, out vec4 nor){
  alb = texture(uAlb, vec3(uv, layer)); nor = texture(uNor, vec3(uv, layer));
  if (farK > 0.01) { vec4 a2 = texture(uAlb, vec3(uvFar, layer)); vec4 n2 = texture(uNor, vec3(uvFar, layer)); alb = mix(alb, a2, farK * 0.6); nor = mix(nor, n2, farK * 0.6); }
}
float caustic(vec2 p, float t){
  vec2 q = p * 0.35;
  float c = 0.0;
  for (int i = 0; i < 2; i++) { q += vec2(sin(q.y * 1.7 + t * 0.9), cos(q.x * 1.3 - t * 0.7)) * 0.6; c += abs(sin(q.x * 2.1) * sin(q.y * 2.3)); }
  return pow(c * 0.5, 3.0);
}`)
        .replace('#include <map_fragment>', `
vec2 tuv = (vWP.xz + uHalf) / (uHalf * 2.0);
vec4 spl = texture2D(uSplat, tuv);
vec4 nrmAO = texture2D(uNrm, tuv);
vec3 Nw = normalize(nrmAO.xyz * 2.0 - 1.0);
float camD = length(vWP - cameraPosition);
float farK = smoothstep(25.0, 90.0, camD) * uFar;
vec2 P = vWP.xz;
float macro = vnoise(P * 0.012) * 0.6 + vnoise(P * 0.05) * 0.4;
float wS = spl.r, wD = spl.g, wR = spl.b, wP = spl.a;
float wG = max(0.0, 1.0 - wS - wD - wR - wP);
vec4 aG = vec4(0.), nG = vec4(0.5,0.5,1.,0.5), aS = aG, nS = nG, aD = aG, nD = nG, aR = aG, nR = nG, aP = aG, nP = nG;
if (wG > 0.005) sampleLayer(0.0, P / 5.0, P / 23.0, farK, aG, nG);
if (wS > 0.005) sampleLayer(1.0, P / 6.0, P / 27.0, farK, aS, nS);
if (wD > 0.005) sampleLayer(2.0, P / 5.5, P / 25.0, farK, aD, nD);
if (wP > 0.005) sampleLayer(4.0, P / 3.2, P / 3.2, 0.0, aP, nP);
if (wR > 0.005) {
  vec3 bw = pow(abs(Nw), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
  vec4 a1 = texture(uAlb, vec3(vWP.zy / 9.0, 3.0)), a2 = texture(uAlb, vec3(vWP.xz / 9.0, 3.0)), a3 = texture(uAlb, vec3(vWP.xy / 9.0, 3.0));
  vec4 n1 = texture(uNor, vec3(vWP.zy / 9.0, 3.0)), n2 = texture(uNor, vec3(vWP.xz / 9.0, 3.0)), n3 = texture(uNor, vec3(vWP.xy / 9.0, 3.0));
  aR = a1 * bw.x + a2 * bw.y + a3 * bw.z; nR = n1 * bw.x + n2 * bw.y + n3 * bw.z;
}
// height blending
float hG = nG.a + wG, hS = nS.a + wS, hD = nD.a + wD, hR = nR.a + wR, hP = nP.a + wP;
float ma = max(max(max(hG * step(0.005, wG), hS * step(0.005, wS)), max(hD * step(0.005, wD), hR * step(0.005, wR))), hP * step(0.005, wP)) - 0.25;
float bG = max(hG - ma, 0.0) * step(0.005, wG), bS = max(hS - ma, 0.0) * step(0.005, wS), bD = max(hD - ma, 0.0) * step(0.005, wD), bR = max(hR - ma, 0.0) * step(0.005, wR), bP = max(hP - ma, 0.0) * step(0.005, wP);
float bt = bG + bS + bD + bR + bP + 1e-5;
vec4 alb = (aG * bG + aS * bS + aD * bD + aR * bR + aP * bP) / bt;
vec3 tn = ((nG.xyz * bG + nS.xyz * bS + nD.xyz * bD + nR.xyz * bR + nP.xyz * bP) / bt) * 2.0 - 1.0;
vec3 col = alb.rgb;
// macro colour variation (lush vs dry grass)
col *= mix(vec3(0.92, 0.98, 0.86), vec3(1.08, 1.02, 0.92), macro) ;
col = mix(col, col * vec3(1.12, 1.0, 0.75), wG * smoothstep(0.55, 0.8, macro) * 0.5);
float rough = alb.a;
// wet sand line + rain wetness
float shoreWet = smoothstep(1.2, 0.1, vWP.y + sin(uTime * 0.8 + P.x * 0.05) * 0.15);
float wet = max(shoreWet * 0.85, uWet * smoothstep(0.6, 0.9, Nw.y));
col *= mix(1.0, 0.55, wet);
rough = mix(rough, 0.18, wet);
// underwater tint + caustics
if (vWP.y < 0.2) {
  float d = clamp(-vWP.y, 0.0, 30.0);
  col *= mix(vec3(1.0), vec3(0.45, 0.85, 0.85), smoothstep(0.0, 4.0, d));
  col += vec3(0.45, 0.6, 0.55) * caustic(P, uTime) * smoothstep(0.0, 1.0, d) * exp(-d * 0.18) * 0.35;
}
diffuseColor.rgb = col;
vec3 Nf = normalize(Nw + vec3(tn.x, 0.0, tn.y) * (1.0 - farK * 0.5) * 1.1);
`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
        .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize((viewMatrix * vec4(Nf, 0.0)).xyz); vec3 nonPerturbedNormal = normal;')
        .replace('#include <normal_fragment_maps>', '')
        .replace('#include <aomap_fragment>', `float ambientOcclusion = mix(nrmAO.a * nrmAO.a, 1.0, 0.15); reflectedLight.indirectDiffuse *= ambientOcclusion; reflectedLight.indirectSpecular *= ambientOcclusion * ambientOcclusion;`);
    };
    mat.customProgramCacheKey = () => 'terrain-v1';
    this.material = mat;

    const depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depthMat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>\n${HEIGHT_FN}\nattribute float skirt;`)
        .replace('#include <begin_vertex>', `vec3 transformed = vec3(position);\nvec4 wp0 = modelMatrix * vec4(position, 1.0);\ntransformed.y = terrainH(wp0.xz) - skirt * 3.0;`);
    };
    depthMat.customProgramCacheKey = () => 'terrain-depth-v1';

    this.lodGeos = LOD_SEGS.map(s => gridGeometry(CHUNK, s));
    this.chunks = [];
    this.group = new THREE.Group();
    for (let j = 0; j < NC; j++) for (let i = 0; i < NC; i++) {
      const cx = -WORLD_HALF + i * CHUNK, cz = -WORLD_HALF + j * CHUNK;
      // skip chunks that are entirely deep ocean far away from land
      let minH = 1e9, maxH = -1e9;
      for (let s = 0; s <= 8; s++) for (let t = 0; t <= 8; t++) { const h = hm.heightAt(cx + s * CHUNK / 8, cz + t * CHUNK / 8); minH = Math.min(minH, h); maxH = Math.max(maxH, h); }
      if (maxH < -14) continue;
      const m = new THREE.Mesh(this.lodGeos[3], mat);
      m.position.set(cx, 0, cz);
      m.customDepthMaterial = depthMat;
      m.receiveShadow = true;
      m.castShadow = true;
      m.matrixAutoUpdate = false; m.updateMatrix();
      m.userData.center = new THREE.Vector3(cx + CHUNK / 2, (minH + maxH) / 2, cz + CHUNK / 2);
      m.userData.lod = 3;
      this.group.add(m);
      this.chunks.push(m);
    }
    scene.add(this.group);
  }

  update(camPos, dt) {
    this.uniforms.uTime.value = G.time;
    this.uniforms.uWet.value = G.sky ? G.sky.rain * 0.9 : 0;
    for (const m of this.chunks) {
      const c = m.userData.center;
      const dx = Math.max(Math.abs(camPos.x - c.x) - CHUNK / 2, 0), dz = Math.max(Math.abs(camPos.z - c.z) - CHUNK / 2, 0);
      const d = Math.hypot(dx, dz, (camPos.y - c.y) * 0.3);
      const lod = d < 70 ? 0 : d < 260 ? 1 : d < 600 ? 2 : 3;
      if (lod !== m.userData.lod) { m.userData.lod = lod; m.geometry = this.lodGeos[lod]; }
      m.castShadow = d < 160;
    }
  }
}
