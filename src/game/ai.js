// NPC population & behaviour. Enemies (the Serpent's militia and Marchetti
// lieutenants) patrol outposts, detect the player by sight and sound, raise
// alarms, take cover, flank and fire in bursts; civilians stroll, chat, dance and
// flee; Valenti family allies guard liberated outposts and fight alongside you.
// Everything is non-lethal in presentation: hits knock people out (PEGI 12).
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { clamp, lerp, damp, angleDiff, dampAngle, mulberry32 } from '../core/math.js';
import { LOC } from '../world/layout.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const HOSTILE = { serpent: { valenti: true, player: true }, valenti: { serpent: true }, civil: {} };
let NEXT_ID = 1;

const TYPES = {
  militia: { char: 'soldier', hp: 100, weapon: 'rifle', dmg: 7, rpm: 420, burst: [3, 6], acc: 0.32, range: 70, walk: 1.5, run: 4.6, faction: 'serpent', xp: 40, cash: [15, 40] },
  shotgunner: { char: 'militia', hp: 130, weapon: 'shotgun', dmg: 18, rpm: 70, burst: [1, 2], acc: 0.5, range: 22, walk: 1.4, run: 4.3, faction: 'serpent', xp: 50, cash: [20, 50] },
  officer: { char: 'officer', hp: 150, weapon: 'pistol', dmg: 9, rpm: 200, burst: [2, 4], acc: 0.4, range: 45, walk: 1.4, run: 4.2, faction: 'serpent', xp: 90, cash: [60, 140], surrender: true },
  sniper: { char: 'soldier', hp: 90, weapon: 'rifle', dmg: 22, rpm: 40, burst: [1, 1], acc: 0.55, range: 160, walk: 1.4, run: 4.2, faction: 'serpent', xp: 70, cash: [30, 60], sniper: true },
  heavy: { char: 'militia', hp: 320, weapon: 'rifle', dmg: 9, rpm: 600, burst: [8, 14], acc: 0.25, range: 60, walk: 1.2, run: 3.4, faction: 'serpent', xp: 140, cash: [80, 160] },
  ally: { char: 'family', hp: 220, weapon: 'rifle', dmg: 14, rpm: 380, burst: [3, 5], acc: 0.45, range: 70, walk: 1.5, run: 4.8, faction: 'valenti', xp: 0, cash: [0, 0] },
  civilian: { char: 'civilian', hp: 100, weapon: null, walk: 1.3, run: 4.4, faction: 'civil' },
  woman: { char: 'woman', hp: 100, weapon: null, walk: 1.25, run: 4.2, faction: 'civil' },
  dancer: { char: 'woman', hp: 100, weapon: null, walk: 1.2, run: 4.2, faction: 'civil' },
  don: { char: 'family', hp: 100, weapon: null, walk: 1.2, run: 3.5, faction: 'valenti', invulnerable: true },
};

export class NPC {
  constructor(mgr, type, x, z, opts = {}) {
    this.id = NEXT_ID++;
    this.mgr = mgr; this.type = type; this.T = TYPES[type];
    this.faction = opts.faction || this.T.faction;
    const kind = opts.char || this.T.char;
    this.char = G.chars.create(kind, opts.seed ?? Math.floor(Math.random() * 1e6), opts.look);
    if (this.T.weapon && !opts.unarmed) this.char.giveWeapon(this.T.weapon);
    G.scene.add(this.char.group);
    this.pos = new THREE.Vector3(x, G.world.col.groundAt(x, z, 1e9, 0.3), z);
    if (opts.y !== undefined) this.pos.y = opts.y;
    this.vel = new THREE.Vector3();
    this.yaw = opts.yaw ?? Math.random() * 6.28; this.wantYaw = this.yaw;
    this.hp = this.T.hp * (opts.hpMul || 1); this.maxHp = this.hp;
    this.state = opts.state || 'idle';
    this.alert = 'calm'; this.aware = 0; this.lastKnown = new THREE.Vector3(); this.seeT = 0;
    this.ko = false; this.koT = 0; this.fade = 1;
    this.post = { x, z, yaw: this.yaw, y: opts.y };
    this.patrol = opts.patrol || null; this.patrolI = 0;
    this.outpost = opts.outpost || null;
    this.path = null; this.pathI = 0; this.goal = null; this.repath = 0;
    this.think = Math.random() * 0.2;
    this.shootT = 1 + Math.random(); this.burstLeft = 0; this.combatT = 0;
    this.target = null; this.tagged = false;
    this.speed = 0; this.run = false;
    this.cover = null; this.coverT = 0;
    this.talkT = 3 + Math.random() * 8; this.idleT = 0;
    this.fleeT = 0; this.surrendered = false;
    this.tower = opts.tower || null;
    this.label = opts.label || null; this.boss = !!opts.boss; this.mission = opts.mission || null;
    this.interact = opts.interact || null;
    this.dance = !!opts.dance;
    this.follow = !!opts.follow;
    this.invuln = !!(opts.invulnerable || this.T.invulnerable);
    if (this.dance) this.char.play('dance', 0.1);
    this.char.group.position.copy(this.pos);
    this.char.group.rotation.y = this.yaw;
  }
  get alive() { return !this.ko; }
  get hostileToPlayer() { return HOSTILE[this.faction]?.player; }
  headPos(out) { return this.char.headPos(out); }
  dist2(p) { const dx = p.x - this.pos.x, dz = p.z - this.pos.z; return dx * dx + dz * dz; }
}

export class NPCManager {
  constructor() {
    this.list = [];
    this.byOutpost = {};
    this.spawned = {};
    this.civTimer = 0;
    this.heat = 0; this.heatT = 0; this.reinfT = 0; this.combatCount = 0; this.detectMax = 0;
    G.events.on('noise', (p, r, kind) => this.onNoise(p, r, kind));
  }

  spawn(type, x, z, opts) { const n = new NPC(this, type, x, z, opts); this.list.push(n); return n; }
  remove(n) { n.char.dispose(); const i = this.list.indexOf(n); if (i >= 0) this.list.splice(i, 1); if (G.ui) G.ui.removeMarker(n); }

  // ---------------------------------------------------------------- population
  populate(dt) {
    const P = G.player.pos, W = G.world;
    // outposts & checkpoints
    for (const id in W.outposts) {
      const o = W.outposts[id];
      const d = Math.hypot(P.x - o.x, P.z - o.z);
      const liberated = G.outposts?.isLiberated(id);
      const key = id + (liberated ? ':lib' : '');
      if (d < 210 && !this.spawned[key]) { this.spawned[key] = true; delete this.spawned[liberated ? id : id + ':lib']; this.spawnOutpost(o, liberated); }
      else if (d > 300 && this.spawned[key]) {
        const members = this.list.filter(n => n.outpost === id);
        if (!members.some(n => n.alert === 'combat' && !n.ko)) { members.forEach(n => this.remove(n)); delete this.spawned[key]; }
      }
    }
    // town civilians around the player
    this.civTimer -= dt;
    if (this.civTimer <= 0) {
      this.civTimer = 1.5;
      const town = LOC.town;
      const inTown = Math.hypot(P.x - town.x, P.z - town.z) < town.r + 120;
      const civs = this.list.filter(n => n.faction === 'civil' && !n.dance);
      for (const c of civs) if (c.dist2(P) > 170 * 170) this.remove(c);
      const want = inTown ? (G.quality === 'low' ? 12 : 22) : 0;
      let have = civs.filter(c => c.dist2(P) <= 170 * 170).length;
      let tries = 0;
      while (have < want && tries++ < 6) {
        const a = Math.random() * 6.28, r = (G.started ? 50 : 10) + Math.random() * 90;
        const x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r;
        if (Math.hypot(x - town.x, z - town.z) > town.r + 30 || !W.col.navFree(x, z) || G.hm.heightAt(x, z) < 0.5) continue;
        const pair = Math.random() < 0.35;
        const t1 = Math.random() < 0.45 ? 'woman' : 'civilian';
        const n1 = this.spawn(t1, x, z, { state: pair ? 'chat' : 'wander' });
        have++;
        if (pair) { const n2 = this.spawn(Math.random() < 0.5 ? 'woman' : 'civilian', x + 1.3, z + 0.3, { state: 'chat' }); n1.partner = n2; n2.partner = n1; have++; }
      }
      // dancers on the plaza
      const df = W.danceFloor;
      if (df) {
        const dd = Math.hypot(P.x - df.x, P.z - df.z);
        if (dd < 150 && !this.spawned.dance) {
          this.spawned.dance = true;
          for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28; this.spawn(i % 2 ? 'dancer' : 'civilian', df.x + Math.cos(a) * 2.2, df.z + Math.sin(a) * 2.2, { dance: true, yaw: a + Math.PI, state: 'dance', char: i % 2 ? 'woman' : 'civilian' }); }
        } else if (dd > 220 && this.spawned.dance) { this.list.filter(n => n.dance).forEach(n => this.remove(n)); delete this.spawned.dance; }
      }
    }
  }

  spawnOutpost(o, liberated) {
    const id = o.id;
    const R = mulberry32(id.length * 977 + (o.x | 0));
    if (liberated) {
      const n = Math.min(4, o.guardSpots.length);
      for (let i = 0; i < n; i++) { const s = o.guardSpots[i]; this.spawn('ally', s.x, s.z, { outpost: id, yaw: s.ry }); }
      return;
    }
    const level = o.level || 1;
    const count = Math.min(o.guards || 6, o.guardSpots.length + o.patrols.length * 2 + (o.towerSpots?.length || 0));
    let made = 0;
    // tower snipers
    for (const t of o.towerSpots || []) { if (made >= count) break; this.spawn('sniper', t.x, t.z, { outpost: id, y: t.y, tower: t }); made++; }
    // patrols (pairs)
    for (const p of o.patrols) {
      if (made >= count) break;
      const st = p[Math.floor(R() * p.length)];
      this.spawn(level >= 3 && R() < 0.3 ? 'shotgunner' : 'militia', st.x, st.z, { outpost: id, patrol: p, state: 'patrol' }); made++;
    }
    for (const s of o.guardSpots) {
      if (made >= count) break;
      let type = 'militia';
      const r = R();
      if (made === 0 && level >= 2) type = 'officer';
      else if (level >= 3 && r < 0.15) type = 'heavy';
      else if (r < 0.25) type = 'shotgunner';
      else if (r < 0.35 && level >= 2) type = 'officer';
      this.spawn(type, s.x, s.z, { outpost: id, yaw: s.ry, boss: o.boss && made === 0 });
      made++;
    }
    G.events.emit('outpost:spawned', id);
  }

  // ---------------------------------------------------------------- main update
  update(dt) {
    if (!G.player) return;
    this.populate(dt);
    const P = G.player, cam = G.camera.position;
    this.combatCount = 0; this.detectMax = 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const n = this.list[i];
      if (n.ko) { this.updateKO(n, dt); continue; }
      if (n.inVehicle) { n.char.update(dt, cam, (n.pos.x - cam.x) ** 2 + (n.pos.z - cam.z) ** 2); continue; }
      n.think -= dt;
      if (n.think <= 0) { n.think = 0.15 + Math.random() * 0.05; this.brain(n, 0.18); }
      this.act(n, dt);
      this.move(n, dt);
      if (n.alert === 'combat' && n.hostileToPlayer) this.combatCount++;
      if (n.hostileToPlayer && n.alert !== 'combat') this.detectMax = Math.max(this.detectMax, n.aware);
      const d2 = (n.pos.x - cam.x) ** 2 + (n.pos.z - cam.z) ** 2;
      n.char.update(dt, cam, d2);
    }
    this.updateHeat(dt);
  }

  updateKO(n, dt) {
    n.koT += dt;
    n.char.update(dt, G.camera.position, 0);
    if (n.faction === 'valenti' && n.koT > 12 && !n.dead) { n.ko = false; n.hp = n.maxHp * 0.5; n.char.reviveFromKO(); return; }
    if (n.koT > 25) { n.fade -= dt * 0.5; n.char.group.traverse(o => { if (o.material && !o.material.userData.U) { o.material.transparent = true; } }); n.char.group.position.y -= dt * 0.15; if (n.fade <= 0) this.remove(n); }
  }

  // ---------------------------------------------------------------- perception & decisions
  canSee(n, target, range) {
    const eye = n.char.headPos(_v);
    const tp = target === G.player ? _v2.copy(G.player.camPos).add(_v3.set(0, -0.35, 0)) : target.char.chestPos(_v2);
    const dx = tp.x - eye.x, dz = tp.z - eye.z, dy = tp.y - eye.y;
    const d = Math.hypot(dx, dz);
    if (d > range) return 0;
    const fx = Math.sin(n.yaw), fz = Math.cos(n.yaw);
    const cos = (dx * fx + dz * fz) / (d + 1e-5);
    const fov = n.alert === 'combat' ? -0.2 : n.alert === 'calm' ? 0.42 : 0.15;
    if (cos < fov && d > 3) return 0;
    if (!G.world.col.lineOfSight(eye.x, eye.y, eye.z, tp.x, tp.y, tp.z)) return 0;
    // foliage concealment for the player: tall grass/bushes
    return 1 - d / range;
  }

  brain(n, dt) {
    const T = n.T, P = G.player;
    if (n.faction === 'civil') return this.civBrain(n, dt);
    if (n.type === 'don') {
      n.char.headLook.copy(P.camPos); n.char.headLookW = n.dist2(P.pos) < 100 ? 1 : 0;
      // family & bosses turn to face Luca when he walks up or talks to them
      const talking = G.cine?.look === n;
      n.facePlayer = talking || (!n.scriptGoal && !n.goal && n.dist2(P.pos) < 30);
      if (talking) { n.scriptGoal = null; n.goal = null; n.vel?.set(0, 0, 0); }
      return;
    }
    // targets
    let best = null, bestScore = 0;
    const range = (T.sniper ? 150 : 55) * (G.sky?.isNight ? 0.6 : 1);
    if (n.hostileToPlayer && !P.dead && !P.hidden) {
      const s = this.canSee(n, P, n.passiveR && n.alert === 'calm' ? Math.min(range, n.passiveR) : range * (n.alert === 'combat' ? 1.6 : 1));
      if (s > 0) {
        const vis = P.inVehicle ? 1.2 : P.visibility;
        const close = n.dist2(P.pos) < 9 ? 3 : 1;
        const armed = G.weapons && !G.weapons.holstered ? 1.25 : 0.8;
        const trespass = n.outpost ? 1.5 : 0.4;
        const rate = (0.35 + s * 1.8) * vis * close * armed * trespass * (P.sprinting ? 1.3 : 1);
        if (n.alert !== 'combat') n.aware = Math.min(1, n.aware + rate * dt * (G.save?.data?.difficulty === 'easy' ? 0.7 : 1));
        bestScore = s + 1; best = P;
        n.lastKnown.copy(P.pos); n.seeT = 0;
      }
    }
    // other factions (allies vs militia)
    for (const o of this.list) {
      if (o === n || o.ko || !HOSTILE[n.faction]?.[o.faction]) continue;
      if (n.dist2(o.pos) > 60 * 60) continue;
      const s = (n.alert === 'combat' || n.faction === 'valenti') ? this.canSee(n, o, 60) : 0;
      if (s > 0 && s > bestScore - 0.6) { bestScore = s; best = o; n.lastKnown.copy(o.pos); n.seeT = 0; if (n.faction === 'serpent') n.aware = 1; }
    }
    n.seeT += dt;
    n.target = best;
    // awareness transitions
    if (n.alert !== 'combat') {
      if (n.aware >= 1 || (best && best !== P && n.faction === 'valenti')) this.enterCombat(n);
      else if (n.aware > 0.3 && n.alert === 'calm') { n.alert = 'suspicious'; G.audio?.play('huh', { pos: n.pos, vol: 0.6 }); }
      if (!best) n.aware = Math.max(0, n.aware - dt * (n.alert === 'search' ? 0.05 : 0.12));
      if (n.alert === 'suspicious' && n.aware < 0.05) { n.alert = 'calm'; n.goal = null; }
    } else {
      n.combatT += dt;
      if (!best && n.seeT > 14) { n.alert = 'search'; n.aware = 0.6; n.goal = n.lastKnown.clone(); n.searchT = 22; }
    }
    if (n.alert === 'search') { n.searchT -= dt; if (n.searchT <= 0) { n.alert = 'calm'; n.aware = 0; n.goal = null; } }
    // officer surrender when isolated and the player is close
    if (T.surrender && n.alert === 'combat' && !n.surrendered && n.hp < n.maxHp * 0.6 && n.dist2(P.pos) < 64 && this.list.filter(o => o.outpost === n.outpost && !o.ko && o !== n).length === 0) {
      n.surrendered = true; n.state = 'surrender'; G.audio?.play('surrender', { pos: n.pos }); G.ui?.toast('The lieutenant surrenders. Walk up and [E] to intimidate.', 'info');
      n.interact = { text: 'Intimidate', fn: () => { this.knockOut(n, null, 'intimidate'); G.economy?.addCash(150, 'Intimidation'); } };
    }
    // seeing knocked-out comrades raises suspicion
    if (n.alert === 'calm' && Math.random() < 0.3) {
      for (const o of this.list) if (o.ko && o.faction === n.faction && n.dist2(o.pos) < 20 * 20 && !o.found && this.canSee(n, o, 20)) { o.found = true; n.alert = 'search'; n.aware = 0.8; n.goal = o.pos.clone(); n.searchT = 25; G.audio?.play('huh', { pos: n.pos }); break; }
    }
  }

  civBrain(n, dt) {
    const P = G.player;
    if (n.fleeT > 0) { n.fleeT -= dt; if (n.fleeT <= 0) { n.state = 'cower'; n.cowerT = 4 + Math.random() * 4; } return; }
    if (n.state === 'cower') { n.cowerT -= dt; if (n.cowerT <= 0) { n.state = n.dance ? 'dance' : 'wander'; if (n.dance) n.char.play('dance'); } return; }
    // look at the player when close
    const d2 = n.dist2(P.pos);
    n.char.headLook.copy(P.camPos); n.char.headLookW = d2 < 36 ? 1 : 0;
    if (d2 < 9 && G.weapons && !G.weapons.holstered && G.weapons.aiming) this.flee(n, P.pos);
  }

  flee(n, from) {
    if (n.dance) n.char.play('run');
    n.state = 'flee'; n.fleeT = 6 + Math.random() * 4;
    const a = Math.atan2(n.pos.x - from.x, n.pos.z - from.z) + (Math.random() - 0.5);
    n.goal = new THREE.Vector3(n.pos.x + Math.sin(a) * 35, 0, n.pos.z + Math.cos(a) * 35);
    n.path = null;
    if (Math.random() < 0.4) G.audio?.play('scream', { pos: n.pos, vol: 0.5 });
  }

  enterCombat(n) {
    if (n.alert === 'combat') return;
    n.alert = 'combat'; n.aware = 1; n.combatT = 0; n.shootT = 0.8 + Math.random() * 0.8; n.cover = null;
    if (n.hostileToPlayer) {
      G.audio?.play('alert', { pos: n.pos, vol: 0.9 });
      // alert friends nearby
      for (const o of this.list) if (o !== n && !o.ko && o.faction === n.faction && o.dist2(n.pos) < 45 * 45 && o.alert !== 'combat') { o.lastKnown.copy(n.lastKnown); setTimeout(() => this.enterCombat(o), 300 + Math.random() * 900); }
      if (n.outpost) G.events.emit('outpost:combat', n.outpost, n);
      G.events.emit('npc:combat', n);
    }
  }

  onNoise(p, r, kind) {
    for (const n of this.list) {
      if (n.ko) continue;
      const d2 = n.dist2(p);
      if (d2 > r * r) continue;
      if (n.faction === 'civil') { if (kind !== 'step') this.flee(n, p); continue; }
      // these noises are the player's own: family and allies must not go hunting toward them
      if (!n.hostileToPlayer) continue;
      if (n.alert === 'combat') continue;
      if (kind === 'gunshot' || kind === 'explosion') {
        if (d2 < (r * 0.45) ** 2) { n.lastKnown.copy(G.player.pos); this.enterCombat(n); }
        else { n.alert = 'search'; n.aware = Math.max(n.aware, 0.7); n.goal = p.clone(); n.searchT = 25; }
      } else if (kind === 'impact') { n.alert = 'suspicious'; n.aware = Math.max(n.aware, 0.45); n.goal = p.clone(); }
    }
  }

  // ---------------------------------------------------------------- actions
  act(n, dt) {
    const P = G.player, C = n.char;
    if (n.faction === 'civil') {
      C.cowerW = damp(C.cowerW, n.state === 'cower' ? 1 : 0, 6, dt);
      return;
    }
    C.surrenderW = damp(C.surrenderW, n.state === 'surrender' ? 1 : 0, 5, dt);
    if (n.state === 'surrender') { n.wantYaw = Math.atan2(P.pos.x - n.pos.x, P.pos.z - n.pos.z); return; }
    const tgt = n.target;
    const aiming = n.alert === 'combat' || n.alert === 'suspicious';
    C.aimW = damp(C.aimW, aiming ? 1 : 0, 5, dt);
    if (n.alert === 'suspicious' || n.alert === 'search') { C.headLook.copy(n.goal || n.lastKnown); C.headLook.y = n.pos.y + 1.5; C.headLookW = 1; C.aimTarget.copy(C.headLook); }
    else C.headLookW = damp(C.headLookW, 0, 3, dt);
    if (n.alert !== 'combat' || !tgt) return;
    // aim & shoot
    const tp = tgt === P ? _v.copy(P.camPos).add(_v2.set(0, -0.4, 0)) : tgt.char.chestPos(_v);
    C.aimTarget.lerp(tp, 1 - Math.exp(-dt * 8));
    n.wantYaw = Math.atan2(tp.x - n.pos.x, tp.z - n.pos.z);
    const T = n.T;
    if (!T.weapon) return;
    n.shootT -= dt;
    if (n.shootT <= 0 && n.seeT < 0.6 && Math.abs(angleDiff(n.yaw, n.wantYaw)) < 0.5) {
      if (n.burstLeft <= 0) n.burstLeft = T.burst[0] + Math.floor(Math.random() * (T.burst[1] - T.burst[0] + 1));
      this.shoot(n, tgt, tp);
      n.burstLeft--;
      n.shootT = n.burstLeft > 0 ? 60 / T.rpm : 0.9 + Math.random() * 1.6;
    }
  }

  shoot(n, tgt, tp) {
    const T = n.T, P = G.player;
    const m = n.char.muzzleWorld(_v3);
    const muzzle = m.clone();
    const d = muzzle.distanceTo(tp);
    // accuracy: distance, target motion, crouch, grace period at combat start, vendetta
    let acc = T.acc * clamp(1.4 - d / T.range, 0.15, 1.2);
    if (tgt === P) {
      const sp = Math.hypot(P.vel.x, P.vel.z);
      acc *= sp > 5 ? 0.55 : sp > 2 ? 0.8 : 1;
      if (P.crouching) acc *= 0.8;
      if (n.combatT < 1.5) acc *= 0.35;
      if (P.inVehicle) acc *= 0.7;
      acc *= G.save?.data?.difficulty === 'easy' ? 0.6 : G.save?.data?.difficulty === 'hard' ? 1.25 : 1;
    }
    const hit = Math.random() < acc;
    const end = tp.clone();
    if (!hit) end.add(_v2.set((Math.random() - 0.5) * 2.4, (Math.random() - 0.3) * 1.6, (Math.random() - 0.5) * 2.4));
    const dir = end.clone().sub(muzzle).normalize();
    const pellets = T.weapon === 'shotgun' ? 1 : 1;
    // world obstruction
    const wh = G.world.col.raycast(muzzle.x, muzzle.y, muzzle.z, dir.x, dir.y, dir.z, d + 3);
    if (wh && wh.t < d - 0.5) { end.copy(muzzle).addScaledVector(dir, wh.t); G.fx.impact(end, _v2.set(wh.nx, wh.ny, wh.nz), wh.collider?.mat || 'dirt'); }
    else if (hit) {
      if (tgt === P) P.hurt(T.dmg * pellets * (P.inVehicle ? 0.6 : 1), n.pos, 'bullet');
      else this.damage(tgt, T.dmg * 1.4, { dir, source: n });
    } else {
      const far = muzzle.clone().addScaledVector(dir, d + 20);
      const h2 = G.world.col.raycast(muzzle.x, muzzle.y, muzzle.z, dir.x, dir.y, dir.z, d + 20);
      if (h2) { end.copy(muzzle).addScaledVector(dir, h2.t); G.fx.impact(end, _v2.set(h2.nx, h2.ny, h2.nz), h2.collider?.mat || 'dirt'); } else end.copy(far);
      if (tgt === P && P.camPos.distanceTo(end) < 6) G.audio?.play('whizz', { pos: P.camPos, vol: 0.5 });
    }
    G.fx.muzzle(muzzle, dir, T.weapon === 'pistol' ? 0.6 : 0.85);
    G.fx.tracer(muzzle, end, 0xffc890);
    G.audio?.play(T.weapon === 'shotgun' ? 'npcShotgun' : T.weapon === 'pistol' ? 'npcPistol' : 'npcRifle', { pos: muzzle, vol: 0.9 });
    n.char.hit = Math.max(n.char.hit, 0.15); n.char.hitDir.copy(dir).negate();
  }

  // ---------------------------------------------------------------- locomotion
  move(n, dt) {
    const P = G.player, col = G.world.col, C = n.char;
    let goal = null, speed = 0, run = false, faceMove = true;
    if (n.state === 'dance') { C.play('dance'); n.vel.set(0, 0, 0); this._place(n, dt); return; }
    if (n.tower) { goal = null; }
    else if (n.faction === 'civil') {
      if (n.state === 'flee') { goal = n.goal; run = true; }
      else if (n.state === 'cower') goal = null;
      else if (n.state === 'chat') {
        if (n.partner && !n.partner.ko && n.partner.state === 'chat') { n.wantYaw = Math.atan2(n.partner.pos.x - n.pos.x, n.partner.pos.z - n.pos.z); n.talkT -= dt; if (n.talkT <= 0) { n.talkT = 2.5 + Math.random() * 4; C.play(Math.random() < 0.6 ? 'agree' : 'shake'); setTimeout(() => C.cur !== 'run' && C.play('idle'), 2200); } }
        else n.state = 'wander';
      } else {
        if (!n.goal || n.dist2(n.goal) < 4) {
          n.idleT -= dt;
          if (n.idleT <= 0) {
            n.idleT = 2 + Math.random() * 6;
            const a = Math.random() * 6.28, r = 10 + Math.random() * 30;
            const gx = n.pos.x + Math.cos(a) * r, gz = n.pos.z + Math.sin(a) * r;
            if (col.navFree(gx, gz) && G.hm.heightAt(gx, gz) > 0.5) { n.goal = new THREE.Vector3(gx, 0, gz); n.path = null; }
          }
        }
        goal = n.goal && n.idleT <= 0 ? null : n.goal;
        if (n.goal && n.dist2(n.goal) >= 4) goal = n.goal;
      }
    } else if (n.alarmRunner || n.scriptGoal) {
      goal = n.scriptGoal || n.goal; run = n.scriptGoal ? (n.scriptRun ?? false) : true; faceMove = true;
      if (n.scriptGoal && n.dist2(n.scriptGoal) < 2.2) { n.scriptGoal = null; const f = n.onArrive; n.onArrive = null; f && f(n); }
    } else if (n.alert === 'combat') {
      const tgt = n.target;
      run = true;
      // choose cover periodically
      n.coverT -= dt;
      if (n.coverT <= 0) {
        n.coverT = 5 + Math.random() * 6;
        n.cover = this.findCover(n);
      }
      if (n.follow && P && n.dist2(P.pos) > 15 * 15) n.cover = P.pos.clone();
      goal = n.cover || (tgt ? null : n.lastKnown);
      if (tgt && !n.cover && n.dist2(tgt === P ? P.pos : tgt.pos) > (n.T.range * 0.6) ** 2) goal = (tgt === P ? P.pos : tgt.pos).clone();
      if (n.seeT > 3 && !n.cover) goal = n.lastKnown;
      faceMove = !tgt;
    } else if (n.alert === 'search' || n.alert === 'suspicious') {
      goal = n.goal; run = false;
      if (goal && n.dist2(goal) < 4) { n.goal = null; goal = null; n.wantYaw += Math.sin(G.time * 0.7 + n.id) * 0.02; }
    } else if (n.follow) {
      if (n.dist2(P.pos) > 6 * 6) { goal = P.pos; run = n.dist2(P.pos) > 14 * 14; }
    } else if (n.patrol) {
      const pt = n.patrol[n.patrolI];
      goal = _v.set(pt.x, 0, pt.z).clone();
      if (n.dist2(goal) < 2.5) { n.patrolI = (n.patrolI + 1) % n.patrol.length; n.idleT = Math.random() < 0.3 ? 3 : 0; }
      if (n.idleT > 0) { n.idleT -= dt; goal = null; }
    } else {
      // return to post, look around
      if (n.dist2(_v.set(n.post.x, 0, n.post.z)) > 2) goal = _v.set(n.post.x, 0, n.post.z).clone();
      else if (n.facePlayer && P) n.wantYaw = Math.atan2(P.pos.x - n.pos.x, P.pos.z - n.pos.z);
      else { n.wantYaw = n.post.yaw + Math.sin(G.time * 0.25 + n.id) * 0.8; }
      // idle chatter between nearby guards
      n.talkT -= dt;
      if (n.talkT <= 0) { n.talkT = 6 + Math.random() * 10; if (Math.random() < 0.5) { C.play(Math.random() < 0.5 ? 'agree' : 'shake'); setTimeout(() => { if (C.cur === 'agree' || C.cur === 'shake') C.play('idle'); }, 2300); } }
    }
    if (goal) {
      speed = run ? n.T.run : n.T.walk;
      if (n.alert === 'suspicious') speed *= 0.8;
      this.steer(n, goal, speed, dt);
      if (faceMove && n.vel.lengthSq() > 0.05) n.wantYaw = Math.atan2(n.vel.x, n.vel.z);
    } else { n.vel.multiplyScalar(Math.max(0, 1 - dt * 8)); }
    // animation selection
    const sp = Math.hypot(n.vel.x, n.vel.z);
    if (C.cur === 'agree' || C.cur === 'shake') { if (sp > 0.3) C.play('walk'); }
    else if (sp > 2.6) { C.play('run'); C.speedScale = clamp(sp / (C.rig === 'soldier' ? 4.2 : 4.6), 0.6, 1.5); }
    else if (sp > 0.25) { C.play(n.alert === 'search' && n.faction === 'serpent' ? 'sneak' : 'walk'); C.speedScale = clamp(sp / 1.45, 0.5, 1.6); }
    else if (n.state !== 'cower') C.play('idle');
    else C.play('sneak');
    // separation from other NPCs and the player
    for (const o of this.list) {
      if (o === n || o.ko) continue;
      const dx = n.pos.x - o.pos.x, dz = n.pos.z - o.pos.z, d2 = dx * dx + dz * dz;
      if (d2 < 0.5 && d2 > 1e-4) { const d = Math.sqrt(d2); n.pos.x += dx / d * (0.71 - d) * 0.5; n.pos.z += dz / d * (0.71 - d) * 0.5; }
    }
    const pdx = n.pos.x - P.pos.x, pdz = n.pos.z - P.pos.z, pd2 = pdx * pdx + pdz * pdz;
    if (pd2 < 0.55 && pd2 > 1e-4 && !P.inVehicle) { const d = Math.sqrt(pd2); n.pos.x += pdx / d * (0.74 - d); n.pos.z += pdz / d * (0.74 - d); }
    this._place(n, dt);
  }
  _place(n, dt) {
    const col = G.world.col;
    if (!n.tower) {
      col.resolveCylinder(n.pos, 0.3, 1.7, 0.5);
      const g = col.groundAt(n.pos.x, n.pos.z, n.pos.y + 0.6, 0.2);
      n.pos.y = damp(n.pos.y, Math.max(g, -1.2), 14, dt);
    }
    n.yaw = dampAngle(n.yaw, n.wantYaw, 7, dt);
    n.char.group.position.copy(n.pos);
    n.char.group.rotation.y = n.yaw;
  }

  steer(n, goal, speed, dt) {
    const col = G.world.col;
    n.repath -= dt;
    const gx = goal.x, gz = goal.z;
    const direct = col.lineOfSight(n.pos.x, n.pos.y + 0.6, n.pos.z, gx, n.pos.y + 0.6, gz) && Math.hypot(gx - n.pos.x, gz - n.pos.z) < 40;
    let tx = gx, tz = gz;
    if (!direct) {
      if (!n.path || n.repath <= 0 || !n.pathGoal || Math.hypot(n.pathGoal.x - gx, n.pathGoal.z - gz) > 4) {
        n.repath = 2 + Math.random();
        n.path = col.findPath(n.pos.x, n.pos.z, gx, gz, 2500);
        n.pathI = 0; n.pathGoal = { x: gx, z: gz };
      }
      if (n.path && n.path.length) {
        while (n.pathI < n.path.length - 1 && Math.hypot(n.path[n.pathI][0] - n.pos.x, n.path[n.pathI][1] - n.pos.z) < 1.2) n.pathI++;
        tx = n.path[n.pathI][0]; tz = n.path[n.pathI][1];
      }
    } else n.path = null;
    const dx = tx - n.pos.x, dz = tz - n.pos.z, d = Math.hypot(dx, dz);
    const want = d > 0.4 ? speed : 0;
    const vx = d > 1e-3 ? dx / d * want : 0, vz = d > 1e-3 ? dz / d * want : 0;
    const k = 1 - Math.exp(-dt * 6);
    n.vel.x += (vx - n.vel.x) * k; n.vel.z += (vz - n.vel.z) * k;
    n.pos.x += n.vel.x * dt; n.pos.z += n.vel.z * dt;
  }

  findCover(n) {
    const tgt = n.target || G.player;
    const tp = tgt === G.player ? G.player.pos : tgt.pos;
    const col = G.world.col;
    let best = null, bestS = -1e9;
    const list = col.query(n.pos.x - 22, n.pos.z - 22, n.pos.x + 22, n.pos.z + 22, []);
    for (const c of list) {
      if (!c.data?.cover && !(c.data?.building) && c.hy * 2 < 0.8) continue;
      if (c.data?.noNav) continue;
      // stand on the side of the box away from the target
      const ax = c.cx - tp.x, az = c.cz - tp.z, al = Math.hypot(ax, az) || 1;
      const off = Math.max(c.hx, c.hz) + 0.7;
      const px = c.cx + ax / al * off, pz = c.cz + az / al * off;
      if (!col.navFree(px, pz)) continue;
      const dSelf = Math.hypot(px - n.pos.x, pz - n.pos.z), dT = Math.hypot(px - tp.x, pz - tp.z);
      if (dT < 6 || dT > n.T.range * 0.9) continue;
      let s = -dSelf * 0.6 - Math.abs(dT - 16) * 0.3 + (c.data?.cover ? 4 : 0);
      for (const o of this.list) if (o !== n && o.cover && Math.hypot(o.cover.x - px, o.cover.z - pz) < 1.5) s -= 10;
      if (s > bestS) { bestS = s; best = new THREE.Vector3(px, 0, pz); }
    }
    return best;
  }

  // ---------------------------------------------------------------- combat interface
  raycast(o, d, maxT) {
    let best = null;
    for (const n of this.list) {
      if (n.ko || n.faction === 'civil' || n.invuln && n.faction !== 'serpent') continue;
      const dx = n.pos.x - o.x, dz = n.pos.z - o.z;
      const tc = dx * d.x + dz * d.z;
      const hl = Math.hypot(d.x, d.z) + 1e-6;
      const t = tc / (hl * hl);
      if (t < 0 || t > maxT + 1) continue;
      const px = o.x + d.x * t - n.pos.x, pz = o.z + d.z * t - n.pos.z;
      const r2 = px * px + pz * pz;
      if (r2 > 0.36 * 0.36) continue;
      // exact entry along ray (approx) and vertical test
      const back = Math.sqrt(Math.max(0, 0.36 * 0.36 - r2)) / hl;
      const te = Math.max(0, t - back);
      if (te > maxT) continue;
      const y = o.y + d.y * te;
      const base = n.pos.y, top = base + (n.char.rig === 'michelle' ? 1.66 : 1.8) - n.char.ko * 1.4;
      if (y < base || y > top) continue;
      const head = y > top - 0.26;
      if (!best || te < best.t) best = { npc: n, t: te, head };
    }
    return best;
  }

  damage(n, dmg, info = {}) {
    if (n.ko) return { ko: false };
    if (n.invuln) { n.char.hit = 1; n.char.hitDir.copy(info.dir || _v.set(0, 0, 1)); return { ko: false }; }
    if (info.source === 'player' && n.faction === 'valenti') dmg *= 0.1;
    n.hp -= dmg;
    n.char.hit = 1; if (info.dir) n.char.hitDir.copy(info.dir);
    if (info.source === 'player' && n.faction === 'serpent') {
      if (info.silent && n.alert === 'calm' && n.hp <= 0) { /* silent kill keeps others calm */ }
      else { n.lastKnown.copy(G.player.pos); this.enterCombat(n); }
    }
    G.audio?.play('hurtNpc', { pos: n.pos, vol: 0.7 });
    if (n.hp <= 0) { this.knockOut(n, info.dir, info.silent ? 'silent' : info.melee ? 'melee' : 'shot', info); return { ko: true }; }
    return { ko: false };
  }

  knockOut(n, dir, how, info = {}) {
    if (n.ko) return;
    n.ko = true; n.koT = 0; n.hp = 0; n.state = 'ko';
    n.char.knockOut(dir);
    n.char.cowerW = n.char.surrenderW = 0; n.char.aimW = 0;
    G.fx.koStars(n);
    if (n.char.weapon) { /* drop */ }
    G.events.emit('npc:ko', n, how, info);
    if (n.faction === 'serpent') {
      G.player.stats.kos++;
      G.player.vendetta = Math.min(1, G.player.vendetta + (how === 'takedown' ? 0.2 : how === 'silent' ? 0.12 : 0.05));
      // loot drop
      if (Math.random() < 0.7) G.pickups?.add({ kind: Math.random() < 0.5 ? 'cash' : 'ammo', x: n.pos.x + (Math.random() - 0.5), y: n.pos.y + 0.2, z: n.pos.z + (Math.random() - 0.5), amount: n.T.cash ? Math.floor(n.T.cash[0] + Math.random() * (n.T.cash[1] - n.T.cash[0])) : 10, life: 90 });
    }
    // silent KOs: nearby friends may notice the fall sound
    if (how !== 'takedown' && how !== 'silent') return;
    for (const o of this.list) if (o !== n && !o.ko && o.faction === n.faction && o.dist2(n.pos) < 8 * 8 && o.alert === 'calm') { o.alert = 'suspicious'; o.aware = 0.5; o.goal = n.pos.clone(); }
  }

  explosion(p, r, dmg) {
    for (const n of this.list) {
      if (n.ko) continue;
      const d = Math.sqrt(n.dist2(p));
      if (n.faction === 'civil') { if (d < r * 4) this.flee(n, p); continue; }
      if (d < r) this.damage(n, dmg * (1 - d / r) + 30, { dir: _v.set(n.pos.x - p.x, 0.5, n.pos.z - p.z).normalize(), source: 'player' });
      else if (d < r * 3 && n.faction === 'serpent') { n.lastKnown.copy(G.player.pos); this.enterCombat(n); }
    }
  }

  bulletWhizz(o, d, t) {
    for (const n of this.list) {
      if (n.ko || n.faction !== 'serpent' || n.alert === 'combat') continue;
      const dx = n.pos.x - o.x, dz = n.pos.z - o.z, tt = dx * d.x + dz * d.z;
      if (tt < 0 || tt > t + 5) continue;
      const px = o.x + d.x * tt - n.pos.x, pz = o.z + d.z * tt - n.pos.z;
      if (px * px + pz * pz < 16) { n.alert = 'search'; n.aware = Math.max(n.aware, 0.85); n.goal = G.player.pos.clone(); n.searchT = 20; }
    }
    // the impact point makes noise too
    G.events.emit('noise', _v.copy(o).addScaledVector(d, t), 12, 'impact');
  }

  takedownTarget(P) {
    let best = null, bd = 2.4 * 2.4;
    const f = P.forward;
    for (const n of this.list) {
      if (n.ko || n.faction !== 'serpent' || n.invuln) continue;
      const d2 = n.dist2(P.pos);
      if (d2 > bd) continue;
      const dx = n.pos.x - P.pos.x, dz = n.pos.z - P.pos.z, d = Math.sqrt(d2);
      if ((dx * f.x + dz * f.z) / d < 0.55) continue;
      if (Math.abs(n.pos.y - P.pos.y) > 1) continue;
      // unaware, or surprised from behind
      const behind = Math.cos(n.yaw) * (P.pos.z - n.pos.z) + Math.sin(n.yaw) * (P.pos.x - n.pos.x) < 0;
      if (n.alert === 'combat' && !behind && n.type === 'heavy') continue;
      best = n; bd = d2;
    }
    return best;
  }
  beginTakedown(n) {
    n.state = 'takedown'; n.vel.set(0, 0, 0); n.alert = 'calm';
    n.char.aimW = 0;
    G.player.yaw = Math.atan2(-(n.pos.x - G.player.pos.x), -(n.pos.z - G.player.pos.z));
  }
  takedownHit(n, k) {
    n.char.hit = 1; n.char.hitDir.copy(G.player.forward);
    if (k >= 2) this.knockOut(n, G.player.forward.clone(), 'takedown');
  }

  tagCone(o, d, cosMin, range) {
    let count = 0;
    for (const n of this.list) {
      if (n.ko || n.faction !== 'serpent') continue;
      const h = n.char.chestPos(_v);
      const dx = h.x - o.x, dy = h.y - o.y, dz = h.z - o.z, L = Math.hypot(dx, dy, dz);
      if (L > range) continue;
      const c = (dx * d.x + dy * d.y + dz * d.z) / L;
      if (c < cosMin) continue;
      if (!G.world.col.lineOfSight(o.x, o.y, o.z, h.x, h.y, h.z)) continue;
      if (!n.tagged) { n.tagged = true; count++; G.ui?.addMarker(n); }
    }
    if (count) G.events.emit('tagged', count);
    return count;
  }

  // ---------------------------------------------------------------- heat (wanted level)
  updateHeat(dt) {
    const P = G.player;
    if (this.combatCount > 0) {
      this.heatT = 0;
      this._heatBuild = (this._heatBuild || 0) + dt;
      const lvl = 1 + Math.floor(this._heatBuild / 25);
      this.heat = Math.max(this.heat, Math.min(5, lvl));
    } else if (this.heat > 0) {
      this.heatT += dt;
      this._heatBuild = Math.max(0, (this._heatBuild || 0) - dt);
      if (this.heatT > 22) { this.heat--; this.heatT = 0; if (this.heat === 0) G.events.emit('heat:clear'); }
    }
    // reinforcements while heat is high and the player is outside liberated land
    if (this.heat >= 2 && !P.dead) {
      this.reinfT -= dt;
      if (this.reinfT <= 0) {
        this.reinfT = 32 - this.heat * 4;
        const hostiles = this.list.filter(n => !n.ko && n.faction === 'serpent' && n.dist2(P.pos) < 120 * 120).length;
        if (hostiles < 6 + this.heat * 2) {
          if (this.heat >= 3 && G.vehicles?.spawnPursuit && Math.random() < 0.6) G.vehicles.spawnPursuit(this.heat);
          else this.spawnSquad(2 + Math.floor(this.heat / 2));
        }
      }
    }
  }
  spawnSquad(k) {
    const P = G.player, col = G.world.col;
    for (let tries = 0; tries < 20; tries++) {
      const a = Math.random() * 6.28, r = 55 + Math.random() * 30;
      const x = P.pos.x + Math.cos(a) * r, z = P.pos.z + Math.sin(a) * r;
      if (!col.navFree(x, z) || G.hm.heightAt(x, z) < 0.5) continue;
      for (let i = 0; i < k; i++) { const n = this.spawn(i === 0 && this.heat >= 4 ? 'heavy' : Math.random() < 0.3 ? 'shotgunner' : 'militia', x + i * 1.2, z + (i % 2) * 1.2, { reinforcement: true }); n.lastKnown.copy(P.pos); this.enterCombat(n); n.reinforcement = true; }
      return;
    }
  }
  clearHeat() { this.heat = 0; this._heatBuild = 0; }
  // remove reinforcements far away (avoid leaks)
  cleanup() {
    const P = G.player.pos;
    for (const n of [...this.list]) if ((n.reinforcement || n.pursuit) && n.dist2(P) > 260 * 260) this.remove(n);
  }
}
