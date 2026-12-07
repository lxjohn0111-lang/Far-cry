// Progression: cash, respect (XP) & family ranks, persistent save (CrazyGames
// data module with localStorage fallback) and island collectibles.
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { fmtMoney } from '../core/math.js';

export const RANKS = [
  { name: 'Picciotto', xp: 0, perk: null },
  { name: 'Soldato', xp: 600, perk: '+1 med kit capacity' },
  { name: 'Sgarrista', xp: 1600, perk: 'Petardo pouch +2' },
  { name: 'Capodecina', xp: 3200, perk: 'Faster health regen' },
  { name: 'Caporegime', xp: 5600, perk: 'Tag range +50%' },
  { name: 'Consigliere', xp: 8800, perk: 'VENDETTA charges faster' },
  { name: 'Sottocapo', xp: 13000, perk: '+20% cash from loot' },
  { name: 'Don', xp: 19000, perk: 'Respect of the whole island' },
];
const LEVEL_XP = (l) => 260 + l * 140;

export class Economy {
  constructor() {
    this.cash = 250; this.xp = 0; this.totalXp = 0; this.level = 1;
    this.rankIdx = 0;
  }
  get rank() { return RANKS[this.rankIdx]; }
  get rankName() { return RANKS[this.rankIdx].name; }
  get levelProgress() { return Math.min(1, this.xp / LEVEL_XP(this.level)); }
  addCash(v, reason, quiet) {
    if (this.rankIdx >= 6 && !reason) v = Math.round(v * 1.2);
    this.cash += v;
    if (reason && !quiet) G.ui?.toast(`${reason}  <b>+${fmtMoney(v)}</b>`, 'pickup');
    G.save?.dirty();
  }
  spend(v) { if (this.cash < v) return false; this.cash -= v; G.audio?.play('buy'); G.save?.dirty(); return true; }
  addXP(v, reason) {
    if (v <= 0) return;
    this.xp += v; this.totalXp += v;
    if (reason) G.ui?.xp(`+${v} RESPECT  ·  ${reason}`);
    while (this.xp >= LEVEL_XP(this.level)) {
      this.xp -= LEVEL_XP(this.level); this.level++;
      G.audio?.play('levelup');
      G.player.maxHealth = 100 + Math.min(50, (this.level - 1) * 3);
    }
    let r = 0; for (let i = 0; i < RANKS.length; i++) if (this.totalXp >= RANKS[i].xp) r = i;
    if (r > this.rankIdx) {
      this.rankIdx = r;
      G.ui?.banner('PROMOTED', RANKS[r].name.toUpperCase(), RANKS[r].perk ? 'Perk unlocked: ' + RANKS[r].perk : '', 5);
      G.audio?.play('promotion');
      G.sdk?.happytime();
      this.applyPerks();
    }
    G.save?.dirty();
  }
  applyPerks() {
    const r = this.rankIdx, P = G.player, W = G.weapons;
    if (P) P.maxMedkits = 4 + (r >= 1 ? 1 : 0);
    if (W) W.maxPetardos = 5 + (r >= 2 ? 2 : 0);
    if (P) P.regenMul = r >= 3 ? 1.8 : 1;
    if (P) P.tagRange = r >= 4 ? 1.5 : 1;
    if (P) P.vendettaMul = r >= 5 ? 1.5 : 1;
  }
}

// ------------------------------------------------------------------ save
const KEY = 'omerta_save_v1';
export class Save {
  constructor() {
    this.data = null; this._dirty = false; this.t = 0;
  }
  load() {
    try { const s = G.sdk.getItem(KEY); this.data = s ? JSON.parse(s) : null; } catch { this.data = null; }
    return this.data;
  }
  dirty() { this._dirty = true; }
  update(dt) { this.t += dt; if (this._dirty && this.t > 8) this.write(); }
  write() {
    if (!G.player || G.player.dead) return;
    this.t = 0; this._dirty = false;
    const E = G.economy, W = G.weapons, P = G.player;
    const d = {
      v: 1, cash: E.cash, xp: E.xp, totalXp: E.totalXp, level: E.level, rankIdx: E.rankIdx,
      owned: W.owned, ammo: W.ammo, upgrades: W.upgrades, petardos: W.petardos,
      medkits: P.medkits, stats: P.stats,
      liberated: [...G.outposts.liberated], missions: G.missions.serialize(),
      relics: [...G.collectibles.foundIds], tod: G.sky.tod, settings: G.settings,
      pos: P.inVehicle ? null : [P.pos.x, P.pos.y, P.pos.z, P.yaw],
      difficulty: this.data?.difficulty || 'normal', cars: G.vehicles?.garage || [],
    };
    this.data = d;
    try { G.sdk.setItem(KEY, JSON.stringify(d)); } catch (e) { console.warn('save failed', e); }
  }
  apply() {
    const d = this.data; if (!d) return false;
    const E = G.economy, W = G.weapons, P = G.player;
    Object.assign(E, { cash: d.cash ?? E.cash, xp: d.xp || 0, totalXp: d.totalXp || 0, level: d.level || 1, rankIdx: d.rankIdx || 0 });
    if (d.owned) W.owned = d.owned;
    if (d.ammo) for (const k in d.ammo) if (W.ammo[k]) Object.assign(W.ammo[k], d.ammo[k]);
    if (d.upgrades) W.upgrades = d.upgrades;
    W.petardos = d.petardos ?? W.petardos;
    P.medkits = d.medkits ?? P.medkits;
    if (d.stats) Object.assign(P.stats, d.stats);
    if (d.liberated) for (const id of d.liberated) G.outposts.liberated.add(id);
    if (d.relics) for (const id of d.relics) G.collectibles.foundIds.add(id);
    if (d.settings) Object.assign(G.settings, d.settings);
    if (typeof d.tod === 'number') G.sky.tod = d.tod;
    if (d.cars && G.vehicles) G.vehicles.garage = d.cars;
    E.applyPerks();
    P.maxHealth = 100 + Math.min(50, (E.level - 1) * 3); P.health = P.maxHealth;
    return true;
  }
  reset() { G.sdk.removeItem(KEY); location.reload(); }
}

// ------------------------------------------------------------------ collectibles
// "Reliquie della Famiglia": golden heirlooms hidden around the island, each
// with a little story. Finding all of them unlocks the golden revolver skin.
const RELICS = [
  ['Nonna\'s Rosary', 'Lost when the Serpent burned the chapel. She never stopped praying for this family.'],
  ['The First Coin', 'Grandfather Valenti\'s first honest dollar, earned unloading sugar at the docks.'],
  ['Pocket Watch', 'Stopped at 4:12 — the minute Papà signed the peace with Marchetti. It didn\'t last.'],
  ['Wedding Ring', 'Uncle Sal threw it into the sea. The sea, apparently, threw it back.'],
  ['Silver Lighter', 'Engraved: "Per Luca — non dimenticare mai." Never forget.'],
  ['Opera Ticket', 'La Traviata, 1958. The night the family moved to the island.'],
  ['Brass Key', 'Opens nothing anyone remembers. Papà carried it every day of his life.'],
  ['Family Photo', 'Six Valentis on the pier. Only three of them are still on the island.'],
  ['Gold Cufflink', 'Its twin is on your wrist right now.'],
  ['Recipe Card', 'Mamma\'s cannoli. The ink is smudged where the ricotta goes.'],
  ['Chess Knight', 'Don Marchetti and Papà played every Sunday. Until they didn\'t.'],
  ['Medal of Valour', 'Nobody in the family will say what it was for.'],
];
export class Collectibles {
  constructor() { this.foundIds = new Set(); this.spots = []; }
  place() {
    const W = G.world, hm = G.hm;
    // deterministic, spread across interesting places (near landmarks & outposts)
    const anchors = [];
    for (const id in W.outposts) { const o = W.outposts[id]; if (!o.checkpoint) anchors.push([o.x + 20, o.z - 18]); }
    for (const l of W.landmarks || []) anchors.push([l.x + 6, l.z + 4]);
    anchors.push([-150, -700], [-480, 520], [600, -40], [-700, 60], [300, -690], [80, 600]);
    let k = 0;
    for (let i = 0; i < anchors.length && k < RELICS.length; i++) {
      const [x, z] = anchors[i];
      if (hm.heightAt(x, z) < 0.4) continue;
      const id = 'relic' + k;
      this.spots.push({ id, x, z, name: RELICS[k][0], text: RELICS[k][1] });
      k++;
    }
    for (const s of this.spots) if (!this.foundIds.has(s.id)) {
      const y = W.col.groundAt(s.x, s.z, 1e9, 0) + 0.6;
      s.pickup = G.pickups.add({ kind: 'relic', x: s.x, y, z: s.z, relicId: s.id });
      s.marker = { x: s.x, y: y + 0.5, z: s.z, label: 'Family relic', color: '#e8c27a', range: 35 };
      (G.worldMarkers ||= []).push(s.marker);
      // a golden glint visible from afar
      s.light = new THREE.PointLight(0xffd27a, 3, 7, 2); s.light.position.set(s.x, y + 0.4, s.z); G.scene.add(s.light);
    }
  }
  get total() { return this.spots.length; }
  found(p) {
    const s = this.spots.find(q => q.id === p.relicId); if (!s) return;
    this.foundIds.add(s.id);
    if (s.light) G.scene.remove(s.light);
    const i = G.worldMarkers.indexOf(s.marker); if (i >= 0) G.worldMarkers.splice(i, 1);
    G.ui?.banner('FAMILY RELIC  ' + this.foundIds.size + ' / ' + this.total, s.name.toUpperCase(), s.text, 6);
    G.audio?.play('relic');
    G.economy.addCash(300, null, true); G.economy.addXP(150, 'Family relic');
    if (this.foundIds.size === this.total) { G.ui?.toast('All relics found! Golden Signora unlocked.', 'xp'); G.weapons.give('revolver'); G.weapons.upgrades.revolver = { ...(G.weapons.upgrades.revolver || {}), gold: true }; }
    G.events.emit('relic', s);
    G.save?.dirty();
  }
}
