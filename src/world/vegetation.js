// Vegetation: palms, jungle & flamboyant trees, bushes, ferns, sugar cane,
// coffee rows and a GPU-instanced grass field around the camera.
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { RNG, Simplex2, smoothstep } from '../core/math.js';
import { WORLD_HALF, WORLD_SIZE } from './layout.js';
import { palmFrondTexture, leafClusterTexture, fernTexture } from '../render/foliagetex.js';
import { makePropMaterial } from './builder.js';
import { NOISE_GLSL } from '../render/glsl.js';
import { PROP_LAYER } from '../render/materials.js';

const VCHUNK = 256;
const NVC = WORLD_SIZE / VCHUNK;

const WIND_GLSL = /* glsl */`
uniform float uTime; uniform float uWind;
vec3 windOffset(vec3 wp, float w, float flutter){
  float ph = wp.x * 0.07 + wp.z * 0.05;
  float sway = sin(uTime * 0.9 + ph) * 0.6 + sin(uTime * 1.7 + ph * 1.3) * 0.25;
  vec3 o = vec3(0.6, 0.0, 0.35) * sway * w * uWind;
  o += vec3(sin(uTime * 4.0 + wp.y * 2.0 + ph * 5.0), sin(uTime * 5.1 + wp.x) * 0.5, cos(uTime * 3.7 + wp.z * 2.0)) * flutter * 0.08 * uWind;
  return o;
}`;

// ---------- materials ----------
function foliageMaterial(map, U, opts = {}) {
  const m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true, roughness: 0.75, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec2 aWind;\n${WIND_GLSL}\nvarying float vBack;`)
      .replace('#include <begin_vertex>', `vec3 transformed = vec3(position);
#ifdef USE_INSTANCING
vec4 iw = modelMatrix * instanceMatrix * vec4(position, 1.0);
vec3 wo = windOffset(iw.xyz, aWind.x, aWind.y);
transformed += (inverse(mat3(modelMatrix * instanceMatrix)) * wo);
#endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uSunDir; uniform vec3 uSunCol; uniform float uDay;')
      .replace('#include <alphatest_fragment>', `{
  // keep alpha-tested foliage from thinning out in distant mip levels
  vec2 dd = max(abs(dFdx(vMapUv)), abs(dFdy(vMapUv))) * 512.0;
  float mip = max(0.0, log2(max(dd.x, dd.y)));
  diffuseColor.a *= 1.0 + mip * 0.32;
}
#include <alphatest_fragment>`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
  vec3 vdir = normalize(vViewPosition);
  vec3 sunV = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
  float back = pow(max(dot(vdir, sunV), 0.0), 3.0);
  totalEmissiveRadiance += diffuseColor.rgb * uSunCol * back * 0.55 * uDay;
}`);
  };
  m.customProgramCacheKey = () => 'foliage-v1' + (opts.key || '');
  return m;
}

// ---------- geometry ----------
function quadStrip(points, widths, normalsUp, colors, wind, out) {
  // points: array of centers; across vectors given per point (widths = [ax,ay,az] half-width vectors)
  const base = out.pos.length / 3;
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const p = points[i], a = widths[i];
    for (const s of [-1, 0, 1]) {
      out.pos.push(p.x + a.x * s, p.y + a.y * s - (s !== 0 ? a.fold : 0), p.z + a.z * s);
      out.uv.push(i / (n - 1), s * 0.5 + 0.5);
      const nu = normalsUp[i]; out.nor.push(nu.x, nu.y, nu.z);
      out.col.push(colors[0], colors[1], colors[2]);
      out.wind.push(wind[i][0], wind[i][1]);
    }
  }
  for (let i = 0; i < n - 1; i++) for (let s = 0; s < 2; s++) {
    const a = base + i * 3 + s, b = base + (i + 1) * 3 + s;
    out.idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
}
function finishGeo(out) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(out.nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(out.uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(out.col, 3));
  g.setAttribute('aWind', new THREE.Float32BufferAttribute(out.wind, 2));
  g.setIndex(out.idx);
  g.computeBoundingSphere();
  return g;
}

function palmGeometry(seed, lod) {
  const R = new RNG(seed);
  const H = 9 + R.range(-1, 2);
  const lean = R.range(0.6, 1.6) * (seed % 2 ? 1 : 0.5);
  const top = new THREE.Vector3(lean * 1.3, H, 0);
  const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(lean * 0.1, H * 0.55, 0), top);
  // trunk (prop material: bark layer)
  const radial = lod ? 5 : 8, lenSeg = lod ? 3 : 10;
  const tpos = [], tnor = [], tuv = [], tidx = [], tcol = [], tlay = [], tsurf = [], twind = [];
  for (let i = 0; i <= lenSeg; i++) {
    const t = i / lenSeg;
    const c = curve.getPoint(t), tan = curve.getTangent(t);
    const nrm = new THREE.Vector3(1, 0, 0).sub(tan.clone().multiplyScalar(tan.x)).normalize();
    const bin = new THREE.Vector3().crossVectors(tan, nrm).normalize();
    const r = 0.17 + (1 - t) * 0.06 + Math.max(0, 0.18 - t * 1.6) + Math.sin(t * 60) * 0.005;
    for (let j = 0; j <= radial; j++) {
      const a = j / radial * Math.PI * 2;
      const dx = Math.cos(a), dz = Math.sin(a);
      const nx = nrm.x * dx + bin.x * dz, ny = nrm.y * dx + bin.y * dz, nz = nrm.z * dx + bin.z * dz;
      tpos.push(c.x + nx * r, c.y + ny * r, c.z + nz * r); tnor.push(nx, ny, nz);
      tuv.push(j / radial * 1.5, t * H / 1.4); tcol.push(0.95, 0.9, 0.85); tlay.push(PROP_LAYER.bark); tsurf.push(0, 0);
      const w = Math.pow(t, 2) * 0.35; twind.push(w, 0);
    }
  }
  for (let i = 0; i < lenSeg; i++) for (let j = 0; j < radial; j++) { const a = i * (radial + 1) + j, b = a + radial + 1; tidx.push(a, b, a + 1, a + 1, b, b + 1); }
  const trunk = new THREE.BufferGeometry();
  trunk.setAttribute('position', new THREE.Float32BufferAttribute(tpos, 3));
  trunk.setAttribute('normal', new THREE.Float32BufferAttribute(tnor, 3));
  trunk.setAttribute('uv', new THREE.Float32BufferAttribute(tuv, 2));
  trunk.setAttribute('color', new THREE.Float32BufferAttribute(tcol, 3));
  trunk.setAttribute('aLayer', new THREE.Float32BufferAttribute(tlay, 1));
  trunk.setAttribute('aSurf', new THREE.Float32BufferAttribute(tsurf, 2));
  trunk.setAttribute('aWind', new THREE.Float32BufferAttribute(twind, 2));
  trunk.setIndex(tidx); trunk.computeBoundingSphere();
  // crown fronds
  const out = { pos: [], nor: [], uv: [], col: [], wind: [], idx: [] };
  const nF = lod ? 8 : 13;
  const seg = lod ? 3 : 7;
  for (let f = 0; f < nF; f++) {
    const ang = f / nF * Math.PI * 2 + R.range(-0.2, 0.2);
    const dead = f >= nF - 2 && !lod;
    const len = R.range(3.4, 4.6) * (dead ? 0.8 : 1);
    const lift = dead ? -1.2 : R.range(0.2, 0.75);
    const dir = new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang));
    const side = new THREE.Vector3(-dir.z, 0, dir.x);
    const pts = [], wid = [], nups = [], winds = [];
    for (let i = 0; i <= seg; i++) {
      const s = i / seg;
      const droop = dead ? -s * 2.2 : (lift * Math.sin(s * Math.PI * 0.8) * 1.6 - s * s * 2.4);
      const p = top.clone().add(dir.clone().multiplyScalar(s * len)).add(new THREE.Vector3(0, droop, 0));
      pts.push(p);
      const w = (0.15 + Math.sin(Math.min(1, s * 1.15) * Math.PI) * 0.85) * 0.95;
      const a = side.clone().multiplyScalar(w); a.fold = w * 0.35 * s;
      wid.push(a);
      nups.push(new THREE.Vector3(dir.x * 0.3, 1, dir.z * 0.3).normalize());
      winds.push([1.0, s * s * (dead ? 0.3 : 1)]);
    }
    const tint = dead ? [0.78, 0.6, 0.35] : [R.range(0.85, 1.08), R.range(0.92, 1.08), R.range(0.85, 1.0)];
    quadStrip(pts, wid, nups, tint, winds, out);
  }
  // coconuts (as tiny dark frond-less cards would look wrong; use small boxes in the trunk geometry instead)
  if (!lod) {
    const ng = new THREE.SphereGeometry(0.16, 6, 5);
    const nt = R.int(3, 6);
    let off = tpos.length / 3;
    for (let k = 0; k < nt; k++) {
      const a = k / nt * Math.PI * 2;
      const cpos = ng.attributes.position, cn = ng.attributes.normal;
      for (let i = 0; i < cpos.count; i++) {
        tpos.push(top.x + Math.cos(a) * 0.28 + cpos.getX(i), top.y - 0.35 + cpos.getY(i), top.z + Math.sin(a) * 0.28 + cpos.getZ(i));
        tnor.push(cn.getX(i), cn.getY(i), cn.getZ(i)); tuv.push(cpos.getX(i), cpos.getY(i)); tcol.push(0.45, 0.42, 0.2); tlay.push(PROP_LAYER.paint); tsurf.push(0, 0); twind.push(0.35, 0);
      }
      for (let i = 0; i < ng.index.count; i++) tidx.push(off + ng.index.getX(i));
      off += cpos.count;
    }
    ng.dispose();
    trunk.setAttribute('position', new THREE.Float32BufferAttribute(tpos, 3));
    trunk.setAttribute('normal', new THREE.Float32BufferAttribute(tnor, 3));
    trunk.setAttribute('uv', new THREE.Float32BufferAttribute(tuv, 2));
    trunk.setAttribute('color', new THREE.Float32BufferAttribute(tcol, 3));
    trunk.setAttribute('aLayer', new THREE.Float32BufferAttribute(tlay, 1));
    trunk.setAttribute('aSurf', new THREE.Float32BufferAttribute(tsurf, 2));
    trunk.setAttribute('aWind', new THREE.Float32BufferAttribute(twind, 2));
    trunk.setIndex(tidx); trunk.computeBoundingSphere();
  }
  return { trunk, crown: finishGeo(out), height: H };
}

// crossed-card cluster geometry (bushes / canopies). cards: [{x,y,z,s}]
function cardCluster(cards, center, tint, windW, rot = true) {
  const out = { pos: [], nor: [], uv: [], col: [], wind: [], idx: [] };
  for (const c of cards) {
    const n = rot ? 3 : 2;
    for (let k = 0; k < n; k++) {
      const a = k / n * Math.PI + (c.r || 0);
      const dx = Math.cos(a) * c.s / 2, dz = Math.sin(a) * c.s / 2;
      const base = out.pos.length / 3;
      const corners = [[-dx, -c.s / 2, -dz, 0, 0], [dx, -c.s / 2, dz, 1, 0], [dx, c.s / 2, dz, 1, 1], [-dx, c.s / 2, -dz, 0, 1]];
      if (c.flat) { corners[0] = [-c.s / 2, 0, -c.s / 2, 0, 0]; corners[1] = [c.s / 2, 0, -c.s / 2, 1, 0]; corners[2] = [c.s / 2, 0, c.s / 2, 1, 1]; corners[3] = [-c.s / 2, 0, c.s / 2, 0, 1]; }
      for (const [x, y, z, u, v] of corners) {
        const px = c.x + x, py = c.y + y, pz = c.z + z;
        out.pos.push(px, py, pz);
        const nx = px - center.x, ny = py - center.y + 0.6, nz = pz - center.z; const l = Math.hypot(nx, ny, nz) || 1;
        out.nor.push(nx / l, ny / l, nz / l);
        out.uv.push(u, v);
        const tv = c.tint || tint;
        out.col.push(tv[0], tv[1], tv[2]);
        out.wind.push(windW * Math.max(0, py) / 6, 0.6);
      }
      out.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  return finishGeo(out);
}

function broadleafGeometry(seed, lod, kind) {
  const R = new RNG(seed);
  const H = kind === 'flame' ? R.range(6, 8) : R.range(9, 14);
  // trunk & branches into a prop-material geometry
  const parts = [];
  const trunkTop = new THREE.Vector3(R.range(-0.5, 0.5), H * 0.55, R.range(-0.5, 0.5));
  parts.push([new THREE.Vector3(0, -0.3, 0), trunkTop, 0.38, 0.26]);
  const nb = lod ? 2 : 4;
  const tips = [];
  for (let b = 0; b < nb; b++) {
    const a = b / nb * Math.PI * 2 + R.range(-0.3, 0.3);
    const tip = trunkTop.clone().add(new THREE.Vector3(Math.cos(a) * H * 0.28, H * R.range(0.2, 0.35), Math.sin(a) * H * 0.28));
    parts.push([trunkTop, tip, 0.22, 0.1]);
    tips.push(tip);
  }
  const tg = { pos: [], nor: [], uv: [], col: [], lay: [], surf: [], wind: [], idx: [] };
  for (const [a, b, r0, r1] of parts) {
    const g = new THREE.CylinderGeometry(r1, r0, a.distanceTo(b), lod ? 4 : 7, 1, true);
    const dir = b.clone().sub(a); const len = dir.length();
    const m = new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()), new THREE.Vector3(1, 1, 1));
    const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
    const off = tg.pos.length / 3; const nm = new THREE.Matrix3().getNormalMatrix(m); const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m); tg.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); tg.nor.push(v.x, v.y, v.z);
      tg.uv.push(uv.getX(i) * 2, uv.getY(i) * len / 1.5); tg.col.push(0.75, 0.7, 0.65); tg.lay.push(PROP_LAYER.bark); tg.surf.push(0, 0);
      const wy = (tg.pos[tg.pos.length - 2]) / H; tg.wind.push(wy * wy * 0.4, 0);
    }
    for (let i = 0; i < g.index.count; i++) tg.idx.push(off + g.index.getX(i));
    g.dispose();
  }
  const trunk = new THREE.BufferGeometry();
  trunk.setAttribute('position', new THREE.Float32BufferAttribute(tg.pos, 3));
  trunk.setAttribute('normal', new THREE.Float32BufferAttribute(tg.nor, 3));
  trunk.setAttribute('uv', new THREE.Float32BufferAttribute(tg.uv, 2));
  trunk.setAttribute('color', new THREE.Float32BufferAttribute(tg.col, 3));
  trunk.setAttribute('aLayer', new THREE.Float32BufferAttribute(tg.lay, 1));
  trunk.setAttribute('aSurf', new THREE.Float32BufferAttribute(tg.surf, 2));
  trunk.setAttribute('aWind', new THREE.Float32BufferAttribute(tg.wind, 2));
  trunk.setIndex(tg.idx); trunk.computeBoundingSphere();
  // canopy cards
  const cards = [];
  const center = new THREE.Vector3(0, H * 0.78, 0);
  const nC = lod ? 5 : 12;
  for (let i = 0; i < nC; i++) {
    const tip = tips[i % tips.length];
    const s = (kind === 'flame' ? 4.6 : 5.5) * R.range(0.8, 1.15);
    cards.push({ x: tip.x * R.range(0.6, 1.2) + R.range(-1, 1), y: tip.y + R.range(-1.2, 1.2), z: tip.z * R.range(0.6, 1.2) + R.range(-1, 1), s, r: R.range(0, 3), tint: [R.range(0.85, 1.05), R.range(0.9, 1.05), R.range(0.85, 1.0)] });
  }
  if (kind === 'flame') for (let i = 0; i < (lod ? 2 : 5); i++) cards.push({ x: R.range(-3, 3), y: H * 0.82 + R.range(-0.5, 0.8), z: R.range(-3, 3), s: 5.5, flat: true, r: 0, tint: [1, 1, 1] });
  return { trunk, crown: cardCluster(cards, center, [1, 1, 1], 0.6), height: H };
}

// ---------- placement / instancing ----------
export class Vegetation {
  constructor(W) {
    this.W = W;
    const scene = W.scene;
    this.U = {
      uTime: { value: 0 }, uWind: { value: 1 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(1, 1, 1) }, uDay: { value: 1 },
    };
    const frond = palmFrondTexture();
    const leaf = leafClusterTexture(7, [62, 112, 40]);
    const leafDark = leafClusterTexture(11, [48, 92, 36]);
    const flame = leafClusterTexture(13, [70, 110, 40], [235, 70, 35]);
    const hibiscus = leafClusterTexture(17, [55, 100, 38], [235, 60, 110]);
    const fern = fernTexture();
    this.mats = {
      frond: foliageMaterial(frond, this.U, { key: 'frond' }),
      leaf: foliageMaterial(leaf, this.U, { key: 'leaf' }),
      leafDark: foliageMaterial(leafDark, this.U, { key: 'leafd' }),
      flame: foliageMaterial(flame, this.U, { key: 'flame' }),
      hibiscus: foliageMaterial(hibiscus, this.U, { key: 'hib' }),
      fern: foliageMaterial(fern, this.U, { key: 'fern' }),
      bark: this._barkMaterial(),
    };
    this.types = {
      palmA: [palmGeometry(3, 0), palmGeometry(3, 1)],
      palmB: [palmGeometry(8, 0), palmGeometry(8, 1)],
      tree: [broadleafGeometry(5, 0, 'tree'), broadleafGeometry(5, 1, 'tree')],
      flame: [broadleafGeometry(21, 0, 'flame'), broadleafGeometry(21, 1, 'flame')],
    };
    const bushCards = (R, n, s, h) => { const c = []; for (let i = 0; i < n; i++) c.push({ x: R.range(-0.7, 0.7), y: h + R.range(-0.2, 0.3), z: R.range(-0.7, 0.7), s: s * R.range(0.8, 1.2), r: R.range(0, 3) }); return c; };
    const R = new RNG(9);
    this.bushGeo = cardCluster(bushCards(R, 4, 1.8, 0.8), new THREE.Vector3(0, 0.3, 0), [1, 1, 1], 0.5);
    this.fernGeo = cardCluster([{ x: 0, y: 0.5, z: 0, s: 1.3, r: 0 }, { x: 0.2, y: 0.45, z: 0.1, s: 1.1, r: 0.7 }], new THREE.Vector3(0, 0, 0), [1, 1, 1], 0.6);
    this.chunks = [];
    this.instances = { palmA: [], palmB: [], tree: [], flame: [], bush: [], hib: [], fern: [] };
    this.scatter();
    this.buildInstanced(scene);
    this.buildCane(scene);
    this.grass = new GrassField(W, this.U);
  }

  _barkMaterial() {
    const m = makePropMaterial(G.tex.props);
    const prev = m.onBeforeCompile;
    m.onBeforeCompile = (sh) => {
      prev(sh);
      Object.assign(sh.uniforms, this.U);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>\nattribute vec2 aWind;\n${WIND_GLSL.replace('uniform float uTime;', 'uniform float uTime;')}`)
        .replace('#include <begin_vertex>', `vec3 transformed = vec3(position);
#ifdef USE_INSTANCING
vec4 iw = modelMatrix * instanceMatrix * vec4(position, 1.0);
transformed += inverse(mat3(modelMatrix * instanceMatrix)) * windOffset(iw.xyz, aWind.x, aWind.y);
#endif`);
    };
    m.customProgramCacheKey = () => 'bark-wind-v1';
    return m;
  }

  scatter() {
    const W = this.W, hm = W.hm, col = W.col;
    const R = new RNG(4242);
    const noise = new Simplex2(99);
    const tmp = [];
    const blocked = (x, z, r) => {
      col.query(x - r, z - r, x + r, z + r, tmp);
      for (const c of tmp) if (c.containsXZ(x, z, r)) return true;
      return false;
    };
    const add = (type, x, z, s, ry) => {
      const y = hm.heightAt(x, z);
      this.instances[type].push({ x, y, z, s, ry });
      if (type === 'palmA' || type === 'palmB' || type === 'tree' || type === 'flame') {
        W.col.box(x, y + 2, z, 0.45 * s, 4, 0.45 * s, 0, 'wood', { tree: true, noNav: false });
      }
    };
    // explicit placements (town, villas, outposts)
    for (const p of W.palms) add(R.chance(0.5) ? 'palmA' : 'palmB', p.x, p.z, p.s || 1, R.range(0, 6.28));
    for (const b of W.bushes) add(b.flower ? 'hib' : 'bush', b.x, b.z, R.range(0.8, 1.2), R.range(0, 6.28));
    // procedural scatter
    const step = 7;
    for (let z = -WORLD_HALF + 20; z < WORLD_HALF - 20; z += step) for (let x = -WORLD_HALF + 20; x < WORLD_HALF - 20; x += step) {
      const px = x + R.range(-step * 0.45, step * 0.45), pz = z + R.range(-step * 0.45, step * 0.45);
      const h = hm.heightAt(px, pz);
      if (h < 0.9) continue;
      const k = hm.idxAt(px, pz);
      if (hm.zoneMask[k]) continue;
      if (hm.roadDist[k] < 3.5) continue;
      const nY = hm.normals[k * 4 + 1] / 255 * 2 - 1;
      if (nY < 0.82) continue;
      const forest = noise.fbm(px * 0.0045, pz * 0.0045, 4) * 0.5 + 0.5;
      const jungle = smoothstep(0.45, 0.7, forest) * smoothstep(8, 40, h);
      const coastal = 1 - smoothstep(3, 28, h);
      const r = R.next();
      let type = null, s = R.range(0.85, 1.2);
      if (coastal > 0.3 && r < 0.11 * coastal + 0.02) type = R.chance(0.5) ? 'palmA' : 'palmB';
      else if (jungle > 0.2 && r < 0.2 * jungle) type = R.chance(0.08) ? 'flame' : 'tree';
      else if (r < 0.03) type = h < 40 ? (R.chance(0.6) ? 'palmA' : 'palmB') : 'tree';
      else if (r < 0.03 + 0.012) type = 'flame';
      if (type) {
        if (blocked(px, pz, 2.5)) continue;
        add(type, px, pz, s, R.range(0, 6.28));
        continue;
      }
      const r2 = R.next();
      if (r2 < 0.10 + jungle * 0.25) { if (!blocked(px, pz, 1.2)) add(R.chance(0.12) ? 'hib' : 'bush', px, pz, R.range(0.7, 1.3), R.range(0, 6.28)); }
      else if (r2 < 0.16 + jungle * 0.35) { if (!blocked(px, pz, 0.8)) add('fern', px, pz, R.range(0.8, 1.4), R.range(0, 6.28)); }
    }
    // coffee rows
    for (const row of W.coffeeRows) {
      const n = Math.floor(row.len / 1.6);
      for (let i = 0; i < n; i++) {
        const x = row.x + Math.sin(row.ry) * (i * 1.6 - row.len / 2), z = row.z + Math.cos(row.ry) * (i * 1.6 - row.len / 2);
        if (hm.heightAt(x, z) < 1 || blocked(x, z, 0.8)) continue;
        this.instances.bush.push({ x, y: hm.heightAt(x, z), z, s: R.range(0.8, 1.0), ry: R.range(0, 6.28) });
      }
    }
    let total = 0; for (const k in this.instances) total += this.instances[k].length;
    this.total = total;
  }

  buildInstanced(scene) {
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    const chunkMap = new Map();
    const getChunk = (x, z) => {
      const ci = Math.floor((x + WORLD_HALF) / VCHUNK), cj = Math.floor((z + WORLD_HALF) / VCHUNK);
      const key = ci + ',' + cj;
      let c = chunkMap.get(key);
      if (!c) { c = { ci, cj, center: new THREE.Vector3(-WORLD_HALF + (ci + 0.5) * VCHUNK, 0, -WORLD_HALF + (cj + 0.5) * VCHUNK), lists: {}, lod: [[], []], small: [] }; chunkMap.set(key, c); }
      return c;
    };
    for (const type in this.instances) for (const it of this.instances[type]) { const c = getChunk(it.x, it.z); (c.lists[type] = c.lists[type] || []).push(it); }
    const mk = (geo, mat, list, castShadow) => {
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((it, i) => { q.setFromAxisAngle(up, it.ry); m4.compose(new THREE.Vector3(it.x, it.y - 0.15, it.z), q, new THREE.Vector3(it.s, it.s, it.s)); im.setMatrixAt(i, m4); });
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      im.castShadow = castShadow; im.receiveShadow = true;
      im.matrixAutoUpdate = false;
      scene.add(im);
      return im;
    };
    for (const c of chunkMap.values()) {
      for (const type of ['palmA', 'palmB', 'tree', 'flame']) {
        const list = c.lists[type]; if (!list || !list.length) continue;
        const [g0, g1] = this.types[type];
        const crownMat = type.startsWith('palm') ? this.mats.frond : type === 'flame' ? this.mats.flame : this.mats.leaf;
        c.lod[0].push(mk(g0.trunk, this.mats.bark, list, true), mk(g0.crown, crownMat, list, true));
        c.lod[1].push(mk(g1.trunk, this.mats.bark, list, false), mk(g1.crown, crownMat, list, false));
      }
      if (c.lists.bush?.length) c.small.push(mk(this.bushGeo, this.mats.leafDark, c.lists.bush, false));
      if (c.lists.hib?.length) c.small.push(mk(this.bushGeo, this.mats.hibiscus, c.lists.hib, false));
      if (c.lists.fern?.length) c.small.push(mk(this.fernGeo, this.mats.fern, c.lists.fern, false));
      c.state = -1;
      this.chunks.push(c);
    }
  }

  buildCane(scene) {
    // sugar cane clumps: tall thin stalks + leaf blades
    const out = { pos: [], nor: [], uv: [], col: [], wind: [], idx: [] };
    const R = new RNG(31);
    // phones: fewer stalks per clump and sparser rows (the fields were ~750k triangles)
    const lite = !!G.R?.quality?.lite, stalks = lite ? 3 : 5, sx = lite ? 2.2 : 1.6, sz = lite ? 1.5 : 1.1;
    for (let s = 0; s < stalks; s++) {
      const ox = R.range(-0.25, 0.25), oz = R.range(-0.25, 0.25), H = R.range(2.2, 3.0);
      const pts = [], wid = [], nups = [], winds = [];
      for (let i = 0; i <= 3; i++) { const t = i / 3; pts.push(new THREE.Vector3(ox + t * 0.15, t * H, oz)); const a = new THREE.Vector3(0.05, 0, 0); a.fold = 0; wid.push(a); nups.push(new THREE.Vector3(0, 0, 1)); winds.push([t * t * 0.4, t]); }
      quadStrip(pts, wid, nups, [0.75, 0.85, 0.45], winds, out);
      for (let l = 0; l < 3; l++) {
        const a0 = R.range(0, 6.28), h0 = R.range(1.2, H);
        const lp = [], lw = [], ln = [], lwi = [];
        for (let i = 0; i <= 3; i++) { const t = i / 3; lp.push(new THREE.Vector3(ox + Math.cos(a0) * t * 1.1, h0 + Math.sin(t * 2.2) * 0.4 - t * 0.6, oz + Math.sin(a0) * t * 1.1)); const a = new THREE.Vector3(-Math.sin(a0) * 0.06, 0, Math.cos(a0) * 0.06); a.fold = 0; lw.push(a); ln.push(new THREE.Vector3(0, 1, 0)); lwi.push([0.5, t]); }
        quadStrip(lp, lw, ln, [0.55, 0.75, 0.3], lwi, out);
      }
    }
    const geo = finishGeo(out);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nattribute vec2 aWind;\n${WIND_GLSL}`)
        .replace('#include <begin_vertex>', `vec3 transformed = vec3(position);\n#ifdef USE_INSTANCING\nvec4 iw = modelMatrix * instanceMatrix * vec4(position, 1.0);\ntransformed += inverse(mat3(modelMatrix * instanceMatrix)) * windOffset(iw.xyz, aWind.x, aWind.y);\n#endif`);
    };
    mat.customProgramCacheKey = () => 'cane-v1';
    const hm = this.W.hm, m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
    for (const F of this.W.caneFields) {
      const list = [];
      for (let x = -F.w / 2; x < F.w / 2; x += sx) for (let z = -F.d / 2; z < F.d / 2; z += sz) {
        const px = F.x + x + R.range(-0.2, 0.2), pz = F.z + z + R.range(-0.2, 0.2);
        const h = hm.heightAt(px, pz);
        if (h < 1 || hm.roadDist[hm.idxAt(px, pz)] < 3 || hm.zoneMask[hm.idxAt(px, pz)]) continue;
        list.push([px, h, pz]);
      }
      if (!list.length) continue;
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((p, i) => { q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), R.range(0, 6.28)); const s = R.range(0.85, 1.15); m4.compose(new THREE.Vector3(p[0], p[1] - 0.1, p[2]), q, new THREE.Vector3(s, s, s)); im.setMatrixAt(i, m4); });
      im.computeBoundingSphere(); im.receiveShadow = true; im.castShadow = false;
      scene.add(im);
      this.W.caneMeshes = (this.W.caneMeshes || []).concat([im]);
      F.count = list.length;
    }
  }

  update(cam, dt) {
    const U = this.U;
    U.uTime.value = G.time;
    const sky = G.sky;
    if (sky) {
      U.uSunDir.value.copy(sky.sunDir.y > -0.04 ? sky.sunDir : sky.moonDir);
      U.uSunCol.value.copy(sky.sunColor);
      U.uDay.value = 1 - sky.nightFactor;
      U.uWind.value = 1 + sky.storm * 1.8;
    }
    const q = G.R.quality;
    const far = q.treeDist, near0 = 150;
    for (const c of this.chunks) {
      const dx = Math.max(Math.abs(cam.x - c.center.x) - VCHUNK / 2, 0), dz = Math.max(Math.abs(cam.z - c.center.z) - VCHUNK / 2, 0);
      const d = Math.hypot(dx, dz);
      const st = d < near0 ? 0 : d < far ? 1 : 2;
      if (st !== c.state) {
        c.state = st;
        for (const m of c.lod[0]) m.visible = st === 0;
        for (const m of c.lod[1]) m.visible = st === 1;
      }
      const smallVis = d < 160;
      for (const m of c.small) m.visible = smallVis;
    }
    this.grass.update(cam);
  }
}

// ---------- GPU grass ----------
class GrassField {
  constructor(W, U) {
    this.W = W;
    const q = G.R.quality;
    const count = q.grassCount;
    const grid = Math.floor(Math.sqrt(count));
    // blade clump geometry: 5 curved blades
    const pos = [], nor = [], tip = [];
    const R = new RNG(5);
    const idx = [];
    for (let b = 0; b < 5; b++) {
      const a = R.range(0, Math.PI * 2), ox = R.range(-0.18, 0.18), oz = R.range(-0.18, 0.18);
      const h = R.range(0.3, 0.62), w = R.range(0.022, 0.04), bend = R.range(0.1, 0.3);
      const dx = Math.cos(a), dz = Math.sin(a);
      const base = pos.length / 3;
      const segs = 3;
      for (let i = 0; i <= segs; i++) {
        const t = i / segs; const ww = w * (1 - t * 0.9);
        const cx = ox + dx * bend * t * t, cz = oz + dz * bend * t * t, cy = h * t;
        pos.push(cx - dz * ww, cy, cz + dx * ww, cx + dz * ww, cy, cz - dx * ww);
        nor.push(dx * 0.3, 1, dz * 0.3, dx * 0.3, 1, dz * 0.3);
        tip.push(t, t);
      }
      for (let i = 0; i < segs; i++) { const a0 = base + i * 2; idx.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2); }
    }
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('aTip', new THREE.Float32BufferAttribute(tip, 1));
    g.setIndex(idx);
    g.instanceCount = grid * grid;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    this.U = Object.assign({}, U, {
      uCam: { value: new THREE.Vector3() }, uRadius: { value: q.grassRadius }, uGrid: { value: grid },
      uHeight: { value: G.terrain.hTex }, uHN: { value: W.hm.N }, uCell: { value: W.hm.cell }, uHalf: { value: WORLD_HALF },
      uSplat: { value: G.terrain.splatTex }, uPlayer: { value: new THREE.Vector3(1e5, 0, 0) },
    });
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, side: THREE.DoubleSide });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.U);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
uniform vec3 uCam; uniform float uRadius; uniform float uGrid; uniform float uTime; uniform float uWind;
uniform sampler2D uHeight; uniform float uHN; uniform float uCell; uniform float uHalf; uniform sampler2D uSplat; uniform vec3 uPlayer;
attribute float aTip; varying vec3 vGCol; varying float vTip;
${NOISE_GLSL}
float terrainH(vec2 xz){ vec2 f = (xz + uHalf) / uCell - 0.5; vec2 i = floor(f); vec2 t = f - i; float n1 = uHN - 1.0;
  ivec2 a = ivec2(clamp(i, 0.0, n1)); ivec2 b = ivec2(clamp(i + 1.0, 0.0, n1));
  return mix(mix(texelFetch(uHeight, ivec2(a.x, a.y), 0).r, texelFetch(uHeight, ivec2(b.x, a.y), 0).r, t.x), mix(texelFetch(uHeight, ivec2(a.x, b.y), 0).r, texelFetch(uHeight, ivec2(b.x, b.y), 0).r, t.x), t.y); }`)
        .replace('#include <beginnormal_vertex>', `vec3 objectNormal = normalize(vec3(normal.x * 0.4, 1.0, normal.z * 0.4));`)
        .replace('#include <begin_vertex>', `
float cs = (uRadius * 2.0) / uGrid;
float id = float(gl_InstanceID);
vec2 gi = vec2(mod(id, uGrid), floor(id / uGrid));
vec2 baseC = floor(uCam.xz / cs);
vec2 cellId = baseC + gi - floor(uGrid * 0.5);
vec2 wp = (cellId + hash22(cellId)) * cs;
vec4 spl = texture2D(uSplat, (wp + uHalf) / (uHalf * 2.0));
float gw = 1.0 - (spl.r + spl.g + spl.b + spl.a);
float h1 = hash12(cellId * 1.37);
float dist = length(wp - uCam.xz);
float sc = smoothstep(0.35, 0.65, gw + (h1 - 0.5) * 0.3) * (1.0 - smoothstep(uRadius * 0.6, uRadius * 0.98, dist));
float gh = terrainH(wp);
if (gh < 0.5) sc = 0.0;
float rot = h1 * 6.2831;
float cr = cos(rot), sr = sin(rot);
vec3 lp = vec3(position.x * cr - position.z * sr, position.y, position.x * sr + position.z * cr);
float big = 0.65 + hash12(cellId + 7.1) * 0.55;
lp *= sc * big;
float t2 = aTip * aTip;
float wv = sin(uTime * 2.1 + wp.x * 0.35 + wp.y * 0.21) * 0.5 + sin(uTime * 3.7 + wp.x * 0.9) * 0.18;
float gust = smoothstep(0.3, 1.0, vnoise(wp * 0.04 + uTime * 0.25));
lp.xz += vec2(0.6, 0.35) * (wv * 0.12 + gust * 0.22) * t2 * uWind * sc;
vec2 away = wp - uPlayer.xz; float ad = length(away);
if (ad < 1.4) { lp.xz += normalize(away + 1e-4) * (1.4 - ad) * 0.45 * t2; lp.y *= 1.0 - (1.4 - ad) * 0.35 * aTip; }
vec3 transformed = vec3(wp.x, gh, wp.y) + lp;
float hue = vnoise(wp * 0.03);
vGCol = mix(vec3(0.10, 0.17, 0.03), vec3(0.24, 0.30, 0.07), hue);
vGCol = mix(vGCol, vec3(0.35, 0.33, 0.12), smoothstep(0.6, 0.9, vnoise(wp * 0.011 + 3.0)) * 0.6);
float flower = step(0.975, hash12(cellId + 3.3));
vTip = aTip;
if (flower > 0.5 && aTip > 0.6) vGCol = mix(vec3(0.9, 0.85, 0.2), vec3(0.9, 0.25, 0.4), hash12(cellId + 9.0));
`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vGCol; varying float vTip;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = vGCol * mix(0.45, 1.25, vTip);');
    };
    mat.customProgramCacheKey = () => 'grass-v1';
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    W.scene.add(this.mesh);
  }
  update(cam) {
    this.U.uCam.value.copy(cam);
    if (G.player) this.U.uPlayer.value.copy(G.player.pos);
  }
}
