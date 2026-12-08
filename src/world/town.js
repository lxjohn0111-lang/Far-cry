// Puerto Paraiso: colonial town blocks, plaza, church, harbour & malecon,
// plus Villa Valenti (the family safehouse).
import * as THREE from 'three';
import { RNG } from '../core/math.js';
import { LOC } from './layout.js';
import { colonialHouse, church, villa } from './buildings.js';
import { lampPost, bench, fountain, marketStall, crate, crateStack, drum, boat, pier, wall, flagPole, frame, PAL } from './props.js';

const COLS = [[-584, -528], [-528, -472], [-472, -408], [-408, -352], [-352, -300]];
const ROWS = [[262, 316], [316, 378], [378, 432]];
const INSET = 6.5;

export function buildTown(W) {
  const rng = new RNG(2024);
  const ty = LOC.town.h;
  W.townY = ty;
  const shopsWanted = {
    bakery: { col: 3, row: 1, side: 'n', name: 'PANADERÍA LUCÍA' },
    barber: { col: 3, row: 1, side: 'w', name: 'BARBERÍA TITO' },
    tailor: { col: 1, row: 1, side: 'e', name: 'SASTRERÍA ROSSI' },
    fish: { col: 3, row: 2, side: 's', name: 'PESCADERÍA DEL PUERTO' },
    cafe: { col: 1, row: 0, side: 's', name: 'CAFÉ AMALFI' },
    pharmacy: { col: 3, row: 0, side: 's', name: 'FARMACIA' },
    garage: { col: 4, row: 1, side: 'n', name: 'TALLER MECÁNICO' },
  };
  const shopNames = ['FERRETERÍA', 'BODEGA SOL', 'ZAPATERÍA', 'FLORES MARÍA', 'HELADOS', 'LIBRERÍA', 'MERCADO', 'RELOJERÍA'];
  W.shops = {};

  for (let ci = 0; ci < COLS.length; ci++) for (let ri = 0; ri < ROWS.length; ri++) {
    const [x0, x1] = COLS[ci], [z0, z1] = ROWS[ri];
    const bx0 = x0 + INSET, bx1 = x1 - INSET, bz0 = z0 + INSET, bz1 = z1 - INSET;
    if (ci === 0 && ri === 0) continue;
    if (ci === 2 && ri === 0) { // church block
      church(W, (x0 + x1) / 2, (z0 + z1) / 2 + 2, 0);
      curb(W, bx0, bz0, bx1, bz1);
      continue;
    }
    if (ci === 2 && ri === 1) { buildPlaza(W, x0, z0, x1, z1, rng); continue; }
    if (ci === 2 && ri === 2) { buildMarket(W, bx0, bz0, bx1, bz1, rng); curb(W, bx0, bz0, bx1, bz1); continue; }
    curb(W, bx0, bz0, bx1, bz1);
    const sides = [
      { s: 'n', ax: bx0, az: bz0, bx: bx1, bz: bz0, ry: Math.PI, inward: [0, 1] },
      { s: 's', ax: bx0, az: bz1, bx: bx1, bz: bz1, ry: 0, inward: [0, -1] },
      { s: 'e', ax: bx1, az: bz0, bx: bx1, bz: bz1, ry: Math.PI / 2, inward: [-1, 0] },
      { s: 'w', ax: bx0, az: bz0, bx: bx0, bz: bz1, ry: -Math.PI / 2, inward: [1, 0] },
    ];
    for (const sd of sides) {
      const horizontal = sd.s === 'n' || sd.s === 's';
      let start = horizontal ? sd.ax : sd.az + 11.5, end = horizontal ? sd.bx : sd.bz - 11.5;
      let cur = start;
      let placedShop = null;
      for (const key in shopsWanted) { const S = shopsWanted[key]; if (S.col === ci && S.row === ri && S.side === sd.s && !W.shops[key]) placedShop = key; }
      let idx = 0;
      while (cur < end - 5) {
        let w = rng.range(7, 12);
        if (end - (cur + w) < 6) w = end - cur;
        const d = rng.range(10, 11.5);
        const mid = cur + w / 2;
        const cx = horizontal ? mid : sd.ax, cz = horizontal ? sd.az : mid;
        const hx = cx + sd.inward[0] * d / 2, hz = cz + sd.inward[1] * d / 2;
        const isMainAve = (sd.s === 'n' && ri === 1) || (sd.s === 's' && ri === 0);
        let shop = isMainAve ? rng.chance(0.55) : rng.chance(0.18);
        let sign = shop ? rng.pick(shopNames) : null;
        let shopKey = null;
        if (placedShop && idx === 1) { shop = true; sign = shopsWanted[placedShop].name; shopKey = placedShop; }
        const floors = ci === 4 || ri === 2 ? rng.int(1, 2) : rng.int(2, 3);
        const lastOne = cur + w >= end - 0.01;
        const exposed = horizontal && (idx === 0 || lastOne);
        colonialHouse(W, hx, hz, sd.ry, { w: w - 0.05, d, floors, rng, y: ty, shop, sign, blindSides: !exposed, blindBack: rng.chance(0.6), roof: rng.chance(0.6) ? 'flat' : 'tile' });
        if (shopKey) {
          const door = { x: cx - sd.inward[0] * 2.2, z: cz - sd.inward[1] * 2.2, y: ty, ry: sd.ry };
          W.shops[shopKey] = { key: shopKey, name: sign, door, house: { x: hx, z: hz } };
        }
        cur += w; idx++;
      }
    }
    // courtyard: tree + clutter
    W.palms.push({ x: (bx0 + bx1) / 2 + rng.range(-3, 3), z: (bz0 + bz1) / 2 + rng.range(-3, 3), s: rng.range(0.9, 1.2) });
    // street lamps on the corners of the block
    for (const [lx, lz] of [[bx0 - 1.2, bz0 - 1.2], [bx1 + 1.2, bz0 - 1.2], [bx0 - 1.2, bz1 + 1.2], [bx1 + 1.2, bz1 + 1.2]]) if (rng.chance(0.7)) lampPost(W, lx, lz);
  }

  // Malecon seawall + promenade lamps along the harbour road
  const mz = 450;
  for (let x = -590; x < -300; x += 26) {
    lampPost(W, x, mz - 3.5);
    if (rng.chance(0.4)) bench(W, x + 8, mz - 3, 0);
  }
  for (let x = -596; x < -300; x += 12) {
    const y = W.hm.heightAt(x + 6, mz + 1);
    W.B(x, mz).boxAt(12.1, 2.2, 1.2, x + 6, Math.min(y, ty) - 0.3, mz + 1.5, 0, { layer: 'stoneblock', color: 0xf0e6d4, uvScale: 2 });
    W.B(x, mz).boxAt(12.1, 0.3, 1.5, x + 6, Math.min(y, ty) + 0.95, mz + 1.5, 0, { layer: 'concrete', color: 0xe8e2d4, uvScale: 2 });
    W.col.box(x + 6, Math.min(y, ty) + 0.4, mz + 1.5, 12, 1.4, 1.2, 0, 'stone', { cover: true });
  }

  // Harbour pier: find where the water starts south of the plaza
  let pz = mz + 2;
  while (W.hm.heightAt(-440, pz) > 0.2 && pz < 560) pz += 1;
  const pierStart = pz - 14, pierEnd = pz + 70;
  pier(W, -440, pierStart, -440, pierEnd, 5);
  W.pier = { x: -440, z0: pierStart, z1: pierEnd, y: 1.6 };
  LOC.pier.x = -440; LOC.pier.z = pierEnd - 6; LOC.pier.y = 1.6;
  for (let i = 0; i < 5; i++) boat(W, -440 + (i % 2 ? 6.5 : -6.5), pierStart + 22 + i * 11, Math.PI / 2 + rng.range(-0.15, 0.15), rng.pick([0x2f7fb5, 0xd8343c, 0xf2e2b0, 0x2fb5a8, 0xe8c040]), rng.range(0.8, 1.15));
  for (let i = 0; i < 6; i++) crate(W, -437.5, 1.72, pierStart + 6 + i * 1.3, 0.2 * i, 0.9);
  for (let i = 0; i < 3; i++) drum(W, -442.5, 1.72, pierStart + 9 + i * 0.75, 0x2a4a7a);
  // second smaller jetty with more boats
  pier(W, -520, pierStart + 4, -520, pierStart + 40, 3);
  for (let i = 0; i < 3; i++) boat(W, -514, pierStart + 14 + i * 9, Math.PI / 2, rng.pick(PAL.car), 0.8);

  buildVillaValenti(W, rng);
}

function curb(W, x0, z0, x1, z1) {
  const ty = W.townY;
  const B = W.B((x0 + x1) / 2, (z0 + z1) / 2);
  const t = 2.0, h = 0.18;
  const o = { layer: 'concrete', color: 0xd8d2c4, uvScale: 2 };
  B.boxAt(x1 - x0 + t * 2, h + 0.3, t, (x0 + x1) / 2, ty + h / 2 - 0.15, z0 - t / 2, 0, o);
  B.boxAt(x1 - x0 + t * 2, h + 0.3, t, (x0 + x1) / 2, ty + h / 2 - 0.15, z1 + t / 2, 0, o);
  B.boxAt(t, h + 0.3, z1 - z0, x0 - t / 2, ty + h / 2 - 0.15, (z0 + z1) / 2, 0, o);
  B.boxAt(t, h + 0.3, z1 - z0, x1 + t / 2, ty + h / 2 - 0.15, (z0 + z1) / 2, 0, o);
  const d = { curb: true, noNav: true };
  W.col.box((x0 + x1) / 2, ty + h / 2, z0 - t / 2, x1 - x0 + t * 2, h, t, 0, 'stone', d);
  W.col.box((x0 + x1) / 2, ty + h / 2, z1 + t / 2, x1 - x0 + t * 2, h, t, 0, 'stone', d);
  W.col.box(x0 - t / 2, ty + h / 2, (z0 + z1) / 2, t, h, z1 - z0, 0, 'stone', d);
  W.col.box(x1 + t / 2, ty + h / 2, (z0 + z1) / 2, t, h, z1 - z0, 0, 'stone', d);
}

function buildPlaza(W, x0, z0, x1, z1, rng) {
  const ty = W.townY;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const B = W.B(cx, cz);
  const pw = x1 - x0 - 10, pd = z1 - z0 - 10;
  B.boxAt(pw, 0.3, pd, cx, ty - 0.1, cz, 0, { layer: 'tiles', color: 0xffffff, uvScale: 4 });
  W.col.box(cx, ty - 0.1, cz, pw, 0.3, pd, 0, 'stone', { noNav: true, curb: true });
  fountain(W, cx, cz);
  LOC.plaza.x = cx; LOC.plaza.z = cz; LOC.plaza.y = ty;
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2 + Math.PI / 8;
    bench(W, cx + Math.cos(a) * 9, cz + Math.sin(a) * 9, -a - Math.PI / 2);
    lampPost(W, cx + Math.cos(a + Math.PI / 8) * 13, cz + Math.sin(a + Math.PI / 8) * 13);
  }
  for (const [px, pz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) W.palms.push({ x: cx + px * (pw / 2 - 2.5), z: cz + pz * (pd / 2 - 2.5), s: 1.25 });
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; W.bushes.push({ x: cx + Math.cos(a) * 17, z: cz + Math.sin(a) * 15, flower: true }); }
  W.plaza = { x: cx, z: cz, y: ty, r: Math.min(pw, pd) / 2 };
  W.danceFloor = { x: cx + 12, z: cz + 12, y: ty };
}

function buildMarket(W, x0, z0, x1, z1, rng) {
  const ty = W.townY;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
    marketStall(W, x0 + 7 + i * 9.5, z0 + 9 + j * 14, j ? 0 : Math.PI, rng);
  }
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  crateStack(W, x1 - 4, ty, z1 - 4, 0.3, rng);
  crateStack(W, x0 + 3, ty, z1 - 3, -0.4, rng);
  W.market = { x: cx, z: cz, y: ty };
  W.palms.push({ x: x0 + 2, z: z0 + 2, s: 1.1 }, { x: x1 - 2, z: z0 + 2, s: 1.0 });
  // fishmonger stall at the harbour edge
  W.shops.fish = W.shops.fish || { key: 'fish', name: 'PESCADERÍA DEL PUERTO', door: { x: cx, z: z1 + 1, y: ty, ry: 0 }, house: { x: cx, z: z1 - 3 } };
}

function buildVillaValenti(W, rng) {
  const L = LOC.villaValenti;
  const y = L.y;
  const ry = -2.6; // facing towards the town & sea (south-west)
  villa(W, L.x, L.z, ry, { y, color: 0xf6e7cf, shutter: 0x2f5f4a, rng, w: 22, d: 14 });
  const f = frame(L.x, y, L.z, ry);
  // perimeter wall with gate gap on the front
  const R = 38;
  const corners = [[-R, -R * 0.7], [R, -R * 0.7], [R, R], [-R, R]];
  for (let i = 0; i < 4; i++) {
    const a = f.p(corners[i][0], 0, corners[i][1]), b = f.p(corners[(i + 1) % 4][0], 0, corners[(i + 1) % 4][1]);
    if (i === 2) { // front wall with gate opening
      const m1 = [a[0] + (b[0] - a[0]) * 0.42, a[2] + (b[2] - a[2]) * 0.42], m2 = [a[0] + (b[0] - a[0]) * 0.58, a[2] + (b[2] - a[2]) * 0.58];
      wall(W, a[0], a[2], m1[0], m1[1], 2.4, 0.5, 'stucco', 0xf6e7cf, { capLayer: 'rooftile', capColor: 0xffffff });
      wall(W, m2[0], m2[1], b[0], b[2], 2.4, 0.5, 'stucco', 0xf6e7cf, { capLayer: 'rooftile', capColor: 0xffffff });
      // gate pillars
      for (const m of [m1, m2]) { const gy = W.hm.heightAt(m[0], m[1]); W.B(m[0], m[1]).boxAt(0.9, 3.4, 0.9, m[0], gy + 1.4, m[1], ry, { layer: 'stucco', color: 0xffffff }); W.B(m[0], m[1]).sphereAt(0.35, m[0], gy + 3.4, m[1], { layer: 'stoneblock', color: 0xe8c27a, metal: 0.5 }); }
      W.villaGate = { x: (m1[0] + m2[0]) / 2, z: (m1[1] + m2[1]) / 2 };
    } else wall(W, a[0], a[2], b[0], b[2], 2.4, 0.5, 'stucco', 0xf6e7cf, { capLayer: 'rooftile', capColor: 0xffffff });
  }
  // garage / workshop (the gunsmith bench)
  const [gx, , gz] = f.p(-16, 0, -18);
  const B = W.B(gx, gz);
  const gf = frame(gx, y, gz, ry);
  B.box(10, 4, 7, gf.m(0, 2, -1.5), { layer: 'stucco', color: 0xf6e7cf, uvScale: 3, skip: 'pz' });
  B.box(10.6, 0.25, 8, gf.m(0, 4.1, -1.2), { layer: 'rooftile', color: 0xffffff, uvScale: 2 });
  for (const sx of [-1, 1]) W.col.box(...gf.p(sx * 4.85, 2, -1.5), 0.3, 4, 7, ry, 'stone', { building: true });
  // door-frame posts give the open front's wall ends the same thickness as their colliders
  for (const sx of [-1, 1]) B.box(0.34, 4, 0.34, gf.m(sx * 4.85, 2, 1.85), { layer: 'stucco', color: 0xffffff, uvScale: 2 });
  W.col.box(...gf.p(0, 2, -4.9), 10, 4, 0.3, ry, 'stone', { building: true });
  W.col.box(...gf.p(0, 4.1, -1.5), 10.6, 0.25, 7.6, ry, 'stone', { noNav: true });
  // workbench
  B.box(3.2, 0.12, 1.0, gf.m(0, 0.95, -4.2), { layer: 'wood', color: 0x8a6a42 });
  for (const sx of [-1.4, 1.4]) B.box(0.1, 0.95, 0.9, gf.m(sx, 0.47, -4.2), { layer: 'wood', color: 0x6a4a2a });
  B.box(3.2, 1.6, 0.06, gf.m(0, 1.9, -4.75), { layer: 'wood', color: 0x5a3a22 }); // tool wall
  for (let i = 0; i < 6; i++) B.box(0.05, 0.4 + (i % 3) * 0.1, 0.05, gf.m(-1.3 + i * 0.5, 1.9, -4.7), { layer: 'metal', color: 0x888888, metal: 0.7 });
  W.col.box(...gf.p(0, 0.5, -4.2), 3.2, 1.0, 1.0, ry, 'wood', {});
  const [bx, , bz] = gf.p(0, 0, -3.2);
  W.safehouses.push({ id: 'valenti', name: 'Villa Valenti', x: bx, y, z: bz, bench: { x: bx, y: y + 1, z: bz }, spawn: f.p(0, 0, 14), carSpawn: gf.p(0, 0, 2.5), carRy: ry + Math.PI });
  // garden: palms, flowering bushes, lamps
  for (const [px, pz] of [[-30, 25], [30, 25], [-30, -15], [30, -15], [-12, 30], [12, 30]]) { const p = f.p(px, 0, pz); W.palms.push({ x: p[0], z: p[2], s: 1.15 }); }
  for (let i = 0; i < 14; i++) { const p = f.p(rng.range(-34, 34), 0, rng.range(18, 34)); W.bushes.push({ x: p[0], z: p[2], flower: true }); }
  for (const [px, pz] of [[-6, 22], [6, 22], [-20, 10], [20, 10]]) { const p = f.p(px, 0, pz); lampPost(W, p[0], p[2]); }
  const fp = f.p(0, 0, 24); fountain(W, fp[0], fp[2]);
  const flag = f.p(14, 0, 22); W.villaFlag = flagPole(W, flag[0], flag[2], 8);
}
