// Procedural island heightmap + splat + road data. Pure JS (no three.js) so it
// can also run in Node for previews.
import { Simplex2, clamp, smoothstep, lerp, catmullRom2 } from '../core/math.js';
import { WORLD_SIZE, WORLD_HALF, HM_N, CELL, ISLAND_BLOBS, LOC, ROADS, AIRFIELD_RECT } from './layout.js';

export class Heightmap {
  constructor(seed = 7) {
    this.N = HM_N;
    this.cell = CELL;
    this.half = WORLD_HALF;
    this.noise = new Simplex2(seed);
    this.noise2 = new Simplex2(seed * 3 + 11);
    this.h = new Float32Array(HM_N * HM_N);
    this.land = new Float32Array(HM_N * HM_N);
    this.roadDist = new Float32Array(HM_N * HM_N).fill(1e4);
    this.roadType = new Uint8Array(HM_N * HM_N);   // 0 none, 1 paved, 2 dirt
    this.zoneMask = new Uint8Array(HM_N * HM_N);   // 1 = inside a flattened location
    this.splat = null;
    this.roads = [];
  }

  // ---------- generation ----------
  generate() {
    this._baseRows(0, this.N);
    this._flattenZones();
    this._buildRoads();
    this._computeSplat();
    return this;
  }

  async generateAsync(progress) {
    const steps = 8, rows = this.N / steps;
    for (let s = 0; s < steps; s++) {
      this._baseRows(s * rows, (s + 1) * rows);
      progress && progress(s / steps * 0.6);
      await new Promise(r => setTimeout(r, 0));
    }
    this._flattenZones(); progress && progress(0.65); await new Promise(r => setTimeout(r, 0));
    this._buildRoads(); progress && progress(0.8); await new Promise(r => setTimeout(r, 0));
    this._computeSplat(); progress && progress(1);
    return this;
  }

  _baseRows(jStart, jEnd) {
    const N = this.N, n = this.noise, n2 = this.noise2;
    for (let j = jStart; j < jEnd; j++) {
      for (let i = 0; i < N; i++) {
        const x = (i + 0.5) * CELL - WORLD_HALF, z = (j + 0.5) * CELL - WORLD_HALF;
        const idx = j * N + i;
        let L = -1;
        for (const b of ISLAND_BLOBS) {
          const c = Math.cos(b[4]), s = Math.sin(b[4]);
          const dx = x - b[0], dz = z - b[1];
          const rx = (dx * c - dz * s) / b[2], rz = (dx * s + dz * c) / b[3];
          L = Math.max(L, 1 - Math.sqrt(rx * rx + rz * rz));
        }
        L += n.fbm(x * 0.0022, z * 0.0022, 4) * 0.16 + n2.fbm(x * 0.009, z * 0.009, 3) * 0.035;
        this.land[idx] = L;
        let h;
        if (L < 0) {
          const d = -L;
          h = -0.6 - d * 18 - smoothstep(0.04, 0.35, d) * 38 + n2.fbm(x * 0.01, z * 0.01, 2) * 1.2;
          h = Math.max(h, -48);
        } else {
          const beach = smoothstep(0, 0.07, L) * 2.6;
          const inland = smoothstep(0.05, 0.45, L);
          const hills = (n.fbm(x * 0.0026 + 17, z * 0.0026 - 4, 5) * 0.5 + 0.5) * 58 * inland;
          // central mountain range and NE highlands
          const m1 = Math.exp(-(((x - 160) ** 2) / (300 * 300) + ((z + 290) ** 2) / (260 * 260)));
          const m2 = Math.exp(-(((x - 470) ** 2) / (220 * 220) + ((z + 300) ** 2) / (240 * 240)));
          const m3 = Math.exp(-(((x + 380) ** 2) / (260 * 260) + ((z + 420) ** 2) / (240 * 240)));
          const ridge = n.ridged(x * 0.0035 + 3, z * 0.0035 + 9, 5);
          const mountains = (m1 * 150 + m2 * 85 + m3 * 70) * (0.55 + ridge * 0.7) * inland;
          const detail = n2.fbm(x * 0.02, z * 0.02, 3) * 2.2 * inland;
          h = beach + hills + mountains + detail + 0.4;
        }
        this.h[idx] = h;
      }
    }
  }

  _zoneApply(cx, cz, r, b, target, rect) {
    const N = this.N;
    const ext = rect ? Math.hypot(rect.w, rect.d) / 2 + rect.blend : r + b;
    const i0 = Math.max(0, Math.floor((cx - ext + WORLD_HALF) / CELL)), i1 = Math.min(N - 1, Math.ceil((cx + ext + WORLD_HALF) / CELL));
    const j0 = Math.max(0, Math.floor((cz - ext + WORLD_HALF) / CELL)), j1 = Math.min(N - 1, Math.ceil((cz + ext + WORLD_HALF) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = (i + 0.5) * CELL - WORLD_HALF, z = (j + 0.5) * CELL - WORLD_HALF;
      let d;
      if (rect) {
        const c = Math.cos(rect.rot), s = Math.sin(rect.rot);
        const lx = Math.abs((x - cx) * c - (z - cz) * s) - rect.w / 2, lz = Math.abs((x - cx) * s + (z - cz) * c) - rect.d / 2;
        d = Math.hypot(Math.max(lx, 0), Math.max(lz, 0));
        b = rect.blend;
      } else d = Math.max(0, Math.hypot(x - cx, z - cz) - r);
      if (d > b) continue;
      const w = 1 - smoothstep(0, b, d);
      const idx = j * N + i;
      this.h[idx] = lerp(this.h[idx], target, w);
      if (d <= 0.01) this.zoneMask[idx] = 1;
    }
  }

  _avgHeight(cx, cz, r) {
    let s = 0, c = 0;
    for (let a = 0; a < 24; a++) for (let k = 0; k <= 3; k++) {
      const rr = r * k / 3, ang = a / 24 * Math.PI * 2;
      s += this.sampleRaw(cx + Math.cos(ang) * rr, cz + Math.sin(ang) * rr); c++;
    }
    return s / c;
  }

  _flattenZones() {
    for (const key in LOC) {
      const L = LOC[key];
      if (!L.r) continue;
      let target = L.h;
      if (target === null || target === undefined) target = Math.max(2.5, this._avgHeight(L.x, L.z, L.r));
      L.y = target;
      this._zoneApply(L.x, L.z, L.r, L.b, target, null);
    }
    const A = AIRFIELD_RECT;
    this._zoneApply(A.x, A.z, 0, 0, A.h, A);
    LOC.airfield.y = A.h;
    // town has a gentle rise towards the hills, re-flatten the plaza area
    this._zoneApply(LOC.plaza.x, LOC.plaza.z, 55, 30, LOC.town.h, null);
    LOC.plaza.y = LOC.town.h;
    LOC.pier.y = 1.6;
  }

  _buildRoads() {
    const N = this.N;
    const roadH = new Float32Array(N * N);
    for (const R of ROADS) {
      const pts = catmullRom2(R.pts, 3);
      // height profile: terrain sampled, smoothed and slope-limited
      let hs = pts.map(p => Math.max(1.4, this.sampleRaw(p[0], p[1])));
      for (let pass = 0; pass < 3; pass++) {
        const out = hs.slice();
        const W = 9;
        for (let k = 0; k < hs.length; k++) {
          let s = 0, c = 0;
          for (let q = -W; q <= W; q++) { const kk = clamp(k + q, 0, hs.length - 1); s += hs[kk]; c++; }
          out[k] = s / c;
        }
        // keep endpoints anchored to the terrain (they join zones)
        out[0] = hs[0]; out[out.length - 1] = hs[hs.length - 1];
        hs = out;
      }
      const maxGrade = 0.14 * 3;
      for (let k = 1; k < hs.length; k++) hs[k] = clamp(hs[k], hs[k - 1] - maxGrade, hs[k - 1] + maxGrade);
      for (let k = hs.length - 2; k >= 0; k--) hs[k] = clamp(hs[k], hs[k + 1] - maxGrade, hs[k + 1] + maxGrade);
      const road = { id: R.id, type: R.type, w: R.w, pts: pts.map((p, k) => ({ x: p[0], z: p[1], y: hs[k] })) };
      this.roads.push(road);
      const infl = R.w / 2 + 9;
      for (let k = 0; k < pts.length - 1; k++) {
        const a = pts[k], b = pts[k + 1];
        const minx = Math.min(a[0], b[0]) - infl, maxx = Math.max(a[0], b[0]) + infl;
        const minz = Math.min(a[1], b[1]) - infl, maxz = Math.max(a[1], b[1]) + infl;
        const i0 = Math.max(0, Math.floor((minx + WORLD_HALF) / CELL)), i1 = Math.min(N - 1, Math.ceil((maxx + WORLD_HALF) / CELL));
        const j0 = Math.max(0, Math.floor((minz + WORLD_HALF) / CELL)), j1 = Math.min(N - 1, Math.ceil((maxz + WORLD_HALF) / CELL));
        const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const x = (i + 0.5) * CELL - WORLD_HALF, z = (j + 0.5) * CELL - WORLD_HALF;
          let t = ((x - a[0]) * dx + (z - a[1]) * dz) / l2; t = clamp(t, 0, 1);
          const ex = x - (a[0] + dx * t), ez = z - (a[1] + dz * t);
          const d = Math.sqrt(ex * ex + ez * ez) - R.w / 2;
          const idx = j * N + i;
          if (d < this.roadDist[idx]) {
            this.roadDist[idx] = d;
            roadH[idx] = lerp(hs[k], hs[k + 1], t);
            this.roadType[idx] = R.type === 'paved' ? 1 : 2;
          }
        }
      }
    }
    for (let idx = 0; idx < N * N; idx++) {
      const d = this.roadDist[idx];
      if (d < 9) {
        const w = 1 - smoothstep(0.6, 9, d);
        this.h[idx] = lerp(this.h[idx], roadH[idx] - (d < 0 ? 0.02 : 0), w);
      }
      if (d > 0) this.roadType[idx] = d < 1.0 ? this.roadType[idx] : 0;
    }
  }

  _computeSplat() {
    const N = this.N;
    // RGBA: R sand, G dirt, B rock, A pavement ; grass = remainder
    const sp = new Uint8Array(N * N * 4);
    const nrm = new Uint8Array(N * N * 4);
    const n = this.noise2;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const idx = j * N + i;
      const hL = this.h[j * N + Math.max(0, i - 1)], hR = this.h[j * N + Math.min(N - 1, i + 1)];
      const hD = this.h[Math.max(0, j - 1) * N + i], hU = this.h[Math.min(N - 1, j + 1) * N + i];
      let nx = (hL - hR) / (2 * CELL), nz = (hD - hU) / (2 * CELL), ny = 1;
      const len = Math.hypot(nx, ny, nz); nx /= len; ny /= len; nz /= len;
      const slope = 1 - ny;
      const h = this.h[idx];
      const x = (i + 0.5) * CELL - WORLD_HALF, z = (j + 0.5) * CELL - WORLD_HALF;
      const nv = n.fbm(x * 0.03, z * 0.03, 3);
      let sand = 1 - smoothstep(1.8 + nv * 1.2, 3.6 + nv * 1.5, h);
      if (h < -0.5) sand = 1;
      let rock = smoothstep(0.22, 0.42, slope + nv * 0.06);
      rock = Math.max(rock, smoothstep(150, 200, h) * 0.8);
      let dirt = 0;
      const rd = this.roadDist[idx];
      if (this.roadType[idx] === 2 || (rd < 1.2 && this._nearestRoadType(i, j) === 2)) dirt = 1;
      dirt = Math.max(dirt, (1 - smoothstep(-0.5, 2.5, rd)) * 0.85);
      if (this.zoneMask[idx]) dirt = Math.max(dirt, 0.55 + nv * 0.4);
      dirt = Math.max(dirt, smoothstep(0.35, 0.7, n.fbm(x * 0.008 + 50, z * 0.008, 3)) * 0.7);
      let pave = 0;
      const tdx = x - (-440), tdz = z - 330;
      if (Math.abs(tdx) < 140 && tdz > -110 && tdz < 125) pave = (1 - smoothstep(95, 135, Math.max(Math.abs(tdx), Math.abs(tdz) * 1.15))) * (1 - smoothstep(90, 120, tdz)) * smoothstep(2.0, 3.2, h);
      pave *= 0.75 + 0.25 * smoothstep(-0.2, 0.3, nv);
      sand *= (1 - pave);
      rock *= (1 - pave * 0.9);
      const tot = sand + dirt + rock + pave;
      const k = tot > 1 ? 1 / tot : 1;
      sp[idx * 4] = clamp(sand * k * 255, 0, 255);
      sp[idx * 4 + 1] = clamp(dirt * k * 255, 0, 255);
      sp[idx * 4 + 2] = clamp(rock * k * 255, 0, 255);
      sp[idx * 4 + 3] = clamp(pave * k * 255, 0, 255);
      nrm[idx * 4] = (nx * 0.5 + 0.5) * 255;
      nrm[idx * 4 + 1] = (ny * 0.5 + 0.5) * 255;
      nrm[idx * 4 + 2] = (nz * 0.5 + 0.5) * 255;
    }
    // Cheap ambient occlusion: compare with blurred heights at two scales.
    const blur = (src, r) => {
      const tmp = new Float32Array(N * N), out = new Float32Array(N * N);
      for (let j = 0; j < N; j++) { let s = 0; const row = j * N; for (let i = -r; i <= r; i++) s += src[row + clamp(i, 0, N - 1)]; for (let i = 0; i < N; i++) { tmp[row + i] = s / (2 * r + 1); s += src[row + clamp(i + r + 1, 0, N - 1)] - src[row + clamp(i - r, 0, N - 1)]; } }
      for (let i = 0; i < N; i++) { let s = 0; for (let j = -r; j <= r; j++) s += tmp[clamp(j, 0, N - 1) * N + i]; for (let j = 0; j < N; j++) { out[j * N + i] = s / (2 * r + 1); s += tmp[clamp(j + r + 1, 0, N - 1) * N + i] - tmp[clamp(j - r, 0, N - 1) * N + i]; } }
      return out;
    };
    const b1 = blur(this.h, 4), b2 = blur(this.h, 16);
    for (let idx = 0; idx < N * N; idx++) {
      const occ = clamp(((b1[idx] - this.h[idx]) * 0.12 + (b2[idx] - this.h[idx]) * 0.035), 0, 0.6);
      nrm[idx * 4 + 3] = (1 - occ) * 255;
    }
    this.splat = sp;
    this.normals = nrm;
  }

  _nearestRoadType(i, j) {
    const N = this.N;
    for (let r = 1; r < 4; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      const ii = clamp(i + di, 0, N - 1), jj = clamp(j + dj, 0, N - 1);
      const t = this.roadType[jj * N + ii];
      if (t) return t;
    }
    return 0;
  }

  // ---------- sampling ----------
  sampleRaw(x, z) { return this.heightAt(x, z); }

  heightAt(x, z) {
    const N = this.N;
    const fx = (x + WORLD_HALF) / CELL - 0.5, fz = (z + WORLD_HALF) / CELL - 0.5;
    let i = Math.floor(fx), j = Math.floor(fz);
    const tx = fx - i, tz = fz - j;
    const i0 = clamp(i, 0, N - 1), i1 = clamp(i + 1, 0, N - 1), j0 = clamp(j, 0, N - 1), j1 = clamp(j + 1, 0, N - 1);
    const h = this.h;
    const a = h[j0 * N + i0], b = h[j0 * N + i1], c = h[j1 * N + i0], d = h[j1 * N + i1];
    return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
  }

  normalAt(x, z, out) {
    const e = 1.0;
    const hl = this.heightAt(x - e, z), hr = this.heightAt(x + e, z), hd = this.heightAt(x, z - e), hu = this.heightAt(x, z + e);
    let nx = hl - hr, ny = 2 * e, nz = hd - hu;
    const l = Math.hypot(nx, ny, nz);
    out = out || { x: 0, y: 0, z: 0 };
    out.x = nx / l; out.y = ny / l; out.z = nz / l;
    return out;
  }

  idxAt(x, z) {
    const i = clamp(Math.floor((x + WORLD_HALF) / CELL), 0, this.N - 1), j = clamp(Math.floor((z + WORLD_HALF) / CELL), 0, this.N - 1);
    return j * this.N + i;
  }
  roadDistAt(x, z) { return this.roadDist[this.idxAt(x, z)]; }
  isLand(x, z) { return this.heightAt(x, z) > 0.6; }
  splatAt(x, z) { const k = this.idxAt(x, z) * 4, s = this.splat; return { sand: s[k] / 255, dirt: s[k + 1] / 255, rock: s[k + 2] / 255, pave: s[k + 3] / 255 }; }

  // nearest point on any road (for AI / spawns)
  nearestRoadPoint(x, z) {
    let best = null, bd = 1e9;
    for (const r of this.roads) for (let k = 0; k < r.pts.length; k += 2) {
      const p = r.pts[k]; const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < bd) { bd = d; best = { road: r, k, p }; }
    }
    return best;
  }
}
