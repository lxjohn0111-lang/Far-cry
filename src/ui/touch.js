// Touch controls for phones and tablets.
//   left side   floating move stick: it appears under your thumb; push it to the
//               rim to sprint
//   right side  drag anywhere to look; the fire button can be dragged too
//   buttons     an arc around FIRE that changes with the situation: on foot,
//               swimming / on a ladder, driving, in a conversation
//   top-left    pause menu, map, fullscreen
// The HUD's interaction prompt and weapon panel become buttons as well (see hud.js).
import './touch.css';
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { clamp } from '../core/math.js';

const svg = (d, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
const ICON = {
  fire: svg('<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>'),
  aim: svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/>'),
  jump: svg('<path d="M6 14l6-6 6 6"/><path d="M6 19l6-6 6 6" opacity=".55"/>'),
  crouch: svg('<path d="M6 6l6 6 6-6"/><path d="M5 18h14"/>'),
  reload: svg('<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v5h-5"/>'),
  melee: svg('<path d="M7 11V7.5a1.5 1.5 0 0 1 3 0V11M10 10V6.5a1.5 1.5 0 0 1 3 0V10M13 10V7.5a1.5 1.5 0 0 1 3 0V12c0 4-2 7-6 7s-5.5-2.5-5.5-5V12a1.5 1.5 0 0 1 3 0"/>'),
  heal: svg('<rect x="4" y="6" width="16" height="13" rx="2"/><path d="M9 6V4h6v2M12 9.5v6M9 12.5h6"/>'),
  grenade: svg('<rect x="7" y="9" width="10" height="11" rx="2"/><path d="M12 9V6c0-1.5 1-2.5 3-2.5M15 3.5l2-1M15 3.5l2 1.5"/><path d="M7 13h10M7 16h10" opacity=".5"/>'),
  tag: svg('<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7l1.5-3h5L16 7"/><circle cx="12" cy="13.5" r="3.5"/>'),
  special: svg('<path d="M12 3c3 3 4 5.5 0 9-4-3.5-3-6 0-9zM12 12c5-2 8 1 7 4-4 1-6-1-7-4zM12 12c-5-2-8 1-7 4 4 1 6-1 7-4zM12 13v8"/>'),
  gas: svg('<path d="M12 4l7 9h-4v7H9v-7H5z"/>'),
  brake: svg('<path d="M12 20l-7-9h4V4h6v7h4z"/>'),
  handbrake: svg('<circle cx="12" cy="12" r="9"/><path d="M10 16V8h3a2.5 2.5 0 0 1 0 5h-3"/>'),
  horn: svg('<path d="M4 10v4h3l6 4V6L7 10zM16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/>'),
  camera: svg('<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  radio: svg('<path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>'),
  pause: svg('<path d="M5 7h14M5 12h14M5 17h14"/>'),
  map: svg('<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>'),
  fs: svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  fsx: svg('<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>'),
  phone: svg('<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>'),
};

// [action, label, centre x / centre y (from the bottom-right corner) and size, in button units]
const FOOT = [
  ['fire', 'FIRE', 1.75, 1.85, 1.55], ['jump', 'JUMP', 0.65, 0.75, 1.0], ['crouch', 'CROUCH', 1.95, 0.5, 0.9],
  ['reload', 'RELOAD', 3.05, 0.75, 0.9], ['aim', 'AIM', 3.35, 1.95, 1.05], ['melee', 'MELEE', 2.7, 3.0, 0.95],
  ['heal', 'HEAL', 0.55, 2.2, 0.8], ['grenade', 'PETARDO', 0.55, 3.05, 0.8], ['tag', 'TAG', 0.55, 3.9, 0.8],
  ['special', 'VENDETTA', 1.6, 3.35, 0.95],
];
const CAR = [
  ['gas', 'GAS', 0.85, 1.35, 1.35], ['brake', 'BRAKE', 2.3, 0.75, 1.1], ['handbrake', 'DRIFT', 2.45, 2.15, 1.0],
  ['horn', 'HORN', 0.6, 2.85, 0.8], ['camera', 'VIEW', 1.55, 3.3, 0.8], ['radio', 'RADIO', 0.6, 3.7, 0.8],
];
// what each touch button means to the game's input actions
const ALIAS = { radio: 'reload' };
const _v = new THREE.Vector3(), _d = new THREE.Vector3();

export class TouchControls {
  constructor() {
    this.move = { x: 0, y: 0 };
    this.look = { x: 0, y: 0 };
    this.fire = false; this.firePressed = false; this.aim = false;
    this.held = new Map();     // action -> number of fingers on it
    this.hits = new Set();     // actions pressed this frame
    this.crouchOn = false; this.crouchT = 0;
    this.sprint = false;
    this.ptr = new Map();      // pointerId -> what that finger is doing
    this.stick = { id: null, ox: 0, oy: 0, x: 0, y: 0, r: 50 };
    this.mode = '';
    this.assist = null;        // aim-assist snap in progress
    this._prevAiming = false;
    this._tdT = 0;
    document.body.classList.add('touch');

    const root = this.root = document.createElement('div');
    root.id = 'touch'; root.className = 'off';
    const btn = ([a, label, cx, cy, s], group) => `<button class="tb tb-${a} g-${group}" data-a="${a}" style="--cx:${cx};--cy:${cy};--s:${s}"><i>${ICON[a]}</i><span>${label}</span><b class="badge"></b></button>`;
    root.innerHTML = `
      <div class="t-look"></div>
      <div class="t-stick"><div class="t-base"></div><div class="t-knob"></div><div class="t-sprint">SPRINT</div></div>
      <div class="t-sys">
        <button data-sys="pause" aria-label="Pause">${ICON.pause}</button>
        <button data-sys="map" aria-label="Map">${ICON.map}</button>
        ${document.fullscreenEnabled || document.webkitFullscreenEnabled ? `<button data-sys="fs" aria-label="Fullscreen">${ICON.fs}</button>` : ''}
      </div>
      ${FOOT.map(b => btn(b, 'foot')).join('')}${CAR.map(b => btn(b, 'car')).join('')}`;
    document.getElementById('ui').prepend(root); // under the HUD: its prompt / weapon panel stay tappable
    this.el = {
      look: root.querySelector('.t-look'), stick: root.querySelector('.t-stick'), base: root.querySelector('.t-base'), knob: root.querySelector('.t-knob'),
      btn: Object.fromEntries([...root.querySelectorAll('.tb')].map(b => [b.dataset.a, b])),
    };
    this.el.badge = Object.fromEntries(Object.entries(this.el.btn).map(([a, b]) => [a, b.querySelector('.badge')]));
    this.el.label = Object.fromEntries(Object.entries(this.el.btn).map(([a, b]) => [a, b.querySelector('span')]));

    // rotate-your-phone screen (portrait is too narrow for two thumbs)
    const rot = this.rotEl = document.createElement('div');
    rot.id = 'rotate';
    rot.innerHTML = `<div class="ph">${ICON.phone}</div><div class="t1">Turn your phone sideways</div><div class="t2">OMERTÀ plays in landscape</div>`;
    document.body.appendChild(rot);

    // --- fingers
    // iOS would otherwise turn taps into mouse clicks, double-tap zoom and text selection
    for (const t of [root, rot]) t.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    this.el.look.addEventListener('pointerdown', (e) => this._lookDown(e));
    for (const b of Object.values(this.el.btn)) b.addEventListener('pointerdown', (e) => this._btnDown(e, b.dataset.a));
    root.querySelectorAll('[data-sys]').forEach(b => b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this._sys(b.dataset.sys, b); }));
    addEventListener('pointermove', (e) => this._moveP(e), { passive: true });
    addEventListener('pointerup', (e) => this._up(e));
    addEventListener('pointercancel', (e) => this._up(e));
    // sound may only start from a finished tap (touchend), not a touchstart
    addEventListener('touchend', () => { if (!G.audio?.ctx || G.audio.ctx.state !== 'running') { G.input?._gesture(); G.audio?.start(); } }, { passive: true });
    addEventListener('blur', () => this.releaseAll());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.releaseAll(); });
    G.events.on('menu:open', () => this.releaseAll());
    G.events.on('player:ko', () => this.releaseAll());
  }

  // ---------------------------------------------------------------- input api
  down(a) {
    if (a === 'sprint') return this.sprint;
    if (a === 'crouch' && this.crouchOn) return true;
    return (this.held.get(a) || 0) > 0;
  }
  hit(a) { return this.hits.has(a); }
  tap(a) { this.hits.add(a); }
  endFrame() { this.hits.clear(); this.look.x = 0; this.look.y = 0; this.firePressed = false; }
  releaseAll() {
    for (const [id] of this.ptr) this._up({ pointerId: id });
    this.ptr.clear(); this.held.clear(); this.fire = false; this.aim = false;
    this._resetStick();
  }

  // ---------------------------------------------------------------- fingers
  _lookDown(e) {
    e.preventDefault();
    if (G.cine || this.mode === 'cine') { this.ptr.set(e.pointerId, { kind: 'skip' }); this._press('skip'); return; }
    const w = innerWidth, h = innerHeight;
    if (this.stick.id === null && e.clientX < w * 0.42 && e.clientY > h * 0.22) {
      // the stick appears under the thumb, kept fully on screen
      const r = this.stick.r = (this.el.base.offsetWidth / 2 || 56) * 0.8;
      this.stick.id = e.pointerId;
      this.stick.ox = clamp(e.clientX, r + 6, w * 0.5); this.stick.oy = clamp(e.clientY, r + 6, h - r - 6);
      this.el.stick.style.transform = `translate(${this.stick.ox}px, ${this.stick.oy}px)`;
      this.el.stick.classList.add('on');
      this.ptr.set(e.pointerId, { kind: 'stick' });
      this._stickTo(e.clientX, e.clientY);
      return;
    }
    this.ptr.set(e.pointerId, { kind: 'look', x: e.clientX, y: e.clientY });
  }
  _btnDown(e, a) {
    e.preventDefault(); e.stopPropagation();
    const b = this.el.btn[a]; b.classList.add('on');
    const p = { kind: 'btn', a, x: e.clientX, y: e.clientY };
    this.ptr.set(e.pointerId, p);
    if (a === 'fire') { this.fire = true; this.firePressed = true; p.look = true; return; }
    if (a === 'aim') { this.aim = !this.aim; if (this.aim) G.audio?.play('tag', { vol: 0.15 }); return; }
    if (a === 'crouch' && !G.player?.swimming) { this.crouchOn = !this.crouchOn; this.crouchT = G.realTime; this.tap('crouch'); return; }
    p.pressed = ALIAS[a] || a;
    this._press(p.pressed);
    if (a === 'jump' && this.crouchOn && !G.player?.swimming) this.crouchOn = false; // jump stands you up
  }
  _press(a) { this.held.set(a, (this.held.get(a) || 0) + 1); this.hits.add(a); }
  _release(a) { const n = (this.held.get(a) || 0) - 1; if (n > 0) this.held.set(a, n); else this.held.delete(a); }
  _moveP(e) {
    const p = this.ptr.get(e.pointerId); if (!p) return;
    if (p.kind === 'stick') { this._stickTo(e.clientX, e.clientY); return; }
    if (p.kind === 'look' || (p.kind === 'btn' && p.look)) {
      // pixels -> the same units as mouse movement; a full-width swipe turns about 160°
      const k = 2.2 * (G.settings.touchLook ?? 1) * clamp(900 / Math.max(480, innerWidth), 0.75, 1.5);
      let dx = (e.clientX - p.x) * k, dy = (e.clientY - p.y) * k;
      // a light hand on the crosshair while it sits on an enemy
      if (this._friction) { dx *= 0.55; dy *= 0.55; }
      this.look.x += dx; this.look.y += dy;
      p.x = e.clientX; p.y = e.clientY;
    }
  }
  _up(e) {
    const p = this.ptr.get(e.pointerId); if (!p) return;
    this.ptr.delete(e.pointerId);
    if (p.kind === 'stick') { this._resetStick(); return; }
    if (p.kind === 'skip') { this._release('skip'); return; }
    if (p.kind === 'btn') {
      const a = p.a;
      if (![...this.ptr.values()].some(q => q.kind === 'btn' && q.a === a)) this.el.btn[a]?.classList.remove('on');
      if (a === 'fire') { this.fire = [...this.ptr.values()].some(q => q.a === 'fire'); return; }
      if (p.pressed) this._release(p.pressed);
    }
  }
  _stickTo(x, y) {
    const S = this.stick, r = S.r;
    let dx = x - S.ox, dy = y - S.oy;
    const l = Math.hypot(dx, dy);
    if (l > r) { dx *= r / l; dy *= r / l; }
    // drag past the rim and the stick follows the thumb: no dead end on long pushes
    if (l > r * 1.6) { S.ox += (x - S.ox) * (1 - r * 1.6 / l); S.oy += (y - S.oy) * (1 - r * 1.6 / l); this.el.stick.style.transform = `translate(${S.ox}px, ${S.oy}px)`; }
    S.x = dx / r; S.y = -dy / r;
    this.el.knob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
  }
  _resetStick() {
    const S = this.stick; S.id = null; S.x = 0; S.y = 0;
    this.el.knob.style.transform = '';
    this.el.stick.style.transform = '';
    this.el.stick.classList.remove('on', 'run');
  }
  _sys(what, b) {
    if (what === 'pause') G.menu?.open();
    else if (what === 'map') G.menu?.open('map');
    else if (what === 'fs') {
      const d = document, fs = d.fullscreenElement || d.webkitFullscreenElement;
      if (fs) (d.exitFullscreen || d.webkitExitFullscreen)?.call(d);
      else {
        const el = d.documentElement, req = el.requestFullscreen || el.webkitRequestFullscreen;
        const p = req?.call(el, { navigationUI: 'hide' });
        p?.then?.(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {});
      }
      setTimeout(() => { b.innerHTML = (d.fullscreenElement || d.webkitFullscreenElement) ? ICON.fsx : ICON.fs; }, 400);
    }
  }

  // ---------------------------------------------------------------- per frame
  update(dt) {
    const P = G.player, W = G.weapons;
    const portrait = innerHeight > innerWidth * 1.05;
    this.rotEl.classList.toggle('on', portrait && G.started);
    G.rotatePause = portrait && G.started;
    const mode = !G.started || G.inMenu || G.rotatePause || !P || P.dead ? 'off'
      : G.cine ? 'cine' : P.inVehicle ? 'car' : (P.swimming || P.ladder) ? 'swim' : 'foot';
    if (mode !== this.mode) {
      if (mode === 'off' || mode === 'cine' || this.mode === 'car' || mode === 'car') this.releaseAll();
      this.mode = mode;
      this.root.className = 'm-' + mode;
    }
    if (mode === 'off') { this.move.x = this.move.y = 0; this.sprint = false; return; }
    const S = this.stick;
    // dead zone, then a gentle curve so small pushes walk slowly
    const m = Math.hypot(S.x, S.y), dz = 0.12;
    const k = m < dz ? 0 : Math.pow((m - dz) / (1 - dz), 1.25) / Math.max(m, 1e-4);
    this.move.x = S.x * k; this.move.y = S.y * k;
    if (mode === 'car') this.move.y = clamp(this.move.y + (this.down('gas') ? 1 : 0) - (this.down('brake') ? 1 : 0), -1, 1);
    this.sprint = mode !== 'car' && S.id !== null && m > 0.9 && S.y > 0.62;
    this.el.stick.classList.toggle('run', this.sprint);
    if (this.sprint && this.crouchOn && P.slide <= 0 && G.realTime - this.crouchT > 0.9) this.crouchOn = false;
    if (mode !== 'foot') this.crouchOn = false;
    // aim is a toggle: drop it whenever aiming makes no sense
    if (this.aim && (mode !== 'foot' || W.holstered || (P.sprinting && Math.hypot(P.vel.x, P.vel.z) > 5))) this.aim = false;
    if (mode === 'foot') this._footButtons(dt, P, W);
    this._aimAssist(dt, P, W);
  }

  _footButtons(dt, P, W) {
    const B = this.el.btn, set = (a, cls, on) => { if (B[a].classList.contains(cls) !== !!on) B[a].classList.toggle(cls, !!on); };
    const badge = (a, t) => { const e = this.el.badge[a]; const s = String(t); if (e.textContent !== s) e.textContent = s; };
    set('aim', 'hot', this.aim);
    set('crouch', 'hot', this.crouchOn);
    const st = W.state, d = W.def;
    set('reload', 'dim', !d || W.holstered || !st || st.mag >= W.magSize(W.cur) || st.reserve <= 0);
    set('heal', 'dim', P.medkits <= 0 || P.health >= P.maxHealth - 0.5); badge('heal', P.medkits);
    set('grenade', 'dim', W.petardos <= 0); badge('grenade', W.petardos);
    set('special', 'show', P.vendetta >= 1 || P.vendettaActive > 0);
    // the melee button names the takedown when one is possible
    this._tdT -= dt;
    if (this._tdT <= 0) {
      this._tdT = 0.15;
      const td = !G.vm.busy && G.npcs?.takedownTarget?.(P);
      set('melee', 'hot', !!td);
      const lbl = td ? 'TAKEDOWN' : 'MELEE';
      if (this.el.label.melee.textContent !== lbl) this.el.label.melee.textContent = lbl;
    }
  }

  // Thumbs are less precise than a mouse: aiming down the sights snaps to an enemy
  // near the crosshair, and the view turns a little slower while it rests on one.
  _aimAssist(dt, P, W) {
    this._friction = false;
    const aiming = !!W?.aiming;
    if ((G.settings.aimAssist ?? true) && this.mode === 'foot' && W && !W.holstered && W.def) {
      const near = this._target(P, aiming ? 0.2 : 0.06, W.def.range || 60);
      this._friction = !!near && near.ang < 0.06;
      if (aiming && !this._prevAiming && near) this.assist = { t: 0, yaw: near.yaw, pitch: near.pitch };
    }
    if (!aiming) this.assist = null;
    this._prevAiming = aiming;
    if (this.assist) {
      const A = this.assist; A.t += dt;
      const k = 1 - Math.exp(-dt * 16);
      let dy = A.yaw - P.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      P.yaw += dy * k; P.pitch += (A.pitch - P.pitch) * k;
      if (A.t > 0.22 || this.look.x || this.look.y) this.assist = null; // the player's own drag wins
    }
  }
  _target(P, maxAng, range) {
    if (!G.npcs) return null;
    const o = P.camPos, f = P.lookDir(_d);
    let best = null;
    for (const n of G.npcs.list) {
      if (n.ko || !n.hostileToPlayer || n.surrendered || !n.char) continue;
      const d2 = n.dist2(o); if (d2 > range * range || d2 < 1) continue;
      n.char.headPos(_v); _v.y -= 0.38; // upper chest
      const dx = _v.x - o.x, dy = _v.y - o.y, dz = _v.z - o.z, d = Math.hypot(dx, dy, dz);
      const ang = Math.acos(clamp((dx * f.x + dy * f.y + dz * f.z) / d, -1, 1));
      if (ang > maxAng || (best && ang > best.ang)) continue;
      const h = G.world.col.raycast(o.x, o.y, o.z, dx / d, dy / d, dz / d, d - 0.4);
      if (h) continue;
      best = { n, ang, yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
    }
    return best;
  }
}
