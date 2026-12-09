// Game orchestration: creates every system, restores the save, spawns the
// player straight into gameplay (no menus), runs the frame update in order and
// handles knock-outs, revives (rewarded ad), midgame ad breaks and cinematics.
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { clamp, damp, dampAngle } from '../core/math.js';
import { Player } from './player.js';
import { Arsenal } from './weapons.js';
import { NPCManager } from './ai.js';
import { Pickups } from './pickups.js';
import { Vehicles } from './vehicles.js';
import { Targets } from './targets.js';
import { Economy, Save, Collectibles } from './economy.js';
import { Liberation } from './liberation.js';
import { Missions } from './missions.js';
import { Audio } from './audio.js';
import { Wildlife } from './wildlife.js';
import { HUD } from '../ui/hud.js';
import { Menu } from '../ui/menu.js';
import { TouchControls } from '../ui/touch.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
const _m4 = new THREE.Matrix4(), _fr = new THREE.Frustum(), _sph = new THREE.Sphere();

export class Game {
  constructor() { G.game = this; }

  async init(progress) {
    G.interactables = []; G.worldMarkers = [];
    G.audio = new Audio();
    G.economy = new Economy();
    G.save = new Save();
    G.player = new Player();
    G.weapons = new Arsenal();
    G.npcs = new NPCManager();
    G.pickups = new Pickups();
    G.targets = new Targets();
    G.outposts = new Liberation();
    G.collectibles = new Collectibles();
    G.missions = new Missions();
    G.ui = new HUD();
    G.vehicles = new Vehicles();
    G.wildlife = new Wildlife();
    progress?.(0.3, 'Waking up the animals');
    await G.wildlife.load();
    G.wildlife.init();
    progress?.(0.6, 'Parking the cars');
    G.vehicles.init();
    // explosive barrels around every outpost (from cover spots / near crates)
    const barrels = [];
    for (const id in G.world.outposts) {
      const o = G.world.outposts[id];
      const n = o.checkpoint ? 2 : 3 + (o.level || 1);
      for (let i = 0; i < n; i++) {
        const a = i / n * 6.28 + id.length, r = (o.checkpoint ? 6 : o.r * 0.35) + (i % 2) * 4;
        const x = o.x + Math.cos(a) * r, z = o.z + Math.sin(a) * r;
        if (!G.world.col.navFree(x, z) || G.hm.heightAt(x, z) < 0.5) continue;
        barrels.push({ x, y: G.world.col.groundAt(x, z, 1e9, 0), z });
      }
    }
    G.weapons.explosives.build(barrels);
    // restore save
    const had = G.save.load();
    G.missions.load(had?.missions);
    if (had) G.save.apply();
    G.outposts.init();
    G.collectibles.place();
    G.menu = new Menu();
    if (G.input.isTouch) G.input.touch = new TouchControls();
    if (had?.settings?.quality && had.settings.quality !== 'auto') G.R.setQuality(had.settings.quality);
    // spawn: new game on the harbour pier, otherwise last position / villa
    const P = G.player;
    if (had?.pos && had.missions?.done?.includes('homecoming')) P.spawn(had.pos[0], had.pos[2], had.pos[3] || 0, had.pos[1]);
    else if (had?.missions?.done?.includes('homecoming')) { const s = G.world.safehouses[0]; P.spawn(s.spawn[0], s.spawn[2], 0); }
    else { const pr = G.world.pier; P.spawn(-440, pr.z1 - 5, 0, pr.y + 0.12); }
    P.yaw = had?.pos ? had.pos[3] || 0 : 0;
    G.weapons.equip('pistol');
    G.vm.setWeapon('pistol', true);
    G.missions.init(!had?.missions?.done?.includes('homecoming'));
    this.isNew = !had;
    // events
    G.events.on('ko:ad', () => this.reviveAd());
    G.events.on('ko:wake', () => this.wake());
    G.events.on('player:ko', () => { G.sdk.gameplayStop(); G.audio?.musicSting('fail'); });
    G.events.on('npc:ko', (n, how) => {
      if (n.faction !== 'serpent') return;
      const xp = how === 'takedown' ? 60 : how === 'silent' ? 45 : how === 'intimidate' ? 40 : 25;
      G.economy.addXP(xp + (n.T.xp || 0) * 0.3 | 0, how === 'takedown' ? 'Takedown' : how === 'silent' ? 'Silent KO' : how === 'intimidate' ? 'Intimidation' : 'Knockout');
      if (how === 'takedown') P.stats.takedowns++;
    });
    G.events.on('tagged', (n) => { G.audio?.play('tag'); });
    G.events.on('npc:combat', () => { if (!this._spottedT || G.time - this._spottedT > 30) { this._spottedT = G.time; G.audio?.musicSting('spotted'); } });
    G.events.on('heat:clear', () => { G.ui.toast('Heat lost. You\'re in the clear.', 'info'); G.vehicles.clearPursuit(); });
    G.events.on('vendetta:end', () => G.ui.toast('VENDETTA over', 'info'));
    progress?.(1, 'Ready');
  }

  // ------------------------------------------------------------ knock-out
  async reviveAd() {
    const r = await G.sdk.rewardedAd();
    if (r) { G.player.revive(true); G.ui.toast('Back on your feet!', 'xp'); this._afterRevive(); }
    else G.ui.toast('No ad available right now — waking up at the safehouse.', 'warn'), this.wake();
  }
  wake() {
    const P = G.player;
    G.ui.fade(true);
    setTimeout(() => {
      const s = G.outposts.nearestSafe(P.pos);
      const fee = Math.min(G.economy.cash, Math.round(G.economy.cash * 0.1));
      G.economy.cash -= fee;
      P.spawn(s.x, s.z, P.yaw);
      P.revive(true);
      G.npcs.clearHeat(); G.vehicles.clearPursuit();
      for (const n of [...G.npcs.list]) if (n.reinforcement || n.pursuit) G.npcs.remove(n);
      G.ui.fade(false);
      G.ui.toast(`You wake up at ${s.name}. Doctor's fee: $${fee}`, 'info');
      this._afterRevive();
      setTimeout(() => this.midgameBreak(), 800);
    }, 900);
  }
  _afterRevive() { G.input.requestLock(); G.sdk.gameplayStart(); G.weapons.equip(G.weapons.cur || 'pistol'); }
  async midgameBreak() {
    if (G.player.dead || G.inMenu) return;
    const shown = await G.sdk.midgameAd();
    if (shown) G.ui.toast('Click to continue', 'info');
  }

  // ------------------------------------------------------------ frame
  update(rawDt) {
    const P = G.player, I = G.input, W = G.weapons;
    const dt = G.dt;
    G.input.touch?.update(rawDt);
    // the pause menu, and a phone held upright (touch.js shows a rotate screen), stop the action
    if (G.inMenu || G.rotatePause) { G.audio.update(rawDt); G.ui.update(rawDt); return this._world(dt); }
    // cinematic: turn to face the speaker
    if (G.cine?.look) {
      const n = G.cine.look, hp = n.char.headPos(_v);
      const dx = hp.x - P.camPos.x, dz = hp.z - P.camPos.z, dy = hp.y - P.camPos.y;
      P.yaw = dampAngle(P.yaw, Math.atan2(-dx, -dz), 4, dt);
      P.pitch = damp(P.pitch, Math.atan2(dy, Math.hypot(dx, dz)) * 0.8, 4, dt);
      n.wantYaw = Math.atan2(P.pos.x - n.pos.x, P.pos.z - n.pos.z);
      n.char.headLook.copy(P.camPos); n.char.headLookW = 1;
    }
    P.update(dt);
    // interact
    if (!P.dead && !P.inVehicle && !G.cine && I.hit('interact') && P.interact) { const it = P.interact; it.fn?.(); }
    // menus
    if (I.hit('map')) G.menu.open('map');
    else if (I.hit('missions')) G.menu.open('jobs');
    W.update(dt);
    G.vehicles.update(dt);
    G.npcs.update(dt);
    this._cullChars();
    G.outposts.update(dt);
    G.missions.update(dt);
    G.pickups.update(dt);
    G.targets.update(dt);
    // view-model state
    this._wallT = (this._wallT || 0) - dt;
    if (this._wallT <= 0) {
      this._wallT = 0.1;
      const d = P.lookDir(_v);
      const h = G.world.col.raycast(P.camPos.x, P.camPos.y, P.camPos.z, d.x, d.y, d.z, 0.75, { noTerrain: false });
      this._wall = !!h && !P.inVehicle;
    }
    const L = I.look();
    const right = _v2.set(Math.cos(P.yaw), 0, -Math.sin(P.yaw));
    G.vm.update(dt, {
      aim: W.aiming, sprint: P.sprinting && Math.hypot(P.vel.x, P.vel.z) > 5, crouch: P.crouching, swim: P.swimming, ladder: !!P.ladder,
      hidden: !!P.inVehicle || P.dead || !!G.cine || W.holstered && !G.vm.busy,
      strafe: clamp(P.vel.dot(right) / 5, -1, 1), wall: this._wall && !W.aiming, speed: Math.hypot(P.vel.x, P.vel.z), grounded: P.grounded,
      landed: P._vmLand || 0, look: G.inMenu || P.inVehicle ? { dx: 0, dy: 0 } : L, swimPhase: P.swimPhase, climbPhase: P.climbPhase, inShadow: P.inShadow,
    });
    P._vmLand = 0;
    this._world(dt);
    G.audio.update(rawDt);
    G.ui.update(rawDt);
    G.save.update(rawDt);
    // cleanup far reinforcements occasionally
    if (G.frame % 120 === 0) G.npcs.cleanup();
  }
  // Characters off screen or far away are not drawn; only nearby ones cast shadows
  // (a close one just behind the camera still throws its shadow into view).
  _cullChars() {
    const cam = G.camera, q = G.R.quality;
    _m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); _fr.setFromProjectionMatrix(_m4);
    const near2 = (q.shadowEvery ? 14 : 40) ** 2, far2 = (q.lite ? 170 : 420) ** 2, cp = cam.position;
    for (const n of G.npcs.list) {
      const c = n.char; if (!c) continue;
      const d2 = (n.pos.x - cp.x) ** 2 + (n.pos.z - cp.z) ** 2;
      _sph.center.set(n.pos.x, n.pos.y + 0.9, n.pos.z); _sph.radius = 1.6;
      const shadow = d2 < near2;
      c.setCull(shadow || (d2 < far2 && _fr.intersectsSphere(_sph)), shadow);
    }
  }
  _world(dt) {
    const cam = G.camera;
    G.sky.update(dt, cam, cam.position);
    G.terrain.update(cam.position, dt);
    G.water.update(cam.position);
    G.world.update(dt, cam.position);
    G.wildlife.update(dt);
    G.fx.update(dt);
  }
}
