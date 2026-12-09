// HUD: compass with markers, segmented health, ammo & gear, dynamic crosshair,
// hit markers, detection arcs, damage indicators, world markers (tagged
// enemies / objectives / loot), subtitles, toasts, banners, scope & KO screen.
import * as THREE from 'three';
import './hud.css';
import { G } from '../core/ctx.js';
import { clamp, lerp, fmtMoney } from '../core/math.js';
import { WEAPONS } from '../game/gundefs.js';
import { touchText } from '../core/input.js';

const _v = new THREE.Vector3();
// DOM writes only when the value changed: the HUD refreshes every frame and phones
// pay for every needless style / text invalidation
const setT = (e, s) => { if (e._t !== s) { e._t = s; e.textContent = s; } };
const setS = (e, k, v) => { const c = '_s' + k; if (e[c] !== v) { e[c] = v; e.style[k] = v; } };
const el = (tag, cls, parent, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; if (parent) parent.appendChild(e); return e; };

export class HUD {
  constructor() {
    const root = el('div', null, document.getElementById('ui')); root.id = 'hud';
    this.root = root;
    this.cv = el('canvas', null, root); this.cv.id = 'hud-canvas';
    this.g = this.cv.getContext('2d');
    root.insertAdjacentHTML('beforeend', `
      <div id="bars"></div>
      <div id="scope"></div>
      <div id="compass"><div class="strip"></div></div><div id="compass-center"></div>
      <div id="heat"><div class="h"></div><div class="h"></div><div class="h"></div><div class="h"></div><div class="h"></div></div>
      <div id="money" class="sh"><span class="v">$0</span><span class="delta"></span></div>
      <div id="rank" class="sh"><span class="r">Picciotto</span><div class="bar"><div class="fill"></div></div></div>
      <div id="clock" class="sh"></div>
      <div id="objective" class="sh"><div class="mname"></div><div class="otext"></div><div class="odist"></div></div>
      <div id="toasts"></div>
      <div id="banner"><div class="b1"></div><div class="b2"></div><div class="line"></div><div class="b3"></div></div>
      <div id="xpfloat"></div>
      <div id="vendetta" class="sh"><svg class="ring" viewBox="0 0 36 36"><circle cx="18" cy="18" r="15" fill="none" stroke="rgba(255,255,255,.2)" stroke-width="3"/><circle class="arc" cx="18" cy="18" r="15" fill="none" stroke="#e8c27a" stroke-width="3" stroke-dasharray="94.2" stroke-dashoffset="94.2" transform="rotate(-90 18 18)"/><path d="M18 9c3 3 4 5 0 9c-4-4-3-6 0-9z M18 18c5-2 8 1 7 4c-4 1-6-1-7-4z M18 18c-5-2-8 1-7 4c4 1 6-1 7-4z" fill="#e8c27a"/></svg><span>VENDETTA <span class="key">X</span></span></div>
      <div id="health" class="sh"><div class="segs"></div><div class="meds"><span class="key">H</span><span class="mc">x3</span><span style="opacity:.6;font-weight:500">MED KITS</span></div></div>
      <div id="weapon" class="sh"><div class="slots"></div><div class="wname"></div><div class="ammo"><span class="m">0</span><span class="res">/ 0</span></div><div class="gear"><span class="pet"></span></div></div>
      <div id="prompt"><span class="key">E</span><span class="t"></span></div>
      <div id="subs" class="sh"><span class="who"></span><span class="txt"></span></div>
      <div id="subskip"><span class="key k1">SPACE</span><span class="lbl">Next line</span><span class="sep"></span><span class="hold"><i></i></span><span class="lbl">Hold to skip all</span></div>
      <div id="controls" class="sh"><b>WASD</b>Move &nbsp; <b>SHIFT</b>Sprint<br><b>MOUSE</b>Aim / Shoot &nbsp; <b>R</b>Reload<br><b>C</b>Crouch / Slide &nbsp; <b>SPACE</b>Jump / Vault<br><b>F</b>Takedown &nbsp; <b>Q</b>Tag &nbsp; <b>G</b>Petardo<br><b>H</b>Heal &nbsp; <b>E</b>Interact / Drive<br><b>1-4</b>Weapons &nbsp; <b>M</b>Map &nbsp; <b>TAB</b>Jobs</div>
      <div id="hint">Click to take control</div>
      <div id="ko"><h1>KNOCKED OUT</h1><p>The Serpent's men got the better of you this time.</p><button class="btn gold" id="ko-ad">▶ Second chance (watch ad)</button><button class="btn" id="ko-wake">Wake up at the safehouse</button></div>
      <div id="fade"></div>
    `);
    const q = (s) => root.querySelector(s);
    this.$ = { compass: q('#compass .strip'), heat: q('#heat'), heatH: [...root.querySelectorAll('#heat .h')], money: q('#money .v'), moneyD: q('#money .delta'), rank: q('#rank .r'), rankFill: q('#rank .fill'), clock: q('#clock'),
      oName: q('#objective .mname'), oText: q('#objective .otext'), oDist: q('#objective .odist'), toasts: q('#toasts'), banner: q('#banner'), xp: q('#xpfloat'),
      vend: q('#vendetta'), vendArc: q('#vendetta .arc'), health: q('#health'), segs: q('#health .segs'), meds: q('#health .mc'),
      weapon: q('#weapon'), wname: q('#weapon .wname'), mag: q('#weapon .m'), res: q('#weapon .res'), ammo: q('#weapon .ammo'), pet: q('#weapon .pet'), slots: q('#weapon .slots'),
      prompt: q('#prompt'), promptT: q('#prompt .t'), subs: q('#subs'), subsWho: q('#subs .who'), subsTxt: q('#subs .txt'), skip: q('#subskip'), skipKey: q('#subskip .k1'), skipFill: q('#subskip .hold i'), hint: q('#hint'), controls: q('#controls'),
      scope: q('#scope'), ko: q('#ko'), bars: q('#bars'), fade: q('#fade') };
    for (let i = 0; i < 5; i++) el('div', 'seg', this.$.segs, '<div class="f"></div>');
    this.segF = [...this.$.segs.querySelectorAll('.f')];
    for (let i = 0; i < 4; i++) el('div', 'slot', this.$.slots);
    this.slotEls = [...this.$.slots.children];
    this.hitT = 0; this.hitKO = false; this.hitHead = false;
    this.dmgDirs = [];
    this.markers = new Set();
    this.subQueue = []; this.subT = 0; this.curSub = null; this.skipHold = 0; this.skipHolding = false; this.padHold = false;
    // the hint is also a button (mouse when the cursor is free, and touch)
    const sk = this.$.skip;
    sk.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.padTap = true; this.padHold = true; });
    window.addEventListener('pointerup', () => { this.padHold = false; });
    window.addEventListener('pointercancel', () => { this.padHold = false; });
    this.objective = null;
    this.tagPulseT = 0;
    this.lastMoney = -1;
    if (G.input.isTouch) {
      // the interaction prompt is the USE button, the weapon panel switches weapons
      q('#prompt .key').innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12M11 11.5V4a1.5 1.5 0 0 1 3 0v8M14 11.5V6a1.5 1.5 0 0 1 3 0v8c0 4-2.5 7-6 7-3 0-4.5-1.5-6-4l-1.6-3a1.4 1.4 0 0 1 2.4-1.5L8 15"/></svg>';
      const tapEl = (e, fn) => e.addEventListener('pointerdown', (ev) => { ev.preventDefault(); ev.stopPropagation(); e.classList.add('tap'); setTimeout(() => e.classList.remove('tap'), 140); fn(); });
      tapEl(this.$.prompt, () => G.input.touch?.tap('interact'));
      tapEl(q('#weapon'), () => { const W = G.weapons; if (!W || G.player?.inVehicle || G.cine) return; if (W.holstered) W.equip(W.cur || 'pistol'); else W.cycle(1); });
    }
    q('#ko-ad').onclick = () => G.events.emit('ko:ad');
    q('#ko-wake').onclick = () => G.events.emit('ko:wake');
    G.events.on('input:lock', () => this.$.hint.classList.add('off'));
    G.events.on('input:unlock', () => { if (!G.inMenu) this.$.hint.classList.remove('off'); });
    G.events.on('player:ko', () => { this.$.ko.classList.add('on'); G.input.exitLock(); q('#ko-ad').disabled = false; });
    G.events.on('player:revive', () => this.$.ko.classList.remove('on'));
    this.resize(); addEventListener('resize', () => this.resize());
    setTimeout(() => this.$.controls.classList.add('off'), 26000);
  }
  resize() {
    // one HUD scale for every screen: 1 at 1280x720, smaller on phones, larger on big monitors
    const touch = G.input?.isTouch;
    this.u = clamp(Math.min(innerWidth / 1280, innerHeight / 720), touch ? 0.66 : 0.6, 1.3);
    document.documentElement.style.setProperty('--u', this.u.toFixed(3));
    document.documentElement.classList.toggle('small', innerHeight < 500 || innerWidth < 760);
    const d = Math.min(touch ? 1.5 : 2, devicePixelRatio || 1); this.dpr = d; this.cv.width = Math.round(innerWidth * d); this.cv.height = Math.round(innerHeight * d);
    if (this._cu !== this.u.toFixed(2)) { this._cu = this.u.toFixed(2); this.buildCompass(); }
  }

  buildCompass() {
    const s = this.$.compass;
    this.pxPerDeg = 4.2 * (this.u || 1);
    const labels = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    let html = '';
    for (let rep = -1; rep <= 1; rep++) for (let d = 0; d < 360; d += 15) {
      const x = (d + rep * 360) * this.pxPerDeg;
      html += `<div class="tick ${d % 45 === 0 ? 'big' : ''}" style="left:${x}px"></div>`;
      if (labels[d] !== undefined) html += `<div class="lbl ${d % 90 === 0 ? 'card' : ''}" style="left:${x}px">${labels[d]}</div>`;
    }
    s.innerHTML = html;
    this.compassMarkers = el('div', null, s);
  }

  // ---------------------------------------------------------------- api
  toast(text, kind = '') {
    const t = el('div', 'toast ' + kind, this.$.toasts, touchText(text));
    while (this.$.toasts.children.length > 5) this.$.toasts.firstChild.remove();
    setTimeout(() => t.classList.add('out'), 3200); setTimeout(() => t.remove(), 3800);
  }
  banner(top, big, sub = '', dur = 4) {
    const b = this.$.banner;
    b.querySelector('.b1').textContent = top; b.querySelector('.b2').textContent = big; b.querySelector('.b3').textContent = touchText(sub);
    b.classList.remove('on'); void b.offsetWidth; b.classList.add('on');
    clearTimeout(this._bt); this._bt = setTimeout(() => b.classList.remove('on'), dur * 1000);
  }
  xp(text) { const f = el('div', 'xpf', this.$.xp, text); setTimeout(() => f.remove(), 1500); }
  hitmarker(head, ko) { this.hitT = 0.22; this.hitKO = !!ko; this.hitHead = !!head; G.audio?.play(ko ? 'hitKO' : 'hit', { vol: ko ? 0.7 : 0.45 }); }
  damageDir(a) { this.dmgDirs.push({ a, t: 1.2 }); if (this.dmgDirs.length > 6) this.dmgDirs.shift(); }
  addMarker(n) { this.markers.add(n); }
  removeMarker(n) { this.markers.delete(n); }
  tagPulse(n) { this.tagPulseT = 0.5; if (n) this.toast(`${n} enem${n > 1 ? 'ies' : 'y'} tagged`, 'xp'); }
  scope(k) { this.$.scope.style.opacity = k; }
  cinematic(on) { this.$.bars.classList.toggle('on', !!on); this.root.classList.toggle('cine', !!on); }
  fade(on) { this.$.fade.classList.toggle('on', !!on); }
  setObjective(o) { this.objective = o; }
  // group: lines of one conversation share a tag so it can be skipped as a whole
  say(who, text, dur, group = null) {
    this.subQueue.push({ who, text: touchText(text), dur: dur ?? Math.max(2.4, text.length * 0.06), group });
  }
  clearSubs() { this.subQueue.length = 0; this.subT = 0; this.curSub = null; this.$.subs.classList.remove('on'); G.audio?.stopVoice?.(); }
  // is any line of this conversation still showing or waiting?
  groupActive(g) { return (this.curSub && this.subT > 0 && this.curSub.group === g) || this.subQueue.some(s => s.group === g); }
  skipLine() {
    if (!this.curSub) return;
    this.subT = 0; this.curSub = null; this.$.subs.classList.remove('on');
    G.audio?.stopVoice?.();
  }
  skipGroup() {
    const g = this.curSub ? this.curSub.group : null;
    if (g !== null) for (let i = this.subQueue.length - 1; i >= 0; i--) if (this.subQueue[i].group === g) this.subQueue.splice(i, 1);
    this.skipLine();
  }
  _skipInput(dt) {
    const I = G.input, P = G.player;
    const active = this.curSub && this.subT > 0 && !G.inMenu && !P.dead;
    const cine = !!G.cine;
    this.$.skip.classList.toggle('on', !!active);
    if (!active) { this.skipHold = 0; this.skipHolding = false; this.padTap = false; return; }
    // in a cinematic the player can't move, so the usual keys are free to use
    const tap = I.hit('skip') || this.padTap || (cine && (I.hit('jump') || I.hit('interact') || I.mouse.leftPressed));
    const hold = I.down('skip') || this.padHold || (cine && (I.down('jump') || I.down('interact') || I.mouse.left));
    this.padTap = false;
    setT(this.$.skipKey, cine ? (I.isTouch ? 'TAP' : 'SPACE') : (I.isTouch ? 'TAP' : 'ENTER'));
    const shown = this.curSub.dur - this.subT;
    if (tap && shown > 0.2) { this.skipHolding = true; this.skipHold = 0; this.skipLine(); }
    if (!hold) this.skipHolding = false;
    if (this.skipHolding) {
      this.skipHold += dt;
      if (this.skipHold > 0.6) { this.skipHolding = false; this.skipHold = 0; this.skipGroup(); }
    } else this.skipHold = 0;
    setS(this.$.skipFill, 'transform', `scaleX(${Math.min(1, this.skipHold / 0.6).toFixed(2)})`);
  }
  hide(h) { this.root.classList.toggle('hidden', !!h); }

  // ---------------------------------------------------------------- per frame
  update(dt) {
    const P = G.player, W = G.weapons, $ = this.$;
    if (!P) return;
    const hintOff = P.dead || G.inMenu;
    if (hintOff !== this._hintOff) { this._hintOff = hintOff; $.hint.style.visibility = hintOff ? 'hidden' : ''; }
    // money / rank
    const eco = G.economy;
    if (eco) {
      if (eco.cash !== this.lastMoney) {
        if (this.lastMoney >= 0 && eco.cash > this.lastMoney) { $.moneyD.textContent = '+' + fmtMoney(eco.cash - this.lastMoney); $.moneyD.style.opacity = 1; clearTimeout(this._md); this._md = setTimeout(() => $.moneyD.style.opacity = 0, 1600); }
        this.lastMoney = eco.cash; setT($.money, fmtMoney(eco.cash));
      }
      setT($.rank, eco.rankName + ' · ' + eco.level);
      setS($.rankFill, 'width', (eco.levelProgress * 100).toFixed(1) + '%');
    }
    if (G.sky) setT($.clock, G.sky.timeString() + (G.sky.rain > 0.3 ? '  ·  RAIN' : ''));
    // health
    const seg = P.maxHealth / 5;
    for (let i = 0; i < 5; i++) setS(this.segF[i], 'transform', `scaleX(${clamp((P.health - i * seg) / seg, 0, 1).toFixed(3)})`);
    $.health.classList.toggle('low', P.health < 35);
    setT($.meds, 'x' + P.medkits);
    // vendetta
    const vo = (94.2 * (1 - P.vendetta)).toFixed(1);
    if ($.vendArc._o !== vo) { $.vendArc._o = vo; $.vendArc.setAttribute('stroke-dashoffset', vo); }
    $.vend.classList.toggle('ready', P.vendetta >= 1);
    // weapon (hidden at the wheel)
    $.weapon.classList.toggle('off', !!P.inVehicle);
    if (W && W.cur && !W.holstered) {
      const d = WEAPONS[W.cur], a = W.ammo[W.cur];
      setT($.wname, d.name);
      setT($.mag, P.vendettaActive > 0 ? '∞' : String(a.mag));
      setT($.res, '/ ' + a.reserve);
      $.ammo.classList.toggle('empty', a.mag === 0);
      this.slotEls.forEach((s, i) => s.classList.toggle('on', d.slot === i));
    } else { setT($.wname, W?.holstered ? (G.input.isTouch ? 'Holstered · tap to draw' : 'Holstered  [T]') : ''); setT($.mag, ''); setT($.res, ''); this.slotEls.forEach(s => s.classList.remove('on')); }
    const pet = `<span class="key">G</span> Petardo x${W?.petardos ?? 0}`;
    if ($.pet._h !== pet) { $.pet._h = pet; $.pet.innerHTML = pet; }
    // heat
    const heat = G.npcs?.heat || 0;
    $.heat.classList.toggle('on', heat > 0);
    $.heat.classList.toggle('flash', (G.npcs?.combatCount || 0) > 0);
    $.heatH.forEach((h, i) => h.classList.toggle('on', i < heat));
    // prompt
    const it = P.interact;
    const vehPrompt = !P.inVehicle && G.vehicles?.nearest;
    if (it && !P.dead) { $.prompt.classList.add('on'); setT($.promptT, it.text || 'Interact'); }
    else if (vehPrompt && !P.dead) { $.prompt.classList.add('on'); setT($.promptT, 'Drive ' + (vehPrompt.name || 'vehicle')); }
    else if (P.inVehicle) { $.prompt.classList.add('on'); setT($.promptT, 'Exit vehicle'); }
    else $.prompt.classList.remove('on');
    // subtitles (skippable)
    if (this.subT > 0) { this.subT -= G.rawDt; if (this.subT <= 0) { $.subs.classList.remove('on'); this.curSub = null; } }
    if (this.subT <= 0.0 && this.subQueue.length) {
      const s = this.subQueue.shift();
      $.subsWho.textContent = s.who ? s.who + ':' : ''; $.subsTxt.textContent = s.text;
      $.subs.classList.add('on'); this.subT = s.dur; this.curSub = s;
      G.audio?.voice(s.who, s.text);
    }
    this._skipInput(G.rawDt);
    this.compass();
    this.objectiveText();
    this.draw(dt);
  }

  compass() {
    const P = G.player;
    const heading = ((-P.yaw * 180 / Math.PI) % 360 + 360) % 360; // 0 = north (-z)
    const w = this.$.compass.parentElement.clientWidth;
    setS(this.$.compass, 'transform', `translateX(${(w / 2 - heading * this.pxPerDeg).toFixed(1)}px)`);
    // markers
    const mk = [];
    const add = (x, z, color, shape) => {
      const ang = Math.atan2(x - P.pos.x, -(z - P.pos.z)) * 180 / Math.PI; // 0 = north
      let a = ((ang % 360) + 360) % 360;
      let rel = a - heading; while (rel > 180) rel -= 360; while (rel < -180) rel += 360;
      if (Math.abs(rel) > 75) return;
      mk.push(`<svg class="mk" style="left:${((heading + rel) * this.pxPerDeg).toFixed(1)}px" viewBox="0 0 14 14">${shape === 'd' ? `<path d="M7 1L13 7L7 13L1 7Z" fill="${color}" stroke="#000" stroke-opacity=".4"/>` : shape === 'r' ? `<circle cx="7" cy="7" r="5" fill="none" stroke="${color}" stroke-width="2.2"/>` : `<path d="M7 13L1 3H13Z" fill="${color}" stroke="#000" stroke-opacity=".4"/>`}</svg>`);
    };
    const obj = this.objective;
    if (obj?.pos) add(obj.pos.x, obj.pos.z, '#f5d79b', 'v');
    if (G.waypoint) add(G.waypoint.x, G.waypoint.z, '#7bd0ff', 'v');
    for (const n of this.markers) if (!n.ko) add(n.pos.x, n.pos.z, '#ff5a4a', 'd');
    if (G.world) for (const id in G.world.outposts) {
      const o = G.world.outposts[id]; if (o.checkpoint) continue;
      const d = Math.hypot(o.x - P.pos.x, o.z - P.pos.z); if (d > 600) continue;
      add(o.x, o.z, G.outposts?.isLiberated(id) ? '#e8c27a' : '#d6374e', 'r');
    }
    const html = mk.join('');
    if (this.compassMarkers._h !== html) { this.compassMarkers._h = html; this.compassMarkers.innerHTML = html; }
  }

  objectiveText() {
    const o = this.objective, $ = this.$;
    if (!o) { setT($.oName, ''); setT($.oText, ''); setT($.oDist, ''); return; }
    setT($.oName, o.mission || '');
    if (o._raw !== o.text) { o._raw = o.text; o._txt = touchText(o.text || ''); }
    setT($.oText, o._txt);
    if (o.pos) { const d = Math.hypot(o.pos.x - G.player.pos.x, o.pos.z - G.player.pos.z); setT($.oDist, d > 15 ? Math.round(d) + ' m' : ''); } else setT($.oDist, o.sub || '');
  }

  worldToScreen(p, out) {
    _v.copy(p).project(G.camera);
    if (_v.z > 1) return null;
    out.x = (_v.x * 0.5 + 0.5) * this.cv.width; out.y = (-_v.y * 0.5 + 0.5) * this.cv.height;
    return out;
  }

  draw(dt) {
    // d: canvas pixels per HUD pixel (device pixel ratio x HUD scale)
    const g = this.g, W = this.cv.width, H = this.cv.height, d = this.dpr * this.u, P = G.player;
    g.clearRect(0, 0, W, H);
    const cx = W / 2, cy = H / 2;
    const hide = P.dead || G.inMenu || this.root.classList.contains('cine');
    if (hide) return;
    const S = { x: 0, y: 0 };
    // world markers: tagged enemies (detection-coloured)
    for (const n of this.markers) {
      if (n.ko || !n.char) continue;
      const hp = n.char.headPos(_v).add(new THREE.Vector3(0, 0.45, 0));
      if (!this.worldToScreen(hp, S)) continue;
      const dist = n.pos.distanceTo(P.pos);
      const s = clamp(14 - dist * 0.05, 7, 14) * d;
      const col = n.alert === 'combat' ? '#ff4b3e' : n.alert === 'calm' ? '#ffffff' : '#ffc040';
      g.fillStyle = col; g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 1.5 * d;
      g.beginPath(); g.moveTo(S.x, S.y + s); g.lineTo(S.x - s * 0.7, S.y); g.lineTo(S.x, S.y - s * 0.4); g.lineTo(S.x + s * 0.7, S.y); g.closePath(); g.fill(); g.stroke();
      if (n.aware > 0 && n.alert !== 'combat') { g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(S.x - 12 * d, S.y - 10 * d, 24 * d, 3 * d); g.fillStyle = '#ffc040'; g.fillRect(S.x - 12 * d, S.y - 10 * d, 24 * d * n.aware, 3 * d); }
    }
    // objective marker
    const o = this.objective;
    if (o?.pos) {
      const p = _v.set(o.pos.x, (o.pos.y ?? G.hm.heightAt(o.pos.x, o.pos.z)) + 2.2, o.pos.z);
      const dist = Math.hypot(o.pos.x - P.pos.x, o.pos.z - P.pos.z);
      let on = this.worldToScreen(p, S);
      if (on && (S.x < 50 * d || S.x > W - 50 * d || S.y < 70 * d || S.y > H - 90 * d)) on = false;
      let edgeA = null;
      if (!on) { // off-screen / behind: ride an ellipse around the screen edge, pointing the way
        const cs = p.clone().applyMatrix4(G.camera.matrixWorldInverse);
        edgeA = Math.atan2(-cs.y, cs.x);
        if (cs.z > 0 && Math.abs(cs.x) < 0.5) edgeA = Math.PI / 2; // straight behind: bottom centre
        // touch: ride a tighter ellipse, clear of the stick and the button arc
        const ex = G.input.isTouch ? W * 0.3 : W / 2 - 70 * d;
        S.x = W / 2 + Math.cos(edgeA) * ex; S.y = H / 2 + Math.sin(edgeA) * (H / 2 - 95 * d);
        S.y = Math.min(S.y, H - 130 * d);
      }
      S.x = clamp(S.x, 50 * d, W - 50 * d); S.y = clamp(S.y, 70 * d, H - 90 * d);
      if (edgeA !== null) {
        g.save(); g.translate(S.x + Math.cos(edgeA) * 22 * d, S.y + Math.sin(edgeA) * 22 * d); g.rotate(edgeA);
        g.fillStyle = 'rgba(245,215,155,.9)'; g.beginPath(); g.moveTo(8 * d, 0); g.lineTo(-4 * d, -6 * d); g.lineTo(-4 * d, 6 * d); g.closePath(); g.fill();
        g.restore();
      }
      const pulse = 1 + Math.sin(G.realTime * 4) * 0.08;
      g.save(); g.translate(S.x, S.y); g.scale(pulse * d, pulse * d);
      g.fillStyle = '#f5d79b'; g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(0, 10); g.lineTo(-9, -4); g.lineTo(-4, -10); g.lineTo(4, -10); g.lineTo(9, -4); g.closePath(); g.fill(); g.stroke();
      g.restore();
      g.font = `600 ${13 * d}px Barlow, sans-serif`; g.textAlign = 'center'; g.fillStyle = '#fff'; g.shadowColor = '#000'; g.shadowBlur = 4 * d;
      if (dist > 8) g.fillText(Math.round(dist) + ' m', S.x, S.y + 26 * d);
      if (o.label) g.fillText(o.label, S.x, S.y - 18 * d);
      g.shadowBlur = 0;
    }
    // extra markers (mission targets, loot)
    for (const m of G.worldMarkers || []) {
      if (m.hidden) continue;
      if (!this.worldToScreen(_v.set(m.x, m.y, m.z), S)) continue;
      const dist = Math.hypot(m.x - P.pos.x, m.z - P.pos.z); if (dist > (m.range || 80)) continue;
      g.fillStyle = m.color || '#e8c27a'; g.beginPath(); g.arc(S.x, S.y, 5 * d, 0, 6.28); g.fill();
      if (m.label && dist < 30) { g.font = `600 ${12 * d}px Barlow`; g.textAlign = 'center'; g.fillStyle = '#fff'; g.fillText(m.label, S.x, S.y - 10 * d); }
    }
    // detection arcs around the crosshair (enemies becoming aware)
    if (G.npcs) for (const n of G.npcs.list) {
      if (n.ko || !n.hostileToPlayer) continue;
      if (n.aware < 0.03 && n.alert !== 'combat') continue;
      const a = Math.atan2(n.pos.x - P.pos.x, n.pos.z - P.pos.z);
      const rel = -(a - Math.atan2(-Math.sin(P.yaw), -Math.cos(P.yaw)));
      const r = 70 * d;
      const k = n.alert === 'combat' ? 1 : n.aware;
      g.strokeStyle = n.alert === 'combat' ? 'rgba(255,75,62,.9)' : `rgba(255,${Math.floor(255 - k * 120)},${Math.floor(200 - k * 200)},${0.4 + k * 0.5})`;
      g.lineWidth = (3 + k * 3) * d;
      g.beginPath(); g.arc(cx, cy, r, rel - Math.PI / 2 - 0.22 * k - 0.05, rel - Math.PI / 2 + 0.22 * k + 0.05); g.stroke();
    }
    // damage direction
    for (let i = this.dmgDirs.length - 1; i >= 0; i--) {
      const q = this.dmgDirs[i]; q.t -= G.rawDt; if (q.t <= 0) { this.dmgDirs.splice(i, 1); continue; }
      g.strokeStyle = `rgba(255,40,30,${Math.min(1, q.t) * 0.8})`; g.lineWidth = 8 * d;
      g.beginPath(); g.arc(cx, cy, 110 * d, -q.a - Math.PI / 2 - 0.25, -q.a - Math.PI / 2 + 0.25); g.stroke();
    }
    // crosshair
    const Wp = G.weapons;
    if (Wp && !Wp.holstered && Wp.def && !(Wp.def.scope && Wp.aimK > 0.9) && !P.inVehicle && !G.vm.busy) {
      const sp = (Wp.def.spread * (1 - Wp.aimK) + Wp.spreadBloom * 0.02 + Math.hypot(P.vel.x, P.vel.z) * 0.002) * 900 * d + 4 * d;
      const a = 1 - Wp.aimK * 0.85;
      g.strokeStyle = `rgba(255,255,255,${0.85 * a})`; g.lineWidth = 2 * d; g.shadowColor = 'rgba(0,0,0,.8)'; g.shadowBlur = 2 * d;
      const L = 7 * d;
      g.beginPath();
      g.moveTo(cx - sp - L, cy); g.lineTo(cx - sp, cy); g.moveTo(cx + sp, cy); g.lineTo(cx + sp + L, cy);
      g.moveTo(cx, cy + sp); g.lineTo(cx, cy + sp + L);
      if (Wp.def.pellets === 1) { g.moveTo(cx, cy - sp - L); g.lineTo(cx, cy - sp); }
      g.stroke();
      g.fillStyle = `rgba(255,255,255,${0.9 * a})`; g.fillRect(cx - d, cy - d, 2 * d, 2 * d);
      g.shadowBlur = 0;
    } else if (!P.inVehicle) { g.fillStyle = 'rgba(255,255,255,.7)'; g.beginPath(); g.arc(cx, cy, 2 * d, 0, 6.28); g.fill(); }
    // hit marker
    if (this.hitT > 0) {
      this.hitT -= G.rawDt;
      const k = this.hitT / 0.22, s = (8 + (1 - k) * 4) * d, i0 = 4 * d;
      g.strokeStyle = this.hitKO ? `rgba(255,70,50,${k})` : this.hitHead ? `rgba(255,220,120,${k})` : `rgba(255,255,255,${k})`;
      g.lineWidth = (this.hitKO ? 3 : 2) * d;
      g.beginPath();
      for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { g.moveTo(cx + sx * i0, cy + sy * i0); g.lineTo(cx + sx * s, cy + sy * s); }
      g.stroke();
    }
    // tag pulse ring
    if (this.tagPulseT > 0) { this.tagPulseT -= G.rawDt; const k = 1 - this.tagPulseT / 0.5; g.strokeStyle = `rgba(255,255,255,${1 - k})`; g.lineWidth = 2 * d; g.beginPath(); g.arc(cx, cy, (20 + k * 160) * d, 0, 6.28); g.stroke(); }
    // breath meter underwater
    if (P.underwater || P.breath < 1) { g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(cx - 80 * d, H - 150 * d, 160 * d, 6 * d); g.fillStyle = P.breath < 0.25 ? '#ff4b3e' : '#7bd0ff'; g.fillRect(cx - 80 * d, H - 150 * d, 160 * d * P.breath, 6 * d); }
    // vehicle HUD
    if (P.inVehicle) {
      const v = P.inVehicle, tc = G.input.isTouch;
      // touch: speed sits bottom-centre, the pedals own the right corner
      const sx = tc ? cx : W - 40 * d, sy = tc ? H - 46 * d : H - 70 * d, bx = tc ? cx - 80 * d : W - 200 * d, by = tc ? H - 24 * d : H - 40 * d;
      g.font = `700 ${40 * d}px Oswald`; g.textAlign = tc ? 'center' : 'right'; g.fillStyle = '#fff'; g.shadowColor = '#000'; g.shadowBlur = 6 * d;
      g.fillText(Math.round(Math.abs(v.speedKmh || 0)), sx, sy);
      g.font = `600 ${13 * d}px Oswald`; g.fillStyle = 'rgba(255,255,255,.7)'; g.fillText('KM/H', sx + (tc ? 46 * d : 0), tc ? sy : H - 52 * d);
      if (v.health !== undefined) { g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(bx, by, 160 * d, 5 * d); g.fillStyle = v.health < 0.3 ? '#ff4b3e' : '#e8c27a'; g.fillRect(bx, by, 160 * d * Math.max(0, v.health), 5 * d); }
      if (v.radioName) { g.textAlign = 'center'; g.font = `600 ${14 * d}px Oswald`; g.fillStyle = 'rgba(245,215,155,.9)'; g.fillText('♪ ' + v.radioName, cx, tc ? H - 92 * d : H - 40 * d); }
      g.shadowBlur = 0;
    }
  }
}
