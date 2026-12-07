// Procedural first-person arms: suit sleeves, shirt cuffs with cufflinks, a gold
// watch showing the in-game time, and fully articulated hands (5 fingers x 3
// joints) driven by a named finger-pose library. Arms are solved with analytic
// two-bone IK from fixed shoulder anchors to wrist targets in camera space.
import * as THREE from 'three';
import { gunMaterials } from './gunmodels.js';
import { G } from '../core/ctx.js';
import { lerp, clamp } from '../core/math.js';

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _oz = new THREE.Vector3();

// ---- finger pose library ---------------------------------------------------
// i,m,r,p = [knuckle, middle, tip] curl (radians, toward palm); t = thumb [baseX, baseY, baseZ, c1, c2]; s = spread
const FP = {
  relax:   { i: [0.2, 0.25, 0.15], m: [0.25, 0.3, 0.2], r: [0.3, 0.35, 0.2], p: [0.38, 0.4, 0.25], t: [-0.15, 0.65, 0.55, 0.15, 0.15], s: 0.4 },
  open:    { i: [0.02, 0.05, 0.04], m: [0.02, 0.05, 0.04], r: [0.04, 0.06, 0.05], p: [0.06, 0.08, 0.05], t: [-0.35, 0.45, 0.3, 0.0, 0.05], s: 1 },
  grip:    { i: [1.2, 1.45, 0.85], m: [1.3, 1.5, 0.85], r: [1.35, 1.5, 0.85], p: [1.4, 1.45, 0.85], t: [0.05, 1.0, 1.25, 0.35, 0.45], s: 0 },
  trigger: { i: [0.42, 0.95, 0.42], m: [1.3, 1.5, 0.85], r: [1.35, 1.5, 0.85], p: [1.4, 1.45, 0.85], t: [0.05, 1.0, 1.25, 0.35, 0.45], s: 0.1 },
  triggerPull: { i: [0.7, 1.2, 0.55], m: [1.3, 1.5, 0.85], r: [1.35, 1.5, 0.85], p: [1.4, 1.45, 0.85], t: [0.05, 1.0, 1.25, 0.35, 0.45], s: 0.1 },
  fist:    { i: [1.55, 1.75, 1.1], m: [1.6, 1.75, 1.1], r: [1.6, 1.75, 1.1], p: [1.6, 1.7, 1.1], t: [0.15, 1.1, 1.45, 0.55, 0.45], s: 0 },
  support: { i: [0.85, 0.95, 0.55], m: [0.95, 1.0, 0.6], r: [1.0, 1.05, 0.6], p: [1.05, 1.05, 0.6], t: [-0.1, 0.7, 0.8, 0.2, 0.25], s: 0.15 },
  cup:     { i: [0.55, 0.7, 0.4], m: [0.6, 0.75, 0.45], r: [0.65, 0.8, 0.45], p: [0.7, 0.8, 0.45], t: [-0.1, 0.75, 0.8, 0.25, 0.2], s: 0.1 },
  pinch:   { i: [0.75, 0.85, 0.35], m: [1.2, 1.45, 0.9], r: [1.4, 1.5, 0.9], p: [1.5, 1.5, 0.9], t: [-0.05, 1.05, 0.95, 0.35, 0.25], s: 0 },
  hold:    { i: [0.95, 1.05, 0.7], m: [1.05, 1.15, 0.7], r: [1.15, 1.2, 0.8], p: [1.2, 1.2, 0.8], t: [-0.05, 0.95, 1.0, 0.4, 0.3], s: 0 },
  point:   { i: [0.0, 0.05, 0.02], m: [1.55, 1.75, 1.1], r: [1.6, 1.75, 1.1], p: [1.6, 1.7, 1.1], t: [0.1, 1.0, 1.4, 0.5, 0.4], s: 0 },
  claw:    { i: [0.55, 0.95, 0.75], m: [0.6, 1.0, 0.8], r: [0.65, 1.0, 0.8], p: [0.7, 1.0, 0.8], t: [-0.25, 0.6, 0.5, 0.3, 0.4], s: 1.2 },
  flat:    { i: [0.0, 0.02, 0.02], m: [0.0, 0.02, 0.02], r: [0.0, 0.02, 0.02], p: [0.0, 0.02, 0.02], t: [-0.1, 0.25, 0.15, 0.05, 0.05], s: 0.05 },
  wave:    { i: [0.05, 0.1, 0.05], m: [0.05, 0.1, 0.05], r: [0.1, 0.15, 0.1], p: [0.15, 0.2, 0.1], t: [-0.3, 0.5, 0.35, 0.05, 0.1], s: 0.7 },
};
export const FINGER_POSES = FP;
const FINGERS = ['i', 'm', 'r', 'p'];

export function blendPose(a, b, t, out = {}) {
  for (const f of FINGERS) { out[f] = out[f] || [0, 0, 0]; for (let k = 0; k < 3; k++) out[f][k] = lerp(a[f][k], b[f][k], t); }
  out.t = out.t || [0, 0, 0, 0, 0]; for (let k = 0; k < 5; k++) out.t[k] = lerp(a.t[k], b.t[k], t);
  out.s = lerp(a.s, b.s, t);
  return out;
}
export function copyPose(a, out = {}) { return blendPose(a, a, 0, out); }

// ---- hand ----------------------------------------------------------------------
function capsule(r, len, mat) {
  const g = new THREE.CapsuleGeometry(r, Math.max(0.001, len - r * 1.2), 6, 12);
  g.rotateX(Math.PI / 2); // along Z
  g.translate(0, 0, -len / 2);
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; return m;
}

class Hand {
  constructor(side, M) {
    this.side = side; // +1 right, -1 left
    this.group = new THREE.Group();
    const s = side;
    // palm: rounded box tapered toward the wrist, slightly arched
    const pg = new THREE.BoxGeometry(0.082, 0.028, 0.094, 10, 6, 10);
    const pos = pg.attributes.position;
    const hx = 0.041, hy0 = 0.014, hz = 0.047;
    for (let k = 0; k < pos.count; k++) {
      let x = pos.getX(k), y = pos.getY(k), z = pos.getZ(k);
      // rounded box: clamp to an inner box, push out by a radius (bigger on the edges)
      const rx = 0.016, ry = 0.0135, rz = 0.016;
      const cx = clamp(x, -hx + rx, hx - rx), cy = clamp(y, -hy0 + ry, hy0 - ry), cz = clamp(z, -hz + rz, hz - rz);
      let dx = (x - cx) / rx, dy = (y - cy) / ry, dz = (z - cz) / rz;
      const l = Math.hypot(dx, dy, dz) || 1;
      x = cx + dx / l * rx; y = cy + dy / l * ry; z = cz + dz / l * rz;
      const tw = (z + hz) / (2 * hz); // 0 at fingers, 1 at wrist
      x *= lerp(1.0, 0.8, tw);
      y *= lerp(1.0, 0.88, tw);
      if (y > 0) y += (1 - (x / hx) ** 2) * 0.004;
      pos.setXYZ(k, x, y, z);
    }
    pg.computeVertexNormals();
    pg.translate(0, 0.0, -0.047);
    const palm = new THREE.Mesh(pg, M.skin); palm.frustumCulled = false;
    this.group.add(palm);
    // thenar (thumb muscle) & hypothenar pads
    const th = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), M.skin); th.scale.set(0.017, 0.013, 0.03); th.position.set(-s * 0.026, -0.008, -0.03); this.group.add(th);
    const hy = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), M.skin); hy.scale.set(0.014, 0.011, 0.032); hy.position.set(s * 0.028, -0.008, -0.04); this.group.add(hy);
    // wrist (elliptic) reaching into the cuff
    const wg = new THREE.CylinderGeometry(0.024, 0.026, 0.07, 16); wg.rotateX(Math.PI / 2); wg.scale(1.25, 0.8, 1); wg.translate(0, 0, 0.022);
    const wrist = new THREE.Mesh(wg, M.skin); this.group.add(wrist);
    // fingers
    this.fingers = {};
    const layout = { i: [-0.028, -0.092, 0.0093, [0.042, 0.026, 0.021]], m: [-0.009, -0.096, 0.0096, [0.046, 0.029, 0.022]], r: [0.01, -0.093, 0.0091, [0.043, 0.027, 0.021]], p: [0.027, -0.086, 0.0081, [0.034, 0.021, 0.018]] };
    for (const f of FINGERS) {
      const [x, z, r, L] = layout[f];
      const joints = [];
      let parent = this.group;
      let px = s * x, pz = z, py = 0.002;
      for (let k = 0; k < 3; k++) {
        const j = new THREE.Group(); j.position.set(px, py, pz); parent.add(j);
        const rr = r * (1 - k * 0.09);
        j.add(capsule(rr, L[k] + rr * 0.6, M.skin));
        if (k === 0) { const kn = new THREE.Mesh(new THREE.SphereGeometry(rr * 1.12, 10, 8), M.skin); kn.position.set(0, 0.001, 0.002); j.add(kn); }
        if (k === 2) { const nail = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), M.nail); nail.scale.set(rr * 0.78, rr * 0.35, rr * 1.2); nail.position.set(0, rr * 0.62, -L[k] * 0.62); j.add(nail); }
        joints.push(j); parent = j; px = 0; py = 0; pz = -L[k];
      }
      this.fingers[f] = joints;
    }
    // thumb
    const tb = new THREE.Group(); tb.position.set(-s * 0.03, -0.008, -0.026); this.group.add(tb);
    tb.add(capsule(0.0125, 0.045, M.skin));
    const t1 = new THREE.Group(); t1.position.set(0, 0, -0.042); tb.add(t1); t1.add(capsule(0.0108, 0.034, M.skin));
    const t2 = new THREE.Group(); t2.position.set(0, 0, -0.031); t1.add(t2); t2.add(capsule(0.0098, 0.029, M.skin));
    const tn = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), M.nail); tn.scale.set(0.0078, 0.0036, 0.012); tn.position.set(0, 0.0062, -0.018); t2.add(tn);
    this.thumb = [tb, t1, t2];
    this.pose = copyPose(FP.relax);
    this.group.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
  }
  apply(p) {
    const s = this.side;
    const spread = { i: 0.12, m: 0.0, r: -0.08, p: -0.2 };
    for (const f of FINGERS) {
      const J = this.fingers[f], c = p[f];
      J[0].rotation.set(-c[0], s * spread[f] * p.s, 0);
      J[1].rotation.set(-c[1], 0, 0);
      J[2].rotation.set(-c[2], 0, 0);
    }
    const t = p.t;
    this.thumb[0].rotation.set(t[0], s * t[1], s * t[2], 'YXZ');
    this.thumb[1].rotation.set(-t[3], 0, 0);
    this.thumb[2].rotation.set(-t[4], 0, 0);
  }
}

// ---- arm -------------------------------------------------------------------------
function sleeveGeo(r0, r1, len, folds = 1) {
  const g = new THREE.CylinderGeometry(r1, r0, len, 22, 10, true);
  const p = g.attributes.position;
  for (let k = 0; k < p.count; k++) {
    const x = p.getX(k), y = p.getY(k), z = p.getZ(k);
    const a = Math.atan2(z, x), h = y / len + 0.5;
    const f = 1 + folds * (Math.sin(a * 3 + h * 9) * 0.035 + Math.sin(a * 7 - h * 15) * 0.015) * Math.sin(h * Math.PI);
    p.setXYZ(k, x * f, y, z * f * 0.92);
  }
  g.computeVertexNormals();
  g.rotateX(Math.PI / 2); // along -Z after translate
  g.translate(0, 0, -len / 2);
  return g;
}

export class Arm {
  constructor(side, M, opts = {}) {
    this.side = side;
    this.a = 0.32; this.b = 0.3;
    this.shoulder = new THREE.Vector3(side * 0.19, -0.3, 0.02);
    this.pole = new THREE.Vector3(side * 0.75, -1, 0.15).normalize();
    this.group = new THREE.Group();
    this.upper = new THREE.Group(); this.group.add(this.upper);
    const um = new THREE.Mesh(sleeveGeo(0.062, 0.056, this.a + 0.04, 1.4), M.jacket); um.position.z = 0.02; this.upper.add(um);
    const el = new THREE.Mesh(new THREE.SphereGeometry(0.056, 16, 12), M.jacket); el.position.z = -this.a; this.upper.add(el);
    this.fore = new THREE.Group(); this.group.add(this.fore);
    const fm = new THREE.Mesh(sleeveGeo(0.055, 0.047, this.b - 0.045, 1), M.jacket); this.fore.add(fm);
    // jacket hem
    const hem = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.004, 6, 24), M.jacket); hem.position.z = -(this.b - 0.047); this.fore.add(hem);
    // shirt cuff + cufflink
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.041, 0.042, 0.04, 20, 1, true), M.shirt); cuff.rotation.x = Math.PI / 2; cuff.position.z = -(this.b - 0.03); cuff.scale.set(1.08, 1, 0.86); this.fore.add(cuff);
    const cl = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.004, 0.01), M.gold); cl.position.set(side * 0.04, 0.0, -(this.b - 0.026)); this.fore.add(cl);
    const cl2 = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.003, 10), M.gold); cl2.rotation.z = Math.PI / 2; cl2.position.set(side * 0.0435, 0, -(this.b - 0.026)); this.fore.add(cl2);
    if (opts.watch) this._watch(M);
    this.hand = new Hand(side, M);
    this.group.add(this.hand.group);
    this.elbow = new THREE.Vector3();
    this.group.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
  }
  _watch(M) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    this.watchCanvas = c; this.watchTex = new THREE.CanvasTexture(c); this.watchTex.colorSpace = THREE.SRGBColorSpace;
    const w = new THREE.Group(); w.position.set(0, 0.0, -(this.b - 0.012)); this.fore.add(w);
    const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.016, 24, 1, true), M.leather); strap.rotation.x = Math.PI / 2; strap.scale.set(1.18, 1, 0.85); w.add(strap);
    const caseG = new THREE.CylinderGeometry(0.017, 0.017, 0.008, 28);
    const cs = new THREE.Mesh(caseG, M.gold); cs.position.y = 0.028; w.add(cs);
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.0145, 28), new THREE.MeshStandardMaterial({ map: this.watchTex, roughness: 0.25, metalness: 0.1 }));
    face.rotation.x = -Math.PI / 2; face.position.y = 0.0322; w.add(face);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.005, 8), M.gold); crown.rotation.z = Math.PI / 2; crown.position.set(this.side * 0.019, 0.028, 0); w.add(crown);
    this.watchMin = -1;
  }
  updateWatch() {
    if (!this.watchCanvas || !G.sky) return;
    const tod = G.sky.tod, min = Math.floor(tod * 60);
    if (min === this.watchMin) return;
    this.watchMin = min;
    const g = this.watchCanvas.getContext('2d'), W = 128, C = 64;
    g.fillStyle = '#f2e8d0'; g.beginPath(); g.arc(C, C, 64, 0, 6.28); g.fill();
    g.strokeStyle = '#b08a3a'; g.lineWidth = 6; g.beginPath(); g.arc(C, C, 60, 0, 6.28); g.stroke();
    g.fillStyle = '#222';
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.28; g.fillRect(C + Math.sin(a) * 48 - 2, C - Math.cos(a) * 48 - 5, 4, 10); }
    const h = (tod % 12) / 12 * 6.28, m = (tod * 60 % 60) / 60 * 6.28;
    g.lineCap = 'round';
    g.strokeStyle = '#111'; g.lineWidth = 6; g.beginPath(); g.moveTo(C, C); g.lineTo(C + Math.sin(h) * 30, C - Math.cos(h) * 30); g.stroke();
    g.lineWidth = 4; g.beginPath(); g.moveTo(C, C); g.lineTo(C + Math.sin(m) * 46, C - Math.cos(m) * 46); g.stroke();
    g.fillStyle = '#b8243a'; g.beginPath(); g.arc(C, C, 5, 0, 6.28); g.fill();
    this.watchTex.needsUpdate = true;
  }
  // Solve IK so the wrist sits at `wp` with orientation `wq` (camera space)
  solve(wp, wq) {
    const S = this.shoulder, a = this.a, b = this.b;
    const d = _v1.subVectors(wp, S);
    let D = d.length();
    const Dc = clamp(D, Math.abs(a - b) + 0.01, a + b - 0.002);
    const dir = d.normalize();
    // pole hint: blend the default with the hand's back direction for natural elbow flare
    const pole = _v2.copy(this.pole);
    pole.addScaledVector(dir, -pole.dot(dir)).normalize();
    const x = (a * a - b * b + Dc * Dc) / (2 * Dc);
    const h = Math.sqrt(Math.max(0, a * a - x * x));
    const E = this.elbow.copy(S).addScaledVector(dir, x).addScaledVector(pole, h);
    const T = _v3.copy(S).addScaledVector(dir, Dc);
    this._orient(this.upper, S, E, pole);
    const handUp = _v4.set(0, 1, 0).applyQuaternion(wq);
    this._orient(this.fore, E, T, handUp);
    this.hand.group.position.copy(wp);
    this.hand.group.quaternion.copy(wq);
    // if the target is out of reach, the hand still sits at wp; pull the forearm toward it
    if (D > a + b) this.fore.position.addScaledVector(dir, Math.min(0.05, D - (a + b)));
  }
  _orient(obj, from, to, up) {
    const z = _oz.subVectors(from, to).normalize(); // mesh extends along -Z
    const xA = new THREE.Vector3().crossVectors(up, z);
    if (xA.lengthSq() < 1e-6) xA.set(1, 0, 0); xA.normalize();
    const yA = new THREE.Vector3().crossVectors(z, xA);
    _m.makeBasis(xA, yA, z);
    obj.quaternion.setFromRotationMatrix(_m);
    obj.position.copy(from);
  }
}

export function makeArms() {
  const M = gunMaterials();
  const R = new Arm(1, M);
  const L = new Arm(-1, M, { watch: true });
  // signet ring on the right ring finger
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0105, 0.0025, 8, 18), M.gold);
  ring.position.set(0, 0, -0.018); R.hand.fingers.r[0].add(ring);
  const seal = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.003, 12), M.gold); seal.position.set(0, 0.0125, -0.018); R.hand.fingers.r[0].add(seal);
  return { R, L };
}
