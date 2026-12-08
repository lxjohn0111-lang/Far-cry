// Procedural architecture: Caribbean colonial houses, church, villas and
// industrial/military buildings.
import * as THREE from 'three';
import { frame, PAL } from './props.js';

const FLOOR_H = 3.5;

function windowAt(B, f, lx, ly, lz, face, o) {
  // face: rotation about Y relative to building (0 = front +z)
  const ww = o.ww ?? 1.1, wh = o.wh ?? 1.7;
  const c = Math.cos(face), s = Math.sin(face);
  const P = (a, b, d) => [lx + a * c + d * s, ly + b, lz - a * s + d * c];
  const m = (a, b, d, rx = 0, rz = 0, lry = 0) => { const p = P(a, b, d); return f.m(p[0], p[1], p[2], face + lry, rx, rz); };
  // glass (night lights)
  B.box(ww, wh, 0.06, m(0, 0, 0.0), { layer: 'glass', color: 0xffffff, emissive: o.lit === false ? 0 : 0.9, metal: 0.1 });
  // frame
  const fc = o.trim;
  B.box(ww + 0.24, 0.14, 0.16, m(0, wh / 2 + 0.07, 0.04), { layer: 'paint', color: fc });
  B.box(ww + 0.34, 0.1, 0.26, m(0, -wh / 2 - 0.05, 0.08), { layer: 'paint', color: fc });
  B.box(0.12, wh, 0.14, m(-ww / 2 - 0.06, 0, 0.04), { layer: 'paint', color: fc });
  B.box(0.12, wh, 0.14, m(ww / 2 + 0.06, 0, 0.04), { layer: 'paint', color: fc });
  // mullions
  B.box(0.04, wh, 0.05, m(0, 0, 0.04), { layer: 'paint', color: fc });
  B.box(ww, 0.04, 0.05, m(0, wh * 0.18, 0.04), { layer: 'paint', color: fc });
  // shutters (open, slightly angled) with louvers
  if (o.shutters) {
    const sw = ww / 2 + 0.05;
    for (const side of [-1, 1]) {
      const ang = side * (1.35 + (o.rnd ? o.rnd() * 0.2 : 0));
      const hx = side * (ww / 2 + 0.12);
      const p = P(hx, 0, 0.1);
      const sc = Math.cos(face + ang), ss = Math.sin(face + ang);
      const cx = p[0] + (side * sw / 2) * sc, cz = p[2] - (side * sw / 2) * ss;
      B.box(sw, wh, 0.05, f.m(cx, p[1], cz, face + ang), { layer: 'wood', color: o.shutter, uvScale: 0.6 });
    }
  }
  // decorative pediment on some
  if (o.pediment) B.box(ww + 0.5, 0.22, 0.3, m(0, wh / 2 + 0.3, 0.08), { layer: 'paint', color: fc });
}

function balcony(B, f, lx, ly, lz, face, width, trim) {
  const c = Math.cos(face), s = Math.sin(face);
  const P = (a, b, d) => [lx + a * c + d * s, ly + b, lz - a * s + d * c];
  const m = (a, b, d) => { const p = P(a, b, d); return f.m(p[0], p[1], p[2], face); };
  B.box(width, 0.16, 0.9, m(0, 0, 0.45), { layer: 'stucco', color: trim });
  // corbels
  for (const a of [-width / 2 + 0.2, width / 2 - 0.2]) B.box(0.18, 0.35, 0.6, m(a, -0.25, 0.3), { layer: 'stucco', color: trim });
  // iron railing
  const iron = { layer: 'metal', color: 0x1a1d1c, metal: 0.6 };
  B.box(width, 0.05, 0.05, m(0, 0.95, 0.88), iron);
  B.box(width, 0.04, 0.04, m(0, 0.15, 0.88), iron);
  B.box(0.05, 0.95, 0.9, m(-width / 2, 0.55, 0.45), { ...iron, skip: '' });
  const n = Math.floor(width / 0.14);
  for (let i = 0; i <= n; i++) B.box(0.025, 0.8, 0.025, m(-width / 2 + i * width / n, 0.55, 0.88), iron);
  for (let i = 0; i < 5; i++) B.box(0.025, 0.8, 0.025, m(-width / 2, 0.55, 0.15 + i * 0.17), iron);
  for (let i = 0; i < 5; i++) B.box(0.025, 0.8, 0.025, m(width / 2, 0.55, 0.15 + i * 0.17), iron);
}

function tileRoof(B, f, w, d, y, color = 0xffffff, overhang = 0.35, rise = 1.6) {
  const half = d / 2 + overhang;
  const len = Math.hypot(half, rise);
  const ang = Math.atan2(rise, half);
  for (const side of [-1, 1]) {
    B.box(w + overhang * 2, 0.16, len, f.m(0, y + rise / 2, side * half / 2, 0, side * ang), { layer: 'rooftile', color, uvScale: 2.6 });
  }
  // gable infills
  const shape = new THREE.Shape(); shape.moveTo(-d / 2, 0); shape.lineTo(d / 2, 0); shape.lineTo(0, rise - 0.1); shape.lineTo(-d / 2, 0);
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.2, bevelEnabled: false });
  for (const sx of [-1, 1]) {
    const m = f.m(sx * (w / 2 - 0.1), y, 0, Math.PI / 2);
    B.geometry(g, m, { layer: 'stucco', color: f.wallColor ?? 0xffffff, uvRepeat: [0.4, 0.4] });
  }
  g.dispose();
  B.box(w + overhang * 2 + 0.1, 0.18, 0.3, f.m(0, y + rise + 0.02, 0), { layer: 'rooftile', color: 0xc07050 });
}

// Two/three storey colonial town house. Front faces local +z.
export function colonialHouse(W, x, z, ry, o) {
  const rnd = o.rng ? () => o.rng.next() : Math.random;
  const y = o.y ?? W.hm.heightAt(x, z);
  const B = W.B(x, z);
  const f = frame(x, y, z, ry);
  const w = o.w, d = o.d, floors = o.floors;
  const wallC = o.color ?? PAL.stucco[Math.floor(rnd() * PAL.stucco.length)];
  const trim = o.trim ?? PAL.trim[Math.floor(rnd() * PAL.trim.length)];
  const shutter = o.shutter ?? PAL.shutter[Math.floor(rnd() * PAL.shutter.length)];
  f.wallColor = wallC;
  const H = floors * FLOOR_H + 0.5;
  // foundation goes below ground to hide slopes
  B.box(w, H + 1.5, d, f.m(0, (H - 1.5) / 2, 0), { layer: 'stucco', color: wallC, uvScale: 3.5, uvOffset: [rnd() * 3, rnd() * 3] });
  // plinth
  B.box(w + 0.08, 0.7, d + 0.08, f.m(0, 0.35 - 0.3, 0), { layer: 'stucco', color: new THREE.Color(wallC).multiplyScalar(0.7).getHex(), uvScale: 2 });
  // corner quoins
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.box(0.3, H, 0.3, f.m(sx * (w / 2 - 0.1), H / 2, sz * (d / 2 - 0.1)), { layer: 'stucco', color: trim, uvScale: 2 });
  // floor bands & cornice
  for (let fl = 1; fl < floors; fl++) B.box(w + 0.1, 0.18, d + 0.1, f.m(0, fl * FLOOR_H, 0), { layer: 'stucco', color: trim });
  const flatRoof = o.roof === 'flat' || (o.roof !== 'tile' && rnd() < 0.55);
  if (flatRoof) {
    B.box(w + 0.3, 0.35, d + 0.3, f.m(0, H - 0.1, 0), { layer: 'stucco', color: trim });
    // parapet with balusters look
    for (const [px, pz, pw, pd] of [[0, d / 2, w, 0.2], [0, -d / 2, w, 0.2], [w / 2, 0, 0.2, d], [-w / 2, 0, 0.2, d]]) B.box(pw, 0.7, pd, f.m(px, H + 0.4, pz), { layer: 'stucco', color: wallC, uvScale: 2 });
    B.box(w - 0.3, 0.05, d - 0.3, f.m(0, H + 0.08, 0), { layer: 'concrete', color: 0x9a948a, uvScale: 3 });
    if (rnd() < 0.4) { // water tank on roof
      const [tx, ty, tz] = f.p((rnd() - 0.5) * w * 0.5, H, (rnd() - 0.5) * d * 0.4);
      B.cylAt(0.6, 0.6, 1.2, 10, tx, ty + 1.2, tz, { layer: 'metal', color: 0x4a5a6a, metal: 0.3 });
      for (const a of [0, 1, 2, 3]) B.boxAt(0.08, 0.8, 0.08, tx + Math.cos(a * 1.57) * 0.45, ty + 0.4, tz + Math.sin(a * 1.57) * 0.45, 0, { layer: 'metal', color: 0x333333 });
    }
  } else {
    B.box(w + 0.25, 0.25, d + 0.25, f.m(0, H - 0.1, 0), { layer: 'stucco', color: trim });
    tileRoof(B, f, w, d, H, 0xffffff, 0.45, Math.min(2.4, d * 0.22));
  }
  // facades: front (+z) and back (-z) and sides
  const facades = [[0, d / 2, w], [Math.PI, -d / 2, w], [Math.PI / 2, w / 2, d], [-Math.PI / 2, -w / 2, d]];
  for (let fi = 0; fi < 4; fi++) {
    const [face, off, len] = facades[fi];
    if (o.blindSides && fi >= 2) continue;
    if (o.blindBack && fi === 1) continue;
    const nWin = Math.max(1, Math.floor((len - 1.2) / 2.8));
    const sp = len / nWin;
    const lxBase = Math.sin(face) * off, lzBase = Math.cos(face) * off;
    for (let fl = 0; fl < floors; fl++) {
      for (let i = 0; i < nWin; i++) {
        const a = -len / 2 + sp * (i + 0.5);
        const c = Math.cos(face), s = Math.sin(face);
        const wx = lxBase + a * c, wz = lzBase - a * s;
        if (fl === 0 && fi === 0) {
          // ground floor of the front: doors / shop fronts
          const isDoor = (i === Math.floor(nWin / 2)) || (o.shop && i !== 0);
          if (isDoor) {
            const dw = o.shop ? 1.8 : 1.3;
            const dm = f.m(wx + s * 0.04, 1.3, wz + c * 0.04, face);
            B.box(dw, 2.6, 0.08, dm, { layer: o.shop ? 'glass' : 'wood', color: o.shop ? 0xffffff : shutter, emissive: o.shop ? 0.6 : 0, uvScale: 1 });
            const am = f.m(wx + s * 0.1, 2.75, wz + c * 0.1, face);
            B.box(dw + 0.4, 0.3, 0.2, am, { layer: 'paint', color: trim });
            if (o.shop) {
              // striped awning over the shop window
              const aw = o.awning ?? PAL.awning[Math.floor(rnd() * PAL.awning.length)];
              for (let k = 0; k < 5; k++) {
                const m2 = f.m(wx + s * 0.75 + c * (-0.9 + k * 0.45), 3.0, wz + c * 0.75 - s * (-0.9 + k * 0.45), face, -0.38);
                B.box(0.45, 0.04, 1.4, m2, { layer: 'canvas', color: k % 2 ? 0xf4efe4 : aw });
              }
            }
            continue;
          }
        }
        windowAt(B, f, wx + Math.sin(face) * 0.03, fl * FLOOR_H + 1.85, wz + Math.cos(face) * 0.03, face, { trim, shutter, shutters: rnd() < 0.8, rnd, pediment: fl > 0 && rnd() < 0.4, ww: fl === 0 ? 1.0 : 1.1, wh: fl === 0 ? 1.6 : 1.9 });
        if (fl > 0 && fi === 0 && (o.balconies ?? rnd() < 0.55)) balcony(B, f, wx + Math.sin(face) * 0.05, fl * FLOOR_H + 0.2, wz + Math.cos(face) * 0.05, face, 1.7, trim);
      }
    }
  }
  if (o.sign) {
    const [sx, sy, sz] = f.p(0, FLOOR_H - 0.45, d / 2 + 0.12);
    W.signs.push({ x: sx, y: sy, z: sz, ry, text: o.sign, w: Math.min(w - 1, 5) });
  }
  W.col.box(x, y + (H - 1.5) / 2, z, w, H + 1.5, d, ry, 'stone', { building: true });
  return { H, y, wallC };
}

export function church(W, x, z, ry) {
  const y = W.hm.heightAt(x, z);
  const B = W.B(x, z); const f = frame(x, y, z, ry);
  const wallC = 0xf3e2b0, trim = 0xffffff;
  f.wallColor = wallC;
  const w = 16, d = 30, H = 11;
  B.box(w, H + 1, d, f.m(0, H / 2 - 0.5, 0), { layer: 'stucco', color: wallC, uvScale: 4 });
  // pilasters on the facade
  for (const a of [-7, -3.5, 3.5, 7]) B.box(0.7, H, 0.4, f.m(a, H / 2, d / 2 + 0.15), { layer: 'stucco', color: trim });
  B.box(w + 0.6, 0.6, 0.8, f.m(0, H, d / 2), { layer: 'stucco', color: trim });
  // curved gable (stepped)
  for (let i = 0; i < 4; i++) B.box(w - i * 3.2, 1.0, 0.6, f.m(0, H + 0.8 + i * 0.9, d / 2 - 0.1), { layer: 'stucco', color: i % 2 ? trim : wallC });
  // big door + rose window
  B.box(2.6, 4.4, 0.2, f.m(0, 2.2, d / 2 + 0.1), { layer: 'wood', color: 0x5a3020 });
  B.box(3.2, 0.5, 0.4, f.m(0, 4.6, d / 2 + 0.2), { layer: 'stucco', color: trim });
  B.cylAt(1.3, 1.3, 0.25, 20, ...f.p(0, 7.6, d / 2 + 0.12), { layer: 'glass', color: 0xffffff, emissive: 1.2 }, Math.PI / 2, ry, 0);
  B.cylAt(1.5, 1.5, 0.2, 20, ...f.p(0, 7.6, d / 2 + 0.06), { layer: 'stucco', color: trim }, Math.PI / 2, ry, 0);
  // side windows
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) windowAt(B, f, s * (w / 2 + 0.03), 5.5, -d / 2 + 4 + i * 5.5, s * Math.PI / 2, { trim, ww: 1.4, wh: 3.4, lit: true });
  tileRoof(B, f, w - 0.2, d - 0.2, H + 0.3, 0xffffff, 0.5, 4.2);
  // bell tower
  const tw = 5.2, th = 24;
  const [tx, , tz] = f.p(w / 2 + tw / 2 - 1, 0, d / 2 - tw / 2);
  B.boxAt(tw, th, tw, tx, y + th / 2 - 0.5, tz, ry, { layer: 'stucco', color: wallC, uvScale: 4 });
  for (let k = 1; k < 4; k++) B.boxAt(tw + 0.3, 0.35, tw + 0.3, tx, y + k * 6.5, tz, ry, { layer: 'stucco', color: trim });
  // belfry openings
  for (let a = 0; a < 4; a++) {
    const ang = ry + a * Math.PI / 2;
    B.boxAt(1.6, 3.0, 0.3, tx + Math.sin(ang) * (tw / 2 + 0.02), y + th - 4.5, tz + Math.cos(ang) * (tw / 2 + 0.02), ang, { layer: 'glass', color: 0x222222 });
  }
  B.boxAt(tw + 0.6, 0.6, tw + 0.6, tx, y + th, tz, ry, { layer: 'stucco', color: trim });
  B.cylAt(0.1, tw * 0.62, 5, 4, tx, y + th + 2.8, tz, { layer: 'rooftile', color: 0xd09070 }, 0, ry + Math.PI / 4, 0);
  B.boxAt(0.12, 1.6, 0.12, tx, y + th + 5.9, tz, ry, { layer: 'metal', color: 0xe8c27a, metal: 0.9 });
  B.boxAt(0.8, 0.12, 0.12, tx, y + th + 6.2, tz, ry, { layer: 'metal', color: 0xe8c27a, metal: 0.9 });
  W.col.box(x, y + H / 2, z, w, H + 1, d, ry, 'stone', { building: true });
  W.col.box(tx, y + th / 2, tz, tw, th, tw, ry, 'stone', { building: true });
  W.landmarks.push({ x: tx, y: y + th, z: tz, name: 'church' });
}

export function villa(W, x, z, ry, o = {}) {
  // grand two-storey villa with portico, terraces and a courtyard wall
  const y = o.y ?? W.hm.heightAt(x, z);
  const B = W.B(x, z); const f = frame(x, y, z, ry);
  const wallC = o.color ?? 0xf4e8d0, trim = 0xffffff;
  f.wallColor = wallC;
  const w = o.w ?? 24, d = o.d ?? 16, H = 8;
  colonialHouse(W, x, z, ry, { w, d, floors: 2, color: wallC, trim, shutter: o.shutter ?? 0x2f5f4a, roof: 'tile', balconies: true, rng: o.rng, y });
  // portico with columns
  const pw = 9;
  for (let i = 0; i < 4; i++) {
    const a = -pw / 2 + i * pw / 3;
    const [cx, , cz] = f.p(a, 0, d / 2 + 2.6);
    B.cylAt(0.32, 0.36, H - 0.6, 14, cx, y + (H - 0.6) / 2, cz, { layer: 'stucco', color: trim });
    B.boxAt(0.9, 0.4, 0.9, cx, y + 0.2, cz, ry, { layer: 'stucco', color: trim });
    W.col.box(cx, y + H / 2, cz, 0.7, H, 0.7, ry, 'stone', {});
  }
  B.box(pw + 1.2, 0.6, 3.6, f.m(0, H - 0.3, d / 2 + 1.8), { layer: 'stucco', color: trim });
  B.box(pw + 1.2, 1.2, 0.3, f.m(0, H + 0.3, d / 2 + 3.5), { layer: 'stucco', color: wallC });
  // terrace steps
  for (let s = 0; s < 4; s++) { B.box(pw + 2 - s * 0.4, 0.2, 1.2, f.m(0, 0.1 + s * 0.2 - 0.6, d / 2 + 5.6 - s * 0.6), { layer: 'stoneblock', color: 0xf0e6d4, uvScale: 2 }); }
  B.box(pw + 1.2, 0.2, 4.5, f.m(0, 0.1, d / 2 + 2.6), { layer: 'tiles', color: 0xffffff, uvScale: 3 });
  W.col.box(...f.p(0, 0.1, d / 2 + 2.8), pw + 1.2, 0.3, 4.6, ry, 'stone', {});
  return { H, w, d };
}

export function warehouse(W, x, z, ry, w = 18, d = 12, h = 6, color = 0x9aa4a0) {
  const y = W.hm.heightAt(x, z) - 0.3;
  const B = W.B(x, z); const f = frame(x, y, z, ry);
  B.box(w, h, d, f.m(0, h / 2, 0), { layer: 'metal', color, metal: 0.25, uvScale: 3 });
  B.box(w, 1.2, d, f.m(0, 0.6, 0), { layer: 'concrete', color: 0xaaaaaa, uvScale: 2 });
  // pitched roof
  const rise = 1.8, half = d / 2 + 0.3, len = Math.hypot(half, rise), ang = Math.atan2(rise, half);
  for (const s of [-1, 1]) B.box(w + 0.6, 0.12, len, f.m(0, h + rise / 2, s * half / 2, 0, s * ang), { layer: 'metal', color: 0x8a5a40, metal: 0.3, uvScale: 3 });
  const shape = new THREE.Shape(); shape.moveTo(-d / 2, 0); shape.lineTo(d / 2, 0); shape.lineTo(0, rise); shape.lineTo(-d / 2, 0);
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.1, bevelEnabled: false });
  for (const sx of [-1, 1]) B.geometry(g, f.m(sx * w / 2, h, 0, Math.PI / 2), { layer: 'metal', color, uvRepeat: [0.3, 0.3] });
  g.dispose();
  // roller doors
  for (const sx of [-w / 4, w / 4]) B.box(4, 4.2, 0.1, f.m(sx, 2.1, d / 2 + 0.03), { layer: 'metal', color: 0x6a7070, metal: 0.4, uvScale: 1 });
  for (let i = 0; i < 4; i++) windowAt(B, f, -w / 2 + 2 + i * (w - 4) / 3, h - 1.2, -d / 2 - 0.02, Math.PI, { trim: 0x555555, ww: 1.6, wh: 0.8 });
  W.col.box(x, y + h / 2, z, w, h, d, ry, 'metal', { building: true });
}

export function barracks(W, x, z, ry, w = 14, d = 7) {
  const y = W.hm.heightAt(x, z) - 0.3;
  const B = W.B(x, z); const f = frame(x, y, z, ry);
  const h = 3.2;
  B.box(w, h + 1, d, f.m(0, (h - 1) / 2, 0), { layer: 'wood', color: 0xb8a888, uvScale: 2 });
  B.box(w + 0.8, 0.15, d + 1.2, f.m(0, h + 0.4, 0, 0, 0.06), { layer: 'metal', color: 0x7a7a6a, metal: 0.3, uvScale: 2 });
  for (let i = 0; i < 4; i++) windowAt(B, f, -w / 2 + 2 + i * (w - 4) / 3, 1.8, d / 2 + 0.02, 0, { trim: 0x6a5a42, ww: 1.0, wh: 0.9 });
  B.box(1.2, 2.2, 0.1, f.m(w / 2 - 1.2, 1.1, d / 2 + 0.05), { layer: 'wood', color: 0x5a4a32 });
  W.col.box(x, y + (h - 1) / 2, z, w, h + 1, d, ry, 'wood', { building: true });
}

export function hangar(W, x, z, ry, w = 26, d = 30) {
  const y = W.hm.heightAt(x, z) - 0.2;
  const B = W.B(x, z); const f = frame(x, y, z, ry);
  const r = w / 2;
  // Half-cylinder shell. Rotating the cylinder -90° about X puts its +z half
  // above ground (+90° buried it, leaving only the back wall and invisible walls).
  const g = new THREE.CylinderGeometry(r, r, d, 24, 1, true, -Math.PI / 2, Math.PI);
  B.geometry(g, f.m(0, 0, 0, 0, -Math.PI / 2, 0), { layer: 'metal', color: 0xc4ccd0, metal: 0.2, uvRepeat: [12, 8] });
  g.dispose();
  // inner skin (the prop material is single-sided): same shell, wound inwards
  const gi = new THREE.CylinderGeometry(r - 0.12, r - 0.12, d - 0.05, 24, 1, true, -Math.PI / 2, Math.PI);
  const ix = gi.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
  const nn = gi.attributes.normal.array; for (let i = 0; i < nn.length; i++) nn[i] = -nn[i];
  B.geometry(gi, f.m(0, 0, 0, 0, -Math.PI / 2, 0), { layer: 'metal', color: 0x9aa2a6, metal: 0.15, uvRepeat: [12, 8] });
  gi.dispose();
  // ribs along the shell
  for (let k = 0; k <= 5; k++) {
    const rib = new THREE.TorusGeometry(r + 0.04, 0.09, 4, 24, Math.PI);
    B.geometry(rib, f.m(0, 0, -d / 2 + 0.3 + k * (d - 0.6) / 5), { layer: 'metal', color: 0x7a8488, metal: 0.5 });
    rib.dispose();
  }
  // back wall
  B.cylAt(r, r, 0.3, 20, ...f.p(0, 0, -d / 2), { layer: 'metal', color: 0x8a9498, metal: 0.3 }, Math.PI / 2, ry, 0);
  // Collision follows the half-cylinder shell in horizontal bands, so the
  // inside is walkable right up to the curved wall and the back wall is a half disc.
  const NB = 9;
  for (let i = 0; i < NB; i++) {
    const y0 = r * i / NB, y1 = r * (i + 1) / NB, ym = (y0 + y1) / 2;
    const xo = Math.sqrt(r * r - y0 * y0) + 0.15, xi = i === NB - 1 ? 0 : Math.max(0, Math.sqrt(r * r - y1 * y1) - 0.15);
    const top = i === NB - 1;
    // the stepped bands above head height are not standable: nobody floats over the curved roof
    const data = { building: true, noNav: i > 1, noStand: i > 0 };
    if (top || xi < 0.5) W.col.box(...f.p(0, ym, 0), xo * 2, y1 - y0, d, ry, 'metal', data);
    else for (const s of [-1, 1]) W.col.box(...f.p(s * (xi + xo) / 2, ym, 0), xo - xi, y1 - y0, d, ry, 'metal', data);
    W.col.box(...f.p(0, ym, -d / 2), Math.sqrt(r * r - ym * ym) * 2, y1 - y0, 0.5, ry, 'metal', { building: true });
  }
}

export function lighthouse(W, x, z) {
  const y = W.hm.heightAt(x, z) - 0.5;
  const B = W.B(x, z);
  const H = 26;
  for (let i = 0; i < 6; i++) {
    const r0 = 3.2 - i * 0.28, r1 = 3.2 - (i + 1) * 0.28;
    B.cylAt(r1, r0, H / 6, 18, x, y + H / 12 + i * H / 6, z, { layer: 'stucco', color: i % 2 ? 0xd8343c : 0xf6f1e6, uvScale: 3 });
  }
  B.cylAt(2.6, 2.6, 0.4, 18, x, y + H + 0.2, z, { layer: 'metal', color: 0x222222, metal: 0.6 });
  B.cylAt(1.4, 1.4, 2.4, 12, x, y + H + 1.6, z, { layer: 'glass', color: 0xffffff, emissive: 1.5 });
  B.cylAt(0.1, 1.7, 1.4, 12, x, y + H + 3.5, z, { layer: 'metal', color: 0x2a2a2a, metal: 0.6 });
  B.boxAt(3, 3.5, 4, x + 4, y + 1.75, z, 0, { layer: 'stucco', color: 0xf6f1e6 });
  W.col.cone(x, y, z, 3.15, 1.5, H, 6, 'stone', { building: true });
  W.col.box(x + 4, y + 1.75, z, 3, 3.5, 4, 0, 'stone', { building: true });
  W.lamps.push({ x, y: y + H + 1.6, z, color: 0xfff2c0, r: 40, beacon: true });
  W.landmarks.push({ x, y: y + H + 2, z, name: 'lighthouse' });
  W.beacon = { x, y: y + H + 1.6, z };
}

export function radioTower(W, x, z) {
  const y = W.hm.heightAt(x, z) - 0.3;
  const B = W.B(x, z);
  const H = 46, base = 4.5;
  const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const at = (t, l) => new THREE.Vector3(x + legs[l][0] * base * (1 - t * 0.85), y + t * H, z + legs[l][1] * base * (1 - t * 0.85));
  const steel = { layer: 'metal', color: 0xb83a2a, metal: 0.5 };
  const steel2 = { layer: 'metal', color: 0xe8e8e8, metal: 0.5 };
  for (let l = 0; l < 4; l++) B.beam(at(0, l), at(1, l), 0.25, { ...steel, round: true, segs: 6 });
  const seg = 12;
  for (let s = 0; s < seg; s++) {
    const t0 = s / seg, t1 = (s + 1) / seg;
    for (let l = 0; l < 4; l++) {
      const o = (s % 2) ? steel : steel2;
      B.beam(at(t0, l), at(t1, (l + 1) % 4), 0.1, { ...o, round: true, segs: 4 });
      B.beam(at(t1, l), at(t1, (l + 1) % 4), 0.1, { ...o, round: true, segs: 4 });
    }
  }
  B.cylAt(0.1, 0.1, 8, 6, x, y + H + 4, z, steel2);
  B.sphereAt(0.3, x, y + H + 8, z, { layer: 'glass', color: 0xff2020, emissive: -3 }, 1, 1, 1, 8);
  // equipment hut
  B.boxAt(4, 3, 3.2, x + 7, y + 1.5, z + 2, 0.3, { layer: 'concrete', color: 0xdcd6c8 });
  W.col.box(x + 7, y + 1.5, z + 2, 4, 3, 3.2, 0.3, 'stone', { building: true });
  for (let l = 0; l < 4; l++) W.col.box(x + legs[l][0] * base, y + 3, z + legs[l][1] * base, 0.5, 6, 0.5, 0, 'metal', {});
  // service platform at mid height with ladder
  W.ladders.push({ x, z: z + base * 0.9, y0: y, y1: y + 14, ry: 0, topX: x, topZ: z });
  B.boxAt(4, 0.15, 4, x, y + 14, z, 0, { layer: 'metal', color: 0x666666, metal: 0.5 });
  W.col.box(x, y + 14, z, 4, 0.2, 4, 0, 'metal', {});
  W.landmarks.push({ x, y: y + H, z, name: 'radio' });
  return { topY: y + 14.1 };
}

export function chimney(W, x, z, h = 24) {
  const y = W.hm.heightAt(x, z) - 0.5;
  const B = W.B(x, z);
  B.cylAt(1.2, 1.9, h, 14, x, y + h / 2, z, { layer: 'stoneblock', color: 0xc06a48, uvScale: 2 });
  B.cylAt(1.5, 1.4, 1.2, 14, x, y + h, z, { layer: 'stoneblock', color: 0x9a4a32 });
  B.boxAt(4.6, 3, 4.6, x, y + 1.5, z, 0, { layer: 'stoneblock', color: 0xb05a3a, uvScale: 2 });
  W.col.box(x, y + 1.5, z, 4.6, 3, 4.6, 0, 'stone', { building: true });
  W.col.cone(x, y + 3, z, 1.8, 1.25, h - 3, 3, 'stone', { building: true, noNav: true });
  W.chimneys.push({ x, y: y + h + 0.5, z });
}

export function controlTower(W, x, z, ry) {
  const y = W.hm.heightAt(x, z) - 0.3;
  const B = W.B(x, z); const f = frame(x, y, z, ry);
  B.box(5, 12, 5, f.m(0, 6, 0), { layer: 'concrete', color: 0xe8e4dc, uvScale: 3 });
  B.box(7, 3, 7, f.m(0, 13.5, 0), { layer: 'glass', color: 0x99bbcc, emissive: 0.5, metal: 0.2 });
  B.box(7.6, 0.4, 7.6, f.m(0, 15.2, 0), { layer: 'concrete', color: 0xdddddd });
  B.box(7.4, 0.4, 7.4, f.m(0, 11.9, 0), { layer: 'concrete', color: 0xdddddd });
  B.cylAt(0.08, 0.08, 4, 6, ...f.p(2, 17.2, 2), { layer: 'metal', color: 0xdddddd });
  W.col.box(x, y + 6, z, 5, 12, 5, ry, 'stone', { building: true });
  W.col.box(x, y + 13.55, z, 7.6, 3.7, 7.6, ry, 'stone', { building: true, noNav: true });
  W.radars.push({ x: f.p(0, 16, 0)[0], y: y + 16, z: f.p(0, 16, 0)[2] });
}

export function fuelTank(W, x, z, r = 4, h = 6) {
  const y = W.hm.heightAt(x, z) - 0.3;
  const B = W.B(x, z);
  B.cylAt(r, r, h, 20, x, y + h / 2, z, { layer: 'metal', color: 0xdcdcd4, metal: 0.35, uvScale: 3 });
  B.cylAt(r * 0.2, r, 1, 20, x, y + h + 0.5, z, { layer: 'metal', color: 0xc8c8c0, metal: 0.35 });
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; B.boxAt(0.12, h, 0.12, x + Math.cos(a) * (r + 0.05), y + h / 2, z + Math.sin(a) * (r + 0.05), -a, { layer: 'metal', color: 0x888888 }); }
  W.col.cyl(x, y + h / 2, z, r + 0.05, h, 'metal', { building: true });
}
