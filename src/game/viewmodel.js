// First-person view model: composes weapon base poses (hip / ADS / sprint),
// procedural sway, bob, breathing, recoil springs and keyframed action
// animations, then drives the IK arms + finger poses. Also hosts the generic
// cinematic animations: healing (dart pull, finger pop, bandage), takedowns,
// throws, melee, interactions, ladders, swimming and mantling.
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { clamp, lerp, damp, easeInOut, easeOutCubic, easeOutBack, easeInCubic } from '../core/math.js';
import { makeArms, FINGER_POSES as FP, blendPose, copyPose } from './arms.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { loadModel } from '../core/models.js';
import { buildGun, gunMaterials, buildPetardo, buildDart, buildShellPair, buildSpeedloader } from './gunmodels.js';
import { WEAPONS, ph, bell, jitter } from './gundefs.js';

// Trigger squeeze: the weapon's fitted grip with the index finger drawn back.
function pullPose(def) {
  if (!def.fitR) return FP.triggerPull;
  if (!def._pull || def._pullSrc !== def.fitR) {
    const p = copyPose(def.fitR); p.i = [p.i[0] + 0.18, p.i[1] + 0.3, p.i[2] + 0.12];
    def._pull = p; def._pullSrc = def.fitR;
  }
  return def._pull;
}

const PI = Math.PI;
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _m3 = new THREE.Matrix4(), _s = new THREE.Vector3(1, 1, 1);

function makeA() {
  return {
    gp: new THREE.Vector3(), gr: new THREE.Vector3(), gpiv: new THREE.Vector3(), trig: 0, hide: 0,
    L: { w: 0, space: 'gun', p: new THREE.Vector3(), r: new THREE.Vector3() },
    R: { w: 0, space: 'cam', p: new THREE.Vector3(), r: new THREE.Vector3() },
    Lpose: null, Rpose: null, Rhold: 0, Rlever: 0, Rbolt: 0, RboltPos: 0, RboltUp: 0,
    cam: { p: new THREE.Vector3(), r: new THREE.Vector3() },
    Lshake: 0, Rshake: 0, ringBend: 0,
  };
}
function resetA(A) {
  A.gp.set(0, 0, 0); A.gr.set(0, 0, 0); A.gpiv.set(0, 0, 0); A.trig = 0; A.hide = 0;
  A.L.w = 0; A.L.space = 'gun'; A.L.p.set(0, 0, 0); A.L.r.set(0, 0, 0);
  A.R.w = 0; A.R.space = 'cam'; A.R.p.set(0, 0, 0); A.R.r.set(0, 0, 0);
  A.Lpose = null; A.Rpose = null; A.Rhold = 0; A.Rlever = 0; A.Rbolt = 0; A.RboltPos = 0; A.RboltUp = 0;
  A.cam.p.set(0, 0, 0); A.cam.r.set(0, 0, 0); A.Lshake = 0; A.Rshake = 0; A.ringBend = 0;
}

// ---- generic cinematic animations ------------------------------------------------
// Each: { dur, hideGun, fn(t, A, X) }
export const GENERIC = {
  // Pull a dart out of the back of the left hand. No blood: just a wince.
  healDart: {
    dur: 2.7, hideGun: true,
    fn(t, A, X) {
      const up = ph(t, 0.0, 0.45, easeOutCubic) * (1 - ph(t, 2.35, 2.7));
      A.L.w = up; A.L.space = 'cam';
      const flex = bell(t, 1.55, 1.75, 2.3);
      A.L.p.set(-0.035 + 0.02 * flex, -0.12 - 0.25 * (1 - up), -0.33);
      A.L.r.set(0.95 + 0.15 * bell(t, 1.05, 1.15, 1.5), -0.35, 0.25);
      A.Lpose = t < 1.55 ? 'claw' : (t < 2.1 ? 'fist' : 'relax');
      A.Lshake = 0.004 * bell(t, 0.5, 0.9, 1.12) + 0.01 * bell(t, 1.1, 1.2, 1.6);
      // right hand pinches the dart
      const reach = ph(t, 0.35, 0.8) * (1 - ph(t, 1.6, 2.1));
      const yank = ph(t, 1.08, 1.18, easeInCubic);
      const flick = ph(t, 1.35, 1.6, easeOutCubic);
      A.R.w = Math.max(reach, ph(t, 0.3, 0.5) * (1 - ph(t, 2.2, 2.6)));
      A.R.space = 'dart';
      A.R.p.set(0.0 + 0.1 * yank + 0.1 * flick, 0.0 + 0.08 * yank + 0.04 * flick, 0.0 + 0.05 * yank - 0.12 * flick);
      A.R.r.set(-0.2 - 0.3 * flick, 0.5, -0.6 - 1.0 * flick);
      A.Rpose = t < 0.65 ? 'relax' : (t < 1.42 ? 'pinch' : 'open');
      A.Rshake = 0.003 * bell(t, 0.8, 1.0, 1.1);
      X.dart = t < 1.42 ? (t < 1.1 ? 'hand' : 'pinch') : 'flung';
      A.cam.r.x -= 0.06 * up + 0.02 * bell(t, 1.08, 1.15, 1.4);
      A.cam.r.z += 0.03 * bell(t, 1.08, 1.15, 1.5);
      A.cam.p.y -= 0.01 * bell(t, 1.08, 1.15, 1.6);
      X.ev(1.1, 'pain'); X.ev(1.12, 'dartOut'); X.ev(1.45, 'flick'); X.ev(1.6, 'heal');
    },
  },
  // Pop a dislocated ring finger back into place.
  healFinger: {
    dur: 2.5, hideGun: true,
    fn(t, A, X) {
      const up = ph(t, 0.0, 0.45, easeOutCubic) * (1 - ph(t, 2.15, 2.5));
      A.L.w = up; A.L.space = 'cam';
      A.L.p.set(-0.03, -0.11 - 0.25 * (1 - up), -0.32);
      A.L.r.set(0.25, -0.5, -0.7 - 0.3 * bell(t, 1.0, 1.08, 1.4));
      A.Lpose = t < 1.05 ? 'open' : (t < 1.6 ? 'claw' : 'wave');
      A.ringBend = 1 - ph(t, 1.0, 1.05);
      A.Lshake = 0.012 * bell(t, 1.0, 1.08, 1.5);
      const reach = ph(t, 0.35, 0.75) * (1 - ph(t, 1.3, 1.8));
      const pull = bell(t, 0.85, 0.98, 1.05) * 0.03;
      A.R.w = reach; A.R.space = 'ring';
      A.R.p.set(0.025 + pull, -0.03, 0.06 + pull);
      A.R.r.set(-0.5, 0.2, 2.0);
      A.Rpose = t < 0.7 ? 'relax' : 'fist';
      A.cam.r.x -= 0.05 * up; A.cam.r.z -= 0.04 * bell(t, 1.0, 1.05, 1.4);
      X.ev(1.02, 'pop'); X.ev(1.04, 'pain'); X.ev(1.5, 'heal');
    },
  },
  // Wrap a bandage around the left forearm.
  healBandage: {
    dur: 3.0, hideGun: true,
    fn(t, A, X) {
      const up = ph(t, 0.0, 0.45, easeOutCubic) * (1 - ph(t, 2.65, 3.0));
      A.L.w = up; A.L.space = 'cam';
      A.L.p.set(0.07, -0.15 - 0.25 * (1 - up), -0.31);
      A.L.r.set(0.15, -1.25, 0.2);
      A.Lpose = t < 2.2 ? 'relax' : 'fist';
      const wrap = ph(t, 0.5, 2.1, (x) => x);
      X.bandage = wrap;
      const a = wrap * PI * 2 * 3.5;
      A.R.w = ph(t, 0.25, 0.55) * (1 - ph(t, 2.4, 2.8)); A.R.space = 'forearmL';
      const pull = bell(t, 2.1, 2.25, 2.45);
      A.R.p.set(Math.cos(a) * 0.075, Math.sin(a) * 0.075 + 0.02 * pull, -0.17 - wrap * 0.08 + 0.05 * pull);
      A.R.r.set(0, 0, a + PI / 2);
      A.Rpose = 'hold';
      A.cam.r.x -= 0.06 * up;
      X.ev(0.5, 'bandage'); X.ev(2.2, 'tie'); X.ev(2.3, 'heal');
    },
  },
  // Silent takedown from behind: grab and a cartoonish one-two knock-out.
  takedown: {
    dur: 1.45, hideGun: true,
    fn(t, A, X) {
      const up = ph(t, 0.0, 0.18, easeOutCubic) * (1 - ph(t, 1.15, 1.45));
      A.L.w = up; A.L.space = 'cam';
      const grab = ph(t, 0.08, 0.22);
      A.L.p.set(-0.08 + 0.04 * grab, -0.12, -0.36 - 0.12 * grab);
      A.L.r.set(0.2, 0.2, 1.4);
      A.Lpose = grab > 0.6 ? 'fist' : 'open';
      const p1 = bell(t, 0.3, 0.45, 0.65), p2 = bell(t, 0.7, 0.86, 1.1);
      A.R.w = up; A.R.space = 'cam';
      A.R.p.set(0.14 - 0.12 * p1 - 0.06 * p2, -0.16 + 0.03 * p1 + 0.09 * p2, -0.22 - 0.22 * p1 - 0.2 * p2);
      A.R.r.set(0.1 + 0.4 * p2, 0.3 - 0.4 * p1, -1.3 + 0.5 * p1);
      A.Rpose = 'fist';
      A.cam.r.z += 0.03 * p1 - 0.025 * p2; A.cam.r.x += 0.015 * p2;
      A.cam.p.z -= 0.05 * grab;
      X.ev(0.44, 'punch'); X.ev(0.85, 'punch2');
    },
  },
  throw: {
    dur: 0.95, hideGun: false,
    fn(t, A, X) {
      A.gp.y -= 0.06 * bell(t, 0, 0.3, 0.9); A.gr.z -= 0.25 * bell(t, 0, 0.3, 0.9); A.gp.x += 0.04 * bell(t, 0, 0.3, 0.9);
      const up = ph(t, 0.0, 0.25, easeOutCubic);
      const back = ph(t, 0.25, 0.45);
      const fwd = ph(t, 0.48, 0.6, easeInCubic);
      const ret = ph(t, 0.65, 0.95);
      A.L.w = up * (1 - ret); A.L.space = 'cam';
      A.L.p.set(-0.12 - 0.04 * back + 0.08 * fwd, -0.15 + 0.12 * back - 0.08 * fwd - 0.3 * (1 - up), -0.3 + 0.12 * back - 0.3 * fwd);
      A.L.r.set(0.6 - 0.8 * back + 1.4 * fwd, 0.3, 1.4);
      A.Lpose = fwd > 0.6 ? 'open' : 'hold';
      X.petardo = t < 0.57;
      A.cam.r.y += 0.03 * back - 0.03 * fwd;
      X.ev(0.15, 'fuse'); X.ev(0.57, 'release');
    },
  },
  melee: {
    dur: 0.6, hideGun: false,
    fn(t, A, X) {
      const p = bell(t, 0.02, 0.17, 0.5);
      A.gp.x += 0.05 * p; A.gr.z -= 0.3 * p; A.gp.y -= 0.02 * p;
      A.L.w = ph(t, 0, 0.1) * (1 - ph(t, 0.4, 0.6)); A.L.space = 'cam';
      A.L.p.set(-0.12 + 0.12 * p, -0.15 + 0.06 * p, -0.22 - 0.3 * p);
      A.L.r.set(0.1, -0.2 * p, 1.4);
      A.Lpose = 'fist';
      A.cam.r.y -= 0.02 * p;
      X.ev(0.16, 'meleeHit');
    },
  },
  interact: {
    dur: 0.6, hideGun: false,
    fn(t, A, X) {
      const r = bell(t, 0, 0.3, 0.6);
      A.gp.y -= 0.05 * r; A.gr.z -= 0.15 * r;
      A.L.w = r; A.L.space = 'cam';
      A.L.p.set(-0.08, -0.15 + 0.03 * r, -0.28 - 0.14 * r);
      A.L.r.set(-0.3, 0.1, 0.4);
      A.Lpose = t < 0.3 ? 'open' : 'hold';
      X.ev(0.3, 'interact');
    },
  },
  mantle: {
    dur: 0.55, hideGun: false,
    fn(t, A, X) {
      const r = bell(t, 0, 0.18, 0.55);
      A.gp.y -= 0.1 * r; A.gr.z -= 0.4 * r; A.gp.x += 0.05 * r;
      A.L.w = r; A.L.space = 'cam';
      A.L.p.set(-0.1, -0.12 - 0.12 * ph(t, 0.15, 0.45), -0.36);
      A.L.r.set(-1.2, 0, 0);
      A.Lpose = 'flat';
      A.cam.r.x -= 0.05 * r; A.cam.r.z += 0.04 * r;
    },
  },
  holster: { dur: 0.35, hideGun: false, fn(t, A) { const k = ph(t, 0, 0.35, easeInCubic); A.gp.y -= 0.3 * k; A.gr.x -= 0.8 * k; } },
  pickup: {
    dur: 0.7, hideGun: false,
    fn(t, A, X) {
      const r = bell(t, 0, 0.32, 0.7);
      A.gp.y -= 0.08 * r; A.gr.z -= 0.2 * r;
      A.L.w = r; A.L.space = 'cam';
      A.L.p.set(-0.06, -0.2 - 0.06 * r, -0.3 - 0.08 * r);
      A.L.r.set(-0.6, 0.2, 0.3);
      A.Lpose = t < 0.3 ? 'open' : 'fist';
      A.cam.r.x -= 0.08 * r;
      X.ev(0.32, 'grab');
    },
  },
};

export class ViewModel {
  constructor(scene, camera) {
    this.scene = scene; this.camera = camera;
    this.root = new THREE.Group(); scene.add(this.root);
    // lighting for the view model (synced to the world sun every frame)
    this.hemi = new THREE.HemisphereLight(0xbfd8ff, 0x5a4a38, 0.6); scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2); this.sun.position.set(0.5, 1, 0.3); scene.add(this.sun);
    this.fill = new THREE.PointLight(0xffaa66, 0, 1.5, 2); this.fill.position.set(0, -0.05, -0.45); scene.add(this.fill);
    const M = gunMaterials(); this.M = M;
    const { R, L } = makeArms();
    this.armR = R; this.armL = L;
    this.root.add(R.group, L.group);
    this.guns = {};
    this.gunHolder = new THREE.Group(); this.root.add(this.gunHolder);
    this.cur = null; this.curId = null;
    this.A = makeA();
    this.action = null; this.fireT = 99; this.fireFn = null;
    this.X = this._makeX();
    // springs / smoothed states
    this.sway = new THREE.Vector2(); this.swayV = new THREE.Vector2();
    this.recoil = { z: 0, vz: 0, rx: 0, vrx: 0, ry: 0, vry: 0 };
    this.bobPhase = 0; this.bobAmt = 0; this.aim = 0; this.sprint = 0; this.crouch = 0; this.land = 0; this.landV = 0;
    this.lower = 0; this.hidden = 1; this.strafe = 0; this.wall = 0; this.swim = 0; this.ladder = 0;
    this.poseL = copyPose(FP.relax); this.poseR = copyPose(FP.relax);
    this.tmpPose = copyPose(FP.relax);
    // props
    this.props = {
      petardo: buildPetardo(M), dart: buildDart(M), shellPair: buildShellPair(M), speedloader: buildSpeedloader(M),
      round: buildShellPair(M).children[0], clip: buildSpeedloader(M),
    };
    for (const k in this.props) { const p = this.props[k]; p.visible = false; this.root.add(p); p.traverse(o => { if (o.isMesh) o.frustumCulled = false; }); }
    // bandage spiral on the left forearm
    this.bandage = this._bandageMesh(); this.armL.fore.add(this.bandage);
    this.bandageFade = 0;
    this.camOffset = { p: new THREE.Vector3(), r: new THREE.Vector3() };
    this.gunMatrix = new THREE.Matrix4();
    this.muzzleWorld = new THREE.Vector3();
    this.visible = true;
    this.flung = null;
  }

  // Sculpted skinned hands (the procedural hands stay as a fallback and as the pose rig).
  async loadHands() {
    try {
      const loader = new GLTFLoader();
      const [r, l] = await Promise.all([loadModel(loader, 'assets/models/hand_right.glb'), loadModel(loader, 'assets/models/hand_left.glb')]);
      const okR = this.armR.hand.useModel(r), okL = this.armL.hand.useModel(l);
      if (!okR || !okL) console.warn('hand model: unexpected rig, keeping procedural hands for', !okR ? 'right' : '', !okL ? 'left' : '');
    } catch (e) { console.warn('hand models unavailable, keeping procedural hands', e); }
  }

  _makeX() {
    const vm = this;
    return {
      t: 0, prevT: -1, empty: false, mag: 0, shotIndex: 0, cylBase: 0, draw: 0, ejected: false, needCycle: false,
      dart: null, bandage: 0, petardo: false,
      ev(time, name) { if (this.prevT < time && this.t >= time) G.events.emit('vm:event', name, vm.curId); },
      prop(name, vis, space, x, y, z, rx = 0, ry = 0, rz = 0) { vm._propReq.push([name, vis, space, x, y, z, rx, ry, rz]); },
      ejectShell() { G.events.emit('vm:event', 'ejectShell', vm.curId); },
    };
  }

  _bandageMesh() {
    const turns = 3.6, seg = 160, w = 0.028, r = 0.05;
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= seg; i++) {
      const u = i / seg, a = u * turns * PI * 2, z = -0.16 - u * 0.085;
      const cx = Math.cos(a) * r * 1.08, cy = Math.sin(a) * r * 0.9;
      pos.push(cx, cy, z - w / 2, cx, cy, z + w / 2); uv.push(u * 8, 0, u * 8, 1);
      if (i < seg) { const b = i * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, this.M.bandage); m.frustumCulled = false; m.visible = false;
    m.userData.total = idx.length;
    return m;
  }

  gun(id) {
    if (!this.guns[id]) {
      const g = buildGun(id);
      g.def = WEAPONS[id];
      g.defaults = [];
      const collect = (o) => { if (o.isObject3D) g.defaults.push([o, o.position.clone(), o.rotation.clone(), o.visible]); };
      for (const k in g.parts) { const p = g.parts[k]; if (Array.isArray(p)) p.forEach(collect); else collect(p); }
      g.root.visible = false;
      this.gunHolder.add(g.root);
      this.guns[id] = g;
    }
    return this.guns[id];
  }

  setWeapon(id, instant = false) {
    if (this.cur) this.cur.root.visible = false;
    this.curId = id;
    this.cur = id ? this.gun(id) : null;
    if (this.cur) {
      this.cur.root.visible = true;
      this.X.cylBase = 0; this.X.draw = 1;
      if (!instant) this.play('equip');
    }
  }

  // Play a weapon action ('reload', 'equip', 'inspect', 'reloadStart', ...) or a GENERIC one
  play(name, opts = {}) {
    let fn, dur;
    if (GENERIC[name]) { fn = (t, A, P, X) => GENERIC[name].fn(t, A, X); dur = GENERIC[name].dur; }
    else if (this.cur && this.cur.def[name]) {
      fn = this.cur.def[name];
      const d = this.cur.def;
      dur = opts.dur ?? (name === 'reload' ? (opts.empty && d.reloadEmptyT ? d.reloadEmptyT : d.reloadT) : name === 'equip' ? d.equipT : name === 'inspect' ? 3.2 : name === 'reloadStart' ? 0.3 : name === 'reloadEnd' ? (opts.needCycle ? 0.65 : 0.35) : 1);
    } else return false;
    this.action = { name, fn, dur, t: 0, hideGun: GENERIC[name]?.hideGun || false, onEnd: opts.onEnd };
    Object.assign(this.X, { t: 0, prevT: -1, empty: !!opts.empty, mag: opts.mag ?? 0, ejected: false, needCycle: !!opts.needCycle, dart: null, petardo: false });
    if (name === 'crossbowReload' || (name === 'reload' && this.curId === 'crossbow')) this.X.draw = 0;
    if (name === 'healBandage') this.bandageFade = 0;
    return true;
  }
  get busy() { return !!this.action; }
  actionName() { return this.action?.name; }
  cancel() { if (this.action) { const a = this.action; this.action = null; if (a.onCancel) a.onCancel(); } }

  fire(info = {}) {
    this.fireT = 0;
    this.X.shotIndex = (this.X.shotIndex || 0) + 1;
    this.X.mag = info.mag ?? 0; this.X.ejected = false;
    this.X.t = 0; this.X.prevT = -1;
    const d = this.cur?.def; if (!d) return;
    const k = d.recoil;
    const ads = this.aim;
    this.recoil.vz += (2.2 + Math.random() * 0.4) * k * (1 - ads * 0.5);
    this.recoil.vrx += (3.0 + Math.random()) * k * (1 - ads * 0.45);
    this.recoil.vry += (Math.random() - 0.5) * 2.5 * k;
    if (this.curId === 'revolver') this._cylAdvance = true;
    if (this.curId === 'crossbow') this.X.draw = 0;
  }

  update(dt, st) {
    const A = this.A; resetA(A);
    this._propReq = [];
    const def = this.cur?.def;
    // ---- smoothed locomotion states
    this.aim = damp(this.aim, st.aim ? 1 : 0, st.aim ? 14 : 10, dt);
    this.sprint = damp(this.sprint, st.sprint ? 1 : 0, 9, dt);
    this.crouch = damp(this.crouch, st.crouch ? 1 : 0, 8, dt);
    this.swim = damp(this.swim, st.swim ? 1 : 0, 6, dt);
    this.ladder = damp(this.ladder, st.ladder ? 1 : 0, 8, dt);
    this.hidden = damp(this.hidden, (st.hidden || !this.cur) ? 1 : 0, 10, dt);
    this.strafe = damp(this.strafe, st.strafe || 0, 6, dt);
    this.wall = damp(this.wall, st.wall ? 1 : 0, 10, dt);
    this.bobAmt = damp(this.bobAmt, st.grounded ? clamp(st.speed / 6, 0, 1.4) : 0, 8, dt);
    this.bobPhase += dt * (st.sprint ? 13.5 : 9.5) * Math.min(1, st.speed / 3 + 0.2);
    // landing spring
    if (st.landed) this.landV -= st.landed * 0.9;
    // sway spring (mouse lag)
    const lx = clamp(st.look.dx * 0.0016, -0.08, 0.08), ly = clamp(st.look.dy * 0.0016, -0.08, 0.08);
    const swayK = 1 - this.aim * 0.7;
    // landing, sway and recoil springs: integrated in small fixed substeps, since a
    // single explicit step of a slow frame (>= 0.09 s) makes these stiff springs
    // blow up and fling the gun and hands off screen
    const R = this.recoil;
    const nSub = Math.min(30, Math.ceil(dt / 0.008)), h = dt / Math.max(1, nSub);
    for (let i = 0; i < nSub; i++) {
      this.landV += (-this.land * 160 - this.landV * 14) * h; this.land += this.landV * h;
      this.swayV.x += (-lx * 90 * swayK - this.sway.x * 120 - this.swayV.x * 16) * h;
      this.swayV.y += (-ly * 90 * swayK - this.sway.y * 120 - this.swayV.y * 16) * h;
      this.sway.x += this.swayV.x * h; this.sway.y += this.swayV.y * h;
      R.vz += (-R.z * 260 - R.vz * 22) * h; R.z += R.vz * h;
      R.vrx += (-R.rx * 220 - R.vrx * 18) * h; R.rx += R.vrx * h;
      R.vry += (-R.ry * 200 - R.vry * 18) * h; R.ry += R.vry * h;
    }

    // ---- action animation
    let hideGun = 0;
    if (this.action) {
      const a = this.action;
      a.t += dt;
      this.X.prevT = this.X.t; this.X.t = a.t;
      a.fn(Math.min(a.t, a.dur), A, this.cur?.parts, this.X);
      if (a.hideGun) hideGun = Math.min(ph(a.t, 0, 0.25), 1 - ph(a.t, a.dur - 0.3, a.dur));
      if (a.t >= a.dur) {
        this.action = null;
        if (a.name === 'fire') { }
        if (a.onEnd) a.onEnd();
      }
    }
    if (this.cur && (!this.action || this.action.name === 'fire') && this.fireT < 2) {
      this.fireT += dt;
      this.X.prevT = this.X.t; this.X.t = this.fireT;
      def.fire(this.fireT, A, this.cur.parts, this.X);
      if (this._cylAdvance && this.fireT > 0.36) { this.X.cylBase += PI / 3; this._cylAdvance = false; }
    }
    if (this.cur && this.curId === 'crossbow') this._crossbowString(this.cur.parts, this.X.draw);

    // ---- gun base pose
    const P = this.cur?.parts;
    const hip = def?.hip || [0.12, -0.14, -0.3, 0, 0, 0], ads = def?.ads || hip, spr = def?.sprint || hip;
    const aim = this.aim * (1 - this.sprint) * (1 - hideGun);
    const sp = this.sprint * (1 - aim);
    const base = new Array(6);
    for (let k = 0; k < 6; k++) base[k] = lerp(lerp(hip[k], ads[k], aim), spr[k], sp);
    // crouch, wall, strafe
    base[1] -= 0.012 * this.crouch * (1 - aim); base[5] += 0.08 * this.crouch * (1 - aim);
    base[2] += 0.08 * this.wall * (1 - aim); base[3] += 0.6 * this.wall; base[4] += 0.3 * this.wall;
    base[5] -= this.strafe * 0.06;
    // bob / breathing
    const b = this.bobAmt * (1 - aim * 0.85), ph1 = this.bobPhase;
    const breath = Math.sin(G.time * 1.6) * 0.0035 * (1 - aim * 0.8);
    base[0] += Math.sin(ph1) * 0.011 * b * (1 + sp * 1.5);
    base[1] += (-Math.abs(Math.cos(ph1)) * 0.012 * b * (1 + sp * 1.2)) + breath;
    base[5] += Math.sin(ph1) * 0.03 * b * (1 + sp);
    base[3] += Math.cos(ph1 * 2) * 0.01 * b + breath * 2;
    // sway
    base[0] += this.sway.x * 0.35; base[1] += this.sway.y * 0.35;
    base[4] += this.sway.x * 1.4; base[3] += this.sway.y * 1.2; base[5] += this.sway.x * 1.2;
    // land
    base[1] += this.land * 0.6; base[3] += this.land * 2;
    // recoil
    base[2] += R.z * 0.012; base[3] += R.rx * 0.035; base[4] += R.ry * 0.02;
    // hiding (no weapon, swimming, ladder, cinematic anims)
    const hide = Math.max(this.hidden, hideGun, this.swim, this.ladder);
    base[1] -= 0.45 * hide; base[3] -= 1.1 * hide;
    // ---- gun matrix (camera space)
    _e.set(base[3] + A.gr.x, base[4] + A.gr.y, base[5] + A.gr.z, 'YXZ');
    _q.setFromEuler(_e);
    _v.set(base[0] + A.gp.x, base[1] + A.gp.y, base[2] + A.gp.z);
    // rotate about pivot: M = T(pos) * T(piv) * R * T(-piv)
    _m.makeTranslation(_v.x + A.gpiv.x, _v.y + A.gpiv.y, _v.z + A.gpiv.z);
    _m2.makeRotationFromQuaternion(_q); _m.multiply(_m2);
    _m2.makeTranslation(-A.gpiv.x, -A.gpiv.y, -A.gpiv.z); _m.multiply(_m2);
    this.gunMatrix.copy(_m);
    if (this.cur) {
      const r = this.cur.root;
      r.matrixAutoUpdate = false; r.matrix.copy(_m); r.matrixWorldNeedsUpdate = true;
      r.visible = hide < 0.98;
      this.muzzleWorld.copy(this.cur.muzzle).applyMatrix4(_m);
    }
    // ---- hands
    const gunM = this.gunMatrix;
    const handM = (arr, out) => { _e.set(arr[3], arr[4], arr[5], 'YXZ'); _q2.setFromEuler(_e); out.compose(_v2.set(arr[0], arr[1], arr[2]), _q2, _s); return out; };
    // right wrist
    const rW = new THREE.Matrix4();
    if (def) {
      handM(def.gripR, rW); rW.premultiply(gunM);
      if (A.Rlever && P?.lever) {
        // follow the lever loop: rotate the grip around the lever pivot
        const piv = P.lever.position;
        _m2.makeTranslation(piv.x, piv.y, piv.z).multiply(_m3.makeRotationX(-0.95 * A.Rlever * 0.85)).multiply(new THREE.Matrix4().makeTranslation(-piv.x, -piv.y, -piv.z));
        handM(def.gripR, rW); rW.premultiply(_m2).premultiply(gunM);
      }
      if (A.Rbolt) {
        const bolt = new THREE.Matrix4(); handM([0.07 + 0.01 * A.RboltUp, -0.03 + 0.04 * A.RboltUp, 0.06 + A.RboltPos, -0.5, 0.9, -PI / 2 + 0.6 * A.RboltUp], bolt); bolt.premultiply(gunM);
        lerpMatrix(rW, bolt, A.Rbolt, rW);
      }
    } else { handM([0.2, -0.5, -0.2, 0, 0, -PI / 2], rW); }
    // left wrist
    const lW = new THREE.Matrix4();
    if (def) { handM(def.gripL, lW); lW.premultiply(gunM); } else handM([-0.2, -0.5, -0.2, 0, 0, PI / 2], lW);
    // sprinting with a pistol: left hand pumps freely
    if (def && def.slot === 0) {
      const free = new THREE.Matrix4(); handM([-0.16, -0.24 + Math.cos(ph1) * 0.04 * b, -0.22 + Math.sin(ph1) * 0.05, 0.3, 0.2, PI / 2 + 0.2], free);
      lerpMatrix(lW, free, sp, lW);
    }
    // hidden: both arms drop away
    if (hide > 0.01) {
      const hR = new THREE.Matrix4(); handM([0.22, -0.55, -0.15, 0, 0, -PI / 2], hR);
      const hL = new THREE.Matrix4(); handM([-0.22, -0.55, -0.15, 0, 0, PI / 2], hL);
      lerpMatrix(rW, hR, hide, rW); lerpMatrix(lW, hL, hide, lW);
    }
    // swimming / ladder procedural hands
    if (this.swim > 0.01) this._swimHands(lW, rW, st);
    if (this.ladder > 0.01) this._ladderHands(lW, rW, st);
    // action overrides (left first; right may be relative to the left hand)
    if (A.L.w > 0.001) { const T = this._spaceTarget(A.L, gunM, null); lerpMatrix(lW, T, A.L.w, lW); }
    if (A.Lshake) { lW.elements[12] += jitter(G.time, 9, A.Lshake); lW.elements[13] += jitter(G.time + 3, 11, A.Lshake); }
    if (A.R.w > 0.001) { const T = this._spaceTarget(A.R, gunM, lW); lerpMatrix(rW, T, A.R.w, rW); }
    if (A.Rshake) { rW.elements[12] += jitter(G.time + 1, 10, A.Rshake); rW.elements[13] += jitter(G.time + 5, 12, A.Rshake); }
    // solve IK
    rW.decompose(_v, _q, _v2); this.armR.solve(_v, _q);
    lW.decompose(_v, _q, _v2); this.armL.solve(_v, _q);
    this.armL.updateWatch();
    // ---- finger poses
    const wantR = A.Rpose ? FP[A.Rpose] : (A.Rhold ? FP.relax : def ? blendPose(def.fitR || FP[def.poseR], pullPose(def), A.trig, this.tmpPose) : FP.relax);
    const wantL = A.Lpose ? FP[A.Lpose] : def ? (def.fitL || FP[def.poseL]) : FP.relax;
    const kf = 1 - Math.exp(-dt * 18);
    blendPose(this.poseR, wantR, kf, this.poseR);
    blendPose(this.poseL, (this.swim > 0.5 ? FP.flat : this.ladder > 0.5 ? FP.grip : wantL), kf, this.poseL);
    this.armR.hand.apply(this.poseR);
    this.armL.hand.apply(this.poseL);
    if (A.ringBend > 0) { const J = this.armL.hand.fingers.r; J[0].rotation.x += 0.9 * A.ringBend; J[0].rotation.y -= 0.45 * A.ringBend; J[1].rotation.x = -1.2 * A.ringBend; this.armL.hand.sync(); }
    // ---- props
    for (const k in this.props) this.props[k].visible = false;
    for (const [name, vis, space, x, y, z, rx, ry, rz] of this._propReq) {
      const p = this.props[name]; if (!p || !vis) continue;
      p.visible = true;
      const T = this._space(space, gunM, lW, rW);
      _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e);
      _m.compose(_v.set(x, y, z), _q, _s).premultiply(T);
      p.matrixAutoUpdate = false; p.matrix.copy(_m); p.matrixWorldNeedsUpdate = true;
    }
    this._dartProp(lW, rW, dt);
    this._petardoProp(lW);
    // bandage visibility
    const bw = this.action?.name === 'healBandage' ? this.X.bandage : 0;
    if (bw > 0) { this.bandageFade = 1; this.bandage.visible = true; this.bandage.geometry.setDrawRange(0, Math.floor(this.bandage.userData.total * bw / 6) * 6); }
    else if (this.bandageFade > 0) { this.bandageFade -= dt / 25; this.bandage.visible = this.bandageFade > 0; this.bandage.geometry.setDrawRange(0, this.bandage.userData.total); }
    // arms visibility: fully hidden when nothing to show
    const showArms = hide < 0.97 || (this.action && this.action.hideGun) || this.swim > 0.05 || this.ladder > 0.05 || (A.L.w > 0.05) || (A.R.w > 0.05);
    this.armR.group.visible = this.armL.group.visible = showArms && this.visible;
    this.gunHolder.visible = this.visible;
    // camera offsets requested by the animation
    this.camOffset.p.copy(A.cam.p); this.camOffset.r.copy(A.cam.r);
    this._syncLights(st);
    this.root.updateMatrixWorld(true);
  }

  _space(space, gunM, lW, rW) {
    if (space === 'gun') return gunM;
    if (space === 'cam') return _m3.identity();
    if (space === 'handL') return lW;
    if (space === 'handR') return rW;
    const P = this.cur?.parts?.[space];
    if (P) { P.updateMatrix(); const out = new THREE.Matrix4(); let o = P; const chain = []; while (o && o !== this.cur.root) { chain.push(o); o = o.parent; } out.copy(gunM); for (let i = chain.length - 1; i >= 0; i--) { chain[i].updateMatrix(); out.multiply(chain[i].matrix); } return out; }
    return gunM;
  }
  _spaceTarget(T, gunM, lW) {
    const out = new THREE.Matrix4();
    _e.set(T.r.x, T.r.y, T.r.z, 'YXZ'); _q.setFromEuler(_e);
    out.compose(_v.copy(T.p), _q, _s);
    if (T.space === 'gun') out.premultiply(gunM);
    else if (T.space === 'dart' && lW) {
      // right hand pinches the dart tail: dart sits at left hand local (0, 0.02, -0.05)
      const tail = new THREE.Vector3(0.0, 0.055, -0.05).applyMatrix4(lW);
      const off = new THREE.Vector3(-0.03, -0.03, -0.112); // pinch point in right-hand local
      _e.set(-0.8 + T.r.x, 0.6 + T.r.y, -0.9 + T.r.z, 'YXZ'); _q.setFromEuler(_e);
      off.applyQuaternion(_q);
      out.compose(tail.sub(off).add(T.p), _q, _s);
    } else if (T.space === 'ring' && lW) {
      const ring = new THREE.Vector3(0.01, 0.0, -0.12).applyMatrix4(lW);
      _e.set(T.r.x, T.r.y, T.r.z, 'YXZ'); _q.setFromEuler(_e);
      out.compose(ring.add(T.p), _q, _s);
    } else if (T.space === 'forearmL') {
      const F = this.armL.fore; F.updateMatrix();
      out.premultiply(F.matrix);
    } else if (T.space !== 'cam') out.premultiply(this._space(T.space, gunM, lW, null));
    return out;
  }
  _dartProp(lW, rW, dt) {
    const d = this.props.dart;
    const st = this.action?.name === 'healDart' ? this.X.dart : null;
    if (st === 'hand') {
      _e.set(-PI / 2 + 0.35, 0.2, 0, 'YXZ'); _q.setFromEuler(_e);
      _m.compose(_v.set(0.0, 0.03, -0.05), _q, _s).premultiply(lW);
      d.visible = true; d.matrixAutoUpdate = false; d.matrix.copy(_m); d.matrixWorldNeedsUpdate = true;
      this.flung = null;
    } else if (st === 'pinch') {
      _e.set(-PI / 2 + 0.6, 0.4, 0.3, 'YXZ'); _q.setFromEuler(_e);
      _m.compose(_v.set(-0.03, -0.035, -0.11), _q, _s).premultiply(rW);
      d.visible = true; d.matrixAutoUpdate = false; d.matrix.copy(_m); d.matrixWorldNeedsUpdate = true;
      this.flung = { m: _m.clone(), v: new THREE.Vector3(0.9, 0.5, -1.2), w: 22, t: 0 };
    } else if (this.flung && this.flung.t < 1) {
      const f = this.flung; f.t += dt; f.v.y -= 3 * dt;
      f.m.elements[12] += f.v.x * dt; f.m.elements[13] += f.v.y * dt; f.m.elements[14] += f.v.z * dt;
      f.m.multiply(_m2.makeRotationX(f.w * dt));
      d.visible = true; d.matrix.copy(f.m); d.matrixWorldNeedsUpdate = true;
    }
  }
  _petardoProp(lW) {
    const p = this.props.petardo;
    if (this.action?.name === 'throw' && this.X.petardo) {
      _m.compose(_v.set(-0.01, -0.035, -0.085), _q.identity(), _s).premultiply(lW);
      p.visible = true; p.matrixAutoUpdate = false; p.matrix.copy(_m); p.matrixWorldNeedsUpdate = true;
      // fuse sparkle
      const tip = p.userData.fuseTip.clone().applyMatrix4(_m);
      this.fill.position.copy(tip); this.fill.intensity = 0.6 + Math.random() * 0.8;
    } else this.fill.intensity = 0;
  }
  _crossbowString(P, draw) {
    // limbs flex and the string pulls back with the draw value
    const pull = 0.37 * draw; // string nock z from -0.37 (rest) to 0
    const flex = draw;
    P.limbs.forEach((limb, i) => { const s = i ? 1 : -1; limb.rotation.y = s * 0.25 * flex; });
    const tips = P.limbs.map((limb, i) => { limb.updateMatrix(); const s = i ? 1 : -1; return new THREE.Vector3(s * 0.2, 0.004, 0.05).applyMatrix4(limb.matrix); });
    const nock = new THREE.Vector3(0, 0.036, -0.37 + pull);
    const seg = (m, a, b) => { m.position.copy(a).add(b).multiplyScalar(0.5).sub(P.string.position); const d = _v.subVectors(b, a); m.scale.set(1, d.length(), 1); m.quaternion.setFromUnitVectors(_v2.set(0, 1, 0), d.normalize()); };
    seg(P.sL, tips[0], nock); seg(P.sR, tips[1], nock);
    P.bolt.position.z = Math.max(P.bolt.position.z, -0.02);
  }
  _swimHands(lW, rW, st) {
    const t = st.swimPhase || 0, k = this.swim;
    const a = Math.sin(t), c = Math.cos(t);
    const L = new THREE.Matrix4(), Rm = new THREE.Matrix4();
    _e.set(-0.2 + 0.4 * c, -0.3 + 0.6 * a, PI / 2 + 0.6, 'YXZ'); _q.setFromEuler(_e);
    L.compose(_v.set(-0.08 - 0.12 * Math.max(0, a), -0.14 + 0.03 * c, -0.38 + 0.1 * Math.max(0, -a)), _q, _s);
    _e.set(-0.2 + 0.4 * c, 0.3 - 0.6 * a, -PI / 2 - 0.6, 'YXZ'); _q.setFromEuler(_e);
    Rm.compose(_v.set(0.08 + 0.12 * Math.max(0, a), -0.14 + 0.03 * c, -0.38 + 0.1 * Math.max(0, -a)), _q, _s);
    lerpMatrix(lW, L, k, lW); lerpMatrix(rW, Rm, k, rW);
  }
  _ladderHands(lW, rW, st) {
    const t = st.climbPhase || 0, k = this.ladder;
    const L = new THREE.Matrix4(), Rm = new THREE.Matrix4();
    const ly = Math.sin(t) * 0.1, ry = -ly;
    _e.set(-0.5, 0.2, PI / 2 + 0.2, 'YXZ'); _q.setFromEuler(_e); L.compose(_v.set(-0.13, 0.0 + ly, -0.32), _q, _s);
    _e.set(-0.5, -0.2, -PI / 2 - 0.2, 'YXZ'); _q.setFromEuler(_e); Rm.compose(_v.set(0.13, 0.0 + ry, -0.32), _q, _s);
    lerpMatrix(lW, L, k, lW); lerpMatrix(rW, Rm, k, rW);
  }
  _syncLights(st) {
    const sky = G.sky; if (!sky) return;
    // world sun direction into camera space
    const cam = G.camera;
    _v.copy(sky.sun.position).sub(sky.sun.target.position).normalize();
    _q.copy(cam.quaternion).invert();
    _v.applyQuaternion(_q);
    this.sun.position.copy(_v);
    const shade = st.inShadow ?? 0;
    this.sun.intensity = sky.sun.intensity * 0.75 * (1 - shade * 0.85);
    this.sun.color.copy(sky.sun.color);
    this.hemi.intensity = 0.35 + (1 - sky.nightFactor) * 0.45;
    this.hemi.color.copy(sky.ambient.color);
    this.scene.environmentIntensity = (G.scene.environmentIntensity ?? 1) * (1 - shade * 0.4);
  }
}

function lerpMatrix(a, b, t, out) {
  if (t <= 0) { if (out !== a) out.copy(a); return out; }
  if (t >= 1) return out.copy(b);
  const pa = new THREE.Vector3(), qa = new THREE.Quaternion(), pb = new THREE.Vector3(), qb = new THREE.Quaternion(), s = new THREE.Vector3();
  a.decompose(pa, qa, s); b.decompose(pb, qb, s);
  pa.lerp(pb, t); qa.slerp(qb, t);
  return out.compose(pa, qa, _s);
}
