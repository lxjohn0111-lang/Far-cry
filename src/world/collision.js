// Static collision world: Y-rotated boxes in a spatial hash + heightfield terrain.
// Provides raycasts, ground height queries, cylinder push-out and a nav grid.
import { clamp } from '../core/math.js';
import { WORLD_HALF, HM_N, CELL } from './layout.js';

const HASH = 16;

export class Collider {
  constructor(cx, cy, cz, hx, hy, hz, ry = 0, mat = 'concrete', data = null) {
    this.cx = cx; this.cy = cy; this.cz = cz; this.hx = hx; this.hy = hy; this.hz = hz;
    this.ry = ry; this.c = Math.cos(ry); this.s = Math.sin(ry);
    this.mat = mat; this.data = data; this.id = 0; this.enabled = true;
    this.top = cy + hy; this.bottom = cy - hy;
    const ex = Math.abs(hx * this.c) + Math.abs(hz * this.s), ez = Math.abs(hx * this.s) + Math.abs(hz * this.c);
    this.minx = cx - ex; this.maxx = cx + ex; this.minz = cz - ez; this.maxz = cz + ez;
  }
  // world -> local (inverse of three.js rotation.y)
  toLocal(x, z) { const dx = x - this.cx, dz = z - this.cz; return [dx * this.c - dz * this.s, dx * this.s + dz * this.c]; }
  toWorldDir(lx, lz) { return [lx * this.c + lz * this.s, -lx * this.s + lz * this.c]; }
  containsXZ(x, z, pad = 0) { const [lx, lz] = this.toLocal(x, z); return Math.abs(lx) <= this.hx + pad && Math.abs(lz) <= this.hz + pad; }
}

export class CollisionWorld {
  constructor(hm) {
    this.hm = hm;
    this.cells = new Map();
    this.all = [];
    this.stamp = 0;
    this.nav = null;
  }

  add(col) {
    col.id = this.all.length;
    this.all.push(col);
    const i0 = Math.floor(col.minx / HASH), i1 = Math.floor(col.maxx / HASH), j0 = Math.floor(col.minz / HASH), j1 = Math.floor(col.maxz / HASH);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = i * 73856093 ^ j * 19349663;
      let arr = this.cells.get(k); if (!arr) { arr = []; this.cells.set(k, arr); }
      arr.push(col);
    }
    return col;
  }
  box(cx, cy, cz, sx, sy, sz, ry = 0, mat = 'concrete', data = null) { return this.add(new Collider(cx, cy, cz, sx / 2, sy / 2, sz / 2, ry, mat, data)); }
  // Round column: four slabs at 45° steps. Their union hugs the circle within
  // about 4% (a square box would poke out at the corners: invisible walls).
  cyl(cx, cy, cz, r, h, mat = 'concrete', data = null) {
    const out = [];
    for (let k = 0; k < 4; k++) out.push(this.box(cx, cy, cz, r * 1.92, h, r * 0.8, k * Math.PI / 4, mat, data));
    return out;
  }
  // Six-sided prism (three.js CylinderGeometry with 6 segments): circumradius R,
  // first vertex in the direction of rotation ry from +z.
  hex(cx, cy, cz, R, h, ry = 0, mat = 'concrete', data = null) {
    for (let k = 0; k < 3; k++) this.box(cx, cy, cz, R * Math.sqrt(3), h, R, ry + k * Math.PI / 3, mat, data);
  }
  // Cone or tapered tower as stacked round bands. y0 = base.
  cone(cx, y0, cz, rBottom, rTop, h, bands = 4, mat = 'concrete', data = null) {
    for (let i = 0; i < bands; i++) {
      const t = (i + 0.5) / bands, r = rBottom + (rTop - rBottom) * t;
      if (r < 0.15) continue;
      this.cyl(cx, y0 + h * (i + 0.5) / bands, cz, r, h / bands, mat, data);
    }
  }

  query(minx, minz, maxx, maxz, out = []) {
    out.length = 0;
    const st = ++this.stamp;
    const i0 = Math.floor(minx / HASH), i1 = Math.floor(maxx / HASH), j0 = Math.floor(minz / HASH), j1 = Math.floor(maxz / HASH);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const arr = this.cells.get(i * 73856093 ^ j * 19349663); if (!arr) continue;
      for (const c of arr) { if (c._st === st || !c.enabled) continue; c._st = st; if (c.maxx < minx || c.minx > maxx || c.maxz < minz || c.minz > maxz) continue; out.push(c); }
    }
    return out;
  }

  // Highest walkable surface at (x,z) not higher than maxY (step limit). Includes terrain.
  groundAt(x, z, maxY = 1e9, radius = 0) {
    let g = this.hm.heightAt(x, z);
    let hitCol = null;
    const list = this.query(x - radius - 0.1, z - radius - 0.1, x + radius + 0.1, z + radius + 0.1, this._tmpG || (this._tmpG = []));
    for (const c of list) {
      if (c.top > maxY || c.top <= g || c.data?.noStand) continue;
      if (c.containsXZ(x, z, radius * 0.6)) { g = c.top; hitCol = c; }
    }
    this.lastGround = hitCol;
    return g;
  }

  // Push a vertical cylinder out of boxes. pos {x,y,z} = feet. Returns true if collided.
  resolveCylinder(pos, radius, height, stepH = 0.45) {
    let hit = false;
    const list = this.query(pos.x - radius - 0.5, pos.z - radius - 0.5, pos.x + radius + 0.5, pos.z + radius + 0.5, this._tmpR || (this._tmpR = []));
    for (let iter = 0; iter < 2; iter++) {
      for (const c of list) {
        if (c.data?.noCollide) continue;
        if (pos.y + height <= c.bottom || pos.y >= c.top - stepH) continue;
        const [lx, lz] = c.toLocal(pos.x, pos.z);
        const qx = clamp(lx, -c.hx, c.hx), qz = clamp(lz, -c.hz, c.hz);
        let dx = lx - qx, dz = lz - qz;
        const d2 = dx * dx + dz * dz;
        if (d2 > radius * radius) continue;
        let px, pz;
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2); const push = radius - d;
          px = dx / d * push; pz = dz / d * push;
        } else {
          // inside: push out along the shallowest axis
          const ox = c.hx - Math.abs(lx) + radius, oz = c.hz - Math.abs(lz) + radius;
          if (ox < oz) { px = Math.sign(lx || 1) * ox; pz = 0; } else { px = 0; pz = Math.sign(lz || 1) * oz; }
        }
        const [wx, wz] = c.toWorldDir(px, pz);
        pos.x += wx; pos.z += wz;
        hit = true;
      }
    }
    return hit;
  }

  // Ceiling check: lowest box bottom above y within radius
  ceilingAt(x, z, y, radius) {
    let ceil = 1e9;
    const list = this.query(x - radius, z - radius, x + radius, z + radius, this._tmpC || (this._tmpC = []));
    for (const c of list) { if (c.bottom >= y && c.bottom < ceil && c.containsXZ(x, z, radius * 0.5) && !c.data?.noCollide) ceil = c.bottom; }
    return ceil;
  }

  // Ray vs boxes + terrain. Returns {t, x,y,z, nx,ny,nz, collider|null, terrain:bool} or null
  raycast(ox, oy, oz, dx, dy, dz, maxT = 500, opts = {}) {
    let best = null, bestT = maxT;
    // boxes: walk the hash cells along the ray (2D DDA over XZ)
    const st = ++this.stamp;
    let cx = Math.floor(ox / HASH), cz = Math.floor(oz / HASH);
    const stepX = dx > 0 ? 1 : -1, stepZ = dz > 0 ? 1 : -1;
    const tDX = Math.abs(dx) > 1e-9 ? Math.abs(HASH / dx) : 1e9, tDZ = Math.abs(dz) > 1e-9 ? Math.abs(HASH / dz) : 1e9;
    let tMX = Math.abs(dx) > 1e-9 ? ((dx > 0 ? (cx + 1) * HASH - ox : ox - cx * HASH) / Math.abs(dx)) : 1e9;
    let tMZ = Math.abs(dz) > 1e-9 ? ((dz > 0 ? (cz + 1) * HASH - oz : oz - cz * HASH) / Math.abs(dz)) : 1e9;
    let tCell = 0;
    for (let guard = 0; guard < 200 && tCell < bestT; guard++) {
      const arr = this.cells.get(cx * 73856093 ^ cz * 19349663);
      if (arr) for (const c of arr) {
        if (c._st === st || !c.enabled) continue; c._st = st;
        if (opts.ignore && opts.ignore(c)) continue;
        const h = this._rayBox(c, ox, oy, oz, dx, dy, dz, bestT);
        if (h) { bestT = h.t; best = h; }
      }
      if (tMX < tMZ) { tCell = tMX; tMX += tDX; cx += stepX; } else { tCell = tMZ; tMZ += tDZ; cz += stepZ; }
    }
    if (!opts.noTerrain) {
      const th = this.rayTerrain(ox, oy, oz, dx, dy, dz, bestT);
      if (th && th.t < bestT) { best = th; bestT = th.t; }
    }
    return best;
  }

  _rayBox(c, ox, oy, oz, dx, dy, dz, maxT) {
    const [lox, loz] = c.toLocal(ox, oz);
    const ldx = dx * c.c - dz * c.s, ldz = dx * c.s + dz * c.c;
    const loy = oy - c.cy;
    let tmin = 0, tmax = maxT, nAxis = -1, nSign = 0;
    const o = [lox, loy, loz], d = [ldx, dy, ldz], hs = [c.hx, c.hy, c.hz];
    for (let a = 0; a < 3; a++) {
      if (Math.abs(d[a]) < 1e-9) { if (o[a] < -hs[a] || o[a] > hs[a]) return null; continue; }
      let t1 = (-hs[a] - o[a]) / d[a], t2 = (hs[a] - o[a]) / d[a];
      let sgn = -1;
      if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; sgn = 1; }
      if (t1 > tmin) { tmin = t1; nAxis = a; nSign = sgn; }
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return null;
    }
    if (nAxis < 0) return null; // origin inside
    const ln = [0, 0, 0]; ln[nAxis] = nSign;
    const [wnx, wnz] = c.toWorldDir(ln[0], ln[2]);
    return { t: tmin, x: ox + dx * tmin, y: oy + dy * tmin, z: oz + dz * tmin, nx: wnx, ny: ln[1], nz: wnz, collider: c, terrain: false };
  }

  rayTerrain(ox, oy, oz, dx, dy, dz, maxT = 500) {
    const hm = this.hm;
    let t = 0, prevT = 0;
    let above = oy - hm.heightAt(ox, oz);
    if (above < 0) return { t: 0, x: ox, y: oy, z: oz, nx: 0, ny: 1, nz: 0, collider: null, terrain: true };
    while (t < maxT) {
      const step = clamp(above * 0.5, 0.4, 8);
      prevT = t; t += step;
      const x = ox + dx * t, y = oy + dy * t, z = oz + dz * t;
      above = y - hm.heightAt(x, z);
      if (above < 0) {
        let a = prevT, b = t;
        for (let k = 0; k < 10; k++) { const m = (a + b) / 2; const hy = oy + dy * m - hm.heightAt(ox + dx * m, oz + dz * m); if (hy < 0) b = m; else a = m; }
        const tt = (a + b) / 2;
        const hx = ox + dx * tt, hz = oz + dz * tt;
        const n = hm.normalAt(hx, hz);
        return { t: tt, x: hx, y: oy + dy * tt, z: hz, nx: n.x, ny: n.y, nz: n.z, collider: null, terrain: true };
      }
      if (y > 400 && dy > 0) break;
    }
    return null;
  }

  lineOfSight(ax, ay, az, bx, by, bz) {
    const dx = bx - ax, dy = by - ay, dz = bz - az; const d = Math.hypot(dx, dy, dz);
    if (d < 0.01) return true;
    const h = this.raycast(ax, ay, az, dx / d, dy / d, dz / d, d - 0.3, { ignore: (c) => c.data?.seeThrough });
    return !h;
  }

  // ---------------- nav grid ----------------
  buildNav() {
    const N = HM_N; const hm = this.hm;
    const g = new Uint8Array(N * N); // 0 free, 1 blocked
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const idx = j * N + i; const h = hm.h[idx];
      if (h < 0.25) { g[idx] = 1; continue; }
      const n = hm.normals[idx * 4 + 1] / 255 * 2 - 1;
      if (n < 0.78) g[idx] = 1;
    }
    for (const c of this.all) {
      if (c.data?.noNav || c.data?.noCollide) continue;
      if (c.hy * 2 < 0.7) continue;
      const i0 = Math.floor((c.minx + WORLD_HALF) / CELL), i1 = Math.floor((c.maxx + WORLD_HALF) / CELL);
      const j0 = Math.floor((c.minz + WORLD_HALF) / CELL), j1 = Math.floor((c.maxz + WORLD_HALF) / CELL);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        if (i < 0 || j < 0 || i >= N || j >= N) continue;
        const x = (i + 0.5) * CELL - WORLD_HALF, z = (j + 0.5) * CELL - WORLD_HALF;
        if (c.containsXZ(x, z, 0.45)) g[j * N + i] = 1;
      }
    }
    this.nav = g;
  }
  navFree(x, z) {
    const i = Math.floor((x + WORLD_HALF) / CELL), j = Math.floor((z + WORLD_HALF) / CELL);
    if (i < 0 || j < 0 || i >= HM_N || j >= HM_N) return false;
    return this.nav[j * HM_N + i] === 0;
  }

  // A* on the 2m grid. Returns array of {x,z} or null.
  findPath(sx, sz, tx, tz, maxNodes = 6000) {
    const N = HM_N, nav = this.nav;
    const toI = (x) => clamp(Math.floor((x + WORLD_HALF) / CELL), 0, N - 1);
    let si = toI(sx), sj = toI(sz), ti = toI(tx), tj = toI(tz);
    const free = (i, j) => nav[j * N + i] === 0;
    const nearestFree = (i, j) => { if (free(i, j)) return [i, j]; for (let r = 1; r < 6; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) { const a = clamp(i + di, 0, N - 1), b = clamp(j + dj, 0, N - 1); if (free(a, b)) return [a, b]; } return null; };
    const s = nearestFree(si, sj), t = nearestFree(ti, tj);
    if (!s || !t) return null;
    [si, sj] = s; [ti, tj] = t;
    if (!this._astar) this._astar = { g: new Float32Array(N * N), from: new Int32Array(N * N), seen: new Uint32Array(N * N), closed: new Uint32Array(N * N), gen: 0 };
    const A = this._astar; A.gen++;
    const gen = A.gen;
    const heap = []; // [f, idx]
    const push = (f, idx) => { heap.push([f, idx]); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
    const pop = () => { const top = heap[0]; const last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
    const H = (i, j) => { const dx = Math.abs(i - ti), dz = Math.abs(j - tj); return (dx + dz) + (1.414 - 2) * Math.min(dx, dz); };
    const sIdx = sj * N + si, tIdx = tj * N + ti;
    A.g[sIdx] = 0; A.seen[sIdx] = gen; A.from[sIdx] = -1;
    push(H(si, sj), sIdx);
    let expanded = 0, found = false, bestIdx = sIdx, bestH = H(si, sj);
    const dirs = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
    while (heap.length && expanded < maxNodes) {
      const [, idx] = pop();
      if (A.closed[idx] === gen) continue;
      A.closed[idx] = gen; expanded++;
      if (idx === tIdx) { found = true; break; }
      const i = idx % N, j = (idx / N) | 0;
      const hh = H(i, j); if (hh < bestH) { bestH = hh; bestIdx = idx; }
      for (const [di, dj, cost] of dirs) {
        const ni = i + di, nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
        const nIdx = nj * N + ni;
        if (nav[nIdx] !== 0 || A.closed[nIdx] === gen) continue;
        if (di && dj && (nav[j * N + ni] !== 0 || nav[nj * N + i] !== 0)) continue;
        const ng = A.g[idx] + cost;
        if (A.seen[nIdx] !== gen || ng < A.g[nIdx]) { A.seen[nIdx] = gen; A.g[nIdx] = ng; A.from[nIdx] = idx; push(ng + H(ni, nj) * 1.15, nIdx); }
      }
    }
    let cur = found ? tIdx : bestIdx;
    const pts = [];
    while (cur !== -1 && pts.length < 2000) { const i = cur % N, j = (cur / N) | 0; pts.push({ x: (i + 0.5) * CELL - WORLD_HALF, z: (j + 0.5) * CELL - WORLD_HALF }); cur = A.from[cur]; if (cur === sIdx) { pts.push({ x: sx, z: sz }); break; } }
    pts.reverse();
    // string pulling: drop points with free straight line
    const out = [pts[0]];
    let k = 0;
    while (k < pts.length - 1) {
      let far = k + 1;
      for (let m = pts.length - 1; m > k + 1; m--) { if (this._gridLine(pts[k], pts[m])) { far = m; break; } }
      out.push(pts[far]); k = far;
    }
    return out;
  }
  _gridLine(a, b) {
    const d = Math.hypot(b.x - a.x, b.z - a.z); const n = Math.ceil(d / 1.0);
    for (let s = 1; s < n; s++) { const t = s / n; if (!this.navFree(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)) return false; }
    return true;
  }
}
