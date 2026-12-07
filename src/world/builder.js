// Geometry builder that accumulates boxes/cylinders/arbitrary geometry with a
// per-vertex texture-array layer, tint colour and surface flags, then emits one
// merged BufferGeometry. Used for buildings, props and static world batches.
import * as THREE from 'three';
import { PROP_LAYER } from '../render/materials.js';

const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _m3 = new THREE.Matrix3();
const _col = new THREE.Color();

export class GeoBuilder {
  constructor() {
    this.pos = []; this.nor = []; this.uv = []; this.col = []; this.layer = []; this.surf = []; this.idx = [];
    this.vcount = 0;
  }
  get empty() { return this.vcount === 0; }

  _opts(o) {
    const layer = typeof o.layer === 'string' ? PROP_LAYER[o.layer] : (o.layer ?? 0);
    _col.set(o.color ?? 0xffffff);
    if (o.colorJitter) { const j = 1 + (Math.random() - 0.5) * o.colorJitter; _col.multiplyScalar(j); }
    return { layer, r: _col.r, g: _col.g, b: _col.b, em: o.emissive ?? 0, metal: o.metal ?? 0, uvs: o.uvScale ?? 1 };
  }

  _push(px, py, pz, nx, ny, nz, u, v, O) {
    this.pos.push(px, py, pz); this.nor.push(nx, ny, nz); this.uv.push(u, v);
    this.col.push(O.r, O.g, O.b); this.layer.push(O.layer); this.surf.push(O.em, O.metal);
    return this.vcount++;
  }

  // Axis aligned box in local space transformed by matrix m. faces: string subset of 'pxnxpynypznz'
  box(w, h, d, m, o = {}) {
    const O = this._opts(o);
    const hw = w / 2, hh = h / 2, hd = d / 2;
    const s = O.uvs;
    const faces = [
      ['px', [1, 0, 0], [[hw, -hh, hd], [hw, -hh, -hd], [hw, hh, -hd], [hw, hh, hd]], d, h],
      ['nx', [-1, 0, 0], [[-hw, -hh, -hd], [-hw, -hh, hd], [-hw, hh, hd], [-hw, hh, -hd]], d, h],
      ['py', [0, 1, 0], [[-hw, hh, hd], [hw, hh, hd], [hw, hh, -hd], [-hw, hh, -hd]], w, d],
      ['ny', [0, -1, 0], [[-hw, -hh, -hd], [hw, -hh, -hd], [hw, -hh, hd], [-hw, -hh, hd]], w, d],
      ['pz', [0, 0, 1], [[-hw, -hh, hd], [hw, -hh, hd], [hw, hh, hd], [-hw, hh, hd]], w, h],
      ['nz', [0, 0, -1], [[hw, -hh, -hd], [-hw, -hh, -hd], [-hw, hh, -hd], [hw, hh, -hd]], w, h],
    ];
    _m3.getNormalMatrix(m);
    const skip = o.skip || '';
    for (const [name, nrm, corners, fu, fv] of faces) {
      if (skip.includes(name)) continue;
      _n.set(nrm[0], nrm[1], nrm[2]).applyMatrix3(_m3).normalize();
      const base = this.vcount;
      const uvs = [[0, 0], [fu, 0], [fu, fv], [0, fv]];
      for (let k = 0; k < 4; k++) {
        _v.set(corners[k][0], corners[k][1], corners[k][2]).applyMatrix4(m);
        const u = (o.uvOffset ? o.uvOffset[0] : 0) + uvs[k][0] / s, vv = (o.uvOffset ? o.uvOffset[1] : 0) + uvs[k][1] / s;
        this._push(_v.x, _v.y, _v.z, _n.x, _n.y, _n.z, u, vv, O);
      }
      this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    return this;
  }

  // convenience: box positioned at (x,y,z) with rotation ry
  boxAt(w, h, d, x, y, z, ry = 0, o = {}, rx = 0, rz = 0) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1));
    if (o.parent) m.premultiply(o.parent);
    return this.box(w, h, d, m, o);
  }

  // Generic three.js geometry (non-indexed or indexed) transformed by m.
  geometry(geo, m, o = {}) {
    const O = this._opts(o);
    const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
    _m3.getNormalMatrix(m);
    const base = this.vcount;
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i).applyMatrix4(m);
      if (n) _n.fromBufferAttribute(n, i).applyMatrix3(_m3).normalize(); else _n.set(0, 1, 0);
      const u = uv ? uv.getX(i) * (o.uvRepeat ? o.uvRepeat[0] : 1) : _v.x / O.uvs, vv = uv ? uv.getY(i) * (o.uvRepeat ? o.uvRepeat[1] : 1) : _v.z / O.uvs;
      this._push(_v.x, _v.y, _v.z, _n.x, _n.y, _n.z, u, vv, O);
    }
    if (geo.index) for (let i = 0; i < geo.index.count; i++) this.idx.push(base + geo.index.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
    return this;
  }

  cylinder(rt, rb, h, segs, m, o = {}) {
    const g = new THREE.CylinderGeometry(rt, rb, h, segs, 1, !!o.open);
    if (o.uvRepeat === undefined) o = { ...o, uvRepeat: [Math.PI * 2 * Math.max(rt, rb) / (o.uvScale || 1), h / (o.uvScale || 1)] };
    this.geometry(g, m, o); g.dispose();
    return this;
  }
  cylAt(rt, rb, h, segs, x, y, z, o = {}, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));
    if (o.parent) m.premultiply(o.parent);
    return this.cylinder(rt, rb, h, segs, m, o);
  }
  sphereAt(r, x, y, z, o = {}, sx = 1, sy = 1, sz = 1, segs = 12) {
    const g = new THREE.SphereGeometry(r, segs, Math.max(6, segs / 2 | 0));
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz));
    if (o.parent) m.premultiply(o.parent);
    this.geometry(g, m, { uvRepeat: [2, 1], ...o }); g.dispose();
    return this;
  }

  // Beam from point a to point b with square cross-section
  beam(a, b, thick, o = {}) {
    const dir = new THREE.Vector3().subVectors(b, a); const len = dir.length();
    const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    const m = new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1));
    if (o.round) return this.cylinder(thick / 2, thick / 2, len, o.segs || 6, m, o);
    return this.box(thick, len, thick, m, o);
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aLayer', new THREE.Float32BufferAttribute(this.layer, 1));
    g.setAttribute('aSurf', new THREE.Float32BufferAttribute(this.surf, 2));
    if (this.vcount > 65535) g.setIndex(new THREE.Uint32BufferAttribute(this.idx, 1)); else g.setIndex(new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

// Material that samples the prop texture arrays by per-vertex layer.
export function makePropMaterial(tex, opts = {}) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, side: opts.side ?? THREE.FrontSide });
  const U = { uAlb: { value: tex.albedo }, uNor: { value: tex.normal }, uNight: { value: 0 }, uTime: { value: 0 }, uWet: { value: 0 } };
  mat.userData.uniforms = U;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float aLayer; attribute vec2 aSurf; varying float vLayer; varying vec2 vSurf; varying vec2 vUv2; varying vec3 vWPos;${opts.wind ? '\nuniform float uTime;' : ''}`)
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvLayer = aLayer; vSurf = aSurf; vUv2 = uv;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform highp sampler2DArray uAlb; uniform highp sampler2DArray uNor; uniform float uNight; uniform float uWet;
varying float vLayer; varying vec2 vSurf; varying vec2 vUv2; varying vec3 vWPos;
float hashW(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }`)
      .replace('#include <map_fragment>', `
float lay = floor(vLayer + 0.5);
vec4 albS = texture(uAlb, vec3(vUv2, lay));
vec4 norS = texture(uNor, vec3(vUv2, lay));
diffuseColor.rgb *= albS.rgb;
// grime near the ground
diffuseColor.rgb *= mix(0.72, 1.0, smoothstep(0.0, 1.6, vWPos.y - 0.0 - (vWPos.y > 0.0 ? 0.0 : 0.0)) * 0.0 + 1.0);
`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(albS.a, 0.15, uWet * step(0.5, vNormal.y));')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;')
      .replace('#include <normal_fragment_maps>', `
{
  vec3 tn = norS.xyz * 2.0 - 1.0;
  vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);
  vec2 st0 = dFdx(vUv2), st1 = dFdy(vUv2);
  vec3 N = normal;
  vec3 q1perp = cross(q1, N), q0perp = cross(N, q0);
  vec3 T = q1perp * st0.x + q0perp * st1.x;
  vec3 B = q1perp * st0.y + q0perp * st1.y;
  float det = max(dot(T, T), dot(B, B));
  float scale = (det == 0.0) ? 0.0 : inversesqrt(det);
  normal = normalize(T * (tn.x * scale) + B * (tn.y * scale) + N * tn.z);
}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
if (vSurf.x > 0.0) {
  float on = step(0.35, hashW(floor(vWPos * 0.6)));
  totalEmissiveRadiance += vec3(1.0, 0.72, 0.38) * vSurf.x * uNight * on * 2.2;
}
if (vSurf.x < 0.0) totalEmissiveRadiance += vColor.rgb * (-vSurf.x);
`);
  };
  mat.customProgramCacheKey = () => 'prop-v1' + (opts.side ?? 0);
  return mat;
}
