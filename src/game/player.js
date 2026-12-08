// First-person player controller: walking, sprinting, crouch-sliding, jumping,
// mantling ledges, ladders, swimming/diving, segmented health with regen,
// camera feel (bob, landing dip, recoil kick, FOV), interaction targeting and
// the high-level actions (heal, takedown, tag, VENDETTA rage mode, throw).
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { clamp, lerp, damp, DEG, easeInOut } from '../core/math.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
const WATER_Y = 0;

export class Player {
  constructor() {
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0;
    this.radius = 0.34;
    this.standH = 1.78; this.crouchH = 1.15;
    this.height = this.standH;
    this.eye = 1.66; this.eyeSmooth = 1.66;
    this.grounded = false; this.airTime = 0; this.fallStartY = 0;
    this.crouching = false; this.sprinting = false;
    this.slide = 0; this.slideDir = new THREE.Vector3();
    this.mantle = null; this.ladder = null; this.climbPhase = 0;
    this.swimming = false; this.underwater = false; this.swimPhase = 0; this.breath = 1;
    this.health = 100; this.maxHealth = 100; this.segments = 5;
    this.lastHurt = -99; this.dead = false; this.invuln = 0;
    this.medkits = 3; this.maxMedkits = 4;
    this.vendetta = 0; this.vendettaActive = 0;
    this.kick = { pitch: 0, yaw: 0, vp: 0, vy: 0 };
    this.shakeT = 0; this.landed = 0; this.stepDist = 0;
    this.fov = G.settings.fov; this.stepSmooth = 0;
    this.inVehicle = null;
    this.noise = 0;            // how loud the player is right now (AI hearing)
    this.visibility = 1;       // how visible (crouch / foliage / night)
    this.lookTarget = null; this.interact = null;
    this.inShadow = 0; this._shadowT = 0;
    this.stats = { kos: 0, takedowns: 0, headshots: 0, outposts: 0, distance: 0 };
    this.tagCooldown = 0;
    this.camPos = new THREE.Vector3();
  }

  spawn(x, z, yaw = 0, y = null) {
    const col = G.world.col;
    this.pos.set(x, y ?? col.groundAt(x, z, 1e9, this.radius), z);
    this.vel.set(0, 0, 0); this.yaw = yaw; this.pitch = 0;
    this.grounded = true; this.dead = false; this.health = this.maxHealth;
    this.swimming = this.underwater = false; this.ladder = null; this.mantle = null;
  }

  get forward() { return _v.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }
  get eyePos() { return this.camPos; }
  lookDir(out = new THREE.Vector3()) { _e.set(this.pitch, this.yaw, 0); return out.set(0, 0, -1).applyEuler(_e); }

  // ---------------------------------------------------------------- damage
  hurt(amount, fromPos = null, kind = 'bullet') {
    if (this.dead || this.invuln > 0 || G.debug.god) return;
    const diff = G.save?.data?.difficulty === 'easy' ? 0.6 : 1;
    this.health -= amount * diff;
    this.lastHurt = G.time;
    G.events.emit('player:hurt', amount, fromPos, kind);
    if (fromPos) { const a = Math.atan2(fromPos.x - this.pos.x, fromPos.z - this.pos.z); G.ui?.damageDir(a - Math.atan2(-Math.sin(this.yaw), -Math.cos(this.yaw))); }
    this.kick.vp += (Math.random() - 0.3) * 0.8; this.kick.vy += (Math.random() - 0.5) * 0.8;
    if (G.R) G.R.grade.uniforms.uDamage.value = Math.min(1, G.R.grade.uniforms.uDamage.value + amount / 35);
    if (this.health <= 0) { this.health = 0; this.knockedOut(); }
  }
  knockedOut() {
    if (this.dead) return;
    this.dead = true;
    if (this.inVehicle) G.vehicles?.exit(this.inVehicle, true);
    G.weapons?.cancelReload();
    G.vm.cancel();
    G.events.emit('player:ko');
  }
  revive(full = true) {
    this.dead = false; this.health = full ? this.maxHealth : this.maxHealth * 0.6; this.invuln = 3;
    G.events.emit('player:revive');
  }

  heal() {
    if (this.health >= this.maxHealth - 0.5 || G.vm.busy || this.inVehicle || this.swimming || this.ladder) return false;
    if (this.medkits <= 0) { G.ui?.toast('No med kits. Buy more at a safehouse or loot crates.', 'warn'); return false; }
    const anims = ['healDart', 'healFinger', 'healBandage'];
    this._healIdx = ((this._healIdx ?? Math.floor(Math.random() * 3)) + 1) % 3;
    G.vm.play(anims[this._healIdx]);
    G.weapons?.cancelReload();
    return true;
  }
  onHealEvent() {
    this.medkits--;
    this.health = this.maxHealth;
    G.events.emit('player:healed');
  }

  // ---------------------------------------------------------------- update
  update(dt) {
    const I = G.input, col = G.world.col, hm = G.hm;
    if (this.invuln > 0) this.invuln -= dt;
    // look
    if (!this.dead && !G.inMenu && !this.inVehicle && !G.cine) {
      const sens = 0.0021 * G.settings.sensitivity * (G.weapons?.adsZoomFactor ?? 1);
      const L = I.look();
      this.yaw -= L.dx * sens;
      this.pitch -= L.dy * sens * (G.settings.invertY ? -1 : 1);
      this.pitch = clamp(this.pitch, -1.52, 1.52);
    }
    // health regen: refill to the top of the current segment after a pause
    const seg = this.maxHealth / this.segments;
    if (!this.dead && G.time - this.lastHurt > 4 && this.health < this.maxHealth) {
      const top = Math.ceil(this.health / seg - 1e-6) * seg;
      if (this.health < top) this.health = Math.min(top, this.health + dt * 14 * (this.regenMul || 1));
    }
    if (this.inVehicle) { this._updateVehicleCam(dt); return; }
    if (this.dead) { this._updateCamera(dt, 0); return; }

    if (this.mantle) this._updateMantle(dt);
    else if (this.ladder) this._updateLadder(dt);
    else this._updateMove(dt);

    // water state
    const feetY = this.pos.y;
    const waterDepth = WATER_Y - feetY;
    const wasSwim = this.swimming;
    this.swimming = !this.ladder && !this.mantle && waterDepth > 1.25;
    if (this.swimming && !wasSwim) { G.fx?.splash(_v.set(this.pos.x, WATER_Y, this.pos.z), 1.2); G.audio?.play('splash', { vol: 0.8 }); G.weapons?.cancelReload(); G.vm.cancel(); }
    const eyeY = this.pos.y + this.eyeSmooth;
    this.underwater = eyeY < WATER_Y - 0.05;
    if (this.underwater) { this.breath -= dt / 18; if (this.breath <= 0) { this.breath = 0; if ((this._drownT = (this._drownT || 0) - dt) <= 0) { this._drownT = 1; this.hurt(12, null, 'drown'); } } }
    else this.breath = Math.min(1, this.breath + dt / 3);

    this._updateCamera(dt, waterDepth);
    this._updateInteract(dt);
    // stealth values
    const sp = Math.hypot(this.vel.x, this.vel.z);
    this.noise = this.sprinting ? 22 : this.crouching ? 2 : sp > 0.5 ? 8 : 0;
    this.visibility = (this.crouching ? 0.55 : 1) * (1 - (G.sky?.nightFactor || 0) * 0.45) * (this.inFoliage ? 0.5 : 1);
    this.stats.distance += sp * dt;
    // shadow check for view-model lighting
    this._shadowT -= dt;
    if (this._shadowT <= 0 && G.sky) {
      this._shadowT = 0.25;
      const s = G.sky.sun.position.clone().sub(G.sky.sun.target.position).normalize();
      const hit = col.raycast(this.camPos.x, this.camPos.y, this.camPos.z, s.x, s.y, s.z, 60, { noTerrain: false });
      this._shadowTarget = hit ? 1 : 0;
    }
    this.inShadow = damp(this.inShadow, this._shadowTarget || 0, 4, dt);
    if (this.tagCooldown > 0) this.tagCooldown -= dt;
    if (this.vendettaActive > 0) {
      this.vendettaActive -= G.rawDt;
      if (this.vendettaActive <= 0) { G.timeScale = 1; G.events.emit('vendetta:end'); }
    }
  }

  _wishDir() {
    const I = G.input;
    const a = (G.inMenu || this.dead || G.cine) ? { x: 0, y: 0 } : I.axis();
    const f = _v.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const r = _v2.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    return new THREE.Vector3().addScaledVector(f, a.y).addScaledVector(r, a.x);
  }

  _updateMove(dt) {
    const I = G.input, col = G.world.col;
    const wish = this._wishDir();
    const ui = !G.inMenu && !G.cine;
    const ads = G.weapons?.aiming;
    const wantCrouch = ui && I.down('crouch');
    const fwdAmt = wish.dot(this.forward);
    this.sprinting = ui && I.down('sprint') && fwdAmt > 0.5 && !ads && (this.grounded || this.swimming) && this.slide <= 0 && !(G.vm.busy && G.vm.actionName()?.startsWith('heal'));
    if (this.sprinting && G.weapons?.reloading && !this.swimming) G.weapons.cancelReload();
    // slide: sprint + crouch
    if (wantCrouch && I.hit('crouch') && this.sprinting && this.grounded && this.slide <= 0) {
      this.slide = 0.85; this.slideDir.copy(this.forward); this.sprinting = false;
      this.vel.x = this.slideDir.x * 10.5; this.vel.z = this.slideDir.z * 10.5;
      G.audio?.play('slide', { vol: 0.7 });
    }
    if (this.slide > 0) { this.slide -= dt; if (!wantCrouch && this.slide < 0.5) this.slide = 0; }
    // crouch with ceiling check
    if (wantCrouch || this.slide > 0) this.crouching = true;
    else if (this.crouching) { const ceil = col.ceilingAt(this.pos.x, this.pos.z, this.pos.y + 0.5, this.radius); if (ceil > this.pos.y + this.standH + 0.05) this.crouching = false; }
    this.height = damp(this.height, this.crouching ? this.crouchH : this.standH, 12, dt);
    if (this.swimming) return this._updateSwim(dt, wish);

    let speed = this.sprinting ? 7.4 : this.crouching ? 2.4 : 4.4;
    if (ads) speed *= 0.6;
    if (G.vm.busy && G.vm.actionName()?.startsWith('heal')) speed *= 0.55;
    speed *= G.weapons?.moveMul ?? 1;
    const accel = this.grounded ? (this.slide > 0 ? 1.5 : 42) : 7;
    const target = _v.copy(wish).multiplyScalar(speed);
    if (this.slide > 0) { target.copy(this.slideDir).multiplyScalar(lerp(3, 10, this.slide / 0.85)); }
    const k = 1 - Math.exp(-accel * dt);
    this.vel.x += (target.x - this.vel.x) * k;
    this.vel.z += (target.z - this.vel.z) * k;
    // jump / mantle
    if (ui && I.hit('jump') && (this.grounded || this.airTime < 0.12)) {
      if (!this._tryMantle()) {
        this.vel.y = 5.4; this.grounded = false; this.airTime = 0.2;
        if (this.slide > 0) { this.slide = 0; this.vel.x *= 1.1; this.vel.z *= 1.1; }
        G.audio?.play('jump', { vol: 0.5 });
      }
    } else if (ui && I.down('jump') && !this.grounded && this.vel.y < 1 && this._tryMantle()) { /* mantle mid-air */ }
    // gravity
    this.vel.y -= 19 * dt;
    // integrate
    const startY = this.pos.y;
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt; this.pos.y += this.vel.y * dt;
    // world bounds
    this.pos.x = clamp(this.pos.x, -1000, 1000); this.pos.z = clamp(this.pos.z, -1000, 1000);
    // collide walls (step height lets us walk up curbs and stairs)
    col.resolveCylinder(this.pos, this.radius, this.height, 0.48);
    // ground
    const g = col.groundAt(this.pos.x, this.pos.z, Math.max(startY, this.pos.y) + 0.5, this.radius * 0.7);
    const wasGrounded = this.grounded;
    if (this.pos.y <= g + 0.02 && this.vel.y <= 0.1) {
      if (!wasGrounded) this._land(this.fallStartY - g);
      const stepUp = g - this.pos.y;
      if (stepUp > 0.05 && stepUp < 0.6) this.stepSmooth -= stepUp; // smooth camera over steps
      this.pos.y = g; this.vel.y = 0; this.grounded = true; this.airTime = 0;
    } else if (wasGrounded && this.pos.y - g < 0.35 && this.vel.y <= 0) {
      // stick to slopes / stairs going down
      this.stepSmooth += this.pos.y - g; this.pos.y = g; this.vel.y = 0; this.grounded = true;
    } else {
      if (wasGrounded) this.fallStartY = this.pos.y;
      this.grounded = false; this.airTime += dt;
      this.fallStartY = Math.max(this.fallStartY, this.pos.y);
    }
    // ceiling
    const ceil = col.ceilingAt(this.pos.x, this.pos.z, this.pos.y + 0.2, this.radius * 0.7);
    if (this.pos.y + this.height > ceil) { this.pos.y = Math.min(this.pos.y, ceil - this.height); if (this.vel.y > 0) this.vel.y = 0; }
    // steep terrain slide-back
    const n = G.hm.normalAt(this.pos.x, this.pos.z, _v2);
    if (this.grounded && n.y < 0.62 && g === G.hm.heightAt(this.pos.x, this.pos.z)) { this.vel.x += n.x * 14 * dt; this.vel.z += n.z * 14 * dt; }
    // footsteps
    const sp = Math.hypot(this.vel.x, this.vel.z);
    if (this.grounded && sp > 0.5 && this.slide <= 0) {
      this.stepDist += sp * dt;
      const stride = this.sprinting ? 2.3 : this.crouching ? 1.2 : 1.75;
      if (this.stepDist > stride) { this.stepDist = 0; this._footstep(); }
    }
    // ladders
    if (ui && (I.hit('interact') || (I.down('forward') && !this.grounded)) ) this._tryLadder();
  }

  _footstep() {
    const col = G.world.col;
    let surf = 'grass';
    if (col.lastGround) surf = col.lastGround.mat === 'wood' ? 'wood' : col.lastGround.mat === 'metal' ? 'metal' : 'concrete';
    else {
      const s = G.hm.splatAt ? G.hm.splatAt(this.pos.x, this.pos.z) : null;
      if (s) { if (s.pave > 0.5) surf = 'concrete'; else if (s.sand > 0.5) surf = 'sand'; else if (s.dirt > 0.5 || s.rock > 0.5) surf = 'dirt'; }
    }
    if (this.pos.y < WATER_Y + 0.3) surf = 'water';
    G.audio?.play('step', { surface: surf, vol: this.crouching ? 0.25 : this.sprinting ? 0.8 : 0.5 });
  }

  _land(fall) {
    const imp = clamp((fall - 0.5) / 6, 0, 1.2);
    this.landed = imp; this._vmLand = imp;
    if (imp > 0.05) G.audio?.play('land', { vol: 0.3 + imp * 0.6 });
    if (fall > 7) this.hurt((fall - 7) * 9, null, 'fall');
    if (fall > 2.5) G.fx?.dust(_v.set(this.pos.x, this.pos.y, this.pos.z), 0.6);
  }

  _tryMantle() {
    const col = G.world.col;
    const f = this.forward;
    // probe in front for a ledge between knee and chest+ height
    for (const d of [0.55, 0.8]) {
      const px = this.pos.x + f.x * d, pz = this.pos.z + f.z * d;
      const top = col.groundAt(px, pz, this.pos.y + 2.1, 0.12);
      const h = top - this.pos.y;
      if (h > 0.55 && h < 2.05) {
        // space above?
        const ceil = col.ceilingAt(px, pz, top + 0.05, 0.3);
        if (ceil < top + 1.2) return false;
        const lg = col.lastGround;
        if (lg && lg.data?.noStand) return false;
        this.mantle = { t: 0, dur: 0.32 + h * 0.12, from: this.pos.clone(), to: new THREE.Vector3(px + f.x * 0.25, top, pz + f.z * 0.25), h };
        this.vel.set(0, 0, 0);
        G.weapons?.cancelReload();
        G.vm.play('mantle');
        G.audio?.play('mantle', { vol: 0.6 });
        return true;
      }
    }
    return false;
  }
  _updateMantle(dt) {
    const m = this.mantle;
    m.t += dt;
    const t = Math.min(1, m.t / m.dur);
    const up = easeInOut(Math.min(1, t * 1.6)), fw = easeInOut(clamp((t - 0.35) / 0.65, 0, 1));
    this.pos.x = lerp(m.from.x, m.to.x, fw); this.pos.z = lerp(m.from.z, m.to.z, fw);
    this.pos.y = lerp(m.from.y, m.to.y + 0.05, up);
    this.crouching = t < 0.7;
    if (t >= 1) { this.mantle = null; this.grounded = true; this.pos.y = m.to.y; this.landed = 0.25; }
  }

  _tryLadder() {
    const L = G.world.ladders;
    for (const l of L) {
      const dx = this.pos.x - l.x, dz = this.pos.z - l.z;
      if (dx * dx + dz * dz < 1.3 * 1.3 && this.pos.y > l.y0 - 0.5 && this.pos.y < l.y1 - 0.3) {
        this.ladder = l; this.vel.set(0, 0, 0); this.crouching = false;
        G.weapons?.cancelReload();
        return true;
      }
    }
    return false;
  }
  _updateLadder(dt) {
    const I = G.input, l = this.ladder;
    const a = G.inMenu ? { y: 0 } : I.axis();
    let climb = a.y * (I.down('sprint') ? 3.6 : 2.4);
    // when looking down, W goes down
    if (this.pitch < -0.6) climb = -climb;
    this.pos.x = damp(this.pos.x, l.x, 12, dt); this.pos.z = damp(this.pos.z, l.z, 12, dt);
    this.pos.y += climb * dt;
    this.climbPhase += climb * dt * 2.6;
    if (Math.abs(climb) > 0.1 && Math.floor(this.climbPhase / Math.PI) !== this._lastRung) { this._lastRung = Math.floor(this.climbPhase / Math.PI); G.audio?.play('ladder', { vol: 0.5 }); }
    if (this.pos.y >= l.y1 - 0.1) {
      // step off at the top onto the platform
      this.ladder = null;
      this.mantle = { t: 0, dur: 0.45, from: this.pos.clone(), to: new THREE.Vector3(lerp(l.x, l.topX, 0.6), l.y1, lerp(l.z, l.topZ, 0.6)), h: 1 };
      return;
    }
    if (this.pos.y <= l.y0 + 0.02 && climb < 0) { this.ladder = null; this.pos.y = l.y0; return; }
    if (I.hit('jump') || I.hit('interact')) {
      this.ladder = null;
      this.vel.set(Math.sin(this.yaw) * 2, 2, Math.cos(this.yaw) * 2);
      this.grounded = false; this.fallStartY = this.pos.y;
    }
    this.grounded = false; this.airTime = 0; this.fallStartY = this.pos.y;
  }

  _updateSwim(dt, wish) {
    const I = G.input, col = G.world.col;
    this.sprinting = this.sprinting && this.breath > 0.1;
    const speed = this.sprinting ? 4.6 : 2.8;
    // underwater: swim along look direction
    let vy = 0;
    if (this.underwater || I.down('crouch')) {
      const ld = this.lookDir(_v2);
      const a = I.axis();
      wish.y = ld.y * a.y;
      if (I.down('crouch')) vy -= 2.2;
    }
    if (I.down('jump')) vy += 2.6;
    const k = 1 - Math.exp(-3 * dt);
    this.vel.x += (wish.x * speed - this.vel.x) * k;
    this.vel.z += (wish.z * speed - this.vel.z) * k;
    // buoyancy: float with eyes just above the surface
    const floatY = WATER_Y - 1.45;
    const targetVy = (wish.y || 0) * speed + vy + (vy === 0 && !(wish.y < -0.1) ? (floatY - this.pos.y) * 2.5 : 0);
    this.vel.y += (targetVy - this.vel.y) * (1 - Math.exp(-4 * dt));
    this.pos.addScaledVector(this.vel, dt);
    this.pos.y = Math.min(this.pos.y, floatY + 0.05);
    col.resolveCylinder(this.pos, this.radius, this.height, 0.6);
    const g = col.groundAt(this.pos.x, this.pos.z, this.pos.y + 0.6, this.radius);
    if (this.pos.y < g) { this.pos.y = g; this.vel.y = Math.max(0, this.vel.y); }
    // climb out onto shore / piers
    if (WATER_Y - g < 1.2) { this.swimming = false; }
    this.grounded = false; this.airTime = 0; this.fallStartY = this.pos.y;
    this.swimPhase += dt * (Math.hypot(this.vel.x, this.vel.z) * 1.6 + 0.8);
    if (Math.floor(this.swimPhase / Math.PI) !== this._lastStroke) { this._lastStroke = Math.floor(this.swimPhase / Math.PI); if (!this.underwater) G.audio?.play('swim', { vol: 0.4 }); }
    // mantle out of water onto piers
    if (I.hit('jump') && !this.underwater) this._tryMantle();
  }

  _updateCamera(dt, waterDepth) {
    const cam = G.camera;
    // eye height (crouch / slide / swim / KO)
    let eye = this.height - 0.12;
    if (this.slide > 0) eye -= 0.25;
    if (this.dead) eye = 0.35;
    this.eyeSmooth = damp(this.eyeSmooth, eye, 14, dt);
    this.stepSmooth = damp(this.stepSmooth, 0, 12, dt);
    // camera kick spring (recoil / hits)
    const K = this.kick;
    K.vp += (-K.pitch * 90 - K.vp * 13) * dt; K.pitch += K.vp * dt;
    K.vy += (-K.yaw * 90 - K.vy * 13) * dt; K.yaw += K.vy * dt;
    // head bob
    const sp = Math.hypot(this.vel.x, this.vel.z);
    const bobK = (this.grounded ? clamp(sp / 7, 0, 1) : 0) * G.settings.headBob;
    this._bob = (this._bob || 0) + dt * (this.sprinting ? 13.5 : 9.5) * Math.min(1, sp / 3 + 0.2);
    const bobY = Math.abs(Math.sin(this._bob)) * 0.045 * bobK, bobX = Math.cos(this._bob) * 0.025 * bobK;
    // landing dip spring
    this._landY = this._landY || 0; this._landV = this._landV || 0;
    if (this.landed) { this._landV -= this.landed * 2.5; this.landed = 0; }
    this._landV += (-this._landY * 120 - this._landV * 12) * dt; this._landY += this._landV * dt;
    const vmo = G.vm?.camOffset;
    const right = _v2.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    this.camPos.set(this.pos.x, this.pos.y + this.eyeSmooth + this.stepSmooth + bobY + this._landY * 0.08, this.pos.z).addScaledVector(right, bobX);
    if (this.swimming) this.camPos.y += Math.sin(G.time * 1.3) * 0.06;
    if (vmo) { this.camPos.addScaledVector(right, vmo.p.x); this.camPos.y += vmo.p.y; this.camPos.addScaledVector(this.forward, -vmo.p.z); }
    cam.position.copy(this.camPos);
    // shake
    const shake = (G.fx?.shake || 0) * 0.02 + (this.shakeT > 0 ? 0.01 : 0);
    const sx = (Math.random() - 0.5) * shake, sy = (Math.random() - 0.5) * shake;
    let roll = -Math.cos(this._bob) * 0.006 * bobK;
    if (this.slide > 0) roll += 0.06;
    if (this.dead) roll = 0.5;
    const strafe = this.vel.dot(right) / 7;
    roll -= strafe * 0.012;
    cam.rotation.set(this.pitch + K.pitch + sy + (vmo ? vmo.r.x : 0) + this._landY * 0.06, this.yaw + K.yaw + sx + (vmo ? vmo.r.y : 0), roll + (vmo ? vmo.r.z : 0), 'YXZ');
    // FOV: sprint widen, ADS zoom
    const zoom = G.weapons?.fovZoom ?? 1;
    const target = G.settings.fov * (this.sprinting ? 1.08 : 1) * (this.slide > 0 ? 1.12 : 1) / zoom;
    this.fov = damp(this.fov, target, 12, dt);
    if (Math.abs(cam.fov - this.fov) > 0.01) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
    if (G.R) {
      const U = G.R.grade.uniforms;
      U.uUnder.value = damp(U.uUnder.value, this.underwater ? 1 : 0, 8, dt);
      U.uDamage.value = Math.max(0, U.uDamage.value - dt * 1.2);
      U.uLowHealth.value = damp(U.uLowHealth.value, this.health < 35 && !this.dead ? 1 - this.health / 35 : 0, 4, dt);
      U.uDesat.value = damp(U.uDesat.value, this.dead ? 1 : 0, 2, dt);
    }
  }

  _updateVehicleCam(dt) {
    const v = this.inVehicle;
    v.updateCamera(dt, G.camera, this);
    this.camPos.copy(G.camera.position);
    this.pos.copy(v.pos); this.vel.copy(v.vel);
    if (G.R) { const U = G.R.grade.uniforms; U.uDamage.value = Math.max(0, U.uDamage.value - dt * 1.2); U.uUnder.value = 0; }
  }

  // Aim-assisted interaction target in front of the camera
  _updateInteract(dt) {
    this.interact = null;
    const list = G.interactables;
    if (!list || this.dead) return;
    const ld = this.lookDir(_v2);
    let best = null, bestScore = 0;
    for (const it of list) {
      if (it.enabled === false) continue;
      const dx = it.x - this.camPos.x, dy = (it.y ?? this.pos.y + 1) - this.camPos.y, dz = it.z - this.camPos.z;
      const d = Math.hypot(dx, dy, dz);
      const r = it.r ?? 2.2;
      if (d > r) continue;
      const dot = (dx * ld.x + dy * ld.y + dz * ld.z) / (d + 1e-5);
      const score = dot - d * 0.05 + (d < 1 ? 0.5 : 0);
      if (dot > 0.6 && score > bestScore) { bestScore = score; best = it; }
    }
    this.interact = best;
  }
}
