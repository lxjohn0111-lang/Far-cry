// Character factory: loads the mocap rigs (three.js example assets), retargets
// every clip between rigs through world-space bind-pose deltas, recolours the
// mannequin into tailored suits / guayaberas / uniforms with a painted face,
// adds hats, sunglasses and NPC weapons, and provides per-instance two-bone IK,
// procedural knock-out falls, surrender and cower poses.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { G } from '../core/ctx.js';
import { loadModel } from '../core/models.js';
import { clamp, lerp, damp, easeInOut, easeInCubic, mulberry32 } from '../core/math.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3();

// ---------------------------------------------------------------- retargeting
function rigInfo(root) {
  root.updateMatrixWorld(true);
  const bones = {}, order = [];
  root.traverse(o => { if (o.isBone) { bones[o.name] = o; order.push(o.name); } });
  const W = {}, L = {};
  for (const n of order) { const b = bones[n]; W[n] = new THREE.Quaternion(); b.matrixWorld.decompose(_v, W[n], _s); L[n] = b.quaternion.clone(); }
  const hips = bones.mixamorigHips;
  const hipsW = new THREE.Vector3(); hips.getWorldPosition(hipsW);
  const hipsParentInv = hips.parent.matrixWorld.clone().invert();
  const parentRestW = {};
  for (const n of order) { const p = bones[n].parent; if (!p.isBone) { parentRestW[n] = new THREE.Quaternion(); p.matrixWorld.decompose(_v, parentRestW[n], _s); } }
  return { root, bones, order, W, L, hipsW, hipsParentInv, parentRestW };
}

function retarget(clip, src, dst, opts = {}) {
  const fps = 30, N = Math.max(2, Math.round(clip.duration * fps) + 1);
  const mixer = new THREE.AnimationMixer(src.root);
  const action = mixer.clipAction(clip); action.play();
  const names = dst.order;
  const times = new Float32Array(N);
  const qv = {}; for (const n of names) qv[n] = new Float32Array(N * 4);
  const pv = new Float32Array(N * 3);
  const A = {}; for (const n of names) A[n] = new THREE.Quaternion();
  const ratio = dst.hipsW.y / src.hipsW.y;
  const srcQ = new THREE.Quaternion(), D = new THREE.Quaternion(), loc = new THREE.Quaternion(), wp = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1) * clip.duration;
    times[i] = t;
    mixer.setTime(t);
    src.root.updateMatrixWorld(true);
    for (const n of names) {
      const b = dst.bones[n];
      const parentA = b.parent.isBone ? A[b.parent.name] : dst.parentRestW[n];
      if (src.bones[n] && !(opts.skip && opts.skip.test(n))) {
        src.bones[n].matrixWorld.decompose(_v, srcQ, _s);
        D.copy(srcQ).multiply(_q.copy(src.W[n]).invert());
        A[n].copy(D).multiply(dst.W[n]);
      } else A[n].copy(parentA).multiply(dst.L[n]);
      loc.copy(parentA).invert().multiply(A[n]);
      loc.toArray(qv[n], i * 4);
    }
    // hips translation (in place, scaled)
    src.bones.mixamorigHips.getWorldPosition(wp);
    wp.sub(src.hipsW).multiplyScalar(ratio);
    if (opts.inPlace !== false) { wp.x = 0; wp.z = 0; }
    wp.add(dst.hipsW).applyMatrix4(dst.hipsParentInv);
    wp.toArray(pv, i * 3);
  }
  mixer.stopAllAction(); mixer.uncacheRoot(src.root);
  const tracks = [new THREE.VectorKeyframeTrack('mixamorigHips.position', times, pv)];
  for (const n of names) tracks.push(new THREE.QuaternionKeyframeTrack(n + '.quaternion', times, qv[n]));
  return new THREE.AnimationClip(opts.name || clip.name, clip.duration, tracks);
}

// ---------------------------------------------------------------- sculpted face kit
// The Xbot head is a smooth egg; a nose, ears, brows and lips in the NPC's own
// skin/hair colours give it a readable face in dialogue close-ups. One merged,
// vertex-coloured mesh per NPC, parented to the head bone (head-local metres).
let _faceMat = null;
const FACE_MAT = () => _faceMat || (_faceMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }));
function faceGeo(o, R) {
  const parts = [];
  const skin = new THREE.Color(o.skin), hair = new THREE.Color(o.hair ?? 0x1a1410), lip = skin.clone().lerp(new THREE.Color(0x7a3e3a), 0.4).multiplyScalar(0.92);
  const add = (geo, col, x, y, z, rx = 0, ry = 0, rz = 0) => {
    geo.rotateX(rx); geo.rotateY(ry); geo.rotateZ(rz); geo.translate(x, y, z);
    const g = geo.index ? geo.toNonIndexed() : geo;
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    const c = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < c.length; i += 3) { c[i] = col.r; c[i + 1] = col.g; c[i + 2] = col.b; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); parts.push(g);
  };
  const sph = (sx, sy, sz, w = 10, h = 8) => new THREE.SphereGeometry(1, w, h).scale(sx, sy, sz);
  const nl = 0.9 + R() * 0.25, nw = 0.9 + R() * 0.3;
  // nose: bridge + tip + wings
  add(sph(0.0085 * nw, 0.022 * nl, 0.012), skin, 0, 0.045, 0.137, -0.28);
  add(sph(0.0105 * nw, 0.0095, 0.0105), skin, 0, 0.028, 0.146);
  for (const s of [-1, 1]) add(sph(0.0055 * nw, 0.005, 0.0065, 8, 6), skin.clone().multiplyScalar(0.94), s * 0.0098 * nw, 0.026, 0.139);
  // ears
  for (const s of [-1, 1]) add(sph(0.0075, 0.026, 0.016), skin.clone().multiplyScalar(0.92), s * 0.085, 0.05, 0.0, 0, s * 0.35);
  // eyebrows (slight random arch / angle for character)
  const arch = (R() - 0.5) * 0.25;
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.027, 0.0045 + R() * 0.002, 0.008), hair.clone().multiplyScalar(0.8), s * 0.031, 0.088, 0.137, 0, s * -0.18, s * (0.08 + arch));
  // brow ridge + cheekbones for depth
  add(sph(0.05, 0.009, 0.012, 12, 6), skin, 0, 0.08, 0.127);
  for (const s of [-1, 1]) add(sph(0.02, 0.011, 0.008, 10, 6), skin, s * 0.043, 0.04, 0.108);
  // lips
  add(sph(0.018, 0.0042, 0.007, 10, 6), lip, 0, 0.0035, 0.131);
  add(sph(0.016, 0.0048, 0.007, 10, 6), lip.clone().multiplyScalar(1.08), 0, -0.004, 0.13);
  // chin
  add(sph(0.026, 0.014, 0.01, 10, 6), skin, 0, -0.028, 0.114);
  const g = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return g;
}

// ---------------------------------------------------------------- outfits (Xbot recolour)
const REGION = { skin: 0, jacket: 1, shirt: 2, pants: 3, shoes: 4, tie: 5, forearm: 6, belt: 7 };
function regionAttribute(mesh) {
  const g = mesh.geometry, pos = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  const bones = mesh.skeleton.bones.map(b => b.name);
  const reg = new Float32Array(pos.count);
  for (let k = 0; k < pos.count; k++) {
    let bi = 0, bw = -1;
    for (let c = 0; c < 4; c++) { const w = sw.getComponent(k, c); if (w > bw) { bw = w; bi = si.getComponent(k, c); } }
    const bn = bones[bi] || '';
    const x = pos.getX(k), y = pos.getY(k), z = pos.getZ(k);
    let r = REGION.jacket;
    if (/Hand|Thumb|Index|Middle|Ring|Pinky/.test(bn)) r = REGION.skin;
    else if (/Head|Eye|Neck/.test(bn)) r = y > 1.49 ? REGION.skin : REGION.shirt;
    else if (/ForeArm/.test(bn)) r = Math.abs(x) > 0.66 ? REGION.shirt : REGION.forearm;
    else if (/Foot|Toe/.test(bn)) r = REGION.shoes;
    else if (/UpLeg|Leg/.test(bn)) r = y < 0.13 ? REGION.shoes : REGION.pants;
    else if (/Hips/.test(bn)) r = y > 0.99 ? (y > 1.04 ? REGION.jacket : REGION.belt) : REGION.pants;
    else if (/Spine|Shoulder|Arm/.test(bn)) {
      r = REGION.jacket;
      const vW = 0.022 + Math.max(0, y - 1.12) * 0.32;
      if (z > 0.04 && Math.abs(x) < vW && y > 1.1 && y < 1.5) r = REGION.shirt;
      if (z > 0.06 && Math.abs(x) < 0.014 + Math.max(0, 1.38 - y) * 0.03 && y > 1.06 && y < 1.43) r = REGION.tie;
    }
    if (r === REGION.skin && y > 1.42 && y < 1.51) r = REGION.shirt; // collar
    reg[k] = r;
  }
  g.setAttribute('aRegion', new THREE.BufferAttribute(reg, 1));
}

function outfitMaterial(o) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0 });
  const U = {
    uSkin: { value: new THREE.Color(o.skin) }, uJacket: { value: new THREE.Color(o.jacket) }, uShirt: { value: new THREE.Color(o.shirt) },
    uPants: { value: new THREE.Color(o.pants) }, uShoes: { value: new THREE.Color(o.shoes) }, uTie: { value: new THREE.Color(o.tie) },
    uHair: { value: new THREE.Color(o.hair) }, uSleeve: { value: o.shortSleeve ? 1 : 0 }, uStripe: { value: o.stripe ? 1 : 0 },
    uMoustache: { value: o.moustache ? 1 : 0 }, uBald: { value: o.bald ? 1 : 0 }, uKO: { value: 0 }, uFade: { value: 1 },
  };
  mat.userData.U = U;
  mat.transparent = false;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aRegion; varying float vRegion; varying vec3 vBind;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRegion = aRegion; vBind = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec3 uSkin, uJacket, uShirt, uPants, uShoes, uTie, uHair; uniform float uSleeve, uStripe, uMoustache, uBald, uKO, uFade;
varying float vRegion; varying vec3 vBind;
float hsh(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719))) * 43758.5453); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float rg = floor(vRegion + 0.5);
vec3 col = uJacket; float rough = 0.8;
if (rg < 0.5) { col = uSkin; rough = 0.55; }
else if (rg < 1.5) { col = uJacket; if (uStripe > 0.5) col *= 0.92 + 0.12 * step(0.9, fract(vBind.x * 38.0)); }
else if (rg < 2.5) { col = uShirt; rough = 0.7; }
else if (rg < 3.5) { col = uPants; }
else if (rg < 4.5) { col = uShoes; rough = 0.35; }
else if (rg < 5.5) { col = uTie; rough = 0.45; }
else if (rg < 6.5) { col = uSleeve > 0.5 ? uSkin : uJacket; rough = uSleeve > 0.5 ? 0.55 : 0.8; }
else { col = vec3(0.08, 0.06, 0.05); rough = 0.4; }
// face & hair painted on the head
if (rg < 0.5 && vBind.y > 1.5) {
  vec3 hp = vBind - vec3(0.0, 1.66, 0.0);
  float front = smoothstep(0.03, 0.075, vBind.z);
  // hair: top and back of the head
  float hairLine = 1.705 - smoothstep(0.0, -0.06, vBind.z) * 0.1;
  if (uBald < 0.5 && vBind.y > hairLine) col = uHair * (0.85 + 0.3 * hsh(floor(vBind * 400.0)));
  // eyes
  for (int s = 0; s < 2; s++) {
    float sx = s == 0 ? 0.031 : -0.031;
    vec2 e = vec2((vBind.x - sx) / 0.013, (vBind.y - 1.662) / 0.0065);
    float d = length(e);
    if (front > 0.5) {
      col = mix(col, vec3(0.92, 0.9, 0.86), smoothstep(1.05, 0.9, d));
      col = mix(col, vec3(0.16, 0.1, 0.06), smoothstep(0.55, 0.42, length(e * vec2(1.0, 0.55))));
      // brow
      vec2 b = vec2((vBind.x - sx) / 0.018, (vBind.y - 1.682) / 0.0035);
      col = mix(col, uHair * 0.7, smoothstep(1.0, 0.7, length(b)) * 0.9);
    }
  }
  if (front > 0.5) {
    // nose shading & mouth
    col *= 1.0 - 0.18 * smoothstep(0.012, 0.0, abs(vBind.x)) * smoothstep(1.66, 1.63, vBind.y) * smoothstep(1.61, 1.625, vBind.y);
    float m = smoothstep(0.0035, 0.0, abs(vBind.y - 1.598 - vBind.x * vBind.x * 4.0)) * smoothstep(0.024, 0.018, abs(vBind.x));
    col = mix(col, vec3(0.45, 0.2, 0.18), m * 0.85);
    if (uMoustache > 0.5) col = mix(col, uHair * 0.8, smoothstep(0.006, 0.002, abs(vBind.y - 1.608)) * smoothstep(0.03, 0.022, abs(vBind.x)));
    col *= 0.92 + 0.08 * smoothstep(1.56, 1.6, vBind.y);
  }
}
col *= 0.94 + 0.12 * hsh(floor(vBind * 90.0));
diffuseColor.rgb = col;
`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(0.0);');
  };
  mat.customProgramCacheKey = () => 'outfit-v2';
  return mat;
}

const SKINS = [0xe0b89a, 0xc69472, 0xa87252, 0x8a5a3c, 0x6a4028, 0xd8a888];
const HAIRS = [0x1a1410, 0x2a1c12, 0x3a2a1a, 0x6a6058, 0x9a948c, 0x141414];
export const OUTFITS = {
  family: (R) => ({ skin: pick(R, SKINS), jacket: pick(R, [0x1d1f26, 0x2b2b30, 0x3a3028, 0x22263a]), shirt: pick(R, [0xf2efe8, 0xe8e0d0, 0x101012]), pants: 0x1c1d22, shoes: 0x120c08, tie: pick(R, [0x8a1424, 0x1a1a1a, 0x6e1424, 0xb88a2a]), hair: pick(R, HAIRS), stripe: R() < 0.5, moustache: R() < 0.4, hat: pick(R, ['fedora', 'fedora', 'none', 'none']), glasses: R() < 0.4 }),
  officer: (R) => ({ skin: pick(R, SKINS), jacket: pick(R, [0xe8e2d4, 0xd8ccb0]), shirt: 0x141414, pants: pick(R, [0xe8e2d4, 0x2a2420]), shoes: 0xd8d0c0, tie: 0x2a6a3a, hair: pick(R, HAIRS), moustache: R() < 0.6, hat: pick(R, ['panama', 'none']), glasses: R() < 0.7 }),
  militia: (R) => ({ skin: pick(R, SKINS), jacket: pick(R, [0x4a5236, 0x3f4630, 0x5a5a40]), shirt: 0x3a3f2a, pants: 0x3a3a2c, shoes: 0x1a1612, tie: 0x3a3f2a, hair: pick(R, HAIRS), shortSleeve: R() < 0.5, moustache: R() < 0.3, hat: pick(R, ['beret', 'cap', 'bandana']), glasses: R() < 0.2, bald: false }),
  civilian: (R) => ({ skin: pick(R, SKINS), jacket: pick(R, [0xf0ead8, 0xe8d8b0, 0xa8c8e0, 0xf0c8a0, 0xc8e0c0, 0xf4f0e8, 0xd84a3a, 0x4a8ac8]), shirt: 0xf0ead8, pants: pick(R, [0xc8b890, 0x5a4a38, 0xe8e0d0, 0x3a3a48]), shoes: pick(R, [0x5a3a20, 0x2a1a10, 0xe8e0d0]), tie: 0xf0ead8, hair: pick(R, HAIRS), shortSleeve: true, moustache: R() < 0.4, hat: pick(R, ['straw', 'straw', 'none', 'cap', 'none']), glasses: R() < 0.15, bald: R() < 0.1 }),
};
function pick(R, a) { return a[Math.floor(R() * a.length)]; }

// ---------------------------------------------------------------- accessories
let ACC = null;
function accessories() {
  if (ACC) return ACC;
  const lathe = (pts, seg = 20) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  ACC = {
    fedora: { geo: lathe([[0, 0.13], [0.07, 0.125], [0.09, 0.1], [0.095, 0.03], [0.1, 0.02], [0.16, 0.02], [0.17, 0.03], [0.17, 0.02], [0.1, 0.0], [0.09, 0.0]], 18), band: lathe([[0.096, 0.055], [0.097, 0.03]], 18) },
    panama: { geo: lathe([[0, 0.12], [0.08, 0.115], [0.095, 0.03], [0.17, 0.02], [0.18, 0.03], [0.18, 0.015], [0.09, 0.0]], 18), band: lathe([[0.096, 0.05], [0.097, 0.03]], 18) },
    straw: { geo: lathe([[0, 0.11], [0.085, 0.105], [0.095, 0.03], [0.22, 0.0], [0.23, 0.01], [0.23, -0.005], [0.09, 0.0]], 20), band: lathe([[0.096, 0.045], [0.097, 0.03]], 18) },
    cap: { geo: (() => { const g = new THREE.SphereGeometry(0.1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2); const v = new THREE.CylinderGeometry(0.09, 0.09, 0.006, 14, 1, false, -Math.PI / 2, Math.PI); v.scale(1, 1, 0.9); v.translate(0, 0.0, 0.07); return mergeGeos([g, v]); })() },
    beret: { geo: (() => { const g = new THREE.SphereGeometry(0.11, 14, 8); g.scale(1, 0.38, 1); g.translate(-0.02, 0.03, 0); return g; })() },
    bandana: { geo: (() => { const g = new THREE.SphereGeometry(0.098, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55); return g; })() },
    glasses: { geo: (() => { const a = new THREE.CylinderGeometry(0.02, 0.02, 0.006, 14); a.rotateX(Math.PI / 2); const b = a.clone(); a.translate(0.032, 0, 0); b.translate(-0.032, 0, 0); const br = new THREE.BoxGeometry(0.03, 0.004, 0.004); return mergeGeos([a, b, br]); })() },
    mats: {
      felt: [new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.9 }), new THREE.MeshStandardMaterial({ color: 0x3a3a40, roughness: 0.9 }), new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 0.9 })],
      panama: new THREE.MeshStandardMaterial({ color: 0xe8e0c8, roughness: 0.85 }),
      straw: new THREE.MeshStandardMaterial({ color: 0xd8b878, roughness: 0.95 }),
      band: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.6 }),
      beret: new THREE.MeshStandardMaterial({ color: 0x8a1a1a, roughness: 0.95 }),
      olive: new THREE.MeshStandardMaterial({ color: 0x4a5236, roughness: 0.9 }),
      bandana: new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.9 }),
      glasses: new THREE.MeshStandardMaterial({ color: 0x080808, roughness: 0.1, metalness: 0.6 }),
      gun: new THREE.MeshStandardMaterial({ color: 0x222326, roughness: 0.45, metalness: 0.8 }),
      gunWood: new THREE.MeshStandardMaterial({ color: 0x5a3018, roughness: 0.55 }),
    },
  };
  return ACC;
}
function mergeGeos(list) {
  const pos = [], nor = [], idx = []; let off = 0;
  for (const g0 of list) {
    const g = g0.index ? g0 : g0; const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off); else for (let i = 0; i < p.count; i++) idx.push(i + off);
    off += p.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  return g;
}
// low poly NPC weapons (local: grip at origin, barrel along +Z)
function npcGun(kind) {
  const A = accessories().mats;
  const g = new THREE.Group();
  const box = (w, h, d, x, y, z, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; g.add(b); return b; };
  if (kind === 'rifle') {
    box(0.05, 0.07, 0.3, 0, 0.05, 0.08, A.gun); box(0.025, 0.025, 0.42, 0, 0.065, 0.42, A.gun);
    box(0.045, 0.09, 0.26, 0, 0.0, -0.18, A.gunWood); box(0.04, 0.13, 0.04, 0, -0.06, 0.12, A.gun); box(0.04, 0.05, 0.2, 0, 0.03, 0.3, A.gunWood);
    g.userData.muzzle = new THREE.Vector3(0, 0.065, 0.64); g.userData.support = new THREE.Vector3(0, 0.0, 0.3);
  } else if (kind === 'shotgun') {
    box(0.05, 0.06, 0.22, 0, 0.04, 0.06, A.gun); box(0.03, 0.03, 0.5, 0, 0.06, 0.42, A.gun); box(0.045, 0.09, 0.26, 0, 0.0, -0.16, A.gunWood); box(0.05, 0.05, 0.18, 0, 0.02, 0.36, A.gunWood);
    g.userData.muzzle = new THREE.Vector3(0, 0.06, 0.67); g.userData.support = new THREE.Vector3(0, 0.0, 0.36);
  } else {
    box(0.03, 0.1, 0.04, 0, -0.02, 0, A.gun); box(0.03, 0.035, 0.17, 0, 0.04, 0.06, A.gun);
    g.userData.muzzle = new THREE.Vector3(0, 0.04, 0.15); g.userData.support = null;
  }
  return g;
}

// ---------------------------------------------------------------- factory
export class CharacterFactory {
  async load(progress) {
    const loader = new GLTFLoader();
    const load = (f) => loadModel(loader, 'assets/models/' + f);
    const [xbot, soldier, michelle] = await Promise.all([load('Xbot.glb'), load('Soldier.glb'), load('Michelle.glb')]);
    progress?.(0.4);
    this.src = { xbot, soldier, michelle };
    const rx = rigInfo(xbot.scene), rs = rigInfo(soldier.scene), rm = rigInfo(michelle.scene);
    const clipX = Object.fromEntries(xbot.animations.map(c => [c.name, c]));
    const clipS = Object.fromEntries(soldier.animations.map(c => [c.name, c]));
    const clipM = Object.fromEntries(michelle.animations.map(c => [c.name, c]));
    // strip non-hip position tracks / scale tracks from source clips
    const clean = (c) => { c.tracks = c.tracks.filter(t => !t.name.endsWith('.scale') && (t.name.endsWith('.quaternion') || t.name.startsWith('mixamorigHips.'))); return c; };
    [...xbot.animations, ...soldier.animations, ...michelle.animations].forEach(clean);
    // Xbot clips are in place already; Soldier/Michelle clips can drift -> in place
    this.clips = {
      xbot: { idle: clipX.idle, walk: clipX.walk, run: clipX.run, sneak: clipX.sneak_pose, sad: clipX.sad_pose, agree: clipX.agree, shake: clipX.headShake },
      soldier: {}, michelle: {},
    };
    this.clips.xbot.dance = retarget(clipM.SambaDance, rm, rx, { name: 'dance' });
    progress?.(0.6);
    for (const k of ['idle', 'walk', 'run', 'sneak', 'agree', 'shake', 'sad']) this.clips.michelle[k] = retarget(this.clips.xbot[k], rx, rm, { name: k });
    this.clips.michelle.dance = clipM.SambaDance;
    progress?.(0.8);
    this.clips.soldier = { idle: clipS.Idle, walk: clipS.Walk, run: clipS.Run };
    for (const k of ['sneak', 'agree', 'shake', 'sad']) this.clips.soldier[k] = retarget(this.clips.xbot[k], rx, rs, { name: k });
    // soldier walk/run clips move the root: make them in place
    for (const k of ['walk', 'run', 'idle']) { const c = this.clips.soldier[k]; const t = c.tracks.find(t => t.name === 'mixamorigHips.position'); if (t) { const v = t.values; const x0 = v[0], z0 = v[1]; for (let i = 0; i < v.length; i += 3) { v[i] = x0; v[i + 1] = z0; } } }
    // Xbot region attribute + outfits
    xbot.scene.traverse(o => { if (o.isSkinnedMesh) regionAttribute(o); });
    this.outfitCache = new Map();
    // michelle tint variants
    this.michelleMats = [];
    michelle.scene.traverse(o => { if (o.isSkinnedMesh) this.michelleBase = o.material; });
    for (const c of [0xffffff, 0xffe0e0, 0xe0e8ff, 0xfff0d0, 0xe8ffe8]) { const m = this.michelleBase.clone(); m.color.set(c); this.michelleMats.push(m); }
    this.rigs = { xbot: rx, soldier: rs, michelle: rm };
    progress?.(1);
  }

  outfitMat(kind, seed, look) {
    const key = kind + ':' + (seed % 10) + (look ? ':' + JSON.stringify(look) : '');
    if (!this.outfitCache.has(key)) { const R = mulberry32(seed % 10 * 977 + kind.length * 31); const o = Object.assign(OUTFITS[kind](R), look || {}); this.outfitCache.set(key, { mat: outfitMaterial(o), o }); }
    return this.outfitCache.get(key);
  }

  // kind: 'militia' | 'officer' | 'family' | 'civilian' | 'woman' | 'soldier'
  // look: optional outfit overrides for story characters (fixed, designed appearance)
  create(kind, seed = Math.floor(Math.random() * 1e6), look = null) {
    let rig = 'xbot', src = this.src.xbot;
    if (kind === 'woman') { rig = 'michelle'; src = this.src.michelle; }
    else if (kind === 'soldier') { rig = 'soldier'; src = this.src.soldier; }
    const root = SkeletonUtils.clone(src.scene);
    let outfit = null;
    root.traverse(o => {
      if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; }
      if (o.isSkinnedMesh && rig === 'xbot') { const of = this.outfitMat(kind === 'soldier' ? 'militia' : kind, seed, look); o.material = of.mat; outfit = of.o; }
      if (o.isSkinnedMesh && rig === 'michelle') o.material = this.michelleMats[seed % this.michelleMats.length];
    });
    return new Character(this, root, rig, kind, outfit, seed);
  }
}

// ---------------------------------------------------------------- character instance
export class Character {
  constructor(fac, root, rig, kind, outfit, seed) {
    this.fac = fac; this.rig = rig; this.kind = kind; this.seed = seed;
    this.group = new THREE.Group();
    this.group.add(root);
    this.root = root;
    this.bones = {};
    root.traverse(o => { if (o.isBone) this.bones[o.name] = o; });
    this.mixer = new THREE.AnimationMixer(root);
    this.actions = {};
    const clips = fac.clips[rig];
    for (const k in clips) { const a = this.mixer.clipAction(clips[k]); a.enabled = true; a.setEffectiveWeight(0); a.play(); this.actions[k] = a; }
    this.cur = 'idle'; this.actions.idle.setEffectiveWeight(1);
    this.weights = { idle: 1 };
    this.speedScale = 1;
    this.ko = 0; this.koDir = 1; this.koT = 0; this.koing = false;
    this.aimW = 0; this.aimTarget = new THREE.Vector3(); this.surrenderW = 0; this.cowerW = 0; this.handsW = 0;
    this.hit = 0; this.hitDir = new THREE.Vector3();
    this.headLook = new THREE.Vector3(); this.headLookW = 0;
    this.weapon = null;
    this.rigRef = fac.rigs[rig];
    this.mats = [];
    root.traverse(o => { if (o.isSkinnedMesh) this.mats.push(o.material); });
    if (outfit) this._dress(outfit);
    this.lodSkip = 0; this._acc = 0;
    // arms for IK
    const b = this.bones;
    this.armR = [b.mixamorigRightArm, b.mixamorigRightForeArm, b.mixamorigRightHand];
    this.armL = [b.mixamorigLeftArm, b.mixamorigLeftForeArm, b.mixamorigLeftHand];
    this.spine = b.mixamorigSpine2; this.head = b.mixamorigHead; this.hips = b.mixamorigHips;
    this.lenR = this._len(this.armR); this.lenL = this._len(this.armL);
  }
  _len(chain) {
    this.root.updateMatrixWorld(true);
    const a = chain[0].getWorldPosition(new THREE.Vector3()), b = chain[1].getWorldPosition(new THREE.Vector3()), c = chain[2].getWorldPosition(new THREE.Vector3());
    return [a.distanceTo(b), b.distanceTo(c)];
  }
  _dress(o) {
    const A = accessories();
    const head = this.bones.mixamorigHead;
    const inv = 1 / 0.01; // armature scale
    const attach = (mesh, y, z = 0.0) => { mesh.scale.setScalar(inv); mesh.position.set(0, y * inv, z * inv); mesh.castShadow = true; head.add(mesh); return mesh; };
    const R = mulberry32(this.seed);
    if (o.hat === 'fedora') { attach(new THREE.Mesh(A.fedora.geo, A.mats.felt[Math.floor(R() * 3)]), 0.155, -0.005); attach(new THREE.Mesh(A.fedora.band, A.mats.band), 0.155, -0.005); }
    else if (o.hat === 'panama') { attach(new THREE.Mesh(A.panama.geo, A.mats.panama), 0.155, -0.005); attach(new THREE.Mesh(A.panama.band, A.mats.band), 0.155, -0.005); }
    else if (o.hat === 'straw') { attach(new THREE.Mesh(A.straw.geo, A.mats.straw), 0.16, -0.005); attach(new THREE.Mesh(A.straw.band, A.mats.band), 0.16, -0.005); }
    else if (o.hat === 'cap') attach(new THREE.Mesh(A.cap.geo, A.mats.olive), 0.14, 0.0);
    else if (o.hat === 'beret') { const m = attach(new THREE.Mesh(A.beret.geo, A.mats.beret), 0.16, -0.01); m.rotation.z = 0.15; }
    else if (o.hat === 'bandana') attach(new THREE.Mesh(A.bandana.geo, A.mats.bandana), 0.11, -0.005);
    if (o.glasses) attach(new THREE.Mesh(A.glasses.geo, A.mats.glasses), 0.066, 0.095);
    if (o.skin !== undefined) { const f = attach(new THREE.Mesh(faceGeo(o, R), FACE_MAT()), 0, 0); f.castShadow = false; }
  }
  giveWeapon(kind) {
    if (this.weapon) this.weapon.parent.remove(this.weapon);
    if (!kind) { this.weapon = null; return; }
    const g = npcGun(kind);
    g.userData.kind = kind;
    // weapon lives in world space (character group), placed each frame in aim
    this.group.add(g);
    this.weapon = g;
  }
  play(name, fade = 0.25) {
    if (!this.actions[name]) name = 'idle';
    if (this.cur === name) return;
    const a = this.actions[name];
    if (name === 'agree' || name === 'shake') a.time = 0;
    this.cur = name;
    this.fade = fade;
  }
  muzzleWorld(out) {
    if (!this.weapon) return this.headPos(out);
    return out.copy(this.weapon.userData.muzzle).applyMatrix4(this.weapon.matrixWorld);
  }
  headPos(out) { this.head.getWorldPosition(out); return out; }
  chestPos(out) { this.spine.getWorldPosition(out); return out; }

  update(dt, cam, distSq) {
    // LOD: throttle far animation updates
    this._acc += dt;
    const skip = distSq > 90 * 90 ? 4 : distSq > 45 * 45 ? 2 : 1;
    this.lodSkip = (this.lodSkip + 1) % skip;
    if (this.lodSkip !== 0 && !this.koing) return;
    const adt = this._acc; this._acc = 0;
    // crossfade weights
    const k = 1 - Math.exp(-adt / Math.max(0.05, this.fade || 0.25) * 2.2);
    for (const n in this.actions) {
      const a = this.actions[n];
      const target = n === this.cur ? 1 : 0;
      const w = lerp(a.getEffectiveWeight(), target, k);
      a.setEffectiveWeight(w < 0.003 ? 0 : w);
    }
    for (const n of ['walk', 'run', 'sneak']) this.actions[n].timeScale = this.speedScale;
    this.mixer.update(adt);
    this.root.updateMatrixWorld(true);
    // procedural layers
    this._headLook();
    if (this.seat) this._seated();
    else if (this.surrenderW > 0.01) this._surrender();
    else if (this.cowerW > 0.01) this._cower();
    else if (this.weapon) this._aim();
    if (this.hit > 0) { this.hit = Math.max(0, this.hit - adt * 4); this._flinch(); }
    if (this.koing || this.ko > 0) this._koPose(adt);
    if (this.weapon) this.weapon.visible = this.ko < 0.3;
  }

  // ---- procedural layers --------------------------------------------------------
  _rotateBoneWorld(bone, q) {
    // apply world-space rotation q to bone (pre-multiply), convert back to local
    bone.parent.getWorldQuaternion(_q2);
    const wq = _q.copy(_q2).multiply(bone.quaternion);
    wq.premultiply(q);
    bone.quaternion.copy(_q2.invert().multiply(wq));
    bone.updateMatrixWorld(true);
  }
  _headLook() {
    if (this.headLookW < 0.01 || this.ko > 0.1) return;
    const h = this.head.getWorldPosition(_v);
    const fwd = _v2.set(0, 0, 1).applyQuaternion(this.group.quaternion);
    const to = _v3.subVectors(this.headLook, h).normalize();
    // limit to 70 degrees
    const ang = Math.acos(clamp(fwd.dot(to), -1, 1));
    if (ang > 1.3) return;
    const q = new THREE.Quaternion().setFromUnitVectors(fwd, to);
    q.slerp(new THREE.Quaternion(), 1 - this.headLookW * 0.8);
    this._rotateBoneWorld(this.spine, new THREE.Quaternion().slerp(q, 0.3));
    this._rotateBoneWorld(this.head, new THREE.Quaternion().slerp(q, 0.6));
  }
  _aim() {
    const w = this.aimW, gun = this.weapon;
    // weapon held at the chest, pointing at the aim target (or lowered when relaxed)
    const chest = this.spine.getWorldPosition(_v);
    const fwd = _v2.set(0, 0, 1).applyQuaternion(this.group.quaternion);
    const right = _v3.set(-1, 0, 0).applyQuaternion(this.group.quaternion);
    const dir = new THREE.Vector3().subVectors(this.aimTarget, chest).normalize();
    const low = fwd.clone().multiplyScalar(0.6).add(new THREE.Vector3(0, -0.8, 0)).add(right.clone().multiplyScalar(-0.3)).normalize();
    const d = low.lerp(dir, w).normalize();
    const pistol = gun.userData.kind === 'pistol';
    // gun position: right of chest, slightly forward
    const gp = chest.clone().addScaledVector(right, pistol ? 0.05 : 0.12).add(_v.set(0, pistol ? 0.02 : -0.05, 0)).addScaledVector(d, pistol ? 0.45 : 0.2 + 0.08 * w);
    if (!pistol) gp.addScaledVector(fwd, -0.02);
    this.group.updateMatrixWorld();
    const inv = new THREE.Matrix4().copy(this.group.matrixWorld).invert();
    const m = new THREE.Matrix4().lookAt(new THREE.Vector3(), d.clone().negate(), new THREE.Vector3(0, 1, 0));
    const wq = new THREE.Quaternion().setFromRotationMatrix(m);
    const gq = new THREE.Quaternion(); this.group.getWorldQuaternion(gq);
    gun.position.copy(gp).applyMatrix4(inv);
    gun.quaternion.copy(gq.invert().multiply(wq));
    gun.updateMatrixWorld(true);
    // hands to the gun
    const grip = new THREE.Vector3(0, -0.03, 0).applyMatrix4(gun.matrixWorld);
    const pole = right.clone().multiplyScalar(1).add(new THREE.Vector3(0, -1, 0));
    this._ik(this.armR, this.lenR, grip, pole, 1);
    if (gun.userData.support) { const sp = gun.userData.support.clone().applyMatrix4(gun.matrixWorld); this._ik(this.armL, this.lenL, sp, right.clone().multiplyScalar(-1).add(new THREE.Vector3(0, -1, 0)), 1); }
    else if (pistol && w > 0.5) { this._ik(this.armL, this.lenL, grip.clone().addScaledVector(right, 0.04), right.clone().multiplyScalar(-1).add(new THREE.Vector3(0, -1, 0)), w); }
  }
  // seated driver / passenger: thighs forward, shins down, hands on the wheel
  _seated() {
    const S = this.seat, b = this.bones;
    const right = _v3.set(1, 0, 0).applyQuaternion(this.group.getWorldQuaternion(_q));
    for (const side of ['Left', 'Right']) {
      this._rotateBoneWorld(b['mixamorig' + side + 'UpLeg'], new THREE.Quaternion().setFromAxisAngle(right, -1.45));
      this._rotateBoneWorld(b['mixamorig' + side + 'Leg'], new THREE.Quaternion().setFromAxisAngle(right, 1.35));
    }
    this._rotateBoneWorld(this.spine, new THREE.Quaternion().setFromAxisAngle(right, -0.12));
    if (S.wheel) {
      const w = S.wheel; // world positions for both hands
      const r2 = right.clone();
      this._ik(this.armR, this.lenR, w.R, r2.clone().multiplyScalar(-1).add(new THREE.Vector3(0, -1, 0)), 1);
      this._ik(this.armL, this.lenL, w.L, r2.clone().add(new THREE.Vector3(0, -1, 0)), 1);
    }
  }
  _surrender() {
    const w = this.surrenderW;
    const head = this.head.getWorldPosition(_v);
    const right = _v3.set(-1, 0, 0).applyQuaternion(this.group.quaternion);
    const tR = head.clone().addScaledVector(right, 0.28).add(_v2.set(0, 0.25, 0));
    const tL = head.clone().addScaledVector(right, -0.28).add(_v2.set(0, 0.25, 0));
    this._ik(this.armR, this.lenR, tR, right.clone().add(new THREE.Vector3(0, -0.5, 0)), w);
    this._ik(this.armL, this.lenL, tL, right.clone().negate().add(new THREE.Vector3(0, -0.5, 0)), w);
  }
  _cower() {
    const w = this.cowerW;
    const head = this.head.getWorldPosition(_v);
    const right = _v3.set(-1, 0, 0).applyQuaternion(this.group.quaternion);
    const fwd = _v2.set(0, 0, 1).applyQuaternion(this.group.quaternion);
    const tR = head.clone().addScaledVector(right, 0.08).addScaledVector(fwd, 0.04).add(new THREE.Vector3(0, 0.1, 0));
    const tL = head.clone().addScaledVector(right, -0.08).addScaledVector(fwd, 0.04).add(new THREE.Vector3(0, 0.1, 0));
    this._ik(this.armR, this.lenR, tR, right.clone().add(fwd), w);
    this._ik(this.armL, this.lenL, tL, right.clone().negate().add(fwd), w);
  }
  _flinch() {
    const a = this.hit * 0.35;
    const axis = new THREE.Vector3(this.hitDir.z, 0, -this.hitDir.x).normalize();
    this._rotateBoneWorld(this.spine, new THREE.Quaternion().setFromAxisAngle(axis, a));
    this._rotateBoneWorld(this.head, new THREE.Quaternion().setFromAxisAngle(axis, a * 0.8));
  }
  // analytic two-bone IK on a skinned chain
  _ik(chain, len, target, pole, w) {
    if (w <= 0.001) return;
    const [A, B, C] = chain;
    const a = A.getWorldPosition(new THREE.Vector3()), b = B.getWorldPosition(new THREE.Vector3()), c = C.getWorldPosition(new THREE.Vector3());
    const t = a.clone().lerp(target, 1); // full target, blended through rotation slerp
    const l1 = len[0], l2 = len[1];
    const d = clamp(a.distanceTo(t), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
    // desired elbow position
    const dir = t.clone().sub(a).normalize();
    const pn = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
    const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    const e = a.clone().addScaledVector(dir, x).addScaledVector(pn, h);
    // rotate upper bone so (b - a) -> (e - a)
    const q1 = new THREE.Quaternion().setFromUnitVectors(b.clone().sub(a).normalize(), e.clone().sub(a).normalize());
    if (w < 1) q1.slerp(new THREE.Quaternion(), 1 - w);
    this._rotateBoneWorld(A, q1);
    const b2 = B.getWorldPosition(new THREE.Vector3()), c2 = C.getWorldPosition(new THREE.Vector3());
    const tt = a.clone().addScaledVector(dir, d);
    const q2 = new THREE.Quaternion().setFromUnitVectors(c2.clone().sub(b2).normalize(), tt.sub(b2).normalize());
    if (w < 1) q2.slerp(new THREE.Quaternion(), 1 - w);
    this._rotateBoneWorld(B, q2);
  }

  // ---- knock-out fall (procedural, cartoon-safe) -----------------------------------
  knockOut(dir) {
    if (this.koing || this.ko > 0) return;
    this.koing = true; this.koT = 0;
    // fall away from the hit direction
    const fwd = _v.set(0, 0, 1).applyQuaternion(this.group.quaternion);
    this.koDir = dir ? (fwd.dot(dir) > 0 ? -1 : 1) : (Math.random() < 0.5 ? 1 : -1);
    this.koSide = (Math.random() - 0.5) * 0.6;
    this.play('sad', 0.15);
  }
  _koPose(dt) {
    this.koT += dt;
    const t = this.koT;
    // 0-0.3 stagger & knees give, 0.3-0.75 topple, bounce
    const buckle = easeInOut(clamp(t / 0.35, 0, 1));
    const fall = easeInCubic(clamp((t - 0.25) / 0.5, 0, 1));
    const bounce = t > 0.75 ? Math.sin(clamp((t - 0.75) / 0.25, 0, 1) * Math.PI) * 0.06 * Math.exp(-(t - 0.75) * 3) : 0;
    this.ko = fall;
    // body pivot at the feet: tilt the whole skeleton
    const ang = (Math.PI / 2 - 0.08) * fall - bounce;
    this.root.quaternion.identity();
    const tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(-this.koDir * ang, 0, this.koSide * fall));
    this.root.quaternion.premultiply(tilt);
    this.root.position.y = -0.25 * buckle * (1 - fall) + 0.12 * fall;
    this.root.position.z = this.koDir * -0.2 * fall;
    // limbs go loose
    if (fall > 0.2) {
      const spread = fall;
      const arms = [this.bones.mixamorigRightArm, this.bones.mixamorigLeftArm];
      arms.forEach((bn, i) => this._rotateBoneWorld(bn, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (i ? -1 : 1) * 0.4 * spread)));
      this._rotateBoneWorld(this.head, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.3 * spread * -this.koDir));
    }
    if (t > 1.2) this.koing = false;
  }
  reviveFromKO() { this.ko = 0; this.koing = false; this.root.position.set(0, 0, 0); this.root.quaternion.identity(); this.play('idle', 0.4); }
  // Culling, set every frame by game.js: skinned meshes can't be frustum-culled by
  // three.js (their bounds don't follow the animation), so this is done per character.
  setCull(show, shadow) {
    if (this.root.visible !== show) this.root.visible = show;
    if (this._shadow === shadow) return;
    this._shadow = shadow;
    if (!this._casters) { this._casters = []; this.root.traverse(o => { if (o.isMesh && o.castShadow) this._casters.push(o); }); }
    for (const m of this._casters) m.castShadow = shadow;
  }
  setFade(f) { for (const m of this.mats) if (m.userData.U) m.userData.U.uFade.value = f; this.group.visible = f > 0.02; }
  dispose() { this.mixer.stopAllAction(); this.group.removeFromParent(); }
}
