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
  fist:    { i: [1.55, 1.75, 1.1], m: [1.6, 1.75, 1.1], r: [1.6, 1.75, 1.1], p: [1.6, 1.7, 1.1], t: [-0.35, 0.8, 1.25, 1.0, 0.85], s: 0 }, // thumb folded across index & middle
  support: { i: [0.85, 0.95, 0.55], m: [0.95, 1.0, 0.6], r: [1.0, 1.05, 0.6], p: [1.05, 1.05, 0.6], t: [-0.1, 0.7, 0.8, 0.2, 0.25], s: 0.15 },
  cup:     { i: [0.55, 0.7, 0.4], m: [0.6, 0.75, 0.45], r: [0.65, 0.8, 0.45], p: [0.7, 0.8, 0.45], t: [-0.1, 0.75, 0.8, 0.25, 0.2], s: 0.1 },
  pinch:   { i: [0.75, 0.85, 0.35], m: [1.2, 1.45, 0.9], r: [1.4, 1.5, 0.9], p: [1.5, 1.5, 0.9], t: [-0.05, 1.05, 0.95, 0.35, 0.25], s: 0 },
  hold:    { i: [0.95, 1.05, 0.7], m: [1.05, 1.15, 0.7], r: [1.15, 1.2, 0.8], p: [1.2, 1.2, 0.8], t: [-0.05, 0.95, 1.0, 0.4, 0.3], s: 0 },
  point:   { i: [0.0, 0.05, 0.02], m: [1.55, 1.75, 1.1], r: [1.6, 1.75, 1.1], p: [1.6, 1.7, 1.1], t: [-0.35, 0.8, 1.25, 1.0, 0.85], s: 0 },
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
  out.si = lerp(a.si || 0, b.si || 0, t);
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
      J[0].rotation.set(-c[0], s * (spread[f] * p.s + (f === 'i' ? p.si || 0 : 0)), 0);
      J[1].rotation.set(-c[1], 0, 0);
      J[2].rotation.set(-c[2], 0, 0);
    }
    const t = p.t;
    this.thumb[0].rotation.set(t[0], s * t[1], s * t[2], 'YXZ');
    this.thumb[1].rotation.set(-t[3], 0, 0);
    this.thumb[2].rotation.set(-t[4], 0, 0);
    this.sync();
  }

  // Swap the primitive hand for the skinned model. Returns false (and keeps the
  // procedural hand) if the file is not what we expect.
  useModel(gltf) {
    let mesh = null;
    gltf.scene.traverse(o => { if (o.isSkinnedMesh && !mesh) mesh = o; });
    if (!mesh) return false;
    const B = {}; for (const b of mesh.skeleton.bones) B[b.name] = b;
    const need = ['wrist', 'thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip'];
    for (const f of FINGERS) for (const j of ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip']) need.push(XRF[f] + '-' + j);
    for (const n of need) if (!B[n]) return false;
    const arm = B.wrist.parent;
    for (const n of need) if (B[n].parent !== arm) return false; // joints are expected flat under the armature
    gltf.scene.updateMatrixWorld(true);
    const s = this.side;
    // armature space -> hand space: wrist at the origin, then nudged so the
    // knuckle line sits where the grip poses were tuned
    const toHand = new THREE.Matrix4().makeTranslation(-0.006 * s, 0.004, -0.006).multiply(B.wrist.matrix.clone().invert());
    const toArm = toHand.clone().invert();
    const qToArm = new THREE.Quaternion().setFromRotationMatrix(toArm);
    const qToHand = qToArm.clone().invert();
    const restP = (b) => new THREE.Vector3().setFromMatrixPosition(b.matrix).applyMatrix4(toHand);
    const restQ = (b) => new THREE.Quaternion().setFromRotationMatrix(b.matrix).premultiply(qToHand);
    const chain = (names) => {
      const bones = names.map(n => B[n]), P = bones.map(restP);
      return { bones, p0: P[0], L: [P[0].distanceTo(P[1]), P[1].distanceTo(P[2]), P[2].distanceTo(P[3])] };
    };
    const X = { toArm, qToArm, f: {}, thumb: chain(['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip']) };
    for (const f of FINGERS) X.f[f] = chain(['phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'].map(j => XRF[f] + '-' + j));

    // ---- skin attributes from the rest pose (hand space)
    const g = mesh.geometry, pos = g.attributes.position, nor = g.attributes.normal;
    const ji = g.attributes.skinIndex, jw = g.attributes.skinWeight;
    const n = pos.count, aRest = new Float32Array(n * 3), aSkin = new Float32Array(n * 3), col = new Float32Array(n * 3);
    const qH = new THREE.Quaternion().setFromRotationMatrix(toHand);
    const creaseJ = [], tipJ = [];
    for (const f of FINGERS) { for (const j of ['phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal']) creaseJ.push(restP(B[XRF[f] + '-' + j])); tipJ.push(restP(B[XRF[f] + '-tip'])); }
    creaseJ.push(restP(B['thumb-phalanx-proximal']), restP(B['thumb-phalanx-distal'])); tipJ.push(restP(B['thumb-tip']));
    const cBack = new THREE.Color(0xa86f4f), cPalm = new THREE.Color(0xcf977c), cKnuckle = new THREE.Color(0x92553f), cTip = new THREE.Color(0xc27e68), c = new THREE.Color();
    const v = new THREE.Vector3(), nn = new THREE.Vector3();
    for (let k = 0; k < n; k++) {
      v.fromBufferAttribute(pos, k).applyMatrix4(toHand); nn.fromBufferAttribute(nor, k).applyQuaternion(qH);
      aRest[k * 3] = v.x; aRest[k * 3 + 1] = v.y; aRest[k * 3 + 2] = v.z;
      const back = THREE.MathUtils.smoothstep(nn.y, 0.05, 0.6), palm = THREE.MathUtils.smoothstep(-nn.y, 0.05, 0.6);
      let kn = 0; for (const J of creaseJ) kn = Math.max(kn, Math.exp(-(v.distanceToSquared(J)) / (0.0085 * 0.0085)));
      let tp = 0; for (const J of tipJ) tp = Math.max(tp, Math.exp(-(v.distanceToSquared(J)) / (0.011 * 0.011)));
      aSkin[k * 3] = kn * (0.35 + back * 0.65); aSkin[k * 3 + 1] = back; aSkin[k * 3 + 2] = palm;
      c.copy(cBack).lerp(cPalm, palm * 0.85).lerp(cKnuckle, kn * back * 0.55).lerp(cTip, tp * 0.6);
      col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
    }
    g.setAttribute('aRest', new THREE.BufferAttribute(aRest, 3));
    g.setAttribute('aSkin', new THREE.BufferAttribute(aSkin, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    mesh.material = handSkinMaterial();
    mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = false;

    // ---- forearm follower: the skin behind the wrist crease turns with the forearm,
    // so the cut end of the mesh stays inside the shirt cuff however far the wrist bends
    const sk = mesh.skeleton, wIdx = sk.bones.indexOf(B.wrist);
    const fb = new THREE.Bone(); fb.name = 'forearm-follow'; arm.add(fb);
    B.wrist.matrix.decompose(fb.position, fb.quaternion, fb.scale);
    const bonesN = sk.bones.concat([fb]), invN = sk.boneInverses.map(m => m.clone()).concat([sk.boneInverses[wIdx].clone()]);
    const fIdx = bonesN.length - 1, pivot = restP(B.wrist);
    for (let k = 0; k < n; k++) {
      const wf = THREE.MathUtils.smoothstep(aRest[k * 3 + 2], pivot.z - 0.004, pivot.z + 0.02);
      if (wf <= 0) continue;
      let slot = 0, mw = 2; for (let a = 0; a < 4; a++) { const w = jw.getComponent(k, a); if (w < mw) { mw = w; slot = a; } }
      let sum = 0; for (let a = 0; a < 4; a++) if (a !== slot) sum += jw.getComponent(k, a);
      for (let a = 0; a < 4; a++) if (a !== slot) jw.setComponent(k, a, sum > 0 ? jw.getComponent(k, a) / sum * (1 - wf) : 0);
      ji.setComponent(k, slot, fIdx); jw.setComponent(k, slot, sum > 0 ? wf : 1);
    }
    ji.needsUpdate = true; jw.needsUpdate = true;
    mesh.bind(new THREE.Skeleton(bonesN, invN), mesh.bindMatrix);
    X.fb = fb; X.pivot = pivot; X.toHand = toHand; X.wristRest = B.wrist.matrix.clone();

    // ---- fingernails: fitted to the rest surface of each distal phalanx
    const boneIndex = new Map(mesh.skeleton.bones.map((b, i) => [b, i]));
    const nailMat = NAIL_MAT();
    const fitNail = (distal, tip) => {
      const di = boneIndex.get(distal), ti = boneIndex.get(tip);
      const pD = restP(distal), qD = restQ(distal), qDi = qD.clone().invert();
      const pts = [];
      for (let k = 0; k < n; k++) {
        let w = 0; for (let a = 0; a < 4; a++) { const id = ji.getComponent(k, a); if (id === di || id === ti) w += jw.getComponent(k, a); }
        if (w < 0.5) continue;
        pts.push(new THREE.Vector3(aRest[k * 3], aRest[k * 3 + 1], aRest[k * 3 + 2]).sub(pD).applyQuaternion(qDi));
      }
      if (pts.length < 8) return null;
      const zEnd = Math.max(...pts.map(q => -q.z));
      const len = zEnd * 0.56, zc = -(zEnd - len / 2 - 0.0012);
      const near = pts.filter(q => Math.abs(q.z - zc) < 0.0035);
      if (near.length < 4) return null;
      const top = Math.max(...near.filter(q => Math.abs(q.x) < 0.003).map(q => q.y), ...near.map(q => q.y));
      const half = Math.max(...near.filter(q => q.y > top - 0.0045).map(q => Math.abs(q.x)));
      const wN = Math.min(0.016, half * 2 * 0.82);
      const nail = new THREE.Mesh(nailGeometry(wN, len), nailMat);
      // bind-pose transform (hand space) -> armature space, then relative to the bone
      const NH = new THREE.Matrix4().compose(new THREE.Vector3(0, top + 0.0004, zc).applyQuaternion(qD).add(pD), qD, new THREE.Vector3(1, 1, 1));
      const NA = toArm.clone().multiply(NH);
      nail.matrixAutoUpdate = false; nail.matrix.copy(mesh.skeleton.boneInverses[di]).multiply(NA);
      nail.frustumCulled = false;
      distal.add(nail);
      return nail;
    };
    for (const f of FINGERS) fitNail(B[XRF[f] + '-phalanx-distal'], B[XRF[f] + '-tip']);
    fitNail(B['thumb-phalanx-distal'], B['thumb-tip']);

    // ---- move the armature under our hand group and hide the primitives
    for (const o of this.group.children) if (o.isMesh) o.visible = false;
    for (const f of FINGERS) for (const j of this.fingers[f]) for (const o of j.children) if (o.isMesh) o.visible = false;
    for (const j of this.thumb) for (const o of j.children) if (o.isMesh) o.visible = false;
    arm.matrixAutoUpdate = true;
    toHand.decompose(arm.position, arm.quaternion, arm.scale);
    for (const o of arm.children) if (o.isMesh && o !== mesh && !o.isSkinnedMesh) o.visible = false;
    this.group.add(arm);
    this.xr = X; this.xrMesh = mesh; this.xrBones = B; this.xrFit = { restP, toArm, boneIndex };
    // jewellery follows the model's ring finger
    if (this.ringParts) this._fitRing(B['ring-finger-phalanx-proximal'], B['ring-finger-phalanx-intermediate']);
    this.sync();
    return true;
  }
  _fitRing(prox, inter) {
    const mesh = this.xrMesh, g = mesh.geometry, ji = g.attributes.skinIndex, jw = g.attributes.skinWeight, rest = g.attributes.aRest;
    const { restP, toArm, boneIndex } = this.xrFit;
    const pi = boneIndex.get(prox), p0 = restP(prox), p1 = restP(inter);
    const axis = p1.clone().sub(p0), L = axis.length(); axis.normalize();
    const at = 0.38;
    const c = p0.clone().addScaledVector(axis, L * at);
    let sum = 0, cnt = 0; const v = new THREE.Vector3();
    for (let k = 0; k < rest.count; k++) {
      let w = 0; for (let a = 0; a < 4; a++) if (ji.getComponent(k, a) === pi) w += jw.getComponent(k, a);
      if (w < 0.6) continue;
      v.fromBufferAttribute(rest, k).sub(c);
      const along = v.dot(axis); if (Math.abs(along) > 0.004) continue;
      sum += v.addScaledVector(axis, -along).length(); cnt++;
    }
    const r = cnt ? sum / cnt : 0.009;
    const qB = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), axis);
    const RH = new THREE.Matrix4().compose(c, qB, new THREE.Vector3(1, 1, 1));
    const base = mesh.skeleton.boneInverses[pi].clone().multiply(toArm.clone().multiply(RH));
    const [ring, seal] = this.ringParts;
    ring.geometry.dispose(); ring.geometry = new THREE.TorusGeometry(r + 0.0012, 0.0019, 10, 28);
    ring.matrixAutoUpdate = false; ring.matrix.copy(base); prox.add(ring);
    seal.matrixAutoUpdate = false; seal.matrix.copy(base).multiply(new THREE.Matrix4().makeTranslation(0, r + 0.0028, 0)); prox.add(seal);
    ring.visible = seal.visible = true;
  }
  // copy the procedural pose onto the skinned model
  sync() {
    const X = this.xr; if (!X) return;
    for (const f of FINGERS) { const J = this.fingers[f]; this._chain(X.f[f], J[0].quaternion, J[1].quaternion, J[2].quaternion); }
    const T = this.thumb; this._chain(X.thumb, T[0].quaternion, T[1].quaternion, T[2].quaternion);
  }
  // Turn the skin behind the wrist toward the forearm (both rotations in arm space).
  bendWrist(qHand, qFore) {
    const X = this.xr; if (!X || !X.fb) return;
    _qw.copy(qHand).invert().multiply(qFore);
    _mw.makeRotationFromQuaternion(_qw);
    _pp.copy(X.pivot).applyQuaternion(_qw);
    _mw.setPosition(X.pivot.x - _pp.x, X.pivot.y - _pp.y, X.pivot.z - _pp.z);
    _mw2.multiplyMatrices(X.toArm, _mw).multiply(X.toHand).multiply(X.wristRest);
    _mw2.decompose(X.fb.position, X.fb.quaternion, X.fb.scale);
  }
  _chain(C, q0, q1, q2) {
    _qa.copy(q0); _qb.multiplyQuaternions(_qa, q1); _qc.multiplyQuaternions(_qb, q2);
    const b = C.bones;
    _pp.copy(C.p0);
    this._set(b[0], _pp, _qa); _pp.add(_dd.set(0, 0, -C.L[0]).applyQuaternion(_qa));
    this._set(b[1], _pp, _qb); _pp.add(_dd.set(0, 0, -C.L[1]).applyQuaternion(_qb));
    this._set(b[2], _pp, _qc); _pp.add(_dd.set(0, 0, -C.L[2]).applyQuaternion(_qc));
    this._set(b[3], _pp, _qc);
  }
  _set(bone, pH, qH) {
    bone.position.copy(pH).applyMatrix4(this.xr.toArm);
    bone.quaternion.multiplyQuaternions(this.xr.qToArm, qH);
  }
}

// ---- sculpted skinned hand ---------------------------------------------------------
// A real hand mesh (25-joint skinned model) is driven by the procedural joints
// above: each phalanx takes the orientation of its procedural twin, positions
// are chained with the model's own bone lengths. Same axis convention on both
// sides (-Z along the bone, +Y = back of the hand / nail side), so the finger
// pose library carries over unchanged.
const XRF = { i: 'index-finger', m: 'middle-finger', r: 'ring-finger', p: 'pinky-finger' };
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _qc = new THREE.Quaternion(), _qw = new THREE.Quaternion();
const _mw = new THREE.Matrix4(), _mw2 = new THREE.Matrix4();
const _pp = new THREE.Vector3(), _dd = new THREE.Vector3();

// Skin: tone variation baked per vertex (palm lighter, knuckles and fingertips
// warmer), plus procedural pores, knuckle creases and faint veins in the shader,
// all keyed to the rest pose so the detail sticks to the skin as fingers bend.
const NOISE_GLSL = `
float hh3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vn3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hh3(i), hh3(i + vec3(1,0,0)), f.x), mix(hh3(i + vec3(0,1,0)), hh3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hh3(i + vec3(0,0,1)), hh3(i + vec3(1,0,1)), f.x), mix(hh3(i + vec3(0,1,1)), hh3(i + vec3(1,1,1)), f.x), f.y), f.z); }
vec3 skinPerturb(vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float fd) {
  vec3 sx = normalize(dFdx(surf_pos)), sy = normalize(dFdy(surf_pos)), n = surf_norm;
  vec3 r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1) * fd;
  vec3 g = sign(det) * (dHdxy.x * r1 + dHdxy.y * r2);
  return normalize(abs(det) * surf_norm - g);
}`;
function handSkinMaterial() {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.56, metalness: 0, sheen: 0.32, sheenColor: new THREE.Color(0xd8735a), sheenRoughness: 0.45, clearcoat: 0.06, clearcoatRoughness: 0.5 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aRest; attribute vec3 aSkin;\nvarying vec3 vRest; varying vec3 vSkin;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = aRest; vSkin = aSkin;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRest; varying vec3 vSkin;\nfloat gSkinH = 0.0;\n' + NOISE_GLSL)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec3 P = vRest * 1000.0; // millimetres, rest pose
  float mott = vn3(P * 0.09) * 0.6 + vn3(P * 0.31) * 0.4;
  diffuseColor.rgb *= 0.9 + 0.16 * mott;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.06, 0.92, 0.9), vn3(P * 0.05 + 7.0) * 0.35);
  // veins on the back of the hand
  float back = vSkin.y * smoothstep(-75.0, -55.0, P.z) * (1.0 - smoothstep(-8.0, 6.0, P.z)) * (1.0 - vSkin.x);
  float rv = 1.0 - abs(vn3(vec3(P.x * 0.11 + vn3(P * 0.04) * 1.5, P.y * 0.05, P.z * 0.022)) * 2.0 - 1.0);
  float vein = smoothstep(0.93, 0.995, rv) * back;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.86, 0.9, 1.0), vein * 0.35);
  // height: pores + creases over the knuckles + raised veins
  float pores = vn3(P * 0.55) * 0.55 + vn3(P * 1.1 + 3.0) * 0.45;
  float crease = sin(P.z * 2.1 + vn3(P * 0.2) * 4.0) * 0.5 + 0.5;
  gSkinH = pores * 0.4 * (1.0 - vSkin.x * 0.5) - pow(crease, 3.0) * vSkin.x * 1.3 + vein * 1.2;
}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * (0.88 + 0.24 * vn3(vRest * 400.0)) + vSkin.x * 0.08 - vSkin.z * 0.06, 0.3, 0.9);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = skinPerturb(-vViewPosition, normal, vec2(dFdx(gSkinH), dFdy(gSkinH)) * (0.09 / max(0.03, length(fwidth(vRest * 1000.0)))), faceDirection);');
  };
  m.customProgramCacheKey = () => 'hand-skin-v1';
  return m;
}
const NAIL_MAT = () => new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.22, clearcoat: 0.9, clearcoatRoughness: 0.18, sheen: 0.2, sheenColor: new THREE.Color(0xffd0c0) });

function nailGeometry(w, l) {
  const g = new THREE.PlaneGeometry(w, l, 10, 10); g.rotateX(-Math.PI / 2); // in XZ, facing +Y; -Z = free edge
  const p = g.attributes.position, col = [];
  const cBed = new THREE.Color(0xd99a8e), cLun = new THREE.Color(0xecc8bc), cEdge = new THREE.Color(0xf4e8dc);
  for (let k = 0; k < p.count; k++) {
    let x = p.getX(k), z = p.getZ(k);
    const u = x / (w / 2), t = -z / (l / 2); // t = +1 at the free edge
    // rounded cuticle end, squarer free edge
    if (t < -0.45) x *= Math.sqrt(Math.max(0, 1 - ((-t - 0.45) / 0.55) ** 2 * 0.75));
    if (t > 0.75) x *= Math.sqrt(Math.max(0, 1 - ((t - 0.75) / 0.25) ** 2 * 0.35));
    const y = -(u * u) * w * 0.22 - (t * t) * l * 0.05;
    p.setXYZ(k, x, y, z);
    const c = t > 0.72 ? cEdge : t < -0.55 ? cLun : cBed;
    const c2 = cBed.clone().lerp(c, t > 0.72 ? Math.min(1, (t - 0.72) / 0.1) : t < -0.55 ? Math.min(1, (-t - 0.55) / 0.15) : 0);
    col.push(c2.r, c2.g, c2.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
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
    this.poleFollow = 0.45;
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
    // lean the elbow toward the line the forearm would take from the hand, so the
    // wrist bends as little as the fixed shoulder allows
    const hz = _v4.set(0, 0, 1).applyQuaternion(wq);
    hz.addScaledVector(dir, -hz.dot(dir));
    if (hz.lengthSq() > 1e-6) pole.addScaledVector(hz.normalize(), this.poleFollow).normalize();
    const x = (a * a - b * b + Dc * Dc) / (2 * Dc);
    const h = Math.sqrt(Math.max(0, a * a - x * x));
    const E = this.elbow.copy(S).addScaledVector(dir, x).addScaledVector(pole, h);
    const T = _v3.copy(S).addScaledVector(dir, Dc);
    this._orient(this.upper, S, E, pole);
    const handUp = _v4.set(0, 1, 0).applyQuaternion(wq);
    this._orient(this.fore, E, T, handUp);
    this.hand.group.position.copy(wp);
    this.hand.group.quaternion.copy(wq);
    this.hand.bendWrist(wq, this.fore.quaternion);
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
  R.hand.ringParts = [ring, seal];
  return { R, L };
}
