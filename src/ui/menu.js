// Pause menu: hand-painted island map (pan / zoom / waypoint / fast travel),
// jobs (story missions & contracts), arsenal (buy weapons, upgrades, supplies),
// family (rank, stats, relics) and settings. Only appears when the player
// leaves pointer-lock (Esc) or opens it with M / TAB — the game itself starts
// straight into gameplay.
import './menu.css';
import { G } from '../core/ctx.js';
import { clamp, fmtMoney } from '../core/math.js';
import { WEAPONS, SLOT_ORDER } from '../game/gundefs.js';
import { STORY } from '../game/missions.js';
import { RANKS } from '../game/economy.js';
import { WORLD_HALF, HM_N } from '../world/layout.js';

const PRICES = { pistol: 0, revolver: 1400, lupara: 0, smg: 3200, carbine: 2600, sniper: 4800, crossbow: 2200, launcher: 6500 };
const UPG = [
  { k: 'mag', name: 'Extended magazine', cost: (w) => 400 + w.mag * 30, apply: (u, w) => { u.mag = (u.mag || 0) + Math.max(1, Math.round(w.mag * 0.35)); }, max: 2, val: (u) => u.mag ? Math.ceil((u.mag) / 1) : 0 },
  { k: 'dmg', name: 'Match-grade barrel', cost: () => 900, apply: (u) => { u.dmg = (u.dmg || 1) + 0.18; }, max: 2, val: (u) => Math.round(((u.dmg || 1) - 1) / 0.18) },
];

export class Menu {
  constructor() {
    const m = this.el = document.createElement('div'); m.id = 'menu';
    m.innerHTML = `
      <div class="top"><div class="logo">OMERTÀ<small>ISLA PARAÍSO</small></div>
        <div class="tabs">${['map', 'jobs', 'arsenal', 'family', 'settings'].map(t => `<div class="tab" data-t="${t}">${t.toUpperCase()}</div>`).join('')}</div>
        <div class="cash"></div><button class="resume">RESUME ▶</button></div>
      <div class="body">
        <div class="pane" data-p="map"><div class="mapwrap"><canvas></canvas><div class="maptip">${G.input.isTouch ? 'Drag to pan · Pinch to zoom · Hold: waypoint · Tap a gold rose: fast travel' : 'Drag to pan · Wheel to zoom · Right-click: waypoint · Click a gold rose: fast travel'}</div></div><div class="mapside col"></div></div>
        <div class="pane" data-p="jobs"><div class="col story"></div><div class="col contracts"></div></div>
        <div class="pane" data-p="arsenal"><div class="col arsenal"></div><div class="col supplies" style="max-width:340px"></div></div>
        <div class="pane" data-p="family"><div class="col fam"></div><div class="col relics" style="max-width:420px"></div></div>
        <div class="pane" data-p="settings"><div class="col settings"></div></div>
      </div><div class="foot">ESC / CLICK RESUME TO RETURN · M MAP · TAB JOBS</div>`;
    if (G.input.isTouch) m.classList.add('touch');
    document.body.appendChild(m);
    this.tab = 'map';
    m.querySelectorAll('.tab').forEach(t => t.onclick = () => this.show(t.dataset.t));
    m.querySelector('.resume').onclick = () => this.close();
    this.map = { cv: m.querySelector('.mapwrap canvas'), zoom: 1.6, cx: -150, cz: 0, img: null };
    this._mapEvents();
    G.events.on('input:unlock', () => { if (!G.player?.dead && !G.inMenu && G.started && !this._suppress) this.open(); });
    addEventListener('keydown', (e) => {
      if (!this.isOpen) return;
      if (e.code === 'Escape' && performance.now() - this._openT > 350) { this.close(); return; }
      if (e.code === 'KeyM' && this.tab !== 'map') this.show('map');
      else if ((e.code === 'Tab' || e.code === 'KeyJ') && this.tab !== 'jobs') { e.preventDefault(); this.show('jobs'); }
    });
  }
  get isOpen() { return this.el.classList.contains('on'); }

  open(tab) {
    if (G.player?.dead) return;
    if (tab) this.tab = tab;
    G.inMenu = true; this._openT = performance.now();
    this.el.classList.add('on');
    G.input.exitLock();
    G.sdk.gameplayStop();
    G.ui.hide(true);
    this.show(this.tab);
    G.events.emit('menu:open');
  }
  close() {
    this.el.classList.remove('on');
    G.inMenu = false;
    G.ui.hide(false);
    G.input.requestLock();
    G.sdk.gameplayStart();
    G.events.emit('menu:close');
  }
  show(t) {
    this.tab = t;
    this.el.querySelectorAll('.tab').forEach(e => e.classList.toggle('on', e.dataset.t === t));
    this.el.querySelectorAll('.pane').forEach(e => e.classList.toggle('on', e.dataset.p === t));
    this.el.querySelector('.cash').textContent = fmtMoney(G.economy.cash);
    if (t === 'map') { const P = G.player.pos; this.map.cx = P.x; this.map.cz = P.z; this.drawMap(); this.mapSide(); }
    if (t === 'jobs') this.jobs();
    if (t === 'arsenal') this.arsenal();
    if (t === 'family') this.familyTab();
    if (t === 'settings') this.settings();
  }
  refresh() { if (this.isOpen) this.show(this.tab); }

  // ------------------------------------------------------------ map
  _bakeMap() {
    const hm = G.hm, N = HM_N, S = 1024;
    const c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d'), img = g.createImageData(S, S), d = img.data;
    const step = N / S;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const idx = Math.floor(j * step) * N + Math.floor(i * step);
      const h = hm.h[idx];
      let r, gg, b;
      if (h < 0) { const k = clamp(-h / 30, 0, 1); r = 40 - k * 25; gg = 140 - k * 80; b = 160 - k * 60; if (h > -1.5) { r += 40; gg += 40; b += 20; } }
      else {
        const sp = hm.splat ? [hm.splat[idx * 4] / 255, hm.splat[idx * 4 + 1] / 255, hm.splat[idx * 4 + 2] / 255, hm.splat[idx * 4 + 3] / 255] : [0, 0, 0, 0];
        r = 92 + h * 0.5; gg = 128 + h * 0.2; b = 70;
        r = r * (1 - sp[0]) + 222 * sp[0]; gg = gg * (1 - sp[0]) + 204 * sp[0]; b = b * (1 - sp[0]) + 150 * sp[0];
        r = r * (1 - sp[1] * 0.6) + 150 * sp[1] * 0.6; gg = gg * (1 - sp[1] * 0.6) + 120 * sp[1] * 0.6; b = b * (1 - sp[1] * 0.6) + 80 * sp[1] * 0.6;
        r = r * (1 - sp[2]) + 140 * sp[2]; gg = gg * (1 - sp[2]) + 130 * sp[2]; b = b * (1 - sp[2]) + 120 * sp[2];
        // hillshade
        const nx = hm.normals ? hm.normals[idx * 4] / 255 * 2 - 1 : 0, nz = hm.normals ? hm.normals[idx * 4 + 2] / 255 * 2 - 1 : 0;
        const sh = clamp(1 + (-nx * 0.7 - nz * 0.7) * 0.9, 0.55, 1.35);
        r *= sh; gg *= sh; b *= sh;
        if (hm.roadType && hm.roadType[idx]) { r = 236; gg = 222; b = 190; }
      }
      const o = (j * S + i) * 4; d[o] = r; d[o + 1] = gg; d[o + 2] = b; d[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    // paper grain
    g.globalAlpha = 0.06; for (let k = 0; k < 4000; k++) { g.fillStyle = Math.random() < 0.5 ? '#000' : '#fff'; g.fillRect(Math.random() * S, Math.random() * S, 2, 2); }
    g.globalAlpha = 1;
    this.map.img = c;
  }
  _w2m(x, z) { const M = this.map, cv = M.cv, s = M.zoom * cv.height / (WORLD_HALF * 2); return [cv.width / 2 + (x - M.cx) * s, cv.height / 2 + (z - M.cz) * s]; }
  _m2w(px, py) { const M = this.map, cv = M.cv, s = M.zoom * cv.height / (WORLD_HALF * 2); return [M.cx + (px - cv.width / 2) / s, M.cz + (py - cv.height / 2) / s]; }
  _mapEvents() {
    const cv = this.map.cv; let drag = null, moved = false;
    cv.addEventListener('mousedown', (e) => { drag = { x: e.clientX, y: e.clientY, cx: this.map.cx, cz: this.map.cz }; moved = false; });
    addEventListener('mousemove', (e) => {
      if (!drag) { this._hover(e); return; }
      const s = this.map.zoom * cv.height / (WORLD_HALF * 2) / devicePixelRatio;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 4) moved = true;
      this.map.cx = drag.cx - dx / s; this.map.cz = drag.cz - dy / s; this.drawMap();
    });
    addEventListener('mouseup', (e) => { if (drag && !moved && e.button === 0) this._click(e); drag = null; });
    cv.addEventListener('wheel', (e) => { e.preventDefault(); this.map.zoom = clamp(this.map.zoom * (e.deltaY > 0 ? 0.87 : 1.15), 0.9, 8); this.drawMap(); }, { passive: false });
    cv.addEventListener('contextmenu', (e) => { e.preventDefault(); this._waypointAt(e.clientX, e.clientY); });
    // fingers: drag to pan, pinch to zoom, tap a rose to travel, hold for a waypoint.
    // preventDefault on pointerdown also stops the copy-cat mouse events a tap would send.
    const tp = new Map(); let start = null, pinch = null, hold = 0, tmoved = false;
    const pan = (x, y) => {
      const s = this.map.zoom * cv.height / (WORLD_HALF * 2) / devicePixelRatio;
      this.map.cx = start.cx - (x - start.x) / s; this.map.cz = start.cz - (y - start.y) / s; this.drawMap();
    };
    cv.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      e.preventDefault();
      tp.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (tp.size === 1) {
        start = { x: e.clientX, y: e.clientY, cx: this.map.cx, cz: this.map.cz, t: performance.now() }; tmoved = false;
        clearTimeout(hold); hold = setTimeout(() => { if (!tmoved && tp.size === 1) { tmoved = true; this._waypointAt(start.x, start.y); navigator.vibrate?.(20); } }, 520);
      } else if (tp.size === 2) {
        clearTimeout(hold); tmoved = true;
        const [a, b] = [...tp.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, zoom: this.map.zoom };
      }
    });
    cv.addEventListener('pointermove', (e) => {
      const p = tp.get(e.pointerId); if (!p) return;
      p.x = e.clientX; p.y = e.clientY;
      if (tp.size >= 2 && pinch) { const [a, b] = [...tp.values()]; this.map.zoom = clamp(pinch.zoom * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d, 0.9, 8); this.drawMap(); return; }
      if (!start) return;
      if (Math.abs(p.x - start.x) + Math.abs(p.y - start.y) > 10) { tmoved = true; clearTimeout(hold); }
      if (tmoved) pan(p.x, p.y);
    });
    const end = (e) => {
      if (!tp.has(e.pointerId)) return;
      tp.delete(e.pointerId); clearTimeout(hold);
      if (tp.size === 0) { if (!tmoved && start && performance.now() - start.t < 520) this._click(e); start = null; pinch = null; }
      else if (tp.size === 1) { const [a] = [...tp.values()]; start = { x: a.x, y: a.y, cx: this.map.cx, cz: this.map.cz, t: 0 }; pinch = null; }
    };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  }
  _waypointAt(cx, cy) {
    const cv = this.map.cv, r = cv.getBoundingClientRect(), [x, z] = this._m2w((cx - r.left) * devicePixelRatio, (cy - r.top) * devicePixelRatio);
    G.waypoint = G.waypoint && Math.hypot(G.waypoint.x - x, G.waypoint.z - z) < 30 ? null : { x, z };
    this.drawMap();
  }
  _pick(e) {
    const r = this.map.cv.getBoundingClientRect();
    const px = (e.clientX - r.left) * devicePixelRatio, py = (e.clientY - r.top) * devicePixelRatio;
    let best = null, bd = (G.input.isTouch ? 34 : 22) * devicePixelRatio; // a fingertip is wider than a cursor
    for (const f of this._icons || []) { const d = Math.hypot(f.px - px, f.py - py); if (d < bd) { bd = d; best = f; } }
    return best;
  }
  _hover(e) { if (!this.isOpen || this.tab !== 'map') return; const f = this._pick(e); this.map.cv.style.cursor = f?.travel ? 'pointer' : 'grab'; if (f !== this._hov) { this._hov = f; this.drawMap(); } }
  _click(e) {
    const f = this._pick(e);
    if (f?.travel) this.fastTravel(f);
  }
  fastTravel(f) {
    const P = G.player;
    if (P.inVehicle) G.vehicles.exit(P.inVehicle, true);
    if ((G.npcs.heat || 0) >= 2) { G.ui.toast('Too hot to travel — lose the heat first.', 'warn'); return; }
    G.ui.fade(true);
    this.close();
    setTimeout(() => {
      P.spawn(f.x, f.z, P.yaw);
      G.npcs.clearHeat();
      G.ui.fade(false);
      G.ui.toast('Fast travelled to ' + f.name, 'info');
    }, 700);
  }
  drawMap() {
    const M = this.map, cv = M.cv;
    if (!M.img) this._bakeMap();
    const w = cv.clientWidth * devicePixelRatio, h = cv.clientHeight * devicePixelRatio;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const g = cv.getContext('2d');
    g.fillStyle = '#0f3c64'; g.fillRect(0, 0, w, h);
    const [x0, y0] = this._w2m(-WORLD_HALF, -WORLD_HALF), [x1, y1] = this._w2m(WORLD_HALF, WORLD_HALF);
    g.imageSmoothingEnabled = true; g.drawImage(M.img, x0, y0, x1 - x0, y1 - y0);
    const dpr = devicePixelRatio;
    this._icons = [];
    const label = (txt, x, y, col = '#fff', size = 12) => { g.font = `600 ${size * dpr}px Oswald, sans-serif`; g.textAlign = 'center'; g.fillStyle = 'rgba(0,0,0,.6)'; g.fillText(txt, x + dpr, y + dpr); g.fillStyle = col; g.fillText(txt, x, y); };
    // outposts
    const W = G.world;
    for (const id in W.outposts) {
      const o = W.outposts[id], [px, py] = this._w2m(o.x, o.z), lib = G.outposts.isLiberated(id);
      const r = (o.checkpoint ? 6 : 10) * dpr;
      g.beginPath(); g.arc(px, py, r, 0, 7); g.fillStyle = lib ? 'rgba(232,194,122,.9)' : 'rgba(214,55,78,.9)'; g.fill(); g.lineWidth = 2 * dpr; g.strokeStyle = '#1a0f08'; g.stroke();
      g.fillStyle = '#1a0f08'; g.font = `700 ${(o.checkpoint ? 8 : 11) * dpr}px Oswald`; g.textAlign = 'center'; g.fillText(lib ? '✿' : '§', px, py + 4 * dpr);
      if (!o.checkpoint && M.zoom > 1.2 || this._hov?.id === id) label(o.name + (lib ? '' : `  · Lv ${o.level}`), px, py - r - 5 * dpr, lib ? '#f5d79b' : '#ffb0a8');
      if (lib && !o.checkpoint) this._icons.push({ id, px, py, travel: true, x: o.x + 6, z: o.z + 6, name: o.name });
    }
    for (const s of W.safehouses) { const x = s.spawn?.[0] ?? s.x, z = s.spawn?.[2] ?? s.z; const [px, py] = this._w2m(x, z); g.fillStyle = '#7bd0ff'; g.beginPath(); g.arc(px, py, 9 * dpr, 0, 7); g.fill(); label('VILLA VALENTI', px, py - 14 * dpr, '#bfe6ff'); this._icons.push({ id: 'villa', px, py, travel: true, x, z, name: s.name }); }
    { const [px, py] = this._w2m(-440, 360); label('PUERTO PARAÍSO', px, py, '#fff', 15); this._icons.push({ id: 'town', px, py: py + 10, travel: true, x: -440, z: 360, name: 'Puerto Paraíso' }); }
    // objective & waypoint
    const ob = G.ui.objective;
    if (ob?.pos) { const [px, py] = this._w2m(ob.pos.x, ob.pos.z); g.fillStyle = '#f5d79b'; g.beginPath(); g.moveTo(px, py + 10 * dpr); g.lineTo(px - 8 * dpr, py - 4 * dpr); g.lineTo(px + 8 * dpr, py - 4 * dpr); g.fill(); label(ob.label || 'Objective', px, py - 10 * dpr, '#f5d79b'); }
    if (G.waypoint) { const [px, py] = this._w2m(G.waypoint.x, G.waypoint.z); g.strokeStyle = '#7bd0ff'; g.lineWidth = 3 * dpr; g.beginPath(); g.arc(px, py, 8 * dpr, 0, 7); g.stroke(); }
    // found relics hints (unfound show as faint "?")
    for (const s of G.collectibles.spots) if (!G.collectibles.foundIds.has(s.id) && M.zoom > 2.5) { const [px, py] = this._w2m(s.x, s.z); label('?', px, py, 'rgba(245,215,155,.55)', 13); }
    // player arrow
    const P = G.player, [px, py] = this._w2m(P.pos.x, P.pos.z);
    g.save(); g.translate(px, py); g.rotate(-P.yaw); g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 2 * dpr;
    g.beginPath(); g.moveTo(0, -12 * dpr); g.lineTo(8 * dpr, 9 * dpr); g.lineTo(0, 4 * dpr); g.lineTo(-8 * dpr, 9 * dpr); g.closePath(); g.fill(); g.stroke(); g.restore();
    if (this._hov?.travel && !G.input.isTouch) label('Click: fast travel to ' + this._hov.name, this._hov.px, this._hov.py + 26 * dpr, '#7bd0ff', 13);
  }
  mapSide() {
    const el = this.el.querySelector('.mapside');
    const lib = G.outposts.count, tot = G.outposts.total;
    el.innerHTML = `<h2>The island</h2>
      <div class="kv"><span>Outposts liberated</span><span>${lib} / ${tot}</span></div>
      <div class="kv"><span>Checkpoints</span><span>${[...G.outposts.liberated].filter(id => G.world.outposts[id].checkpoint).length} / ${Object.values(G.world.outposts).filter(o => o.checkpoint).length}</span></div>
      <div class="kv"><span>Family relics</span><span>${G.collectibles.foundIds.size} / ${G.collectibles.total}</span></div>
      <div class="kv"><span>Story</span><span>${Math.round(G.missions.progress * 100)}%</span></div>
      <h2 style="margin-top:22px">Legend</h2><div class="legend">
      <div><i style="background:#d6374e"></i>Serpent outpost / checkpoint</div><div><i style="background:#e8c27a"></i>Liberated — fast travel</div>
      <div><i style="background:#7bd0ff"></i>Villa Valenti (safehouse)</div><div><i style="background:#f5d79b;border-radius:0"></i>Current objective</div>
      <div><i style="border:2px solid #7bd0ff"></i>Your waypoint</div></div>`;
  }

  // ------------------------------------------------------------ jobs
  jobs() {
    const M = G.missions, cur = M.run;
    const st = this.el.querySelector('.story'), co = this.el.querySelector('.contracts');
    let html = '<h2>The story</h2>';
    STORY.forEach((m, i) => {
      const done = M.done.has(m.id), isCur = cur?.def.id === m.id, next = M.nextStory?.id === m.id;
      html += `<div class="card ${done ? 'done' : ''} ${isCur ? 'cur' : ''}"><div class="t">${i + 1}. ${m.name}${done ? '  ✓' : ''}</div><div class="d">${done || next || isCur ? m.brief : 'Locked — finish the previous mission.'}</div>
        ${!done && (next || isCur) ? `<div class="r">Reward: ${fmtMoney(m.reward.cash)} · ${m.reward.xp} respect${m.reward.weapon ? ' · ' + WEAPONS[m.reward.weapon].name : ''}</div>` : ''}
        ${isCur ? `<div class="r">▶ ${cur.def.steps[cur.i]?.text || ''}</div><button class="btn2 red" data-a="abandon">Abandon</button>` : ''}
        ${next && !cur ? `<div class="r">Given by ${m.who} at Villa Valenti</div><button class="btn2" data-a="wp" data-id="${m.id}">Set waypoint</button>${i > 0 ? `<button class="btn2" data-a="go" data-id="${m.id}">Start now</button>` : `<button class="btn2" data-a="go" data-id="${m.id}">Start</button>`}` : ''}</div>`;
    });
    st.innerHTML = html;
    let ch = '<h2>Contracts</h2>';
    M.contracts.forEach((c, i) => {
      ch += `<div class="card"><div class="t">${c.title}</div><div class="d">${c.desc}</div><div class="r">${fmtMoney(c.reward)} · ${c.xp} respect</div><button class="btn2" data-a="contract" data-i="${i}" ${cur ? 'disabled' : ''}>Take the job</button></div>`;
    });
    ch += `<button class="btn2" data-a="refresh">New contracts</button><div class="d" style="margin-top:14px;color:rgba(255,255,255,.5)">Contracts completed: ${M.contractsDone}</div>`;
    co.innerHTML = ch;
    this.el.querySelectorAll('.pane[data-p=jobs] [data-a]').forEach(b => b.onclick = () => {
      const a = b.dataset.a;
      if (a === 'abandon') { M.abandon(); this.jobs(); }
      if (a === 'go') { this.close(); M.startStory(b.dataset.id); }
      if (a === 'wp') { const g = M.family[STORY.find(s => s.id === b.dataset.id).giver || 'rosa']; const v = G.world.safehouses[0]; G.waypoint = g ? { x: g.pos.x, z: g.pos.z } : { x: v.spawn[0], z: v.spawn[2] }; G.ui.toast('Waypoint set: Villa Valenti', 'info'); }
      if (a === 'contract') { this.close(); M.startContract(+b.dataset.i); }
      if (a === 'refresh') { M.refreshContracts(); this.jobs(); }
    });
  }

  // ------------------------------------------------------------ arsenal
  arsenal() {
    const Wp = G.weapons, E = G.economy;
    const el = this.el.querySelector('.arsenal');
    const maxDmg = 120, maxRpm = 700, maxRange = 160;
    let html = '<h2>Weapons</h2><div class="wgrid">';
    for (const slot of SLOT_ORDER) for (const id of slot) {
      const w = WEAPONS[id], own = !!Wp.owned[id], u = Wp.upgrades[id] || {};
      const price = PRICES[id] ?? 1000;
      const stat = (n, v, m) => `<div class="stat"><b>${n}</b><div class="bar"><i style="width:${clamp(v / m, 0.04, 1) * 100}%"></i></div></div>`;
      html += `<div class="wcard ${own ? 'own' : ''}"><div class="ws">Slot ${w.slot + 1} · ${w.ammoName || ''}</div><div class="wn">${w.name}</div>
        ${stat('Damage', w.dmg * (w.pellets || 1) * (u.dmg || 1), maxDmg)}${stat('Fire rate', w.rpm, maxRpm)}${stat('Range', w.range, maxRange)}${stat('Magazine', Wp.magSize(id), 40)}
        ${own ? `<button class="btn2" data-a="equip" data-id="${id}">Equip</button>` + UPG.map(up => { const lvl = up.val(u); const c = up.cost(w); return `<button class="btn2" data-a="upg" data-id="${id}" data-k="${up.k}" ${lvl >= up.max || E.cash < c ? 'disabled' : ''}>${up.name} ${'●'.repeat(lvl)}${'○'.repeat(up.max - lvl)} ${lvl >= up.max ? '' : fmtMoney(c)}</button>`; }).join('')
          : `<button class="btn2" data-a="buy" data-id="${id}" ${E.cash < price ? 'disabled' : ''}>Buy ${fmtMoney(price)}</button>`}</div>`;
    }
    html += '</div>';
    el.innerHTML = html;
    const sup = this.el.querySelector('.supplies'), P = G.player;
    const items = [
      { k: 'ammo', name: 'Ammunition — refill all', price: 250, can: true },
      { k: 'med', name: `Med kit (${P.medkits}/${P.maxMedkits})`, price: 150, can: P.medkits < P.maxMedkits },
      { k: 'pet', name: `Petardo (${Wp.petardos}/${Wp.maxPetardos})`, price: 120, can: Wp.petardos < Wp.maxPetardos },
    ];
    sup.innerHTML = '<h2>Supplies</h2>' + items.map(it => `<div class="card"><div class="t">${it.name}</div><button class="btn2" data-a="sup" data-k="${it.k}" ${!it.can || E.cash < it.price ? 'disabled' : ''}>${fmtMoney(it.price)}</button></div>`).join('')
      + `<div class="d" style="margin-top:12px;color:rgba(255,255,255,.55);font-size:13px">Lucia delivers anywhere on the island. Upgrades apply instantly.</div>`;
    this.el.querySelectorAll('.pane[data-p=arsenal] [data-a]').forEach(b => b.onclick = () => {
      const a = b.dataset.a, id = b.dataset.id;
      if (a === 'buy' && E.spend(PRICES[id])) { Wp.give(id); G.ui.toast('Bought ' + WEAPONS[id].name, 'pickup'); }
      if (a === 'equip') { this.close(); Wp.equip(id); }
      if (a === 'upg') { const up = UPG.find(q => q.k === b.dataset.k); const w = WEAPONS[id]; if (E.spend(up.cost(w))) { Wp.upgrades[id] ||= {}; up.apply(Wp.upgrades[id], w); G.ui.toast(up.name + ' fitted to ' + w.name, 'pickup'); } }
      if (a === 'sup') {
        const k = b.dataset.k, it = items.find(q => q.k === k);
        if (E.spend(it.price)) { if (k === 'ammo') { for (const wid in Wp.owned) Wp.ammo[wid].reserve = WEAPONS[wid].reserve; } if (k === 'med') P.medkits++; if (k === 'pet') Wp.petardos++; }
      }
      G.save?.dirty();
      this.arsenal(); this.el.querySelector('.cash').textContent = fmtMoney(E.cash);
    });
  }

  // ------------------------------------------------------------ family
  familyTab() {
    const E = G.economy, P = G.player, st = P.stats;
    const next = RANKS[E.rankIdx + 1];
    this.el.querySelector('.fam').innerHTML = `<h2>Luca Valenti</h2><div class="big">${E.rankName.toUpperCase()}</div>
      <div class="d" style="margin-bottom:16px;color:rgba(255,255,255,.6)">Level ${E.level} · ${E.totalXp} respect${next ? ` · next rank ${next.name} at ${next.xp}` : ''}</div>
      ${RANKS.map((r, i) => `<div class="kv"><span>${i <= E.rankIdx ? '✿' : '○'}  ${r.name}</span><span>${r.perk || ''}</span></div>`).join('')}
      <h2 style="margin-top:22px">Record</h2>
      <div class="kv"><span>Enemies knocked out</span><span>${st.kos}</span></div><div class="kv"><span>Takedowns</span><span>${st.takedowns}</span></div>
      <div class="kv"><span>Headshots</span><span>${st.headshots}</span></div><div class="kv"><span>Outposts liberated</span><span>${G.outposts.count}</span></div>
      <div class="kv"><span>Distance travelled</span><span>${(st.distance / 1000).toFixed(1)} km</span></div>`;
    const C = G.collectibles;
    this.el.querySelector('.relics').innerHTML = `<h2>Family relics ${C.foundIds.size} / ${C.total}</h2><div>${C.spots.map(s => `<span class="relic ${C.foundIds.has(s.id) ? 'on' : ''}" title="${C.foundIds.has(s.id) ? s.name : '???'}">${C.foundIds.has(s.id) ? '✦' : '?'}</span>`).join('')}</div>
      ${C.spots.filter(s => C.foundIds.has(s.id)).map(s => `<div class="card"><div class="t">${s.name}</div><div class="d">${s.text}</div></div>`).join('') || '<div class="d" style="color:rgba(255,255,255,.5)">Golden glints around the island mark lost Valenti heirlooms.</div>'}`;
  }

  // ------------------------------------------------------------ settings
  settings() {
    const S = G.settings, el = this.el.querySelector('.settings');
    const rng = (k, name, min, max, step, fmt = (v) => v) => `<div class="set"><label>${name}</label><input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${S[k]}"><span class="val">${fmt(S[k])}</span></div>`;
    const chk = (k, name) => `<div class="set"><label>${name}</label><input type="checkbox" data-k="${k}" ${S[k] ? 'checked' : ''}></div>`;
    const diff = G.save.data?.difficulty || 'normal';
    const touch = G.input.isTouch;
    el.innerHTML = `<h2>Controls</h2>${rng('sensitivity', touch ? 'Look sensitivity' : 'Mouse sensitivity', 0.2, 3, 0.05, v => (+v).toFixed(2))}${chk('invertY', 'Invert Y')}${touch ? chk('aimAssist', 'Aim assist') : ''}
      <h2 style="margin-top:20px">Audio</h2>${rng('master', 'Master volume', 0, 1, 0.05, v => Math.round(v * 100))}${rng('music', 'Music', 0, 1, 0.05, v => Math.round(v * 100))}${rng('sfx', 'Effects', 0, 1, 0.05, v => Math.round(v * 100))}
      <h2 style="margin-top:20px">Video</h2>${rng('fov', 'Field of view', 60, 100, 1)}${rng('headBob', 'Head bob', 0, 1, 0.1)}${chk('motionBlur', 'Speed blur')}
      <div class="set"><label>Graphics quality</label><select data-q><option value="mobile">Mobile (fastest)</option><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="ultra">Ultra</option></select></div>
      <h2 style="margin-top:20px">Game</h2><div class="set"><label>Difficulty</label><select data-d><option value="easy">Easy</option><option value="normal">Normal</option><option value="hard">Hard</option></select></div>
      <div class="set"><label>Progress</label><button class="btn2 red" data-reset>Reset all progress</button></div>`;
    el.querySelector('[data-q]').value = G.R.qualityName in { mobile: 1, low: 1, medium: 1, high: 1, ultra: 1 } ? G.R.qualityName : 'high';
    el.querySelector('[data-d]').value = diff;
    el.querySelectorAll('input[type=range]').forEach(i => i.oninput = () => { const k = i.dataset.k; S[k] = +i.value; i.nextElementSibling.textContent = k === 'sensitivity' ? (+i.value).toFixed(2) : ['master', 'music', 'sfx'].includes(k) ? Math.round(i.value * 100) : i.value; G.audio?.applyVolumes(); G.save.dirty(); });
    el.querySelectorAll('input[type=checkbox]').forEach(i => i.onchange = () => { S[i.dataset.k] = i.checked; G.save.dirty(); });
    el.querySelector('[data-q]').onchange = (e) => { S.quality = e.target.value; G.R.setQuality(e.target.value); G.save.dirty(); };
    el.querySelector('[data-d]').onchange = (e) => { G.save.data ||= {}; G.save.data.difficulty = e.target.value; G.save.dirty(); };
    const rb = el.querySelector('[data-reset]');
    rb.onclick = () => { // two-step confirm, no browser dialog
      if (rb.dataset.armed) { G.save.reset(); return; }
      rb.dataset.armed = '1'; const t = rb.textContent; rb.textContent = (touch ? 'Tap' : 'Click') + ' again to erase everything';
      setTimeout(() => { delete rb.dataset.armed; rb.textContent = t; }, 4000);
    };
  }
}
