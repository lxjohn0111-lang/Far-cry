// Paved road ribbons with painted markings that follow the terrain.
import * as THREE from 'three';
import { PROP_LAYER } from '../render/materials.js';

export function buildRoads(W, tex) {
  const hm = W.hm;
  const pos = [], uv = [], nor = [], idx = [];
  let base = 0;
  const ACROSS = 5;
  for (const road of hm.roads) {
    if (road.type !== 'paved') continue;
    const P = road.pts;
    let dist = 0;
    for (let k = 0; k < P.length; k++) {
      const a = P[Math.max(0, k - 1)], b = P[Math.min(P.length - 1, k + 1)];
      let tx = b.x - a.x, tz = b.z - a.z; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      const nx = -tz, nz = tx;
      if (k > 0) dist += Math.hypot(P[k].x - P[k - 1].x, P[k].z - P[k - 1].z);
      for (let i = 0; i < ACROSS; i++) {
        const s = i / (ACROSS - 1) - 0.5;
        const x = P[k].x + nx * s * road.w, z = P[k].z + nz * s * road.w;
        const y = hm.heightAt(x, z) + 0.06;
        pos.push(x, y, z); uv.push(s + 0.5, dist); nor.push(0, 1, 0);
      }
      if (k > 0) {
        const r0 = base + (k - 1) * ACROSS, r1 = base + k * ACROSS;
        for (let i = 0; i < ACROSS - 1; i++) idx.push(r0 + i, r1 + i, r0 + i + 1, r0 + i + 1, r1 + i, r1 + i + 1);
      }
    }
    base += P.length * ACROSS;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  const U = { uAlb: { value: tex.albedo }, uNor: { value: tex.normal }, uLayer: { value: PROP_LAYER.asphalt }, uWet: { value: 0 } };
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vRUv;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvRUv = uv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform highp sampler2DArray uAlb; uniform highp sampler2DArray uNor; uniform float uLayer; uniform float uWet; varying vec2 vRUv;
float rh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }`)
      .replace('#include <map_fragment>', `
vec2 ruv = vec2(vRUv.x * 1.4, vRUv.y / 5.0);
vec4 ra = texture(uAlb, vec3(ruv, uLayer));
vec3 rc = ra.rgb;
float across = vRUv.x;
float along = vRUv.y;
float wear = 0.55 + 0.45 * rh(floor(vec2(across * 6.0, along * 0.5)));
float center = smoothstep(0.012, 0.0, abs(across - 0.5)) * step(0.45, fract(along / 6.0));
float edge = smoothstep(0.012, 0.0, abs(across - 0.06)) + smoothstep(0.012, 0.0, abs(across - 0.94));
rc = mix(rc, vec3(0.92, 0.78, 0.35), center * 0.85 * wear);
rc = mix(rc, vec3(0.9, 0.9, 0.86), edge * 0.8 * wear);
// crumbly edges
float crumble = smoothstep(0.03, 0.0, min(across, 1.0 - across));
rc = mix(rc, rc * 0.7, crumble);
diffuseColor.rgb = rc;
float puddle = smoothstep(0.55, 0.75, rh(floor(vec2(across * 3.0, along * 0.15)))) * uWet;
`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(ra.a, 0.08, max(puddle, uWet * 0.6));');
  };
  mat.customProgramCacheKey = () => 'road-v1';
  const mesh = new THREE.Mesh(g, mat);
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  W.scene.add(mesh);
  W.roadMesh = mesh; W.roadUniforms = U;
  return mesh;
}
