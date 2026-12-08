// Outpost & checkpoint layouts. Each produces structures plus gameplay metadata
// (guard posts, patrol loops, alarm, flag, loot, vehicles).
import * as THREE from 'three';
import { RNG } from '../core/math.js';
import { LOC, OUTPOSTS, CHECKPOINTS, AIRFIELD_RECT } from './layout.js';
import { warehouse, barracks, hangar, lighthouse, radioTower, chimney, controlTower, fuelTank, villa, colonialHouse } from './buildings.js';
import { crate, crateStack, drum, sandbags, wall, fence, watchtower, tent, lampPost, flagPole, shed, frame, boat, pier } from './props.js';

function ringPoints(cx, cz, r, n, rot = 0) { const pts = []; for (let i = 0; i < n; i++) { const a = rot + i / n * Math.PI * 2; pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); } return pts; }

function perimeter(W, cx, cz, r, kind, gateDir, n = 14) {
  const pts = ringPoints(cx, cz, r, n, gateDir);
  for (let i = 0; i < n; i++) {
    if (i === 0 || i === n - 1) continue; // gate gap around gateDir
    const a = pts[i], b = pts[(i + 1) % n];
    if (kind === 'wall') wall(W, a[0], a[1], b[0], b[1], 2.6, 0.6, 'concrete', 0xc8c0b0, { crenel: false });
    else fence(W, a[0], a[1], b[0], b[1], kind);
  }
  return pts;
}

function addOutpostMeta(W, id, o) {
  W.outposts[id] = Object.assign({ id, guardSpots: [], patrols: [], loot: [], vehicles: [], covers: [], targets: [] }, o);
  return W.outposts[id];
}

function gateDirFor(W, cx, cz) {
  const p = W.hm.nearestRoadPoint(cx, cz);
  return p ? Math.atan2(p.p.z - cz, p.p.x - cx) : 0;
}

export function buildOutposts(W) {
  const rng = new RNG(777);
  for (const O of OUTPOSTS) {
    const L = LOC[O.loc];
    const fn = LAYOUTS[O.kind] || LAYOUTS.garrison;
    const meta = addOutpostMeta(W, O.id, { name: O.name, x: L.x, z: L.z, y: L.y ?? W.hm.heightAt(L.x, L.z), r: (L.r || 60) + 10, level: O.level, guards: O.guards, story: !!O.story, kind: O.kind });
    fn(W, meta, L, rng);
    if (!meta.flag) { const fp = flagPole(W, L.x + 4, L.z + 4, 9); meta.flag = fp; }
    if (!meta.alarm) meta.alarm = alarmBox(W, L.x - 6, L.z + 3, 0);
  }
  for (const C of CHECKPOINTS) buildCheckpoint(W, C, rng);
}

function alarmBox(W, x, z, ry) {
  const y = W.hm.heightAt(x, z);
  const B = W.B(x, z);
  B.cylAt(0.08, 0.08, 2.4, 6, x, y + 1.2, z, { layer: 'metal', color: 0x444444, metal: 0.6 });
  B.boxAt(0.5, 0.6, 0.3, x, y + 1.6, z, ry, { layer: 'paint', color: 0xd03030 });
  B.sphereAt(0.12, x, y + 2.5, z, { layer: 'glass', color: 0xff3020, emissive: -1.5 }, 1, 1, 1, 8);
  W.col.box(x, y + 1.2, z, 0.5, 2.4, 0.4, ry, 'metal', {});
  return { x, y: y + 1.6, z, ry };
}

function guards(meta, pts, kind = 'stand') { for (const p of pts) meta.guardSpots.push({ x: p[0], z: p[1], ry: p[2] ?? Math.random() * 6.28, kind }); }
function patrol(meta, cx, cz, r, n = 6, rot = 0) { meta.patrols.push(ringPoints(cx, cz, r, n, rot).map(p => ({ x: p[0], z: p[1] }))); }
function loot(meta, W, x, z, kind = 'cash') { meta.loot.push({ x, y: W.hm.heightAt(x, z), z, kind }); }

const LAYOUTS = {
  mill(W, M, L, rng) {
    const g = gateDirFor(W, L.x, L.z);
    perimeter(W, L.x, L.z, L.r - 4, 'metal', g, 16);
    warehouse(W, L.x - 14, L.z - 10, 0.15, 26, 14, 8, 0xc8a080);
    chimney(W, L.x - 26, L.z - 22, 26);
    barracks(W, L.x + 20, L.z - 18, -0.4);
    shed(W, L.x + 22, L.z + 14, 0.6, 7, 5, 3.2, 0xb8b0a0);
    const t = watchtower(W, L.x + 34, L.z + 30, 0.7); M.towerSpots = [t];
    const t2 = watchtower(W, L.x - 38, L.z + 26, -0.4); M.towerSpots.push(t2);
    crateStack(W, L.x + 6, W.hm.heightAt(L.x + 6, L.z + 8), L.z + 8, 0.3, rng);
    crateStack(W, L.x - 6, W.hm.heightAt(L.x - 6, L.z + 18), L.z + 18, 1.2, rng);
    for (let i = 0; i < 6; i++) drum(W, L.x + 10 + (i % 3) * 0.7, W.hm.heightAt(L.x + 10, L.z - 2), L.z - 2 + Math.floor(i / 3) * 0.7, 0x7a3a2a);
    sandbags(W, L.x - 2, L.z + 26, L.x + 10, L.z + 28, 3);
    sandbags(W, L.x + 26, L.z - 2, L.x + 28, L.z + 8, 3);
    for (const p of ringPoints(L.x, L.z, 30, 4, 0.5)) lampPost(W, p[0], p[1], 'flood');
    guards(M, [[L.x + 2, L.z + 22], [L.x - 4, L.z + 2], [L.x + 18, L.z - 8], [L.x - 20, L.z + 10], [L.x + 24, L.z + 22]]);
    patrol(M, L.x, L.z, 24, 6);
    M.alarm = alarmBox(W, L.x + 14, L.z - 12, 0);
    M.flag = flagPole(W, L.x + 4, L.z - 2, 10);
    loot(M, W, L.x + 20, L.z - 12, 'cash'); loot(M, W, L.x - 8, L.z - 2, 'ammo');
    M.vehicles.push({ x: L.x + 12, z: L.z + 30, ry: g + Math.PI / 2, kind: 'truck' });
    M.caneField = { x: L.x - 90, z: L.z + 20, w: 60, d: 50 };
    W.caneFields.push(M.caneField, { x: L.x + 90, z: L.z - 30, w: 50, d: 60 });
  },
  docks(W, M, L, rng) {
    const sea = W.hm.heightAt(L.x - 60, L.z) < 0 ? -1 : 1;
    const g = gateDirFor(W, L.x, L.z);
    warehouse(W, L.x + 10, L.z - 18, Math.PI / 2, 22, 12, 7, 0x8aa0a8);
    warehouse(W, L.x + 12, L.z + 20, Math.PI / 2, 18, 10, 6, 0xa89a80);
    barracks(W, L.x + 32, L.z, Math.PI / 2, 12, 6);
    // containers
    const cols = [0xb83a2a, 0x2a5aa0, 0x3a7a4a, 0xd0a030, 0x6a6a6a];
    for (let i = 0; i < 7; i++) {
      const cx = L.x - 12 + (i % 3) * 3.0, cz = L.z - 6 + Math.floor(i / 3) * 7, cy = W.hm.heightAt(cx, cz);
      const stack = i % 3 === 1 ? 2 : 1;
      for (let s = 0; s < stack; s++) {
        W.B(cx, cz).boxAt(2.5, 2.6, 6.1, cx, cy + 1.3 + s * 2.6, cz, 0, { layer: 'metal', color: rng.pick(cols), metal: 0.3, uvScale: 1.5 });
      }
      W.col.box(cx, cy + 1.3 * stack, cz, 2.5, 2.6 * stack, 6.1, 0, 'metal', { cover: true });
    }
    let px = L.x - 20; while (W.hm.heightAt(px, L.z) > 0.2 && px > L.x - 140) px -= 1;
    pier(W, px + 10, L.z, px - 50, L.z, 6);
    for (let i = 0; i < 3; i++) boat(W, px - 10 - i * 14, L.z + 7, 0, rng.pick([0x2f7fb5, 0x7a3a2a, 0x3a5a3a]), 1.3);
    M.pierEnd = { x: px - 46, z: L.z };
    const t = watchtower(W, L.x + 26, L.z + 34, 0.2); M.towerSpots = [t];
    sandbags(W, L.x + 30, L.z - 30, L.x + 36, L.z - 20, 3);
    for (let i = 0; i < 8; i++) drum(W, L.x - 2 + (i % 4) * 0.7, W.hm.heightAt(L.x, L.z + 12), L.z + 12 + Math.floor(i / 4) * 0.7, 0x2a4a7a);
    crateStack(W, L.x + 2, W.hm.heightAt(L.x + 2, L.z - 30), L.z - 30, 0.2, rng);
    guards(M, [[L.x - 8, L.z + 2], [L.x + 2, L.z - 12], [L.x + 22, L.z + 8], [px - 20, L.z], [L.x + 18, L.z - 30]]);
    patrol(M, L.x + 8, L.z, 22, 5);
    M.alarm = alarmBox(W, L.x + 24, L.z - 8, Math.PI / 2);
    M.flag = flagPole(W, L.x + 20, L.z + 2, 9);
    for (const p of ringPoints(L.x + 5, L.z, 26, 4, 0.3)) lampPost(W, p[0], p[1], 'flood');
    loot(M, W, L.x + 14, L.z - 8, 'cash'); loot(M, W, L.x - 4, L.z + 16, 'ammo');
    M.vehicles.push({ x: L.x + 36, z: L.z + 22, ry: Math.PI / 2, kind: 'jeep' });
  },
  garrison(W, M, L, rng) {
    // San Lucas: a hillside village occupied by the militia
    const g = gateDirFor(W, L.x, L.z);
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * Math.PI * 2 + 0.3, r = 32 + rng.range(-4, 6);
      const hx = L.x + Math.cos(a) * r, hz = L.z + Math.sin(a) * r;
      if (Math.abs(((a - g + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < 0.35) continue;
      colonialHouse(W, hx, hz, -a - Math.PI / 2 + Math.PI, { w: rng.range(7, 10), d: rng.range(7, 9), floors: rng.int(1, 2), rng, roof: 'tile', y: W.hm.heightAt(hx, hz) });
    }
    barracks(W, L.x + 6, L.z - 8, 0.3);
    const t = watchtower(W, L.x - 10, L.z + 12, 0.4); M.towerSpots = [t];
    sandbags(W, L.x - 6, L.z - 4, L.x + 2, L.z - 2, 3);
    sandbags(W, L.x + 12, L.z + 8, L.x + 16, L.z + 16, 3);
    tent(W, L.x - 14, L.z - 10, 0.4); tent(W, L.x + 16, L.z - 2, 1.2, 0x5a6a3a);
    crateStack(W, L.x + 2, W.hm.heightAt(L.x + 2, L.z + 8), L.z + 8, 0, rng);
    W.palms.push({ x: L.x + 4, z: L.z + 2, s: 1.2 });
    guards(M, [[L.x - 4, L.z - 6], [L.x + 10, L.z + 4], [L.x - 16, L.z + 2], [L.x + 4, L.z + 18]]);
    patrol(M, L.x, L.z, 20, 6);
    M.alarm = alarmBox(W, L.x + 8, L.z - 14, 0);
    M.flag = flagPole(W, L.x, L.z, 9);
    lampPost(W, L.x + 6, L.z + 6, 'street'); lampPost(W, L.x - 8, L.z - 8, 'street');
    loot(M, W, L.x + 8, L.z - 12, 'cash');
    M.vehicles.push({ x: L.x + 20, z: L.z + 20, ry: 0.4, kind: 'jeep' });
    W.fireworksShop = { x: L.x - 26, z: L.z - 18 };
  },
  plantation(W, M, L, rng) {
    const g = gateDirFor(W, L.x, L.z);
    perimeter(W, L.x, L.z, L.r - 2, 'wood', g, 16);
    villa(W, L.x - 8, L.z - 14, g + Math.PI / 2 + 0.2, { color: 0xf2c8a0, shutter: 0x6a3a2a, w: 18, d: 12, y: W.hm.heightAt(L.x - 8, L.z - 14) });
    // drying patio
    const B = W.B(L.x + 14, L.z + 12);
    const py = W.hm.heightAt(L.x + 14, L.z + 12);
    B.boxAt(18, 0.25, 14, L.x + 14, py + 0.05, L.z + 12, 0.2, { layer: 'concrete', color: 0xcfc6b4, uvScale: 3 });
    B.boxAt(16, 0.06, 12, L.x + 14, py + 0.2, L.z + 12, 0.2, { layer: 'dirt' in {} ? 'stucco' : 'canvas', color: 0x5a3020, uvScale: 1 });
    W.col.box(L.x + 14, py + 0.05, L.z + 12, 18, 0.3, 14, 0.2, 'stone', { noNav: true });
    shed(W, L.x + 26, L.z - 14, -0.3, 8, 6, 3.5, 0x8a7a6a);
    barracks(W, L.x - 24, L.z + 18, 1.2, 12, 6);
    const t = watchtower(W, L.x + 36, L.z + 28, 0.2); M.towerSpots = [t];
    sandbags(W, L.x + 2, L.z + 30, L.x + 12, L.z + 32, 3);
    crateStack(W, L.x + 20, W.hm.heightAt(L.x + 20, L.z - 2), L.z - 2, 0.3, rng);
    for (let i = 0; i < 10; i++) W.coffeeRows.push({ x: L.x + 80 + (i % 2) * 6, z: L.z - 50 + i * 10, len: 40, ry: 0.1 });
    for (let i = 0; i < 8; i++) W.coffeeRows.push({ x: L.x - 90, z: L.z + 40 + i * 8, len: 50, ry: Math.PI / 2 });
    guards(M, [[L.x + 6, L.z + 4], [L.x - 12, L.z + 6], [L.x + 18, L.z - 10], [L.x + 4, L.z + 26], [L.x - 26, L.z + 4], [L.x + 28, L.z + 8]]);
    patrol(M, L.x, L.z, 28, 7);
    M.alarm = alarmBox(W, L.x + 4, L.z - 6, 0);
    M.flag = flagPole(W, L.x + 8, L.z - 2, 10);
    for (const p of ringPoints(L.x, L.z, 34, 4, 0.3)) lampPost(W, p[0], p[1], 'flood');
    loot(M, W, L.x - 6, L.z - 4, 'cash'); loot(M, W, L.x + 24, L.z - 10, 'ammo');
    M.vehicles.push({ x: L.x - 6, z: L.z + 34, ry: g, kind: 'truck' });
  },
  radio(W, M, L, rng) {
    const r = radioTower(W, L.x, L.z);
    M.radio = { x: L.x + 7, y: W.hm.heightAt(L.x + 7, L.z + 2) + 1, z: L.z + 2, topY: r.topY };
    sandbags(W, L.x - 12, L.z + 8, L.x - 4, L.z + 14, 3);
    sandbags(W, L.x + 12, L.z - 10, L.x + 14, L.z - 2, 3);
    tent(W, L.x - 12, L.z - 10, 0.9);
    crateStack(W, L.x + 14, W.hm.heightAt(L.x + 14, L.z + 12), L.z + 12, 0, rng);
    guards(M, [[L.x - 8, L.z + 4], [L.x + 10, L.z - 6], [L.x + 4, L.z + 14], [L.x - 14, L.z - 2]]);
    patrol(M, L.x, L.z, 16, 5);
    M.alarm = alarmBox(W, L.x + 5, L.z - 6, 0);
    M.flag = flagPole(W, L.x - 5, L.z + 6, 8);
    lampPost(W, L.x + 10, L.z + 8, 'flood'); lampPost(W, L.x - 10, L.z - 8, 'flood');
    loot(M, W, L.x + 8, L.z + 4, 'cash');
  },
  depot(W, M, L, rng) {
    const g = gateDirFor(W, L.x, L.z);
    perimeter(W, L.x, L.z, L.r - 2, 'metal', g, 16);
    fuelTank(W, L.x - 18, L.z - 16, 5, 7); fuelTank(W, L.x - 4, L.z - 22, 4, 6); fuelTank(W, L.x + 12, L.z - 22, 4, 6);
    warehouse(W, L.x + 20, L.z + 10, Math.PI / 2 + 0.1, 18, 12, 6, 0x9a9a8a);
    barracks(W, L.x - 22, L.z + 14, 0.2);
    const t = watchtower(W, L.x + 30, L.z - 28, 0.3); M.towerSpots = [t];
    for (let i = 0; i < 12; i++) drum(W, L.x - 6 + (i % 4) * 0.7, W.hm.heightAt(L.x - 6, L.z + 4), L.z + 4 + Math.floor(i / 4) * 0.7, 0xb83a2a);
    sandbags(W, L.x + 4, L.z + 26, L.x + 14, L.z + 26, 3);
    crateStack(W, L.x + 2, W.hm.heightAt(L.x + 2, L.z - 6), L.z - 6, 0.4, rng);
    guards(M, [[L.x - 10, L.z - 6], [L.x + 8, L.z + 2], [L.x + 4, L.z + 22], [L.x - 16, L.z + 4], [L.x + 22, L.z - 6]]);
    patrol(M, L.x, L.z, 26, 6);
    M.alarm = alarmBox(W, L.x - 4, L.z + 12, 0);
    M.flag = flagPole(W, L.x + 6, L.z + 10, 9);
    for (const p of ringPoints(L.x, L.z, 30, 4, 0.3)) lampPost(W, p[0], p[1], 'flood');
    loot(M, W, L.x + 16, L.z + 6, 'cash'); loot(M, W, L.x - 20, L.z + 10, 'ammo');
    M.fuelTrucks = [{ x: L.x - 8, z: L.z + 18, ry: g }, { x: L.x + 6, z: L.z + 14, ry: g + 0.3 }, { x: L.x + 18, z: L.z - 6, ry: g - 0.4 }];
  },
  lumber(W, M, L, rng) {
    const g = gateDirFor(W, L.x, L.z);
    // sawmill: open roofed shed
    const sy = W.hm.heightAt(L.x, L.z);
    const B = W.B(L.x, L.z); const f = frame(L.x - 6, sy, L.z - 6, 0.3);
    for (const sx of [-8, 0, 8]) for (const sz of [-5, 5]) B.box(0.4, 5, 0.4, f.m(sx, 2.5, sz), { layer: 'wood', color: 0x6a4a2a });
    B.box(18, 0.2, 12, f.m(0, 5.2, 0, 0, 0.06), { layer: 'metal', color: 0x8a6a4a, metal: 0.3, uvScale: 3 });
    B.box(12, 1.0, 2, f.m(0, 0.9, 0), { layer: 'metal', color: 0x5a5a5a, metal: 0.5 });
    B.cylAt(0.9, 0.9, 0.06, 24, ...f.p(0, 1.6, 0), { layer: 'metal', color: 0xcccccc, metal: 0.9 }, Math.PI / 2, 0.3, 0);
    for (const sx of [-8, 0, 8]) for (const sz of [-5, 5]) W.col.box(...f.p(sx, 2.5, sz), 0.45, 5, 0.45, 0.3, 'wood', {});
    W.col.box(...f.p(0, 0.9, 0), 12, 1, 2, 0.3, 'metal', { cover: true });
    // log piles
    for (let p = 0; p < 4; p++) {
      const lx = L.x + 18 + (p % 2) * 10, lz = L.z - 10 + Math.floor(p / 2) * 16, ly = W.hm.heightAt(lx, lz);
      for (let r = 0; r < 3; r++) for (let k = 0; k < 4 - r; k++) W.B(lx, lz).cylAt(0.4, 0.4, 7, 10, lx, ly + 0.4 + r * 0.7, lz - 1.2 + k * 0.82 + r * 0.4, { layer: 'bark', color: 0xa08060, uvScale: 1 }, 0, 0, Math.PI / 2);
      W.col.box(lx, ly + 1.1, lz, 7, 2.2, 3.4, 0, 'wood', { cover: true });
    }
    barracks(W, L.x - 24, L.z + 16, 0.8);
    tent(W, L.x - 6, L.z + 22, 0.2); tent(W, L.x + 4, L.z + 24, -0.2, 0x5a6a3a);
    const t = watchtower(W, L.x + 32, L.z + 30, 0.5); M.towerSpots = [t];
    const t2 = watchtower(W, L.x - 34, L.z - 26, 0.1); M.towerSpots.push(t2);
    sandbags(W, L.x + 8, L.z + 34, L.x + 18, L.z + 32, 3);
    guards(M, [[L.x, L.z + 8], [L.x - 14, L.z], [L.x + 14, L.z - 18], [L.x + 22, L.z + 12], [L.x - 20, L.z + 26], [L.x + 4, L.z - 22]]);
    patrol(M, L.x, L.z, 26, 6); patrol(M, L.x, L.z, 40, 8, 0.4);
    M.alarm = alarmBox(W, L.x - 12, L.z - 12, 0);
    M.flag = flagPole(W, L.x - 2, L.z + 4, 10);
    for (const p of ringPoints(L.x, L.z, 32, 4, 0.3)) lampPost(W, p[0], p[1], 'flood');
    loot(M, W, L.x - 20, L.z + 12, 'cash'); loot(M, W, L.x + 10, L.z - 4, 'ammo');
    M.vehicles.push({ x: L.x + 30, z: L.z, ry: g, kind: 'truck' });
  },
  lighthouse(W, M, L, rng) {
    lighthouse(W, L.x, L.z);
    colonialHouse(W, L.x - 14, L.z + 8, 0.5, { w: 9, d: 7, floors: 1, color: 0xf6f1e6, roof: 'tile', y: W.hm.heightAt(L.x - 14, L.z + 8) });
    sandbags(W, L.x + 8, L.z + 12, L.x + 16, L.z + 8, 3);
    sandbags(W, L.x - 6, L.z - 14, L.x + 4, L.z - 16, 3);
    tent(W, L.x + 14, L.z - 8, 0.7);
    crateStack(W, L.x - 4, W.hm.heightAt(L.x - 4, L.z + 16), L.z + 16, 0, rng);
    guards(M, [[L.x + 6, L.z + 6], [L.x - 8, L.z - 6], [L.x + 12, L.z - 2], [L.x - 16, L.z + 18]]);
    patrol(M, L.x, L.z, 18, 6);
    M.alarm = alarmBox(W, L.x + 6, L.z - 4, 0);
    M.flag = flagPole(W, L.x - 6, L.z + 4, 8);
    loot(M, W, L.x - 12, L.z + 4, 'cash');
  },
  quarry(W, M, L, rng) {
    const g = gateDirFor(W, L.x, L.z);
    // gravel cones
    for (let i = 0; i < 4; i++) {
      const gx = L.x - 30 + i * 14, gz = L.z - 26, gy = W.hm.heightAt(gx, gz);
      W.B(gx, gz).cylAt(0.4, 6, 6, 16, gx, gy + 2.8, gz, { layer: 'stucco', color: 0xb0a090, uvScale: 2 });
      W.col.cone(gx, gy - 0.2, gz, 6, 0.4, 6, 12, 'stone', { cover: true }); // fine bands so the slope has no invisible ledges
    }
    // conveyor
    const cy = W.hm.heightAt(L.x, L.z);
    W.B(L.x, L.z).beam(new THREE.Vector3(L.x - 20, cy + 0.5, L.z - 10), new THREE.Vector3(L.x + 6, cy + 9, L.z - 18), 1.0, { layer: 'metal', color: 0x7a6a3a, metal: 0.4 });
    for (let i = 0; i < 4; i++) { const t = (i + 0.5) / 4; W.B(L.x, L.z).beam(new THREE.Vector3(L.x - 20 + 26 * t, cy, L.z - 10 - 8 * t), new THREE.Vector3(L.x - 20 + 26 * t, cy + 0.5 + 8.5 * t, L.z - 10 - 8 * t), 0.25, { layer: 'metal', color: 0x555555, metal: 0.5 }); }
    warehouse(W, L.x + 22, L.z + 10, 1.4, 16, 10, 6, 0xa09080);
    shed(W, L.x - 22, L.z + 16, 0.2, 8, 6, 3.2, 0x908a80);
    barracks(W, L.x + 8, L.z + 28, 0.1);
    const t = watchtower(W, L.x - 40, L.z + 34, 0.4); M.towerSpots = [t];
    const t2 = watchtower(W, L.x + 44, L.z - 30, 0.1); M.towerSpots.push(t2);
    for (let i = 0; i < 10; i++) drum(W, L.x - 4 + (i % 5) * 0.7, W.hm.heightAt(L.x - 4, L.z + 6), L.z + 6 + Math.floor(i / 5) * 0.7, 0xb83a2a);
    sandbags(W, L.x - 10, L.z + 40, L.x, L.z + 42, 3);
    crateStack(W, L.x + 4, W.hm.heightAt(L.x + 4, L.z - 4), L.z - 4, 0.5, rng);
    guards(M, [[L.x, L.z], [L.x - 16, L.z - 12], [L.x + 16, L.z - 16], [L.x + 26, L.z + 22], [L.x - 26, L.z + 8], [L.x + 6, L.z + 18], [L.x - 6, L.z - 30]]);
    patrol(M, L.x, L.z, 30, 7); patrol(M, L.x, L.z, 48, 8, 0.2);
    M.alarm = alarmBox(W, L.x + 12, L.z + 4, 0);
    M.flag = flagPole(W, L.x - 6, L.z + 10, 10);
    for (const p of ringPoints(L.x, L.z, 38, 5, 0.3)) lampPost(W, p[0], p[1], 'flood');
    loot(M, W, L.x + 20, L.z + 14, 'cash'); loot(M, W, L.x - 22, L.z + 18, 'ammo'); loot(M, W, L.x + 2, L.z - 2, 'cash');
    M.vehicles.push({ x: L.x - 10, z: L.z - 6, ry: g, kind: 'truck' }, { x: L.x + 34, z: L.z + 30, ry: 0.2, kind: 'jeep' });
  },
  airfield(W, M, L, rng) {
    const A = AIRFIELD_RECT;
    const y = A.h;
    // runway
    const B = W.B(A.x, A.z);
    B.boxAt(A.w - 40, 0.2, 34, A.x, y + 0.02, A.z + 20, 0, { layer: 'asphalt', color: 0xcfcfcf, uvScale: 8 });
    for (let i = 0; i < 22; i++) B.boxAt(10, 0.05, 0.8, A.x - A.w / 2 + 40 + i * 25, y + 0.14, A.z + 20, 0, { layer: 'paint', color: 0xffffff });
    W.col.box(A.x, y + 0.02, A.z + 20, A.w - 40, 0.2, 34, 0, 'stone', { noNav: true });
    hangar(W, A.x - 120, A.z - 40, 0, 26, 30);
    hangar(W, A.x - 80, A.z - 40, 0, 26, 30);
    controlTower(W, A.x + 40, A.z - 45, 0);
    fuelTank(W, A.x + 90, A.z - 50, 4, 5); fuelTank(W, A.x + 102, A.z - 50, 4, 5);
    barracks(W, A.x + 140, A.z - 46, 0); barracks(W, A.x + 160, A.z - 30, Math.PI / 2);
    const t = watchtower(W, A.x - 200, A.z - 50, 0); const t2 = watchtower(W, A.x + 210, A.z - 50, 0); M.towerSpots = [t, t2];
    for (let i = -2; i <= 2; i++) sandbags(W, A.x + i * 60 - 6, A.z - 22, A.x + i * 60 + 6, A.z - 22, 3);
    for (let i = 0; i < 4; i++) crateStack(W, A.x - 40 + i * 30, y, A.z - 30, 0.2 * i, rng);
    for (let i = 0; i < 6; i++) lampPost(W, A.x - 250 + i * 100, A.z - 8, 'flood');
    M.planes = [{ x: A.x - 100, z: A.z + 18, ry: Math.PI / 2 }, { x: A.x + 60, z: A.z + 18, ry: -Math.PI / 2 }];
    guards(M, [[A.x - 100, A.z - 20], [A.x - 60, A.z - 10], [A.x + 40, A.z - 30], [A.x + 100, A.z - 34], [A.x + 150, A.z - 20], [A.x - 160, A.z - 30], [A.x, A.z - 5], [A.x + 60, A.z + 5]]);
    patrol(M, A.x - 60, A.z - 20, 40, 6); patrol(M, A.x + 80, A.z - 25, 40, 6); patrol(M, A.x, A.z + 10, 100, 8);
    M.alarm = alarmBox(W, A.x + 46, A.z - 38, 0);
    M.flag = flagPole(W, A.x + 30, A.z - 36, 12);
    M.r = 260;
    loot(M, W, A.x - 120, A.z - 46, 'cash'); loot(M, W, A.x + 150, A.z - 40, 'ammo'); loot(M, W, A.x - 80, A.z - 46, 'cash');
    M.vehicles.push({ x: A.x + 120, z: A.z - 20, ry: 0, kind: 'jeep' }, { x: A.x - 30, z: A.z - 30, ry: Math.PI / 2, kind: 'truck' });
    M.heliPad = { x: A.x + 190, z: A.z - 20 };
  },
  fort(W, M, L, rng) {
    // star fort: square curtain walls with corner bastions, crenellated
    const s = 34, y = L.y;
    const corners = [[-s, -s], [s, -s], [s, s], [-s, s]];
    const g = gateDirFor(W, L.x, L.z);
    for (let i = 0; i < 4; i++) {
      const a = corners[i], b = corners[(i + 1) % 4];
      const ax = L.x + a[0], az = L.z + a[1], bx = L.x + b[0], bz = L.z + b[1];
      // gate on the side facing the road
      const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      const sideDir = Math.atan2(mz - L.z, mx - L.x);
      const isGate = Math.abs(((sideDir - g + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < Math.PI / 4;
      if (isGate) {
        wall(W, ax, az, ax + (bx - ax) * 0.42, az + (bz - az) * 0.42, 6, 2.2, 'stoneblock', 0xe8dcc0, { crenel: true });
        wall(W, ax + (bx - ax) * 0.58, az + (bz - az) * 0.58, bx, bz, 6, 2.2, 'stoneblock', 0xe8dcc0, { crenel: true });
        M.gate = { x: mx, z: mz };
      } else wall(W, ax, az, bx, bz, 6, 2.2, 'stoneblock', 0xe8dcc0, { crenel: true });
      // bastion
      const cx = L.x + a[0] * 1.08, cz = L.z + a[1] * 1.08;
      const by = W.hm.heightAt(cx, cz);
      W.B(cx, cz).cylAt(6, 6.8, 9, 6, cx, by + 3, cz, { layer: 'stoneblock', color: 0xe0d2b4, uvScale: 3 }, 0, Math.PI / 4, 0);
      W.col.hex(cx, by + 3, cz, 6.5, 9, Math.PI / 4, 'stone', { building: true });
      // cannon on the bastion
      W.B(cx, cz).cylAt(0.25, 0.35, 2.6, 10, cx + a[0] * 0.08, by + 8, cz + a[1] * 0.08, { layer: 'metal', color: 0x222222, metal: 0.7 }, Math.PI / 2, Math.atan2(a[0], a[1]), 0);
    }
    // inner keep & barracks
    colonialHouse(W, L.x - 12, L.z - 14, Math.PI, { w: 18, d: 10, floors: 2, color: 0xe8dcc0, trim: 0xffffff, roof: 'flat', y: W.hm.heightAt(L.x - 12, L.z - 14) });
    barracks(W, L.x + 16, L.z - 12, 0); barracks(W, L.x + 16, L.z + 14, 0);
    const t = watchtower(W, L.x - 20, L.z + 18, 0); M.towerSpots = [t];
    sandbags(W, L.x - 6, L.z + 4, L.x + 4, L.z + 6, 3); sandbags(W, L.x - 2, L.z - 2, L.x + 6, L.z - 4, 3);
    crateStack(W, L.x + 4, W.hm.heightAt(L.x + 4, L.z + 20), L.z + 20, 0, rng);
    for (let i = 0; i < 8; i++) drum(W, L.x - 24 + (i % 4) * 0.7, W.hm.heightAt(L.x - 24, L.z), L.z + Math.floor(i / 4) * 0.7, 0xb83a2a);
    guards(M, [[L.x, L.z], [L.x - 14, L.z + 6], [L.x + 10, L.z - 4], [L.x + 8, L.z + 20], [L.x - 22, L.z - 4], [L.x + 24, L.z], [L.x - 6, L.z - 24], [L.x + 2, L.z + 28]]);
    patrol(M, L.x, L.z, 22, 6); patrol(M, L.x, L.z, 50, 10);
    M.alarm = alarmBox(W, L.x + 6, L.z - 18, 0);
    M.flag = flagPole(W, L.x - 2, L.z - 4, 14);
    for (const p of ringPoints(L.x, L.z, 26, 4, 0.785)) lampPost(W, p[0], p[1], 'flood');
    M.cell = { x: L.x - 12, z: L.z - 6 }; // prisoner location
    loot(M, W, L.x - 18, L.z - 8, 'cash'); loot(M, W, L.x + 20, L.z + 4, 'ammo'); loot(M, W, L.x + 4, L.z - 10, 'cash');
    M.vehicles.push({ x: L.x + 6, z: L.z + 44, ry: g, kind: 'truck' });
  },
  villa(W, M, L, rng) {
    const g = gateDirFor(W, L.x, L.z);
    villa(W, L.x, L.z - 8, g + Math.PI / 2 + 0.3, { color: 0x2a2a2a, shutter: 0xb8963a, w: 28, d: 18, y: L.y });
    // walls
    const pts = ringPoints(L.x, L.z, L.r - 6, 16, g);
    for (let i = 1; i < pts.length - 1; i++) wall(W, pts[i][0], pts[i][1], pts[(i + 1) % pts.length][0], pts[(i + 1) % pts.length][1], 3.2, 0.6, 'stucco', 0x3a3a3a, { capColor: 0xb8963a });
    // pool
    const px = L.x + 22, pz = L.z + 16, py = W.hm.heightAt(px, pz);
    W.B(px, pz).boxAt(14, 0.3, 7, px, py + 0.1, pz, 0.3, { layer: 'tiles', color: 0xffffff, uvScale: 2 });
    W.B(px, pz).boxAt(12.6, 0.32, 5.6, px, py + 0.12, pz, 0.3, { layer: 'glass', color: 0x40c0e0, emissive: 0.4 });
    W.col.box(px, py + 0.1, pz, 14, 0.3, 7, 0.3, 'stone', { noNav: true });
    // helipad
    const hx = L.x - 28, hz = L.z + 24, hy = W.hm.heightAt(hx, hz);
    W.B(hx, hz).cylAt(9, 9, 0.3, 24, hx, hy + 0.1, hz, { layer: 'concrete', color: 0x9a9a9a, uvScale: 3 });
    W.B(hx, hz).boxAt(1, 0.05, 6, hx - 2, hy + 0.27, hz, 0, { layer: 'paint', color: 0xffffff });
    W.B(hx, hz).boxAt(1, 0.05, 6, hx + 2, hy + 0.27, hz, 0, { layer: 'paint', color: 0xffffff });
    W.B(hx, hz).boxAt(3, 0.05, 1, hx, hy + 0.27, hz, 0, { layer: 'paint', color: 0xffffff });
    W.col.box(hx, hy + 0.1, hz, 17, 0.3, 17, 0, 'stone', { noNav: true });
    M.heliPad = { x: hx, z: hz, y: hy + 0.3 };
    const t = watchtower(W, L.x + 44, L.z - 30, 0.4); const t2 = watchtower(W, L.x - 44, L.z - 20, -0.4); M.towerSpots = [t, t2];
    for (let i = 0; i < 4; i++) sandbags(W, L.x - 20 + i * 12, L.z + 34, L.x - 14 + i * 12, L.z + 34, 3);
    for (let i = 0; i < 8; i++) { const p = ringPoints(L.x, L.z, 40, 8, 0.2)[i]; W.palms.push({ x: p[0], z: p[1], s: 1.25 }); }
    for (let i = 0; i < 20; i++) W.bushes.push({ x: L.x + rng.range(-40, 40), z: L.z + rng.range(10, 40), flower: true });
    for (const p of ringPoints(L.x, L.z, 30, 6, 0.3)) lampPost(W, p[0], p[1], 'street');
    guards(M, [[L.x, L.z + 14], [L.x - 16, L.z + 10], [L.x + 16, L.z + 6], [L.x - 20, L.z - 20], [L.x + 22, L.z - 18], [L.x, L.z + 30], [L.x + 30, L.z + 24], [L.x - 30, L.z + 10], [L.x + 8, L.z - 26]]);
    patrol(M, L.x, L.z, 28, 8); patrol(M, L.x, L.z, 48, 10, 0.3);
    M.alarm = alarmBox(W, L.x + 10, L.z + 2, 0);
    M.flag = flagPole(W, L.x - 8, L.z + 18, 12);
    M.boss = { x: L.x, z: L.z + 4 };
    loot(M, W, L.x + 6, L.z - 2, 'gold'); loot(M, W, L.x - 12, L.z + 2, 'cash');
  },
};

function buildCheckpoint(W, C, rng) {
  const p = W.hm.nearestRoadPoint(C.x, C.z);
  const rp = p ? p.p : { x: C.x, z: C.z };
  const road = p?.road; const k = p?.k ?? 0;
  const nx = road ? road.pts[Math.min(k + 1, road.pts.length - 1)] : rp;
  const dir = Math.atan2(nx.x - rp.x, nx.z - rp.z);
  const side = 7;
  const c = Math.cos(dir), s = Math.sin(dir);
  const hx = rp.x + c * side, hz = rp.z - s * side;
  shed(W, hx, hz, dir, 4, 3.5, 2.8, 0x8a8a70);
  // boom barrier across the road
  const by = W.hm.heightAt(rp.x, rp.z);
  const B = W.B(rp.x, rp.z);
  B.boxAt(0.5, 1.1, 0.5, rp.x + c * 4.5, by + 0.55, rp.z - s * 4.5, dir, { layer: 'paint', color: 0xd03030 });
  for (let i = 0; i < 8; i++) B.boxAt(1.0, 0.15, 0.15, rp.x + c * (3.9 - i * 1.0), by + 1.0, rp.z - s * (3.9 - i * 1.0), dir + Math.PI / 2, { layer: 'paint', color: i % 2 ? 0xffffff : 0xd03030 });
  sandbags(W, rp.x - c * 6 + s * 3, rp.z + s * 6 + c * 3, rp.x - c * 6 - s * 3, rp.z + s * 6 - c * 3, 3);
  const t = watchtower(W, rp.x + c * 10 + s * 8, rp.z - s * 10 + c * 8, dir);
  const fp = flagPole(W, rp.x - c * 8, rp.z + s * 8, 7);
  const meta = addOutpostMeta(W, C.id, { name: C.name, x: rp.x, z: rp.z, y: by, r: 30, level: 1, guards: 4, checkpoint: true, kind: 'checkpoint' });
  meta.flag = fp; meta.towerSpots = [t];
  meta.alarm = null;
  guards(meta, [[rp.x + c * 3 + s * 3, rp.z - s * 3 + c * 3, dir], [rp.x - c * 3 - s * 2, rp.z + s * 3 - c * 2, dir + Math.PI], [hx + s * 3, hz + c * 3]]);
  meta.vehicles.push({ x: hx - s * 6, z: hz - c * 6, ry: dir, kind: 'jeep' });
  loot(meta, W, hx + 1, hz + 1, 'cash');
}
