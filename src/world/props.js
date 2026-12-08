// Procedural props. Each function writes geometry into a GeoBuilder (world space)
// and registers colliders. `W` is the world context: { B(x,z) -> builder, col, lamps, ... }
import * as THREE from 'three';
import { RNG } from '../core/math.js';

export const PAL = {
  stucco: [0x5fb4b0, 0xe8a7b0, 0xf2d27a, 0xa8d8b0, 0xf09a6e, 0x8fc3e8, 0xc9b3e0, 0xf4efe4, 0xe7c38e, 0x73c2a6, 0xf2b8c6, 0xffe2a8],
  shutter: [0x2f6b5a, 0x3a5f8f, 0x7a3b2a, 0x2a4a3a, 0x8a6a3a, 0xf4efe4, 0x1f5f6f, 0x6b2f3f],
  trim: [0xf6f1e6, 0xeee3c8, 0xffffff, 0xd9cdb5],
  awning: [0xc8323c, 0x2f7f5f, 0x2a5aa0, 0xe0a030, 0xf4efe4, 0x8a3a8a],
  car: [0x2fb5a8, 0xd8343c, 0xf2e2b0, 0x7fc8e8, 0xf0a3b8, 0x9ad06e, 0x1d3c6e, 0xe8c040],
};

const M = (x, y, z, ry = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(sx, sy, sz));

// local->world helper for a prop placed at (x,y,z) rotated ry
export function frame(x, y, z, ry) {
  const c = Math.cos(ry), s = Math.sin(ry);
  return {
    x, y, z, ry,
    p(lx, ly, lz) { return [x + lx * c + lz * s, y + ly, z - lx * s + lz * c]; },
    m(lx, ly, lz, lry = 0, rx = 0, rz = 0) {
      const [wx, wy, wz] = this.p(lx, ly, lz);
      return new THREE.Matrix4().compose(new THREE.Vector3(wx, wy, wz), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry + lry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1));
    },
  };
}

export function crate(W, x, y, z, ry = 0, s = 1.1, opts = {}) {
  const B = W.B(x, z);
  const f = frame(x, y, z, ry);
  const col = opts.color ?? 0xc8a878;
  B.box(s, s, s, f.m(0, s / 2, 0), { layer: 'wood', color: col, uvScale: s });
  // corner battens
  const b = 0.09;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.box(b, s + 0.02, b, f.m(sx * (s / 2 - b / 2 + 0.01), s / 2, sz * (s / 2 - b / 2 + 0.01)), { layer: 'wood', color: 0x8a6a48 });
  B.box(s + 0.02, b, b, f.m(0, s - b / 2, s / 2), { layer: 'wood', color: 0x8a6a48 });
  B.box(s + 0.02, b, b, f.m(0, b / 2, s / 2), { layer: 'wood', color: 0x8a6a48 });
  B.box(s + 0.02, b, b, f.m(0, s - b / 2, -s / 2), { layer: 'wood', color: 0x8a6a48 });
  B.box(s + 0.02, b, b, f.m(0, b / 2, -s / 2), { layer: 'wood', color: 0x8a6a48 });
  if (!opts.noCol) W.col.box(x, y + s / 2, z, s, s, s, ry, 'wood', { cover: true });
}

export function crateStack(W, x, y, z, ry, rng) {
  const n = rng.int(2, 5);
  for (let i = 0; i < n; i++) {
    const s = rng.range(0.9, 1.25);
    const lx = (i % 2) * 1.3 - 0.6, lz = Math.floor(i / 2) * 1.3 - 0.4;
    const c = Math.cos(ry), sn = Math.sin(ry);
    crate(W, x + lx * c + lz * sn, y, z - lx * sn + lz * c, ry + rng.range(-0.2, 0.2), s);
  }
  if (rng.chance(0.5)) crate(W, x, y + 1.2, z, ry + 0.3, 0.9);
}

export function drum(W, x, y, z, color = 0x3d5a3a, noCol = false) {
  const B = W.B(x, z);
  B.cylAt(0.3, 0.3, 0.9, 12, x, y + 0.45, z, { layer: 'metal', color, metal: 0.4, uvScale: 1 });
  B.cylAt(0.31, 0.31, 0.05, 12, x, y + 0.3, z, { layer: 'metal', color: 0x333333, metal: 0.5 });
  B.cylAt(0.31, 0.31, 0.05, 12, x, y + 0.62, z, { layer: 'metal', color: 0x333333, metal: 0.5 });
  if (!noCol) W.col.box(x, y + 0.45, z, 0.6, 0.9, 0.6, 0, 'metal', { cover: true });
}

export function sandbags(W, ax, az, bx, bz, rows = 3) {
  const len = Math.hypot(bx - ax, bz - az), ry = Math.atan2(bx - ax, bz - az);
  const n = Math.max(1, Math.round(len / 0.62));
  const y0 = W.hm.heightAt((ax + bx) / 2, (az + bz) / 2);
  const B = W.B((ax + bx) / 2, (az + bz) / 2);
  for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) {
    const t = (i + 0.5 + (r % 2) * 0.5) / n; if (t > 1) continue;
    const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
    const y = Math.max(y0, W.hm.heightAt(x, z) - 0.05) + 0.13 + r * 0.24;
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry + Math.PI / 2 + (Math.random() - 0.5) * 0.15), new THREE.Vector3(0.36, 0.14, 0.22));
    B.geometry(W.geo.sphere, m, { layer: 'canvas', color: 0xb8a070, colorJitter: 0.15, uvRepeat: [1, 1] });
  }
  W.col.box((ax + bx) / 2, y0 + rows * 0.12, (az + bz) / 2, 0.55, rows * 0.24 + 0.05, len, ry, 'canvas', { cover: true });
}

export function wall(W, ax, az, bx, bz, h = 2.6, t = 0.5, layer = 'stoneblock', color = 0xffffff, opts = {}) {
  const len = Math.hypot(bx - ax, bz - az), ry = Math.atan2(bx - ax, bz - az);
  const cx = (ax + bx) / 2, cz = (az + bz) / 2;
  const y0 = Math.min(W.hm.heightAt(ax, az), W.hm.heightAt(bx, bz), W.hm.heightAt(cx, cz)) - 0.5;
  const top = Math.max(W.hm.heightAt(ax, az), W.hm.heightAt(bx, bz), W.hm.heightAt(cx, cz)) + h;
  const H = top - y0;
  const B = W.B(cx, cz);
  B.box(t, H, len, M(cx, y0 + H / 2, cz, ry), { layer, color, uvScale: 3 });
  if (opts.cap !== false) B.box(t + 0.12, 0.18, len + 0.06, M(cx, top + 0.09, cz, ry), { layer: opts.capLayer || layer, color: opts.capColor ?? color, uvScale: 2 });
  if (opts.crenel) {
    const n = Math.floor(len / 1.6);
    for (let i = 0; i < n; i++) { const t2 = (i + 0.5) / n; B.box(t + 0.1, 0.8, 0.8, M(ax + (bx - ax) * t2, top + 0.58, az + (bz - az) * t2, ry), { layer, color, uvScale: 2 }); }
  }
  W.col.box(cx, y0 + H / 2 + (opts.crenel ? 0.4 : 0), cz, t, H + (opts.crenel ? 0.8 : 0.18), len, ry, layer === 'wood' ? 'wood' : 'stone', { cover: true });
  return top;
}

export function fence(W, ax, az, bx, bz, kind = 'wood') {
  const len = Math.hypot(bx - ax, bz - az), ry = Math.atan2(bx - ax, bz - az);
  const n = Math.max(1, Math.round(len / 2.4));
  const B = W.B((ax + bx) / 2, (az + bz) / 2);
  const postC = kind === 'wood' ? 0x7a5a3a : 0x777777;
  for (let i = 0; i <= n; i++) {
    const t = i / n; const x = ax + (bx - ax) * t, z = az + (bz - az) * t; const y = W.hm.heightAt(x, z);
    if (kind === 'wood') B.box(0.12, 1.5, 0.12, M(x, y + 0.7, z, ry), { layer: 'wood', color: postC });
    else B.cylAt(0.05, 0.05, 2.2, 6, x, y + 1.05, z, { layer: 'metal', color: postC, metal: 0.6 });
  }
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n;
    const x0 = ax + (bx - ax) * t0, z0 = az + (bz - az) * t0, x1 = ax + (bx - ax) * t1, z1 = az + (bz - az) * t1;
    const y0 = W.hm.heightAt(x0, z0), y1 = W.hm.heightAt(x1, z1);
    const rails = kind === 'wood' ? [0.45, 1.05] : [0.3, 0.9, 1.5, 2.1];
    for (const ry2 of rails) B.beam(new THREE.Vector3(x0, y0 + ry2, z0), new THREE.Vector3(x1, y1 + ry2, z1), kind === 'wood' ? 0.08 : 0.025, { layer: kind === 'wood' ? 'wood' : 'metal', color: kind === 'wood' ? 0x9a7a52 : 0x888888, round: kind !== 'wood', metal: kind === 'wood' ? 0 : 0.6 });
  }
  // one collider per span, so the fence follows the ground instead of floating
  // above it downhill (and sinking out of reach uphill)
  const FH = kind === 'wood' ? 1.4 : 2.2, data = { seeThrough: true, noStand: true };
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n;
    const x0 = ax + (bx - ax) * t0, z0 = az + (bz - az) * t0, x1 = ax + (bx - ax) * t1, z1 = az + (bz - az) * t1;
    const y0 = W.hm.heightAt(x0, z0), y1 = W.hm.heightAt(x1, z1), lo = Math.min(y0, y1), hi = Math.max(y0, y1);
    W.col.box((x0 + x1) / 2, (lo + hi + FH) / 2, (z0 + z1) / 2, 0.15, hi + FH - lo, len / n, ry, kind === 'wood' ? 'wood' : 'metal', data);
  }
}

export function watchtower(W, x, z, ry = 0) {
  const y = W.hm.heightAt(x, z) - 0.3;
  const B = W.B(x, z);
  const H = 6.2, s = 1.6;
  const f = frame(x, y, z, ry);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const [bx, by, bz] = f.p(sx * s, 0, sz * s), [tx, ty, tz] = f.p(sx * s * 0.8, H, sz * s * 0.8);
    B.beam(new THREE.Vector3(bx, by, bz), new THREE.Vector3(tx, ty + 0.2, tz), 0.22, { layer: 'wood', color: 0x7a5a3a });
  }
  // cross braces
  for (const [a, b] of [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]]) {
    const p0 = f.p(a[0] * s * 0.95, 0.6, a[1] * s * 0.95), p1 = f.p(b[0] * s * 0.85, H * 0.6, b[1] * s * 0.85);
    B.beam(new THREE.Vector3(...p0), new THREE.Vector3(...p1), 0.1, { layer: 'wood', color: 0x6a4a2a });
  }
  // platform
  B.box(s * 2.2, 0.2, s * 2.2, f.m(0, H, 0), { layer: 'wood', color: 0x9a7a52, uvScale: 2 });
  for (const [px, pz, w, d] of [[0, s * 1.1, s * 2.2, 0.1], [0, -s * 1.1, s * 2.2, 0.1], [s * 1.1, 0, 0.1, s * 2.2], [-s * 1.1, 0, 0.1, s * 2.2]]) B.box(w, 1.0, d, f.m(px, H + 0.6, pz), { layer: 'wood', color: 0x8a6a42 });
  // roof
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.box(0.1, 2.0, 0.1, f.m(sx * s * 1.05, H + 1.1, sz * s * 1.05), { layer: 'wood', color: 0x7a5a3a });
  B.box(s * 2.6, 0.12, s * 2.6, f.m(0, H + 2.15, 0, 0, 0.05), { layer: 'metal', color: 0x8a8a7a, metal: 0.3, uvScale: 2 });
  // ladder
  const [lx, , lz] = f.p(0, 0, s * 1.15);
  for (let k = 0; k < 2; k++) { const off = (k - 0.5) * 0.5; const [ax, , az] = f.p(off, 0, s * 1.2); B.beam(new THREE.Vector3(ax, y, az), new THREE.Vector3(ax, y + H + 0.2, az), 0.07, { layer: 'wood', color: 0x6a4a2a }); }
  for (let r = 0.4; r < H; r += 0.4) { const [ax, , az] = f.p(-0.25, 0, s * 1.2), [bx2, , bz2] = f.p(0.25, 0, s * 1.2); B.beam(new THREE.Vector3(ax, y + r, az), new THREE.Vector3(bx2, y + r, bz2), 0.05, { layer: 'wood', color: 0x6a4a2a }); }
  W.col.box(x, y + H, z, s * 2.2, 0.2, s * 2.2, ry, 'wood', {});
  for (const [px, pz, w, d] of [[0, s * 1.1, s * 2.2, 0.15], [0, -s * 1.1, s * 2.2, 0.15], [s * 1.1, 0, 0.15, s * 2.2], [-s * 1.1, 0, 0.15, s * 2.2]]) { const [wx, , wz] = f.p(px, 0, pz); W.col.box(wx, y + H + 0.6, wz, w, 1.0, d, ry, 'wood', { cover: true, noStand: true, noNav: true }); }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const [wx, , wz] = f.p(sx * s * 0.9, 0, sz * s * 0.9); W.col.box(wx, y + H / 2, wz, 0.25, H, 0.25, ry, 'wood', {}); }
  W.ladders.push({ x: lx, z: lz, y0: y, y1: y + H + 0.15, ry, topX: x, topZ: z });
  return { x, y: y + H + 0.1, z };
}

export function tent(W, x, z, ry, color = 0x6b7a4a) {
  const y = W.hm.heightAt(x, z);
  const B = W.B(x, z);
  const f = frame(x, y, z, ry);
  const w = 4, d = 5, h = 2.4;
  const slope = Math.atan2(h, w / 2);
  const sl = Math.hypot(w / 2, h);
  B.box(0.05, sl, d, f.m(-w / 4, h / 2, 0, 0, 0, -(Math.PI / 2 - slope)), { layer: 'canvas', color, uvScale: 2 });
  B.box(0.05, sl, d, f.m(w / 4, h / 2, 0, 0, 0, Math.PI / 2 - slope), { layer: 'canvas', color, uvScale: 2 });
  B.box(0.08, h, 0.08, f.m(0, h / 2, d / 2), { layer: 'wood', color: 0x6a4a2a });
  B.box(0.08, h, 0.08, f.m(0, h / 2, -d / 2), { layer: 'wood', color: 0x6a4a2a });
  B.box(0.06, 0.06, d, f.m(0, h, 0), { layer: 'wood', color: 0x6a4a2a });
  W.col.box(x, y + 1.0, z, w * 0.85, 2.0, d, ry, 'canvas', { noStand: true });
}

export function lampPost(W, x, z, kind = 'street') {
  const y = W.hm.heightAt(x, z);
  const B = W.B(x, z);
  const H = kind === 'street' ? 4.2 : 5.5;
  B.cylAt(0.09, 0.13, H, 8, x, y + H / 2, z, { layer: 'metal', color: 0x1c2420, metal: 0.7 });
  B.cylAt(0.22, 0.25, 0.35, 8, x, y + 0.17, z, { layer: 'metal', color: 0x1c2420, metal: 0.7 });
  if (kind === 'street') {
    B.cylAt(0.05, 0.05, 0.6, 6, x + 0.3, y + H - 0.1, z, { layer: 'metal', color: 0x1c2420, metal: 0.7 }, 0, 0, Math.PI / 2);
    B.cylAt(0.12, 0.2, 0.45, 8, x + 0.55, y + H - 0.25, z, { layer: 'metal', color: 0x1c2420, metal: 0.7 });
    B.sphereAt(0.13, x + 0.55, y + H - 0.48, z, { layer: 'glass', color: 0xffd9a0, emissive: 2.6 }, 1, 1, 1, 10);
    W.lamps.push({ x: x + 0.55, y: y + H - 0.6, z, color: 0xffb56a, r: 18 });
  } else {
    B.boxAt(0.6, 0.3, 0.3, x, y + H, z, 0, { layer: 'metal', color: 0x333333, metal: 0.5 });
    B.boxAt(0.5, 0.08, 0.25, x, y + H - 0.18, z, 0, { layer: 'glass', color: 0xfff2d0, emissive: 2.8 });
    W.lamps.push({ x, y: y + H - 0.4, z, color: 0xfff0d8, r: 26, flood: true });
  }
  W.col.box(x, y + H / 2, z, 0.25, H, 0.25, 0, 'metal', { noNav: false });
}

export function bench(W, x, z, ry) {
  const y = W.hm.heightAt(x, z);
  const B = W.B(x, z); const f = frame(x, y, z, ry);
  for (let i = 0; i < 4; i++) B.box(1.8, 0.05, 0.09, f.m(0, 0.45, -0.18 + i * 0.12), { layer: 'wood', color: 0x7a4a2a });
  for (let i = 0; i < 3; i++) B.box(1.8, 0.09, 0.04, f.m(0, 0.62 + i * 0.13, -0.24, 0, -0.2), { layer: 'wood', color: 0x7a4a2a });
  for (const sx of [-0.8, 0.8]) { B.box(0.06, 0.45, 0.5, f.m(sx, 0.22, 0), { layer: 'metal', color: 0x1f2a24, metal: 0.6 }); B.box(0.06, 0.5, 0.06, f.m(sx, 0.7, -0.26), { layer: 'metal', color: 0x1f2a24, metal: 0.6 }); }
  W.col.box(...f.p(0, 0.235, 0.02), 1.8, 0.47, 0.5, ry, 'wood', {});
  W.col.box(...f.p(0, 0.7, -0.25), 1.8, 0.46, 0.1, ry, 'wood', { noStand: true });
  W.benches.push({ x, y: y + 0.45, z, ry });
}

export function marketStall(W, x, z, ry, rng) {
  const y = W.hm.heightAt(x, z);
  const B = W.B(x, z); const f = frame(x, y, z, ry);
  const aw = rng.pick(PAL.awning);
  for (const sx of [-1.4, 1.4]) for (const sz of [-0.9, 0.9]) B.box(0.08, 2.4, 0.08, f.m(sx, 1.2, sz), { layer: 'wood', color: 0x6a4a2a });
  B.box(3.0, 0.08, 1.9, f.m(0, 0.9, 0), { layer: 'wood', color: 0x9a7a52 });
  B.box(3.0, 0.8, 0.05, f.m(0, 0.5, 0.95), { layer: 'wood', color: 0x8a6a42 });
  // striped awning
  for (let i = 0; i < 6; i++) B.box(0.52, 0.05, 2.3, f.m(-1.3 + i * 0.52, 2.45, 0.1, 0, 0.18), { layer: 'canvas', color: i % 2 ? 0xf4efe4 : aw });
  // goods: fruit piles as spheres
  const fruit = [0xe8c040, 0xd8343c, 0x7ab040, 0xf08a30, 0x8a4a2a];
  for (let i = 0; i < 18; i++) { const lx = rng.range(-1.3, 1.3), lz = rng.range(-0.7, 0.7); const [wx, wy, wz] = f.p(lx, 1.02, lz); B.sphereAt(rng.range(0.07, 0.12), wx, wy, wz, { layer: 'paint', color: rng.pick(fruit) }, 1, 1, 1, 8); }
  W.col.box(x, y + 0.5, z, 3.0, 1.0, 1.9, ry, 'wood', { cover: true });
}

export function fountain(W, x, z) {
  const y = W.hm.heightAt(x, z);
  const B = W.B(x, z);
  B.cylAt(4.2, 4.4, 0.7, 28, x, y + 0.35, z, { layer: 'stoneblock', color: 0xf0e6d4, uvScale: 2 });
  B.cylAt(3.8, 3.8, 0.72, 28, x, y + 0.37, z, { layer: 'glass', color: 0x3aa0b0, metal: 0.0 });
  B.cylAt(0.6, 0.8, 2.2, 12, x, y + 1.1, z, { layer: 'stoneblock', color: 0xf0e6d4 });
  B.cylAt(1.6, 1.2, 0.35, 16, x, y + 2.2, z, { layer: 'stoneblock', color: 0xf0e6d4 });
  B.cylAt(0.3, 0.4, 1.0, 10, x, y + 2.8, z, { layer: 'stoneblock', color: 0xf0e6d4 });
  B.sphereAt(0.45, x, y + 3.45, z, { layer: 'stoneblock', color: 0xe8c27a, metal: 0.6 }, 1, 1, 1, 12);
  W.col.cyl(x, y + 0.35, z, 4.35, 0.7, 'stone', { cover: true });
  W.col.cyl(x, y + 1.6, z, 0.75, 3.2, 'stone', {});
  W.fountains.push({ x, y: y + 2.5, z });
}

export function powerPole(W, x, z, ry) {
  const y = W.hm.heightAt(x, z);
  const B = W.B(x, z);
  B.cylAt(0.12, 0.16, 8.5, 6, x, y + 4.25, z, { layer: 'wood', color: 0x5a4632 });
  const f = frame(x, y, z, ry);
  B.box(2.2, 0.12, 0.12, f.m(0, 7.9, 0), { layer: 'wood', color: 0x5a4632 });
  for (const sx of [-0.9, 0, 0.9]) { const [wx, wy, wz] = f.p(sx, 8.05, 0); B.cylAt(0.05, 0.06, 0.18, 6, wx, wy, wz, { layer: 'paint', color: 0xeeeeee }); }
  W.col.box(x, y + 4, z, 0.3, 8, 0.3, 0, 'wood', {});
  return f;
}

export function flagPole(W, x, z, h = 9) {
  const y = W.hm.heightAt(x, z);
  const B = W.B(x, z);
  B.cylAt(0.06, 0.09, h, 8, x, y + h / 2, z, { layer: 'metal', color: 0xdddddd, metal: 0.8 });
  B.sphereAt(0.12, x, y + h + 0.05, z, { layer: 'metal', color: 0xe8c27a, metal: 0.9 }, 1, 1, 1, 8);
  B.cylAt(0.4, 0.5, 0.4, 10, x, y + 0.2, z, { layer: 'concrete', color: 0xcccccc });
  W.col.box(x, y + h / 2, z, 0.25, h, 0.25, 0, 'metal', {});
  return { x, y: y + h - 0.2, z };
}

export function shed(W, x, z, ry, w = 6, d = 5, h = 3, color = 0xa0a8a8) {
  const y = W.hm.heightAt(x, z) - 0.2;
  const B = W.B(x, z); const f = frame(x, y, z, ry);
  B.box(w, h, d, f.m(0, h / 2, 0), { layer: 'metal', color, metal: 0.25, uvScale: 2, skip: 'pz' });
  B.box(w, h, 0.05, f.m(0, h / 2, d / 2), { layer: 'metal', color, metal: 0.25, uvScale: 2 });
  B.box(1.6, 2.2, 0.08, f.m(-w / 4, 1.1, d / 2 + 0.03), { layer: 'wood', color: 0x5a4a3a });
  B.box(w + 0.6, 0.12, d + 0.8, f.m(0, h + 0.25, 0, 0, 0.08), { layer: 'metal', color: 0x9a9890, metal: 0.3, uvScale: 2 });
  W.col.box(x, y + h / 2, z, w, h, d, ry, 'metal', {});
}

export function hedgeRow(W, ax, az, bx, bz) { /* placed by vegetation (bush instances) */ W.hedges.push([ax, az, bx, bz]); }

export function streetSign(W, x, z, ry, color = 0x2a5aa0) {
  const y = W.hm.heightAt(x, z);
  const B = W.B(x, z); const f = frame(x, y, z, ry);
  B.cylAt(0.04, 0.04, 2.6, 6, x, y + 1.3, z, { layer: 'metal', color: 0x888888, metal: 0.7 });
  B.box(0.9, 0.5, 0.04, f.m(0, 2.4, 0), { layer: 'paint', color });
}

// Lofted clinker-style fishing boat hull: pointed stem, rising sheer, flat
// transom. Stations run stern (s=0) -> bow (s=1); sections run keel -> gunwale.
function hullDims(L, Wd, D) {
  const beam = (s) => Wd / 2 * (s < 0.45 ? 0.8 + 0.2 * Math.sin(s / 0.45 * Math.PI / 2) : Math.max(0.015, Math.pow(Math.cos((s - 0.45) / 0.55 * Math.PI / 2), 0.75)));
  const sheer = (s) => D * 0.5 + D * 0.42 * Math.pow(s, 2.4);
  const keel = (s) => -D * 0.42 + D * 0.55 * Math.pow(Math.max(0, s - 0.6) / 0.4, 2);
  const sec = (s, a, inset = 0) => { // a: 0 keel .. 1 gunwale
    const b = Math.max(0, beam(s) - inset), k = keel(s) + inset, h = sheer(s);
    const t = a * Math.PI / 2;
    return [b * Math.pow(Math.sin(t), 0.8), k + (h - k) * (1 - Math.cos(t))];
  };
  return { beam, sheer, keel, sec };
}
function hullGeo(L, Wd, D, a0, a1, inset = 0, inner = false) {
  const H = hullDims(L, Wd, D), NS = 16, NJ = 5, pos = [], uv = [], idx = [];
  for (const side of [1, -1]) {
    const base = pos.length / 3;
    for (let i = 0; i <= NS; i++) {
      const s = i / NS;
      for (let j = 0; j <= NJ; j++) {
        const a = a0 + (a1 - a0) * j / NJ;
        const [zz, yy] = H.sec(s, a, inset);
        pos.push(-L / 2 + s * L, yy, zz * side); uv.push(s * L * 0.5, a * 1.6);
      }
    }
    for (let i = 0; i < NS; i++) for (let j = 0; j < NJ; j++) {
      const A = base + i * (NJ + 1) + j, Bq = A + NJ + 1, C = Bq + 1, Dq = A + 1;
      const out = (side > 0) !== inner;
      if (out) idx.push(A, Bq, C, A, C, Dq); else idx.push(A, C, Bq, A, Dq, C);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
export function boat(W, x, z, ry, color = 0x2f7fb5, size = 1) {
  const B = W.B(x, z); const f = frame(x, 0, z, ry);
  const L = 6 * size, Wd = 2.0 * size, D = 1.05 * size, H = hullDims(L, Wd, D);
  const r = (Math.abs(Math.sin(x * 12.9898 + z * 78.233)) * 43758.5) % 1;
  const trim = [0xf2ece0, 0xd8343c, 0x1f3a5a, 0xe8c040][Math.floor(r * 4)];
  const put = (g, o) => { B.geometry(g, f.m(0, 0, 0), o); g.dispose(); };
  // outside: antifouling bottom, painted topsides, contrasting sheer strake
  put(hullGeo(L, Wd, D, 0, 0.34), { layer: 'paint', color: 0x6a1f1a });
  put(hullGeo(L, Wd, D, 0.34, 0.84), { layer: 'wood', color, uvRepeat: [1, 1] });
  put(hullGeo(L, Wd, D, 0.84, 1), { layer: 'paint', color: trim === color ? 0xf2ece0 : trim });
  // inside planking (weathered wood) + floorboards
  put(hullGeo(L, Wd, D, 0.3, 1, 0.06 * size, true), { layer: 'wood', color: 0xa8865c, uvRepeat: [1, 1] });
  const floorY = H.keel(0.4) + D * 0.32;
  B.box(L * 0.7, 0.05, H.beam(0.4) * 1.3, f.m(-L * 0.06, floorY, 0), { layer: 'wood', color: 0x8a6a48 });
  // transom
  const tp = [], ti = [], NJ = 8;
  tp.push(-L / 2, (H.keel(0) + H.sheer(0)) / 2, 0);
  for (let j = 0; j <= NJ * 2; j++) { const a = j <= NJ ? 1 - j / NJ : (j - NJ) / NJ, side = j <= NJ ? 1 : -1; const [zz, yy] = H.sec(0, a); tp.push(-L / 2, yy, zz * side); }
  for (let j = 1; j <= NJ * 2; j++) ti.push(0, j + 1, j);
  const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3)); tg.setIndex(ti); tg.computeVertexNormals();
  put(tg, { layer: 'wood', color });
  // gunwale rails along the sheer
  const NS = 12;
  for (let i = 0; i < NS; i++) {
    const s0 = i / NS, s1 = (i + 1) / NS;
    for (const side of [1, -1]) {
      const p0 = new THREE.Vector3(-L / 2 + s0 * L, H.sheer(s0) + 0.03, H.beam(s0) * side), p1 = new THREE.Vector3(-L / 2 + s1 * L, H.sheer(s1) + 0.03, H.beam(s1) * side);
      const len = p0.distanceTo(p1), mid = p0.clone().add(p1).multiplyScalar(0.5);
      const m = f.m(mid.x, mid.y, mid.z).multiply(new THREE.Matrix4().makeRotationY(-Math.atan2(p1.z - p0.z, p1.x - p0.x))).multiply(new THREE.Matrix4().makeRotationZ(Math.atan2(p1.y - p0.y, Math.hypot(p1.x - p0.x, p1.z - p0.z))));
      B.box(len + 0.02, 0.07 * size, 0.09 * size, m, { layer: 'wood', color: 0x6a4a2e });
    }
  }
  // thwarts (seats)
  for (const s of [0.22, 0.5, 0.72]) B.box(0.28 * size, 0.05, H.beam(s) * 1.9, f.m(-L / 2 + s * L, H.sheer(s) - 0.22 * size, 0), { layer: 'wood', color: 0xb89a70 });
  // stem post
  B.box(0.1 * size, D * 0.9, 0.08 * size, f.m(L / 2 - 0.02, H.sheer(1) - D * 0.4, 0), { layer: 'wood', color: 0x6a4a2e });
  if (r < 0.55) { // outboard motor on the transom
    const ty = H.sheer(0);
    B.box(0.42 * size, 0.5 * size, 0.36 * size, f.m(-L / 2 - 0.22 * size, ty + 0.1 * size, 0), { layer: 'paint', color: r < 0.3 ? 0x1a1a1a : 0xe8e4da });
    B.box(0.12 * size, 0.85 * size, 0.1 * size, f.m(-L / 2 - 0.26 * size, ty - 0.5 * size, 0), { layer: 'metal', color: 0x2a2a2a, metal: 0.6 });
    B.box(0.5 * size, 0.04, 0.05, f.m(-L / 2 + 0.05, ty + 0.2 * size, 0), { layer: 'metal', color: 0x222222, metal: 0.4 });
  } else { // oars resting across the thwarts
    for (const side of [1, -1]) B.box(L * 0.62, 0.05, 0.05, f.m(-L * 0.03, H.sheer(0.5) - 0.12, side * H.beam(0.5) * 0.55), { layer: 'wood', color: 0xc8a878 });
  }
  if (r > 0.75) { // nets / buoys heap
    B.box(0.9 * size, 0.25, 0.8 * size, f.m(-L * 0.28, floorY + 0.15, 0), { layer: 'canvas', color: 0x3a6a5a });
    B.cylAt(0.12, 0.12, 0.25, 8, ...f.p(-L * 0.18, floorY + 0.2, 0.35 * size), { layer: 'paint', color: 0xff7a1a });
  }
  W.boats.push({ x, z, ry, size });
  // collision: floor and two side walls per hull section + transom, so you can
  // step into the boat and the bow tapers like the hull does
  const NSEG = 4, data = { noNav: true }, wall = { noNav: true, noStand: true };
  for (let k = 0; k < NSEG; k++) {
    const s0 = k / NSEG, s1 = (k + 1) / NSEG, sm = (s0 + s1) / 2, lx = -L / 2 + sm * L, segL = L / NSEG;
    const b0 = H.beam(s0), b1 = H.beam(s1), kb = Math.min(H.keel(s0), H.keel(s1)), sh = H.sheer(sm);
    W.col.box(...f.p(lx, (kb + floorY) / 2, 0), segL, floorY - kb, b0 + b1, ry, 'wood', data);
    for (const side of [1, -1]) {
      const dz = side * (b1 - b0), ang = Math.atan2(-dz, segL);
      W.col.box(...f.p(lx, (floorY + sh) / 2, side * ((b0 + b1) / 2 - 0.05)), Math.hypot(segL, dz), sh - floorY, 0.12, ry + ang, 'wood', wall);
    }
  }
  W.col.box(...f.p(-L / 2 + 0.06, (floorY + H.sheer(0)) / 2, 0), 0.12, H.sheer(0) - floorY, H.beam(0) * 2, ry, 'wood', wall);
}

export function pier(W, x0, z0, x1, z1, width = 4) {
  const len = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(x1 - x0, z1 - z0);
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const B = W.B(cx, cz);
  const deck = 1.6;
  B.box(width, 0.25, len, M(cx, deck, cz, ry), { layer: 'wood', color: 0xa08460, uvScale: 2 });
  const n = Math.floor(len / 3);
  for (let i = 0; i <= n; i++) for (const s of [-1, 1]) {
    const t = i / n; const px = x0 + (x1 - x0) * t + Math.cos(ry) * s * width / 2 * 0.9, pz = z0 + (z1 - z0) * t - Math.sin(ry) * s * width / 2 * 0.9;
    const ground = W.hm.heightAt(px, pz);
    const h = deck - ground + 0.4;
    B.cylAt(0.16, 0.18, h, 7, px, ground + h / 2 - 0.4, pz, { layer: 'wood', color: 0x6a5a42 });
  }
  W.col.box(cx, deck - 0.1, cz, width, 0.45, len, ry, 'wood', { noNav: false, pier: true });
  return { deck };
}
