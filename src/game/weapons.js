// Arsenal: inventory, ammo, firing (hitscan with spread & pellets), projectiles
// (crossbow bolts, firework rockets, firecracker petardos), reloading flow incl.
// per-round loading, weapon switching, melee/takedowns, tagging, VENDETTA mode,
// and dynamic explosive barrels. Hits knock enemies out (PEGI 12: no blood).
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { clamp, lerp, damp } from '../core/math.js';
import { WEAPONS, SLOT_ORDER } from './gundefs.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _q = new THREE.Quaternion();
const _ray = { o: new THREE.Vector3(), d: new THREE.Vector3() };

export class Arsenal {
  constructor() {
    this.owned = { pistol: true, lupara: true };
    this.ammo = {};
    for (const id in WEAPONS) this.ammo[id] = { mag: WEAPONS[id].mag, reserve: WEAPONS[id].reserve };
    this.cur = null; this.lastBySlot = ['pistol', 'lupara', null, null];
    this.holstered = true;
    this.cooldown = 0; this.aiming = false; this.aimK = 0;
    this.reloading = false; this.perRound = false;
    this.spreadBloom = 0; this.recoilClimb = 0;
    this.petardos = 3; this.maxPetardos = 5;
    this.projectiles = [];
    this.fovZoom = 1; this.adsZoomFactor = 1; this.moveMul = 1;
    this.lastShot = -99; this.shotsFired = 0;
    this.upgrades = {}; // id -> {mag:+n, dmg:x}
    G.events.on('vm:event', (name, wid) => this.onVmEvent(name, wid));
    this.explosives = new Explosives();
  }

  get def() { return this.cur ? WEAPONS[this.cur] : null; }
  get state() { return this.cur ? this.ammo[this.cur] : null; }
  magSize(id) { return WEAPONS[id].mag + (this.upgrades[id]?.mag || 0); }

  give(id, ammo = true) {
    const first = !this.owned[id];
    this.owned[id] = true;
    if (ammo) { const a = this.ammo[id]; a.reserve = Math.max(a.reserve, WEAPONS[id].reserve); }
    if (first) this.lastBySlot[WEAPONS[id].slot] = id;
    G.events.emit('arsenal:changed');
  }
  refill() {
    for (const id in this.owned) { const a = this.ammo[id]; a.mag = this.magSize(id); a.reserve = WEAPONS[id].reserve; }
    this.petardos = this.maxPetardos;
    G.events.emit('arsenal:changed');
  }

  equip(id) {
    if (!id || !this.owned[id] || id === this.cur && !this.holstered) return;
    this.cancelReload();
    this.cur = id; this.holstered = false;
    this.lastBySlot[WEAPONS[id].slot] = id;
    G.vm.setWeapon(id);
    this.cooldown = WEAPONS[id].equipT * 0.8;
    G.audio?.play('equip', { vol: 0.5 });
    G.events.emit('arsenal:changed');
  }
  holster() {
    if (this.holstered) { this.equip(this.cur || 'pistol'); return; }
    this.cancelReload();
    this.holstered = true;
    G.vm.play('holster', { onEnd: () => { if (this.holstered) G.vm.setWeapon(null); } });
    G.events.emit('arsenal:changed');
  }
  selectSlot(s) {
    const options = SLOT_ORDER[s].filter(id => this.owned[id]);
    if (!options.length) return;
    let id = this.lastBySlot[s] && this.owned[this.lastBySlot[s]] ? this.lastBySlot[s] : options[0];
    if (this.cur && WEAPONS[this.cur].slot === s && !this.holstered && options.length > 1) id = options[(options.indexOf(this.cur) + 1) % options.length];
    this.equip(id);
  }
  cycle(dir) {
    const list = SLOT_ORDER.flat().filter(id => this.owned[id]);
    if (!list.length) return;
    const i = Math.max(0, list.indexOf(this.cur));
    this.equip(list[(i + dir + list.length) % list.length]);
  }

  // ---------------------------------------------------------------- update
  update(dt) {
    const P = G.player, I = G.input, vm = G.vm;
    if (this.cooldown > 0) this.cooldown -= dt;
    this.updateProjectiles(dt);
    this.explosives.update(dt);
    const canAct = !G.inMenu && !G.cine && !P.dead && !P.inVehicle && !P.ladder && !P.swimming && !P.mantle;
    // a reload cut short by another animation (knock-out, vault, ...) must never leave
    // the weapon locked in the reloading state: no reload animation, no reload
    if (this.reloading && !/reload/i.test(vm.actionName() || '')) { this.reloading = false; this.perRound = false; }
    const d = this.def;
    // aiming
    this.aiming = canAct && !this.holstered && I.aim() && !P.sprinting && !(vm.busy && vm.actionName() !== 'reload' && vm.actionName() !== 'fire') && !!d;
    this.aimK = damp(this.aimK, this.aiming ? 1 : 0, 14, dt);
    const zoomTarget = d ? lerp(1, d.zoom, this.aimK) : 1;
    this.fovZoom = zoomTarget;
    this.adsZoomFactor = 1 / Math.max(1, zoomTarget * 0.85);
    this.moveMul = d?.slot === 3 ? 0.88 : 1;
    if (d?.scope) {
      const full = this.aimK > 0.92;
      vm.visible = !full;
      G.ui?.scope(full ? (this.aimK - 0.92) / 0.08 : 0);
    } else { vm.visible = true; G.ui?.scope(0); }
    if (G.R) G.R.grade.uniforms.uAim.value = this.aimK;
    this.spreadBloom = Math.max(0, this.spreadBloom - dt * 3);
    this.recoilClimb = Math.max(0, this.recoilClimb - dt * 2);
    if (!canAct) { if (this.reloading && (P.swimming || P.ladder)) this.cancelReload(); return; }
    // weapon selection
    for (let s = 0; s < 4; s++) if (I.hit('slot' + (s + 1))) this.selectSlot(s);
    if (I.mouse.wheel) this.cycle(I.mouse.wheel > 0 ? 1 : -1);
    if (I.hit('holster')) this.holster();
    // actions
    if (I.hit('heal')) P.heal();
    if (I.hit('melee')) this.melee();
    if (I.hit('grenade')) this.throwPetardo();
    if (I.hit('tag')) this.tag();
    if (I.hit('special')) this.vendetta();
    if (I.hit('inspect') && !vm.busy && d) vm.play('inspect');
    if (I.hit('reload')) this.reload();
    // fire
    if (d && !this.holstered) {
      const want = d.auto ? I.fire() : I.firePressed();
      if (want) {
        if (this.reloading && this.perRound && this.state.mag > 0) this._endPerRound(true);
        else if (vm.actionName() === 'inspect') vm.cancel();
        this.tryFire();
      }
      if (this.state.mag === 0 && !this.reloading && !vm.busy && I.firePressed() && this.state.reserve > 0) this.reload();
    } else if (this.holstered && I.firePressed() && !vm.busy) {
      this.equip(this.cur || 'pistol');
    }
  }

  tryFire() {
    const d = this.def, a = this.state, P = G.player, vm = G.vm;
    if (this.cooldown > 0 || vm.busy && vm.actionName() !== 'fire') return false;
    if (a.mag <= 0) { if (G.input.firePressed()) G.audio?.play('dry', { vol: 0.6 }); this.cooldown = 0.25; return false; }
    if (P.sprinting) P.sprinting = false;
    const vend = P.vendettaActive > 0;
    if (!vend) a.mag--;
    this.cooldown = 60 / d.rpm * (d.cycle ? 1 : 1);
    if (d.cycle) this.cooldown = Math.max(this.cooldown, d.cycle);
    this.lastShot = G.time; this.shotsFired++;
    vm.fire({ mag: a.mag });
    // recoil
    const k = d.recoil * (this.aiming ? 0.6 : 1) * (P.crouching ? 0.8 : 1);
    P.kick.vp += (1.4 + Math.random() * 0.5) * k;
    P.kick.vy += (Math.random() - 0.5) * 0.8 * k;
    if (d.auto) { P.pitch += 0.004 * k; this.recoilClimb += 0.004 * k; }
    this.spreadBloom = Math.min(1, this.spreadBloom + 0.25 * d.recoil);
    // origin & aim
    const cam = G.camera;
    const origin = _ray.o.copy(cam.position);
    const fwd = _v.set(0, 0, -1).applyQuaternion(cam.quaternion);
    const muzzle = this.muzzleWorld(_v2);
    // sound & flash
    G.audio?.play(d.sound, { vol: 1, pos: muzzle, player: true });
    const flash = d.silent ? 0 : d.slot === 3 ? 1.6 : d.id === 'lupara' || this.cur === 'lupara' ? 1.6 : 1;
    if (flash) G.fx.muzzle(muzzle, fwd, flash);
    if (!d.silent) { G.events.emit('noise', P.pos, d.slot === 0 ? 70 : 110, 'gunshot'); vm.fill.position.copy(G.vm.cur.muzzle).applyMatrix4(vm.gunMatrix); vm.fill.intensity = 2.5; vm._fillT = 0.05; }
    G.events.emit('player:shot', this.cur);
    if (d.projectile) { this.spawnProjectile(d.projectile, origin, fwd, muzzle); return true; }
    // hitscan pellets
    const moving = Math.hypot(P.vel.x, P.vel.z) / 7;
    const baseSpread = lerp(d.spread, d.adsSpread, this.aimK) + d.moveSpread * moving + this.spreadBloom * d.spread * 0.6 + (P.grounded ? 0 : 0.03);
    const right = _v3.set(1, 0, 0).applyQuaternion(cam.quaternion), up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    const dmgMul = (vend ? 2 : 1) * (this.upgrades[this.cur]?.dmg || 1);
    for (let i = 0; i < d.pellets; i++) {
      const a1 = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * baseSpread;
      const dir = _ray.d.copy(fwd).addScaledVector(right, Math.cos(a1) * r).addScaledVector(up, Math.sin(a1) * r).normalize();
      this.hitscan(origin, dir, d.range * 1.6, d.dmg * dmgMul, muzzle, d.pellets > 1 ? i % 3 === 0 : true);
    }
    // shells
    if (this.cur === 'pistol' || this.cur === 'smg') this.ejectShell();
    if (G.vm.cur) { vm._shotT = 0; }
    return true;
  }

  muzzleWorld(out) {
    const vm = G.vm, cam = G.camera;
    if (!vm.cur) return out.copy(cam.position).addScaledVector(_v3.set(0, 0, -1).applyQuaternion(cam.quaternion), 0.6);
    // view-model space -> world (approximate: treat VM camera space as world camera space)
    out.copy(vm.muzzleWorld);
    out.z *= 0.9;
    return out.applyQuaternion(cam.quaternion).add(cam.position);
  }

  hitscan(o, d, maxT, dmg, muzzle, tracer) {
    const col = G.world.col;
    const wh = col.raycast(o.x, o.y, o.z, d.x, d.y, d.z, maxT);
    let t = wh ? wh.t : maxT;
    // water surface
    if (d.y < 0 && o.y > 0) { const tw = -o.y / d.y; if (tw < t) { t = tw; G.fx.splash(_v.set(o.x + d.x * tw, 0, o.z + d.z * tw), 0.3); if (tracer) G.fx.tracer(muzzle, _v); return; } }
    const nh = G.npcs?.raycast(o, d, t);
    const vh = G.vehicles?.raycast(o, d, nh ? nh.t : t);
    const eh = this.explosives.raycast(o, d, vh ? vh.t : nh ? nh.t : t);
    const th = G.targets?.raycast(o, d, eh ? eh.t : vh ? vh.t : nh ? nh.t : t);
    const end = _v.copy(o).addScaledVector(d, t);
    if (th) { end.copy(o).addScaledVector(d, th.t); G.targets.damage(th.target, dmg); G.fx.impact(end, _v2.copy(d).negate(), 'metal'); }
    else if (eh) { end.copy(o).addScaledVector(d, eh.t); this.explosives.damage(eh.e, dmg); G.fx.impact(end, _v2.copy(d).negate(), 'metal'); }
    else if (vh && (!nh || vh.t < nh.t)) { end.copy(o).addScaledVector(d, vh.t); G.vehicles.damage(vh.v, dmg * 0.6, end); G.fx.impact(end, _v2.copy(d).negate(), 'metal'); G.ui?.hitmarker(false, false); }
    else if (nh) {
      end.copy(o).addScaledVector(d, nh.t);
      const res = G.npcs.damage(nh.npc, dmg * (nh.head ? 2.2 : 1), { dir: d, head: nh.head, source: 'player', point: end });
      G.ui?.hitmarker(nh.head, res?.ko);
      // non-gory hit: dust puff + fabric fibres
      G.fx.alpha.spawn({ x: end.x, y: end.y, z: end.z, vx: -d.x, vy: 0.5, vz: -d.z, size: 0.12, size1: 0.5, life: 0.4, color: 0xd8d0c0, alpha: 0.6, frame: 7 });
      if (nh.head && res?.ko) { G.player.stats.headshots++; G.player.vendetta = Math.min(1, G.player.vendetta + 0.08); }
    } else if (wh) {
      let mat = wh.terrain ? (G.hm.splatAt(end.x, end.z).pave > 0.5 ? 'concrete' : G.hm.splatAt(end.x, end.z).sand > 0.5 ? 'sand' : 'dirt') : wh.collider?.mat || 'concrete';
      if (wh.collider?.data?.tree) mat = 'wood';
      G.fx.impact(end, _v2.set(wh.nx, wh.ny, wh.nz), mat);
      if (Math.random() < 0.25) G.audio?.play('ricochet', { pos: end, vol: 0.4 });
    }
    if (tracer && Math.random() < 0.6) G.fx.tracer(muzzle, end);
    // whizz by nearby NPCs / alert them
    G.npcs?.bulletWhizz(o, d, t);
  }

  ejectShell() {
    const vm = G.vm, cam = G.camera;
    if (!vm.cur || !vm.cur.eject) return;
    const p = vm.cur.eject.clone().applyMatrix4(vm.gunMatrix).applyQuaternion(cam.quaternion).add(cam.position);
    const v = new THREE.Vector3(1.6 + Math.random(), 1.8 + Math.random(), 0.3).applyQuaternion(cam.quaternion).add(G.player.vel);
    (this.cur === 'lupara' ? G.fx.shotShells : G.fx.shells).spawn(p, v, 8);
  }

  onVmEvent(name, wid) {
    const A = G.audio, P = G.player;
    switch (name) {
      case 'magOut': A?.play('magOut'); break;
      case 'magIn': A?.play('magIn'); break;
      case 'slideRelease': A?.play('slideRack', { vol: 0.8 }); break;
      case 'craneOpen': A?.play('craneOpen'); break;
      case 'craneClose': A?.play('craneClose'); break;
      case 'ejectRounds': for (let i = 0; i < 6; i++) this.ejectShell(); A?.play('shellsDrop'); break;
      case 'speedIn': A?.play('magIn', { vol: 0.7 }); break;
      case 'breakOpen': A?.play('breakOpen'); break;
      case 'ejectShells': this.ejectShell(); this.ejectShell(); break;
      case 'shellsIn': A?.play('shellIn'); break;
      case 'breakClose': A?.play('breakClose'); break;
      case 'drumUnlock': A?.play('click'); break;
      case 'drumOut': A?.play('magOut', { vol: 0.9 }); break;
      case 'drumIn': A?.play('magIn', { vol: 1 }); break;
      case 'boltRack': case 'boltOpen': case 'boltClose': A?.play('bolt'); break;
      case 'leverOpen': case 'leverClose': A?.play('lever'); break;
      case 'roundIn': A?.play('shellIn', { vol: 0.6 }); break;
      case 'roundsIn': A?.play('magIn', { vol: 0.6 }); break;
      case 'stringLatch': A?.play('click', { vol: 0.8 }); break;
      case 'boltIn': A?.play('click', { vol: 0.4 }); break;
      case 'rocketIn': A?.play('magIn', { vol: 0.8 }); break;
      case 'ejectShell': this.ejectShell(); break;
      case 'heal': P.onHealEvent(); A?.play('healDone'); break;
      case 'pain': A?.play('grunt', { vol: 0.8 }); if (G.R) G.R.grade.uniforms.uFlash.value = 0.08; break;
      case 'dartOut': A?.play('dartOut'); break;
      case 'pop': A?.play('pop'); break;
      case 'bandage': A?.play('bandage'); break;
      case 'tie': A?.play('cloth'); break;
      case 'punch': A?.play('punch'); P.shakeT = 0.1; if (this._tdTarget) G.npcs?.takedownHit(this._tdTarget, 1); break;
      case 'punch2': A?.play('punch', { vol: 1.2 }); if (this._tdTarget) G.npcs?.takedownHit(this._tdTarget, 2); this._tdTarget = null; break;
      case 'meleeHit': this._meleeHit(); break;
      case 'fuse': A?.play('fuse'); break;
      case 'release': this._releasePetardo(); break;
      case 'grab': case 'interact': A?.play('cloth', { vol: 0.4 }); break;
    }
  }

  reload() {
    const d = this.def, a = this.state, vm = G.vm;
    if (!d || this.holstered || this.reloading || vm.busy || a.mag >= this.magSize(this.cur) || a.reserve <= 0) return;
    if (G.player.sprinting) return;
    this.reloading = true;
    const empty = a.mag === 0;
    if (d.perRound) {
      this.perRound = true; this._needCycle = empty;
      vm.play('reloadStart', { onEnd: () => this._loopRound() });
      return;
    }
    vm.play('reload', { empty, mag: a.mag, onEnd: () => {
      const need = this.magSize(this.cur) - a.mag, take = Math.min(need, a.reserve);
      a.mag += take; a.reserve -= take; this.reloading = false;
      G.events.emit('arsenal:changed');
    } });
  }
  _loopRound() {
    const a = this.state;
    if (!this.reloading) return;
    if (a.mag >= this.magSize(this.cur) || a.reserve <= 0) { this._endPerRound(false); return; }
    G.vm.play('reload', { onEnd: () => { a.mag++; a.reserve--; G.events.emit('arsenal:changed'); this._loopRound(); } });
  }
  _endPerRound(interrupt) {
    this.reloading = false; this.perRound = false;
    G.vm.play('reloadEnd', { needCycle: this._needCycle && !interrupt });
    if (interrupt) G.vm.cancel();
  }
  cancelReload() {
    if (!this.reloading) return;
    this.reloading = false; this.perRound = false;
    if (G.vm.busy) G.vm.cancel();
  }

  // ---------------------------------------------------------------- melee & takedown
  melee() {
    const P = G.player, vm = G.vm;
    if (vm.busy) return;
    const tgt = G.npcs?.takedownTarget(P);
    if (tgt) {
      this.cancelReload();
      this._tdTarget = tgt;
      G.npcs.beginTakedown(tgt);
      P.takedownLock = { npc: tgt, t: 0 };
      vm.play('takedown', { onEnd: () => { P.takedownLock = null; } });
      P.stats.takedowns++; P.vendetta = Math.min(1, P.vendetta + 0.2);
      G.events.emit('player:takedown', tgt);
      return;
    }
    vm.play('melee');
  }
  _meleeHit() {
    const P = G.player, cam = G.camera;
    const d = _v.set(0, 0, -1).applyQuaternion(cam.quaternion);
    const h = G.npcs?.raycast(cam.position, d, 2.2);
    if (h) { G.npcs.damage(h.npc, 30, { dir: d, melee: true, source: 'player' }); G.audio?.play('punch'); G.ui?.hitmarker(false, false); P.kick.vp -= 0.3; }
    else G.audio?.play('swoosh', { vol: 0.5 });
  }

  throwPetardo() {
    if (this.petardos <= 0) { G.ui?.toast('Out of petardos', 'warn'); return; }
    if (G.vm.busy) return;
    this.cancelReload();
    G.vm.play('throw');
  }
  _releasePetardo() {
    this.petardos--;
    const cam = G.camera;
    const dir = _v.set(0, 0, -1).applyQuaternion(cam.quaternion);
    const p = cam.position.clone().addScaledVector(dir, 0.4).add(_v2.set(-0.15, -0.05, 0).applyQuaternion(cam.quaternion));
    const v = dir.clone().multiplyScalar(17).add(_v2.set(0, 3.5, 0)).add(G.player.vel);
    this.projectiles.push({ kind: 'petardo', p, v, t: 0, fuse: 2.0, mesh: this._petardoMesh() });
    G.events.emit('arsenal:changed');
  }
  _petardoMesh() {
    const m = G.vm.props.petardo.clone();
    m.matrixAutoUpdate = true; m.visible = true; m.scale.setScalar(1.3);
    G.scene.add(m); return m;
  }

  spawnProjectile(kind, origin, dir, muzzle) {
    if (kind === 'rocket') {
      const P = G.player;
      G.fx.firework(muzzle.clone(), {
        dir: dir.clone(), speed: 55, fuse: 6, big: 1.2, style: Math.floor(Math.random() * 4),
        hitCheck: (a, b) => {
          const d = _v.subVectors(b, a); const L = d.length(); d.normalize();
          const h = G.world.col.raycast(a.x, a.y, a.z, d.x, d.y, d.z, L + 0.2);
          const n = G.npcs?.raycast(a, d, L + 0.3);
          const v = G.vehicles?.raycast(a, d, L + 0.3);
          return h || n || v || b.y < 0;
        },
        onBurst: (p) => this.explode(p, 7, 220, 'rocket'),
      });
      G.events.emit('noise', G.player.pos, 120, 'explosion');
      return;
    }
    if (kind === 'bolt') {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.45, 6).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8a5a2a }));
      G.scene.add(m);
      this.projectiles.push({ kind: 'bolt', p: muzzle.clone(), v: dir.clone().multiplyScalar(95), t: 0, mesh: m, stuck: false, life: 20 });
    }
  }

  explode(p, radius, dmg, kind = 'explosion') {
    G.fx.explosion(p, kind === 'petardo' ? 0.6 : 1);
    G.audio?.play(kind === 'petardo' ? 'firecracker' : 'explosion', { pos: p, vol: 1.2 });
    G.npcs?.explosion(p, radius, dmg);
    G.vehicles?.explosion(p, radius, dmg);
    G.targets?.explosion(p, radius, dmg);
    this.explosives.explosion(p, radius);
    const dp = G.player.pos.distanceTo(p);
    if (dp < radius && !G.player.inVehicle) G.player.hurt(dmg * 0.25 * (1 - dp / radius), p, 'explosion');
    if (G.fx) G.fx.shake = Math.max(G.fx.shake, clamp(1.5 - dp / 30, 0, 1.5));
    G.events.emit('noise', p, 140, 'explosion');
  }

  updateProjectiles(dt) {
    const col = G.world.col;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.t += dt;
      if (pr.kind === 'bolt') {
        if (!pr.stuck) {
          pr.v.y -= 4 * dt;
          const step = pr.v.length() * dt, d = _v.copy(pr.v).normalize();
          const h = col.raycast(pr.p.x, pr.p.y, pr.p.z, d.x, d.y, d.z, step);
          const n = G.npcs?.raycast(pr.p, d, h ? h.t : step);
          if (n) { const r = G.npcs.damage(n.npc, WEAPONS.crossbow.dmg * (n.head ? 2 : 1), { dir: d, head: n.head, silent: true, source: 'player' }); G.ui?.hitmarker(n.head, r?.ko); G.audio?.play('thunk', { pos: pr.p }); pr.stuck = true; pr.npc = n.npc; this._dropBoltPickup(pr); }
          else if (h) { pr.p.addScaledVector(d, h.t - 0.15); pr.stuck = true; G.fx.impact(pr.p.clone().addScaledVector(d, 0.15), _v2.set(h.nx, h.ny, h.nz), h.collider?.mat || 'dirt'); G.audio?.play('thunk', { pos: pr.p }); this._dropBoltPickup(pr); }
          else pr.p.addScaledVector(pr.v, dt);
          pr.mesh.position.copy(pr.p); pr.mesh.quaternion.setFromUnitVectors(_v2.set(0, 0, -1), d);
          if (pr.t > 4 && !pr.stuck) { G.scene.remove(pr.mesh); this.projectiles.splice(i, 1); }
        } else {
          pr.life -= dt;
          if (pr.npc) pr.mesh.visible = false;
          if (pr.life <= 0) { G.scene.remove(pr.mesh); this.projectiles.splice(i, 1); }
        }
      } else if (pr.kind === 'petardo') {
        pr.v.y -= 14 * dt;
        const step = pr.v.length() * dt, d = _v.copy(pr.v).normalize();
        const h = col.raycast(pr.p.x, pr.p.y, pr.p.z, d.x, d.y, d.z, step + 0.05);
        if (h) {
          pr.p.addScaledVector(d, Math.max(0, h.t - 0.05));
          const n = _v2.set(h.nx, h.ny, h.nz);
          pr.v.reflect(n).multiplyScalar(0.42);
          if (pr.v.length() > 2) G.audio?.play('thunk', { pos: pr.p, vol: 0.35 });
        } else pr.p.addScaledVector(pr.v, dt);
        if (pr.p.y < 0) { pr.v.multiplyScalar(0.9); pr.v.y = Math.max(pr.v.y, -1); }
        pr.mesh.position.copy(pr.p); pr.mesh.rotation.x += dt * 8; pr.mesh.rotation.z += dt * 5;
        if (Math.random() < 0.6) G.fx.add.spawn({ x: pr.p.x, y: pr.p.y + 0.05, z: pr.p.z, vx: (Math.random() - 0.5) * 2, vy: 1 + Math.random() * 2, vz: (Math.random() - 0.5) * 2, size: 0.06, life: 0.3, color: 0xffc060, intensity: 3, frame: 15, gravity: 4, fadeIn: 0 });
        if (pr.t >= pr.fuse) {
          G.scene.remove(pr.mesh);
          this.projectiles.splice(i, 1);
          this.explode(pr.p.clone(), 6, 160, 'petardo');
          // celebratory crackle
          for (let k = 0; k < 6; k++) setTimeout(() => { G.fx.burst(pr.p.clone().add(_v.set((Math.random() - 0.5) * 3, 1 + Math.random() * 2, (Math.random() - 0.5) * 3)), [0xff4040, 0xffd040, 0x40c0ff][k % 3], 0xffffff, 0.12, 0); }, 60 * k);
        }
      }
    }
  }
  _dropBoltPickup(pr) {
    const p = pr.p.clone();
    G.pickups?.add({ kind: 'bolt', x: p.x, y: Math.max(p.y, G.hm.heightAt(p.x, p.z) + 0.2), z: p.z, amount: 1, weapon: 'crossbow', life: 60 });
  }

  // ---------------------------------------------------------------- tagging & vendetta
  tag() {
    const P = G.player;
    if (P.tagCooldown > 0) return;
    P.tagCooldown = 0.6;
    const cam = G.camera;
    const d = _v.set(0, 0, -1).applyQuaternion(cam.quaternion);
    const n = G.npcs?.tagCone(cam.position, d, 0.985, 160) || 0;
    G.audio?.play('tag', { vol: n ? 0.8 : 0.3 });
    G.ui?.tagPulse(n);
  }
  vendetta() {
    const P = G.player;
    if (P.vendetta < 1 || P.vendettaActive > 0) { if (P.vendetta < 1) G.ui?.toast('VENDETTA not ready - earn it with takedowns and headshots', 'warn'); return; }
    P.vendetta = 0; P.vendettaActive = 7;
    G.timeScale = 0.35;
    const cam = G.camera; const d = _v.set(0, 0, -1).applyQuaternion(cam.quaternion);
    G.npcs?.tagCone(cam.position, d, 0.5, 120);
    for (const id in this.owned) this.ammo[id].mag = this.magSize(id);
    G.audio?.play('vendetta');
    G.events.emit('vendetta:start');
  }
}

// ---------------------------------------------------------------- explosive barrels
export class Explosives {
  constructor() {
    this.list = [];
    this.mesh = null;
  }
  build(points) {
    const geo = new THREE.CylinderGeometry(0.3, 0.3, 0.9, 16);
    geo.translate(0, 0.45, 0);
    const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 128;
    const g = canvas.getContext('2d');
    g.fillStyle = '#b3261e'; g.fillRect(0, 0, 256, 128);
    g.fillStyle = '#e8c040'; g.fillRect(0, 50, 256, 28);
    g.fillStyle = '#1a1a1a'; g.font = '700 22px Oswald, sans-serif'; g.textAlign = 'center';
    for (let i = 0; i < 2; i++) { g.fillText('▲ FUOCO', 64 + i * 128, 72); }
    for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(60,30,10,${Math.random() * 0.15})`; g.fillRect(Math.random() * 256, Math.random() * 128, 2 + Math.random() * 8, 1 + Math.random() * 3); }
    const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0.4 });
    this.mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, points.length));
    this.mesh.castShadow = true; this.mesh.receiveShadow = true;
    const m = new THREE.Matrix4();
    points.forEach((p, i) => {
      m.makeRotationY(Math.random() * 6); m.setPosition(p.x, p.y, p.z);
      this.mesh.setMatrixAt(i, m);
      const c = G.world.col.box(p.x, p.y + 0.45, p.z, 0.6, 0.9, 0.6, 0, 'metal', { cover: true, explosive: i });
      this.list.push({ i, x: p.x, y: p.y, z: p.z, hp: 30, alive: true, col: c, fuse: -1 });
    });
    this.mesh.count = points.length;
    G.scene.add(this.mesh);
  }
  raycast(o, d, maxT) {
    let best = null;
    for (const e of this.list) {
      if (!e.alive) continue;
      const cx = e.x - o.x, cz = e.z - o.z;
      const t = cx * d.x + cz * d.z; const tt = t / Math.max(1e-4, d.x * d.x + d.z * d.z);
      if (tt < 0 || tt > maxT) continue;
      const px = o.x + d.x * tt - e.x, pz = o.z + d.z * tt - e.z, py = o.y + d.y * tt;
      if (px * px + pz * pz < 0.32 * 0.32 && py > e.y && py < e.y + 0.95 && (!best || tt < best.t)) best = { e, t: tt };
    }
    return best;
  }
  damage(e, dmg) {
    if (!e.alive) return;
    e.hp -= dmg;
    if (e.hp <= 0 && e.fuse < 0) e.fuse = 0.12 + Math.random() * 0.1;
  }
  explosion(p, r) {
    for (const e of this.list) if (e.alive && e.fuse < 0) { const d = Math.hypot(e.x - p.x, e.z - p.z); if (d < r) e.fuse = 0.15 + d * 0.04; }
  }
  update(dt) {
    let dirty = false;
    for (const e of this.list) {
      if (!e.alive || e.fuse < 0) continue;
      e.fuse -= dt;
      if (e.fuse <= 0) {
        e.alive = false; e.col.enabled = false; dirty = true;
        const m = new THREE.Matrix4().makeScale(0, 0, 0); this.mesh.setMatrixAt(e.i, m);
        G.weapons.explode(new THREE.Vector3(e.x, e.y + 0.5, e.z), 8, 260, 'barrel');
        G.events.emit('barrel:exploded', e);
      }
    }
    if (dirty) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
