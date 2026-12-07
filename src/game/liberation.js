// Outpost liberation: alarms, reinforcements, "undetected" bonus, flag swap
// ceremony with a fireworks celebration, allies moving in, fast travel and loot.
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { fmtMoney } from '../core/math.js';

const _v = new THREE.Vector3();

export class Liberation {
  constructor() {
    this.liberated = new Set();
    this.state = {};      // id -> { detected, alarm, alarmT, runner, spawned, flagAnim }
    G.events.on('outpost:spawned', (id) => this.onSpawned(id));
    G.events.on('outpost:combat', (id, n) => this.onCombat(id, n));
  }
  isLiberated(id) { return this.liberated.has(id); }
  get count() { let c = 0; for (const id of this.liberated) if (!G.world.outposts[id]?.checkpoint) c++; return c; }
  get total() { return Object.values(G.world.outposts).filter(o => !o.checkpoint).length; }
  st(id) { return this.state[id] ||= { detected: false, alarm: false, alarmT: 0, runner: null, spawned: false, disabled: false, kos: 0 }; }

  init() {
    // interactables: alarm sabotage per outpost
    G.interactables ||= [];
    for (const id in G.world.outposts) {
      const o = G.world.outposts[id];
      if (this.liberated.has(id) && o.flagObj) G.world.setFlagFaction(o.flagObj, 'valenti');
      if (!o.alarm) continue;
      const it = { x: o.alarm.x, y: o.alarm.y, z: o.alarm.z, r: 2.2, text: 'Sabotage alarm', outpost: id,
        fn: () => { const s = this.st(id); s.disabled = true; it.enabled = false; G.audio?.play('sabotage'); G.ui.toast('Alarm sabotaged. No reinforcements from ' + o.name + '.', 'xp'); G.economy.addXP(50, 'Sabotage'); } };
      it.enabled = !this.liberated.has(id);
      o.alarmIt = it;
      G.interactables.push(it);
    }
  }

  onSpawned(id) {
    const s = this.st(id), o = G.world.outposts[id];
    s.spawned = true;
    if (this.liberated.has(id)) return;
    // loot crates around the compound (respawn every visit)
    for (const l of o.loot) {
      const r = Math.random();
      G.pickups.add({ kind: r < 0.45 ? 'cash' : r < 0.75 ? 'ammo' : r < 0.9 ? 'med' : 'petardo', x: l.x, y: G.world.col.groundAt(l.x, l.z, 1e9, 0) + 0.4, z: l.z, amount: 40 + Math.floor(Math.random() * 60) * (o.level || 1), life: 400 });
    }
  }

  onCombat(id, n) {
    const s = this.st(id), o = G.world.outposts[id];
    if (this.liberated.has(id)) return;
    if (!s.detected) { s.detected = true; G.ui?.toast(o.checkpoint ? 'Checkpoint alerted!' : 'You\'ve been spotted at ' + o.name + '!', 'warn'); }
    if (!o.alarm || s.disabled || s.alarm || s.runner) return;
    // the nearest calm-headed guard runs for the alarm
    let best = null, bd = 1e9;
    for (const m of G.npcs.list) {
      if (m.outpost !== id || m.ko || m.tower || m.faction !== 'serpent') continue;
      const d = (m.pos.x - o.alarm.x) ** 2 + (m.pos.z - o.alarm.z) ** 2;
      if (d < bd) { bd = d; best = m; }
    }
    if (best) {
      s.runner = best; best.alarmRunner = true; best.goal = new THREE.Vector3(o.alarm.x, 0, o.alarm.z); best.path = null;
      G.ui?.toast('A guard is running for the alarm!', 'warn');
      s.runnerMarker = { x: 0, y: 0, z: 0, label: 'ALARM RUNNER', color: '#ff5a4a', range: 120 };
      G.worldMarkers.push(s.runnerMarker);
    }
  }

  update(dt) {
    const P = G.player; if (!P) return;
    for (const id in G.world.outposts) {
      const o = G.world.outposts[id], s = this.st(id);
      // alarm runner
      if (s.runner) {
        const r = s.runner;
        if (r.ko || !G.npcs.list.includes(r)) { this._dropRunner(s); }
        else {
          s.runnerMarker.x = r.pos.x; s.runnerMarker.y = r.pos.y + 2.3; s.runnerMarker.z = r.pos.z;
          r.goal = r.goal || new THREE.Vector3(o.alarm.x, 0, o.alarm.z);
          if (Math.hypot(r.pos.x - o.alarm.x, r.pos.z - o.alarm.z) < 1.8) { this._dropRunner(s); this.soundAlarm(id); }
        }
      }
      if (s.alarm) {
        s.alarmT -= dt; s.reinf = (s.reinf || 0) - dt;
        if (s.reinf <= 0 && s.waves > 0) { s.reinf = 22; s.waves--; this.reinforce(o); }
        if (s.sirenT === undefined || (s.sirenT -= dt) <= 0) { s.sirenT = 2.2; G.audio?.play('siren', { pos: _v.set(o.alarm.x, o.alarm.y, o.alarm.z), vol: 1 }); }
        if (s.alarmT <= 0) s.alarm = false;
      }
      if (s.flagAnim) this._animFlag(o, s, dt);
      // liberation check
      if (this.liberated.has(id) || !s.spawned) continue;
      const d = Math.hypot(P.pos.x - o.x, P.pos.z - o.z);
      if (d > o.r + 40) continue;
      const members = G.npcs.list.filter(n => n.outpost === id && n.faction === 'serpent');
      if (!members.length) continue;
      if (members.every(n => n.ko || n.surrendered)) this.liberate(id);
    }
  }
  _dropRunner(s) {
    if (s.runner) s.runner.alarmRunner = false;
    s.runner = null;
    if (s.runnerMarker) { const i = G.worldMarkers.indexOf(s.runnerMarker); if (i >= 0) G.worldMarkers.splice(i, 1); s.runnerMarker = null; }
  }

  soundAlarm(id) {
    const s = this.st(id), o = G.world.outposts[id];
    if (s.alarm || s.disabled) return;
    s.alarm = true; s.alarmT = 70; s.waves = 2 + Math.floor((o.level || 1) / 2); s.reinf = 8;
    G.ui?.toast('ALARM! Reinforcements are on the way.', 'warn');
    G.npcs.heat = Math.max(G.npcs.heat, 3);
    if (o.alarmIt) o.alarmIt.enabled = false;
  }
  reinforce(o) {
    if (G.vehicles?.spawnPursuit && Math.random() < 0.7) G.vehicles.spawnPursuit(3, o);
    else G.npcs.spawnSquad(3);
  }

  liberate(id, silent = false) {
    const o = G.world.outposts[id], s = this.st(id);
    if (this.liberated.has(id)) return;
    this.liberated.add(id);
    s.alarm = false; this._dropRunner(s);
    if (o.alarmIt) o.alarmIt.enabled = false;
    G.events.emit('outpost:liberated', id);
    if (silent) { if (o.flagObj) G.world.setFlagFaction(o.flagObj, 'valenti'); return; }
    const undetected = !s.detected;
    const base = o.checkpoint ? 250 : 600 + (o.level || 1) * 350;
    const cash = Math.round(base * (undetected ? 1.5 : 1));
    const xp = Math.round((o.checkpoint ? 120 : 350 + (o.level || 1) * 120) * (undetected ? 1.6 : 1));
    G.player.stats.outposts++;
    G.ui.banner(o.checkpoint ? 'CHECKPOINT CAPTURED' : 'OUTPOST LIBERATED', o.name.toUpperCase(),
      (undetected ? '★ UNDETECTED BONUS ★   ' : '') + fmtMoney(cash) + '   ·   ' + xp + ' respect' + (o.checkpoint ? '' : '   ·   Fast travel unlocked'), 6);
    G.economy.addCash(cash, null, true); G.economy.addXP(xp, undetected ? 'Ghost liberation' : 'Liberation');
    G.npcs.clearHeat();
    G.audio?.play('liberated');
    G.audio?.musicSting?.('victory');
    G.sdk?.happytime();
    s.flagAnim = { t: 0, swapped: false, fireT: 0.6, bursts: o.checkpoint ? 6 : 14 };
    // celebrate with fireworks around the flag
    // surrendered officers walk away; remaining loot becomes yours
    for (const n of G.npcs.list) if (n.outpost === id && n.surrendered && !n.ko) G.npcs.knockOut(n, null, 'intimidate');
    G.save?.dirty(); G.save?.write();
  }
  _animFlag(o, s, dt) {
    const A = s.flagAnim; A.t += dt;
    const f = o.flagObj;
    if (f) {
      const base = o.flag.y;
      if (A.t < 2.2) f.mesh.position.y = base - (A.t / 2.2) * 6.5;
      else if (!A.swapped) { A.swapped = true; G.world.setFlagFaction(f, 'valenti'); }
      else if (A.t < 5) f.mesh.position.y = base - 6.5 + ((A.t - 2.2) / 2.8) * 6.5;
      else f.mesh.position.y = base;
    }
    A.fireT -= dt;
    if (A.fireT <= 0 && A.bursts > 0) {
      A.bursts--; A.fireT = 0.25 + Math.random() * 0.45;
      const a = Math.random() * 6.28, r = 4 + Math.random() * 18;
      const p = _v.set(o.x + Math.cos(a) * r, (o.y || 0) + 1, o.z + Math.sin(a) * r);
      const cols = [0xff3040, 0xffd060, 0x40ff80, 0x60a0ff, 0xff70ff, 0xffffff];
      G.fx.firework(p.clone(), { dir: new THREE.Vector3((Math.random() - 0.5) * 0.3, 1, (Math.random() - 0.5) * 0.3).normalize(), speed: 34 + Math.random() * 14, fuse: 1.1 + Math.random() * 0.6, big: true,
        color: cols[Math.floor(Math.random() * cols.length)], style: Math.floor(Math.random() * 4) });
      G.audio?.play('fwLaunch', { pos: p, vol: 0.6 });
    }
    if (A.t > 12 && A.bursts <= 0) s.flagAnim = null;
  }

  // nearest liberated outpost (respawn / fast travel)
  nearestSafe(p) {
    let best = null, bd = 1e18;
    const W = G.world;
    const cands = [...W.safehouses.map(s => ({ x: s.spawn?.x ?? s.x, z: s.spawn?.z ?? s.z, name: s.name }))];
    for (const id of this.liberated) { const o = W.outposts[id]; if (!o.checkpoint) cands.push({ x: o.x + 6, z: o.z + 6, name: o.name }); }
    for (const c of cands) { const d = (c.x - p.x) ** 2 + (c.z - p.z) ** 2; if (d < bd) { bd = d; best = c; } }
    return best;
  }
  fastTravelPoints() {
    const W = G.world, out = W.safehouses.map(s => ({ name: s.name, x: s.spawn?.x ?? s.x, z: s.spawn?.z ?? s.z }));
    out.push({ name: 'Puerto Paraíso — Plaza', x: -440, z: 360 });
    for (const id of this.liberated) { const o = W.outposts[id]; if (!o.checkpoint) out.push({ name: o.name, x: o.x + 6, z: o.z + 6 }); }
    return out;
  }
}
