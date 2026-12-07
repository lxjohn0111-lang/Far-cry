// Weapon catalogue: stats, hand grips, poses and fully keyframed procedural
// animations (fire / reload / equip / inspect) for each original weapon.
// Anim functions receive (t, A, P, X): time, action-pose accumulator, the gun's
// moving parts, and helpers. Grips are wrist transforms in gun space:
// [x, y, z, pitch, yaw, roll] (Euler 'YXZ').
import { clamp, easeInOut, easeOutCubic, easeOutBack, easeInCubic, lerp } from '../core/math.js';

const PI = Math.PI;
export const ph = (t, a, b, e = easeInOut) => e(clamp((t - a) / (b - a), 0, 1));
export const bell = (t, a, m, b) => (t <= a || t >= b) ? 0 : t < m ? easeInOut((t - a) / (m - a)) : easeInOut(1 - (t - m) / (b - m));
export const jitter = (t, f, a) => (Math.sin(t * f * 6.283) * 0.6 + Math.sin(t * f * 15.1 + 1.3) * 0.4) * a;

// common grips
const PISTOL_R = [0.03, -0.052, 0.078, -0.3, 0.32, -PI / 2];
const PISTOL_L = [-0.036, -0.07, 0.062, -0.25, -0.5, PI / 2 + 0.15];

export const WEAPONS = {
  pistol: {
    name: 'Colomba .45', desc: 'Reliable semi-auto sidearm with walnut grips and the family rose.', slot: 0, price: 0,
    hip: [0.11, -0.125, -0.42, 0, 0, 0], ads: [0, -0.047, -0.4, 0, 0, 0], sprint: [0.08, -0.24, -0.34, -0.7, 0.55, 0.35],
    gripR: PISTOL_R, gripL: PISTOL_L, poseR: 'trigger', poseL: 'cup',
    dmg: 34, rpm: 380, auto: false, mag: 9, reserve: 72, pellets: 1, spread: 0.012, adsSpread: 0.002, range: 90, recoil: 1, kick: 0.035, zoom: 1.25,
    reloadT: 1.5, reloadEmptyT: 1.8, equipT: 0.5, sound: 'pistol', ammoName: '.45 ACP', shell: 'shells', moveSpread: 0.02,
    fire(t, A, P) {
      const k = Math.exp(-t * 28);
      P.slide.position.z = 0.026 * bell(t, 0, 0.025, 0.09);
      P.hammer.rotation.x = 0.6 * bell(t, 0, 0.02, 0.09);
      A.trig = 1 - ph(t, 0.04, 0.12);
    },
    reload(t, A, P, X) {
      const empty = X.empty;
      const T = empty ? 1.8 : 1.5;
      // tilt the gun inward and up to show the mag well
      const tilt = ph(t, 0, 0.25) * (1 - ph(t, T - 0.25, T));
      A.gr.z += 0.45 * tilt; A.gr.x += 0.18 * tilt; A.gp.x -= 0.03 * tilt; A.gp.y += 0.015 * tilt;
      // mag drops (0.2 -> 0.45), new mag rises with left hand (0.75 -> 1.05)
      const drop = ph(t, 0.18, 0.4, easeInCubic);
      const insert = ph(t, 0.72, 1.02);
      const show = t < 0.42 || t > 0.7;
      P.mag.visible = show;
      P.mag.position.y += t < 0.5 ? -0.12 * drop : -0.12 * (1 - insert);
      // left hand: leaves grip -> down out of frame -> comes back with mag -> slaps
      const away = ph(t, 0.12, 0.38) * (1 - ph(t, 0.62, 0.8));
      A.L.w = Math.max(ph(t, 0.1, 0.25), 0) * (1 - ph(t, T - 0.25, T - 0.05));
      A.L.space = 'gun';
      const magY = P.mag.position.y;
      A.L.p.set(-0.012, magY - 0.12 - 0.25 * away, 0.035 + 0.1 * away);
      A.L.r.set(-0.4, -0.2, PI * 0.5 + 0.2);
      A.Lpose = 'hold';
      const slap = bell(t, 1.0, 1.06, 1.2);
      A.gp.y += 0.012 * slap; A.gr.x -= 0.04 * slap;
      if (empty) {
        // thumb drops the slide release
        P.slide.position.z = 0.03 * (1 - ph(t, 1.32, 1.38, easeOutCubic)) * ph(t, 0, 0.01);
        const snap = bell(t, 1.36, 1.4, 1.55); A.gr.x += 0.06 * snap; A.gp.z += 0.01 * snap;
      }
      A.cam.r.z += 0.02 * tilt; A.cam.r.x -= 0.01 * tilt;
      X.ev(0.2, 'magOut'); X.ev(1.0, 'magIn'); if (empty) X.ev(1.36, 'slideRelease');
    },
    equip(t, A, P) {
      const k = 1 - ph(t, 0, 0.42, easeOutBack);
      A.gp.y -= 0.25 * k; A.gr.x -= 1.0 * k; A.gr.z += 0.5 * k;
      P.slide.position.z = 0.03 * bell(t, 0.28, 0.33, 0.42);
    },
    inspect(t, A, P) {
      const a = ph(t, 0, 0.5) * (1 - ph(t, 2.4, 3));
      const b = ph(t, 1.2, 1.7) * (1 - ph(t, 2.4, 3));
      A.gp.x -= 0.06 * a; A.gp.y += 0.03 * a; A.gp.z += 0.06 * a;
      A.gr.y += 0.9 * a - 1.6 * b; A.gr.z += 0.5 * a; A.gr.x += 0.2 * b;
      A.L.w = a; A.L.space = 'cam'; A.L.p.set(-0.16, -0.25, -0.28); A.L.r.set(0, 0, 0); A.Lpose = 'relax';
      P.slide.position.z = 0.02 * bell(t, 0.7, 0.85, 1.1);
    },
  },

  revolver: {
    name: 'Signora .357', desc: 'Nickel six-shooter. Heavy hitter, slow but stylish reload.', slot: 0, price: 1400,
    hip: [0.11, -0.125, -0.42, 0, 0, 0], ads: [0, -0.041, -0.4, 0, 0, 0], sprint: [0.08, -0.24, -0.34, -0.7, 0.55, 0.35],
    gripR: [0.03, -0.058, 0.084, -0.35, 0.3, -PI / 2], gripL: [-0.036, -0.08, 0.068, -0.3, -0.5, PI / 2 + 0.15], poseR: 'trigger', poseL: 'cup',
    dmg: 70, rpm: 150, auto: false, mag: 6, reserve: 36, pellets: 1, spread: 0.01, adsSpread: 0.0012, range: 110, recoil: 2.2, kick: 0.07, zoom: 1.3,
    reloadT: 2.6, equipT: 0.9, sound: 'revolver', ammoName: '.357', moveSpread: 0.02,
    fire(t, A, P, X) {
      P.hammer.rotation.x = -0.9 * (1 - ph(t, 0.15, 0.35)) * 0 + 0.9 * ph(t, 0.18, 0.38);
      P.cylinder.rotation.z = X.cylBase + (PI / 3) * ph(t, 0.15, 0.36);
      A.trig = 1 - ph(t, 0.05, 0.16);
      A.gr.x += 0.25 * bell(t, 0, 0.04, 0.3);
    },
    reload(t, A, P, X) {
      const T = 2.6;
      const out = ph(t, 0.2, 0.42, easeOutBack) * (1 - ph(t, 2.05, 2.18, easeInCubic));
      P.crane.rotation.z = 0.95 * out;
      const tiltUp = ph(t, 0.4, 0.62) * (1 - ph(t, 0.9, 1.1));   // muzzle up to dump brass
      const tiltDn = ph(t, 1.05, 1.25) * (1 - ph(t, 1.95, 2.15)); // muzzle down to load
      const base = ph(t, 0, 0.25) * (1 - ph(t, T - 0.35, T));
      A.gr.z += 0.7 * base; A.gp.x -= 0.05 * base; A.gp.y += 0.03 * base;
      A.gr.x += 1.0 * tiltUp - 0.85 * tiltDn;
      // left thumb pushes the ejector rod
      A.L.w = ph(t, 0.15, 0.4) * (1 - ph(t, T - 0.35, T - 0.1)); A.L.space = 'gun';
      const push = bell(t, 0.62, 0.72, 0.85);
      const fetch = ph(t, 0.95, 1.15) * (1 - ph(t, 1.3, 1.55));
      const ins2 = ph(t, 1.45, 1.7);
      A.L.p.set(-0.045 - 0.05 * fetch + 0.03 * ph(t, 1.2, 1.4), -0.02 - 0.3 * fetch, -0.08 + 0.03 * push + 0.15 * fetch + ph(t, 1.2, 1.4) * (0.16 + 0.07 * (1 - ins2)));
      A.L.r.set(0.3, -0.4, PI * 0.45);
      A.Lpose = t > 1.2 && t < 1.95 ? 'pinch' : 'cup';
      // speedloader
      const ins = ph(t, 1.45, 1.7);
      X.prop('speedloader', t > 1.2 && t < 1.95, 'crane', 0.008, 0.012, 0.03 + 0.07 * (1 - ins) + 0.03 * ph(t, 1.74, 1.9), 0, 0, 0);
      P.rounds.visible = t < 0.7 || t > 1.72;
      A.gr.y -= 0.12 * bell(t, 2.0, 2.1, 2.3); // flick closed
      A.gr.z += 0.2 * bell(t, 2.0, 2.1, 2.3);
      P.cylinder.rotation.z = X.cylBase + 4 * ph(t, 2.08, 2.5, easeOutCubic);
      A.cam.r.z += 0.025 * base;
      X.ev(0.25, 'craneOpen'); X.ev(0.66, 'ejectRounds'); X.ev(1.7, 'speedIn'); X.ev(2.1, 'craneClose');
    },
    equip(t, A, P) {
      // twirl the revolver around the trigger finger
      const spin = ph(t, 0.05, 0.6, easeOutCubic);
      const k = 1 - ph(t, 0, 0.3, easeOutCubic);
      A.gp.y -= 0.22 * k; A.gp.x += 0.04 * k;
      A.gpiv.set(0, -0.015, -0.025); A.gr.x += -PI * 2 * (1 - spin);
      A.Rhold = 1; // fingers relaxed while spinning
      A.L.w = 1 - ph(t, 0.55, 0.85); A.L.space = 'cam'; A.L.p.set(-0.2, -0.32, -0.25); A.L.r.set(0, 0, 0);
      P.hammer.rotation.x = 0.9 * bell(t, 0.62, 0.72, 0.86);
    },
    inspect(t, A, P, X) {
      const a = ph(t, 0, 0.5) * (1 - ph(t, 2.6, 3.2));
      A.gp.x -= 0.05 * a; A.gp.z += 0.05 * a; A.gr.z += 0.8 * a; A.gr.y += 0.4 * a;
      P.crane.rotation.z = 0.9 * bell(t, 0.5, 0.7, 2.3);
      P.cylinder.rotation.z = X.cylBase + 12 * ph(t, 0.8, 2.0, easeOutCubic);
      A.L.w = a; A.L.space = 'gun'; A.L.p.set(-0.06, -0.02, -0.04); A.L.r.set(0.2, -0.3, PI * 0.5); A.Lpose = 'flat';
      A.L.p.y += 0.02 * bell(t, 0.75, 0.82, 0.95);
    },
  },

  lupara: {
    name: 'Lupara', desc: 'Sawn-off double barrel with engraved silver receiver. A family heirloom.', slot: 1, price: 0,
    hip: [0.13, -0.16, -0.33, 0, 0, 0], ads: [0, -0.044, -0.27, 0, 0, 0], sprint: [0.06, -0.2, -0.22, -0.4, 0.75, 0.5],
    gripR: [0.032, -0.062, 0.1, -0.55, 0.35, -PI / 2], gripL: [-0.02, -0.03, -0.17, 0.05, -1.25, PI], poseR: 'trigger', poseL: 'support',
    dmg: 16, rpm: 260, auto: false, mag: 2, reserve: 24, pellets: 9, spread: 0.055, adsSpread: 0.04, range: 30, recoil: 3.2, kick: 0.09, zoom: 1.15,
    reloadT: 2.1, equipT: 0.6, sound: 'shotgun', ammoName: '12 gauge', moveSpread: 0.02,
    fire(t, A, P, X) {
      const h = X.shotIndex % 2 ? P.hammerR : P.hammerL;
      h.rotation.x = 0.8 * (1 - ph(t, 0, 0.03));
      A.trig = 1 - ph(t, 0.05, 0.2);
      A.gr.x += 0.32 * bell(t, 0, 0.05, 0.45);
    },
    reload(t, A, P, X) {
      const T = 2.1;
      const open = ph(t, 0.12, 0.32, easeOutBack) * (1 - ph(t, 1.62, 1.72, easeInCubic));
      P.barrels.rotation.x = -0.62 * open;
      const base = ph(t, 0, 0.2) * (1 - ph(t, T - 0.25, T));
      A.gr.x += 0.25 * base; A.gr.z += 0.35 * base; A.gp.y += 0.02 * base; A.gp.x -= 0.04 * base;
      // shells pop out (0.34), left hand fetches new pair (0.45 - 1.0), drops in (1.05 - 1.35)
      P.shells.visible = t < 0.36 || t > 1.3;
      P.shells.position.z = t < 0.36 ? 0.03 * ph(t, 0.3, 0.36) : 0;
      A.L.w = ph(t, 0.35, 0.5) * (1 - ph(t, 1.45, 1.62)); A.L.space = 'gun';
      const away = ph(t, 0.42, 0.7) * (1 - ph(t, 0.8, 1.05));
      const drop = ph(t, 1.05, 1.3);
      A.L.p.set(-0.03 - 0.06 * away, 0.06 + 0.04 * (1 - drop) - 0.3 * away, 0.02 + 0.06 * away);
      A.L.r.set(0.9, -0.3, PI * 0.15);
      A.Lpose = t < 1.3 ? 'pinch' : 'cup';
      X.prop('shellPair', t > 0.75 && t < 1.31, 'gunBarrels', 0, 0.024 + 0.05 * (1 - drop), 0.006 + 0.06 * (1 - drop), -0.9 * (1 - drop));
      // snap closed with an upward flick
      const flick = bell(t, 1.6, 1.68, 1.95);
      A.gr.x += 0.3 * flick; A.gp.y += 0.03 * flick;
      // thumb cocks both hammers
      const cock = ph(t, 1.75, 1.95);
      P.hammerL.rotation.x = P.hammerR.rotation.x = X.empty || X.mag < 2 ? 0.8 * (1 - cock) : 0;
      A.cam.r.x += 0.03 * flick; A.cam.r.z += 0.02 * base;
      X.ev(0.2, 'breakOpen'); X.ev(0.34, 'ejectShells'); X.ev(1.22, 'shellsIn'); X.ev(1.66, 'breakClose');
    },
    equip(t, A, P) {
      const k = 1 - ph(t, 0, 0.5, easeOutBack);
      A.gp.y -= 0.3 * k; A.gr.x -= 0.8 * k; A.gr.z -= 0.6 * k;
      P.barrels.rotation.x = -0.5 * bell(t, 0.1, 0.25, 0.42);
    },
    inspect(t, A, P) {
      const a = ph(t, 0, 0.5) * (1 - ph(t, 2.6, 3.2));
      A.gp.x -= 0.08 * a; A.gp.z += 0.05 * a; A.gr.y += 1.1 * a; A.gr.z += 0.3 * a; A.gr.x += 0.2 * bell(t, 1, 1.6, 2.4);
    },
  },

  smg: {
    name: 'Pianola', desc: 'Drum-fed submachine gun. Plays a very loud song.', slot: 1, price: 3200,
    hip: [0.13, -0.17, -0.27, 0, 0, 0], ads: [0, -0.052, -0.21, 0, 0, 0], sprint: [0.05, -0.18, -0.2, -0.3, 0.85, 0.6],
    gripR: [0.032, -0.05, 0.09, -0.35, 0.32, -PI / 2], gripL: [-0.034, -0.05, -0.08, -0.2, -0.45, PI / 2 + 0.1], poseR: 'trigger', poseL: 'grip',
    dmg: 17, rpm: 720, auto: true, mag: 50, reserve: 200, pellets: 1, spread: 0.022, adsSpread: 0.009, range: 70, recoil: 0.55, kick: 0.018, zoom: 1.25,
    reloadT: 2.7, equipT: 0.6, sound: 'smg', ammoName: '.45 ACP', moveSpread: 0.025, shell: 'shells',
    fire(t, A, P) {
      P.bolt.position.z = 0.03 * bell(t, 0, 0.02, 0.07);
      A.trig = 1;
    },
    reload(t, A, P, X) {
      const T = 2.7;
      const base = ph(t, 0, 0.25) * (1 - ph(t, T - 0.3, T));
      A.gr.z -= 0.45 * base; A.gr.y += 0.25 * base; A.gp.x -= 0.02 * base; A.gp.y += 0.02 * base;
      // left hand to drum key, pull drum away, bring new one, slap, rack bolt
      const pull = ph(t, 0.45, 0.7, easeInCubic);
      const back = ph(t, 1.05, 1.45, easeOutCubic);
      P.drum.visible = t < 0.85 || t > 0.95;
      const dy = t < 0.9 ? -0.25 * pull : -0.25 * (1 - back);
      P.drum.position.y += dy; P.drum.position.x -= 0.08 * (t < 0.9 ? pull : 1 - back);
      P.key.rotation.x = -1.2 * bell(t, 0.25, 0.35, 0.5);
      A.L.w = ph(t, 0.1, 0.25) * (1 - ph(t, T - 0.3, T - 0.1)); A.L.space = 'gun';
      const rack = ph(t, 1.75, 1.9) * (1 - ph(t, 2.05, 2.25));
      const onBolt = ph(t, 1.55, 1.75) * (1 - ph(t, 2.25, 2.45));
      const dx = P.drum.position.x, dyy = P.drum.position.y;
      A.L.p.set(lerp(-0.035 + dx, -0.02, onBolt), lerp(-0.07 + dyy, 0.07, onBolt), lerp(-0.07, 0.0 + 0.07 * rack, onBolt));
      A.L.r.set(lerp(-0.2, 1.2, onBolt), -0.6, lerp(PI * 0.5, PI * 0.1, onBolt));
      A.Lpose = onBolt > 0.5 ? 'pinch' : 'hold';
      P.bolt.position.z = 0.07 * rack;
      const slap = bell(t, 1.42, 1.48, 1.62); A.gp.y += 0.02 * slap; A.gr.x -= 0.05 * slap;
      const rk = bell(t, 1.9, 1.95, 2.15); A.gr.x += 0.06 * rk; A.gp.z += 0.01 * rk;
      A.cam.r.z -= 0.02 * base;
      X.ev(0.3, 'drumUnlock'); X.ev(0.55, 'drumOut'); X.ev(1.44, 'drumIn'); X.ev(1.9, 'boltRack');
    },
    equip(t, A, P) {
      const k = 1 - ph(t, 0, 0.5, easeOutBack);
      A.gp.y -= 0.3 * k; A.gr.x -= 0.6 * k; A.gr.z += 0.5 * k;
      P.bolt.position.z = 0.06 * bell(t, 0.3, 0.38, 0.5);
    },
    inspect(t, A, P) {
      const a = ph(t, 0, 0.5) * (1 - ph(t, 2.6, 3.2));
      A.gp.x -= 0.06 * a; A.gp.z += 0.04 * a; A.gr.y += 0.9 * a; A.gr.z -= 0.4 * a;
      P.drum.rotation.x = 0.3 * bell(t, 0.8, 1.2, 2.0);
    },
  },

  carbine: {
    name: 'Mustang Carbine', desc: 'Brass-framed lever action. Every shot is a little ceremony.', slot: 2, price: 2600,
    hip: [0.14, -0.16, -0.25, 0, 0, 0], ads: [0, -0.049, -0.17, 0, 0, 0], sprint: [0.05, -0.18, -0.16, -0.3, 0.85, 0.6],
    gripR: [0.032, -0.058, 0.1, -0.55, 0.35, -PI / 2], gripL: [-0.02, -0.0, -0.25, 0.05, -1.25, PI], poseR: 'trigger', poseL: 'support',
    dmg: 58, rpm: 100, auto: false, mag: 8, reserve: 48, pellets: 1, spread: 0.014, adsSpread: 0.0008, range: 160, recoil: 1.8, kick: 0.05, zoom: 1.6,
    reloadT: 0.55, perRound: true, equipT: 0.6, sound: 'rifle', ammoName: '.44-40', moveSpread: 0.03, cycle: 0.55,
    fire(t, A, P, X) {
      A.trig = 1 - ph(t, 0.04, 0.12);
      A.gr.x += 0.18 * bell(t, 0, 0.05, 0.3);
      // lever cycle
      const lv = bell(t, 0.18, 0.32, 0.5);
      P.lever.rotation.x = -0.95 * lv;
      P.hammer.rotation.x = 0.7 * ph(t, 0.2, 0.3) * (t < 0.06 ? 0 : 1) - 0.7 * 0;
      P.bolt.position.z = 0.05 * lv;
      A.Rlever = lv;
      A.gr.z += 0.08 * lv; A.gp.y -= 0.01 * lv;
      X.ev(0.22, 'leverOpen'); X.ev(0.42, 'leverClose');
      if (t > 0.3 && !X.ejected) { X.ejected = true; X.ejectShell(); }
    },
    reloadStart(t, A) { const k = ph(t, 0, 0.3); A.gr.z -= 0.55 * k; A.gr.y += 0.3 * k; A.gp.x -= 0.02 * k; A.gp.y += 0.025 * k; A.L.w = k; A.L.space = 'gun'; A.L.p.set(0.03, -0.06, -0.08); A.L.r.set(0.1, 0.3, -PI * 0.5); A.Lpose = 'pinch'; },
    reload(t, A, P, X) {
      // one round per loop: hand dips to the belt, comes back, thumbs it in the gate
      A.gr.z -= 0.55; A.gr.y += 0.3; A.gp.x -= 0.02; A.gp.y += 0.025;
      A.L.w = 1; A.L.space = 'gun';
      const away = ph(t, 0.0, 0.18) * (1 - ph(t, 0.18, 0.36));
      const push = ph(t, 0.36, 0.48);
      A.L.p.set(0.035 + 0.04 * away, -0.035 - 0.18 * away, -0.035 - 0.02 * push + 0.06 * away);
      A.L.r.set(0.2, 0.4, -PI * 0.5);
      A.Lpose = 'pinch';
      X.prop('round', t > 0.18 && t < 0.47, 'handL', 0, -0.01, -0.1, 0, 0, 0);
      A.gp.y += 0.004 * bell(t, 0.44, 0.48, 0.55);
      X.ev(0.46, 'roundIn');
    },
    reloadEnd(t, A, P, X) {
      const k = 1 - ph(t, 0.0, 0.35);
      A.gr.z -= 0.55 * k; A.gr.y += 0.3 * k; A.gp.x -= 0.02 * k; A.gp.y += 0.025 * k;
      A.L.w = k; A.L.space = 'gun'; A.L.p.set(0.03, -0.06, -0.08); A.L.r.set(0.1, 0.3, -PI * 0.5);
      if (X.needCycle) { const lv = bell(t, 0.25, 0.4, 0.6); P.lever.rotation.x = -0.95 * lv; A.Rlever = lv; X.ev(0.3, 'leverOpen'); X.ev(0.5, 'leverClose'); }
    },
    equip(t, A, P) {
      // spin-cock: the gun loops around the lever
      const k = 1 - ph(t, 0, 0.35, easeOutCubic);
      A.gp.y -= 0.25 * k; A.gr.x -= 0.7 * k;
      const lv = bell(t, 0.3, 0.42, 0.6); P.lever.rotation.x = -0.95 * lv; A.Rlever = lv;
    },
    inspect(t, A, P) {
      const a = ph(t, 0, 0.5) * (1 - ph(t, 2.6, 3.2));
      A.gp.x -= 0.06 * a; A.gp.z += 0.05 * a; A.gr.y += 0.8 * a; A.gr.z -= 0.5 * a;
      const lv = bell(t, 1.0, 1.3, 1.8); P.lever.rotation.x = -0.6 * lv; A.Rlever = lv * 0.6;
    },
  },

  sniper: {
    name: 'Falco Long Rifle', desc: 'Bolt-action with a 6x scope. Patience is a weapon.', slot: 2, price: 4800,
    hip: [0.14, -0.17, -0.25, 0, 0, 0], ads: [0, -0.072, -0.12, 0, 0, 0], sprint: [0.05, -0.18, -0.16, -0.3, 0.85, 0.6],
    gripR: [0.032, -0.064, 0.105, -0.6, 0.35, -PI / 2], gripL: [-0.02, -0.004, -0.3, 0.05, -1.25, PI], poseR: 'trigger', poseL: 'support',
    dmg: 140, rpm: 50, auto: false, mag: 5, reserve: 25, pellets: 1, spread: 0.03, adsSpread: 0.0, range: 400, recoil: 3, kick: 0.07, zoom: 6, scope: true,
    reloadT: 2.4, equipT: 0.7, sound: 'sniper', ammoName: '7.62mm', moveSpread: 0.04, cycle: 0.95,
    fire(t, A, P, X) {
      A.trig = 1 - ph(t, 0.04, 0.12);
      A.gr.x += 0.22 * bell(t, 0, 0.06, 0.4);
      if (X.mag > 0) cycleBolt(t - 0.25, A, P, X);
    },
    reload(t, A, P, X) {
      const T = 2.4;
      const base = ph(t, 0, 0.3) * (1 - ph(t, T - 0.3, T));
      A.gr.z -= 0.35 * base; A.gr.y += 0.15 * base; A.gp.y += 0.02 * base;
      cycleOpen(t, 0.15, 1.9, A, P);
      // stripper clip pushed in from above with the left thumb
      A.L.w = ph(t, 0.5, 0.75) * (1 - ph(t, 1.7, 1.95)); A.L.space = 'gun';
      const away = ph(t, 0.55, 0.8) * (1 - ph(t, 0.9, 1.15));
      const press = ph(t, 1.2, 1.45);
      A.L.p.set(-0.02, 0.1 + 0.2 * away - 0.04 * press, 0.0 + 0.1 * away);
      A.L.r.set(1.3, -0.4, PI * 0.2);
      A.Lpose = 'pinch';
      X.prop('clip', t > 0.95 && t < 1.55, 'gun', 0, 0.06 - 0.03 * press, -0.04, 0, 0, 0);
      P.round.visible = t > 1.4 || t < 0.3;
      X.ev(0.3, 'boltOpen'); X.ev(1.4, 'roundsIn'); X.ev(1.85, 'boltClose');
    },
    equip(t, A, P) {
      const k = 1 - ph(t, 0, 0.5, easeOutBack);
      A.gp.y -= 0.3 * k; A.gr.x -= 0.6 * k; A.gr.z -= 0.4 * k;
    },
    inspect(t, A, P) {
      const a = ph(t, 0, 0.5) * (1 - ph(t, 2.6, 3.2));
      A.gp.x -= 0.07 * a; A.gp.z += 0.04 * a; A.gr.y += 0.7 * a; A.gr.z -= 0.3 * a;
    },
  },

  crossbow: {
    name: 'Silenzio', desc: 'A silent crossbow. Bolts can be recovered from the knocked-out.', slot: 2, price: 2200,
    hip: [0.13, -0.16, -0.25, 0, 0, 0], ads: [0, -0.065, -0.18, 0, 0, 0], sprint: [0.05, -0.18, -0.16, -0.3, 0.85, 0.6],
    gripR: [0.03, -0.05, 0.085, -0.35, 0.32, -PI / 2], gripL: [-0.02, 0.005, -0.27, 0.05, -1.25, PI], poseR: 'trigger', poseL: 'support',
    dmg: 120, rpm: 60, auto: false, mag: 1, reserve: 16, pellets: 1, spread: 0.01, adsSpread: 0.0, range: 120, recoil: 0.8, kick: 0.02, zoom: 1.7, silent: true, projectile: 'bolt',
    reloadT: 1.6, equipT: 0.6, sound: 'crossbow', ammoName: 'bolts', moveSpread: 0.02,
    fire(t, A, P) {
      A.trig = 1 - ph(t, 0.05, 0.15);
      A.gr.x += 0.08 * bell(t, 0, 0.04, 0.25);
    },
    reload(t, A, P, X) {
      const T = 1.6;
      const base = ph(t, 0, 0.2) * (1 - ph(t, T - 0.2, T));
      A.gr.x += 0.25 * base; A.gr.z += 0.15 * base; A.gp.y -= 0.02 * base;
      // left hand hooks the string and draws it back to the latch
      const draw = ph(t, 0.2, 0.6, easeInOut);
      X.draw = Math.max(X.draw, draw);
      A.L.w = ph(t, 0.05, 0.2) * (1 - ph(t, T - 0.25, T - 0.05)); A.L.space = 'gun';
      const fetch = ph(t, 0.65, 0.85) * (1 - ph(t, 0.95, 1.15));
      const lay = ph(t, 1.15, 1.35);
      const sz = -0.37 + 0.37 * draw;
      A.L.p.set(-0.01 - 0.08 * fetch, 0.06 - 0.22 * fetch + 0.0 * lay, sz + 0.12 * fetch + 0.06 * (t > 0.6 ? 1 : 0) * (1 - fetch) * (1 - lay));
      A.L.r.set(0.9, -0.2, PI * 0.4);
      A.Lpose = t < 0.62 ? 'hold' : 'pinch';
      P.bolt.visible = t > 0.9;
      P.bolt.position.z = -0.02 + 0.08 * (1 - lay) * (t > 0.9 ? 1 : 0);
      X.ev(0.58, 'stringLatch'); X.ev(1.3, 'boltIn');
    },
    equip(t, A) { const k = 1 - ph(t, 0, 0.5, easeOutBack); A.gp.y -= 0.3 * k; A.gr.x -= 0.6 * k; },
    inspect(t, A) { const a = ph(t, 0, 0.5) * (1 - ph(t, 2.6, 3.2)); A.gp.x -= 0.06 * a; A.gr.y += 0.8 * a; A.gr.z -= 0.3 * a; },
  },

  launcher: {
    name: 'Festa', desc: 'Festival firework launcher. Every outpost deserves a celebration.', slot: 3, price: 6500,
    hip: [0.16, -0.19, -0.28, 0, 0, 0], ads: [0, -0.13, -0.26, 0, 0, 0], sprint: [0.06, -0.2, -0.2, -0.4, 0.7, 0.4],
    gripR: [0.03, -0.05, 0.085, -0.35, 0.32, -PI / 2], gripL: [-0.034, -0.05, -0.24, -0.2, -0.45, PI / 2 + 0.1], poseR: 'trigger', poseL: 'grip',
    dmg: 220, rpm: 40, auto: false, mag: 1, reserve: 6, pellets: 1, spread: 0.01, adsSpread: 0.0, range: 200, recoil: 2.5, kick: 0.08, zoom: 1.35, projectile: 'rocket',
    reloadT: 1.9, equipT: 0.7, sound: 'launcher', ammoName: 'rockets', moveSpread: 0.02,
    fire(t, A, P) { A.trig = 1 - ph(t, 0.05, 0.2); A.gr.x += 0.22 * bell(t, 0, 0.06, 0.5); A.gp.z += 0.05 * bell(t, 0, 0.04, 0.4); },
    reload(t, A, P, X) {
      const T = 1.9;
      const base = ph(t, 0, 0.25) * (1 - ph(t, T - 0.25, T));
      A.gr.x += 0.3 * base; A.gp.y -= 0.03 * base; A.gr.z += 0.15 * base;
      A.L.w = ph(t, 0.05, 0.25) * (1 - ph(t, T - 0.3, T - 0.05)); A.L.space = 'gun';
      const away = ph(t, 0.2, 0.45) * (1 - ph(t, 0.55, 0.85));
      const push = ph(t, 0.9, 1.3);
      A.L.p.set(-0.03 - 0.06 * away, 0.07 - 0.3 * away, -0.66 + 0.2 * push * 0 + 0.08 * away);
      A.L.r.set(0.2, -1.4, PI * 0.5);
      A.Lpose = 'hold';
      P.rocket.visible = t > 0.6;
      P.rocket.position.z = -0.44 - 0.22 * (1 - push);
      A.gp.z += 0.01 * bell(t, 1.25, 1.3, 1.45);
      X.ev(1.28, 'rocketIn');
    },
    equip(t, A) { const k = 1 - ph(t, 0, 0.55, easeOutBack); A.gp.y -= 0.35 * k; A.gr.x -= 0.5 * k; A.gr.z += 0.3 * k; },
    inspect(t, A) { const a = ph(t, 0, 0.5) * (1 - ph(t, 2.6, 3.2)); A.gp.x -= 0.08 * a; A.gr.y += 0.6 * a; A.gr.z += 0.3 * a; },
  },
};

function cycleOpen(t, t0, t1, A, P) {
  const up = ph(t, t0, t0 + 0.12), back = ph(t, t0 + 0.14, t0 + 0.28);
  const fwd = ph(t, t1, t1 + 0.14), down = ph(t, t1 + 0.15, t1 + 0.26);
  P.handle.rotation.z = 1.1 * up * (1 - down);
  P.bolt.position.z = 0.085 * back * (1 - fwd);
  const w = ph(t, t0 - 0.1, t0) * (1 - ph(t, t1 + 0.26, t1 + 0.4));
  A.Rbolt = w; A.RboltPos = P.bolt.position.z; A.RboltUp = P.handle.rotation.z;
}
function cycleBolt(t, A, P, X) {
  if (t < -0.1) return;
  cycleOpen(t, 0, 0.32, A, P);
  A.gr.z -= 0.15 * bell(t, -0.1, 0.2, 0.7);
  X.ev(0.25 + 0.05, 'boltOpen'); X.ev(0.25 + 0.4, 'boltClose');
  if (t > 0.2 && !X.ejected) { X.ejected = true; X.ejectShell(); }
}

export const SLOT_ORDER = [['pistol', 'revolver'], ['lupara', 'smg'], ['carbine', 'sniper', 'crossbow'], ['launcher']];
