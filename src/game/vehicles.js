// Vehicles: procedurally modelled 1950s Caribbean cruisers (sedans, convertibles,
// pick-ups), the Serpent's militia jeeps and cargo trucks. Arcade raycast-wheel
// physics with drifting, jumps, damage states, explosions (non-gory), traffic
// following the road network, pursuit squads that dismount, chase and cockpit
// cameras with a turning steering wheel, horn and car radio.
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { clamp, lerp, damp, dampAngle, angleDiff, mulberry32 } from '../core/math.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Collapse every static mesh under `group` (except `skip` subtrees) into one
// multi-material mesh: ~50 draw calls per car become ~10.
const _mm = new THREE.Matrix4(), _inv = new THREE.Matrix4();
function mergeByMaterial(group, skip = new Set()) {
  group.updateMatrixWorld(true);
  _inv.copy(group.matrixWorld).invert();
  const byMat = new Map(), victims = [];
  group.traverse(o => {
    if (!o.isMesh || o === group) return;
    for (let p = o; p && p !== group; p = p.parent) if (skip.has(p)) return;
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    g.applyMatrix4(_mm.multiplyMatrices(_inv, o.matrixWorld));
    if (!byMat.has(o.material)) byMat.set(o.material, []);
    byMat.get(o.material).push(g); victims.push(o);
  });
  if (victims.length < 2) return null;
  for (const o of victims) o.parent.remove(o);
  const mats = [...byMat.keys()], geos = mats.map(m => mergeGeometries(byMat.get(m), false));
  const merged = mergeGeometries(geos, true);
  const mesh = new THREE.Mesh(merged, mats); mesh.castShadow = true; mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');

const SPECS = {
  sedan: { name: 'Bel Mare', L: 5.0, W: 1.95, wb: 2.9, track: 1.58, wr: 0.37, mass: 1, maxV: 44, accel: 11, grip: 9, steer: 0.55, hp: 1, seat: [-0.4, 0.62, 0.15], cam: 7.2, camH: 2.4 },
  convertible: { name: 'Riviera Spider', L: 4.8, W: 1.9, wb: 2.8, track: 1.55, wr: 0.36, mass: 0.9, maxV: 50, accel: 13, grip: 9.5, steer: 0.58, hp: 0.8, seat: [-0.38, 0.6, 0.2], cam: 7, camH: 2.3, open: true },
  pickup: { name: 'Campesino Pickup', L: 5.0, W: 1.95, wb: 3.0, track: 1.6, wr: 0.4, mass: 1.2, maxV: 38, accel: 10, grip: 8.5, steer: 0.52, hp: 1.3, seat: [-0.4, 0.7, -0.35], cam: 7.5, camH: 2.6 },
  jeep: { name: 'Militia Jeep', L: 3.9, W: 1.75, wb: 2.3, track: 1.42, wr: 0.4, mass: 0.9, maxV: 40, accel: 12, grip: 8.5, steer: 0.62, hp: 1.1, seat: [-0.36, 0.62, 0.05], cam: 6.5, camH: 2.4, open: true, military: true },
  truck: { name: 'Army Truck', L: 6.8, W: 2.3, wb: 3.9, track: 1.85, wr: 0.5, mass: 2.2, maxV: 30, accel: 7, grip: 8, steer: 0.45, hp: 2.2, seat: [-0.5, 1.2, -2.2], cam: 10, camH: 3.6, military: true },
};
const PAINTS = [0x2fa39a, 0xe8dcc0, 0xb02a30, 0x8fd4c0, 0xe7a0b0, 0x2a4a8a, 0xf0c040, 0x3a7a4a, 0xd8d8d0, 0x6a2a5a, 0xe07a30];
const RADIO = ['Radio Paraíso — Son Clásico', 'La Rosa FM — Boleros', 'Onda Valenti — Mambo', 'off'];

// ---------------------------------------------------------------- materials
let MATS = null;
function mats() {
  if (MATS) return MATS;
  MATS = {
    chrome: new THREE.MeshStandardMaterial({ color: 0xe8e8e8, metalness: 1, roughness: 0.12 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x1a2a30, metalness: 0.1, roughness: 0.04, transparent: true, opacity: 0.45, clearcoat: 1 }),
    tyre: new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.92 }),
    white: new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.6 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.7 }),
    interior: new THREE.MeshStandardMaterial({ color: 0x7a3a2a, roughness: 0.6 }),
    interiorL: new THREE.MeshStandardMaterial({ color: 0xe9dcc0, roughness: 0.55 }),
    dash: new THREE.MeshStandardMaterial({ color: 0x3a2a22, roughness: 0.5, metalness: 0.2 }),
    head: new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xfff0c0, emissiveIntensity: 0, roughness: 0.1 }),
    tail: new THREE.MeshStandardMaterial({ color: 0x8a1010, emissive: 0xff2010, emissiveIntensity: 0.15, roughness: 0.2 }),
    olive: new THREE.MeshStandardMaterial({ color: 0x4f5634, roughness: 0.75, metalness: 0.15 }),
    canvas: new THREE.MeshStandardMaterial({ color: 0x5f5f40, roughness: 0.95, side: THREE.DoubleSide }),
    wreck: new THREE.MeshStandardMaterial({ color: 0x1b1714, roughness: 1 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x6a4a2a, roughness: 0.8 }),
    emblem: null,
  };
  // serpent emblem decal for militia vehicles
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#d8b24a'; g.beginPath(); g.arc(64, 64, 52, 0, 7); g.fill();
  g.fillStyle = '#141414'; g.beginPath(); g.arc(64, 64, 44, 0, 7); g.fill();
  g.strokeStyle = '#d8b24a'; g.lineWidth = 8; g.lineCap = 'round'; g.beginPath();
  for (let i = 0; i <= 30; i++) { const t = i / 30, y = 100 - t * 70, x = 64 + Math.sin(t * 9) * 18 * (1 - t * 0.5); i ? g.lineTo(x, y) : g.moveTo(x, y); }
  g.stroke(); g.fillStyle = '#d8b24a'; g.beginPath(); g.ellipse(66, 28, 9, 6, 0.3, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  MATS.emblem = new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 });
  return MATS;
}
function paint(color) { return new THREE.MeshPhysicalMaterial({ color, metalness: 0.35, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.06 }); }

// Extrude a side profile (x = along length, front negative; y = up) across the width.
function sideBody(profile, width, opts = {}) {
  const s = new THREE.Shape();
  profile(s);
  const bev = opts.bevel ?? 0.09;
  const g = new THREE.ExtrudeGeometry(s, { depth: width - bev * 2, bevelEnabled: true, bevelThickness: bev, bevelSize: bev * 0.9, bevelSegments: 4, curveSegments: 14, steps: 1 });
  g.translate(0, 0, -(width - bev * 2) / 2);
  g.rotateY(-Math.PI / 2);   // shape x -> world z (front = -z), extrude -> world x
  // taper plan view at the nose & tail, tumblehome above the beltline
  const p = g.attributes.position, hl = opts.halfL || 2.5;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    let k = 1 - (opts.taper ?? 0.07) * Math.pow(Math.abs(z) / hl, 4);
    if (opts.tumble && y > opts.tumble) k -= (y - opts.tumble) * (opts.tumbleK ?? 0.22);
    p.setX(i, x * k);
  }
  g.computeVertexNormals();
  return g;
}

function wheelMesh(r, w, whitewall, hub = 'chrome') {
  const M = mats(), g = new THREE.Group();
  const prof = [];
  for (let i = 0; i <= 10; i++) { const a = -Math.PI / 2 + i / 10 * Math.PI; prof.push(new THREE.Vector2(r - w * 0.28 + Math.cos(a) * w * 0.28, Math.sin(a) * w / 2)); }
  const tyre = new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(r * 0.62, -w / 2), ...prof, new THREE.Vector2(r * 0.62, w / 2)], 22).rotateZ(Math.PI / 2), M.tyre);
  g.add(tyre);
  if (whitewall) { const ring = new THREE.Mesh(new THREE.RingGeometry(r * 0.66, r * 0.86, 24).rotateY(Math.PI / 2), M.white); ring.position.x = w / 2 + 0.002; g.add(ring); const ring2 = ring.clone(); ring2.rotation.y = Math.PI; ring2.position.x = -w / 2 - 0.002; g.add(ring2); }
  const hubG = new THREE.SphereGeometry(r * 0.6, 16, 6, 0, Math.PI * 2, 0, 0.9).rotateZ(-Math.PI / 2).scale(0.35, 1, 1);
  const h = new THREE.Mesh(hubG, hub === 'chrome' ? M.chrome : M.olive); h.position.x = w / 2 - 0.03; g.add(h);
  const h2 = h.clone(); h2.rotation.y = Math.PI; h2.position.x = -w / 2 + 0.03; g.add(h2);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// ---------------------------------------------------------------- models
function buildModel(kind, color, color2) {
  const S = SPECS[kind], M = mats();
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  const parts = { wheels: [], steering: null, lightsF: [], lightsR: [], body, paint: [] };
  const add = (geo, mat, x = 0, y = 0, z = 0, parent = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; };
  const P = paint(color), P2 = color2 !== undefined ? paint(color2) : P;
  parts.paint.push(P, P2);
  const hl = S.L / 2, wbh = S.wb / 2, ar = S.wr + 0.1;
  const arches = (s, y0) => { // bottom edge from rear to front with wheel arches
    s.lineTo(wbh + ar, y0); s.absarc(wbh, y0, ar, 0, Math.PI, false);
    s.lineTo(-wbh + ar, y0); s.absarc(-wbh, y0, ar, 0, Math.PI, false);
  };
  if (kind === 'sedan' || kind === 'convertible' || kind === 'pickup') {
    const y0 = 0.32;
    // lower body with fins
    const g = sideBody((s) => {
      s.moveTo(-hl + 0.08, y0);
      s.quadraticCurveTo(-hl - 0.04, y0 + 0.2, -hl, 0.62);
      s.quadraticCurveTo(-hl + 0.02, 0.86, -hl + 0.35, 0.9);
      s.lineTo(-0.75, 0.98);
      if (kind === 'pickup') { s.lineTo(0.55, 1.0); s.lineTo(hl - 0.1, 1.0); s.lineTo(hl, 0.95); }
      else { s.lineTo(1.4, 0.99); s.lineTo(hl - 0.45, 1.0); s.quadraticCurveTo(hl - 0.15, 1.02, hl + 0.06, 1.12); s.lineTo(hl + 0.05, 0.95); }
      s.quadraticCurveTo(hl + 0.06, 0.6, hl - 0.05, y0);
      arches(s, y0);
      s.lineTo(-hl + 0.08, y0);
    }, S.W, { halfL: hl, tumble: 0.82, tumbleK: 0.3 });
    add(g, P);
    // cabin greenhouse (glass) + painted roof & pillars
    if (kind !== 'convertible') {
      const cz0 = kind === 'pickup' ? -0.78 : -0.72, cz1 = kind === 'pickup' ? 0.5 : 1.45;
      const cab = sideBody((s) => {
        s.moveTo(cz0, 0.95); s.lineTo(cz0 + 0.55, 1.46); s.lineTo(cz1 - (kind === 'pickup' ? 0.12 : 0.5), 1.5); s.lineTo(cz1, 0.95); s.lineTo(cz0, 0.95);
      }, S.W * 0.86, { halfL: hl, bevel: 0.05, taper: 0, tumble: 0.95, tumbleK: 0.3 });
      add(cab, M.glass);
      const roof = sideBody((s) => {
        s.moveTo(cz0 + 0.5, 1.44); s.lineTo(cz0 + 0.55, 1.5); s.lineTo(cz1 - (kind === 'pickup' ? 0.1 : 0.48), 1.54); s.lineTo(cz1 - (kind === 'pickup' ? 0.06 : 0.42), 1.47); s.lineTo(cz0 + 0.5, 1.44);
      }, S.W * 0.8, { halfL: hl, bevel: 0.04, taper: 0 });
      add(roof, P2);
      // pillars
      for (const sx of [-1, 1]) {
        const a = add(new THREE.BoxGeometry(0.05, 0.6, 0.07), P2, sx * S.W * 0.36, 1.22, cz0 + 0.28); a.rotation.x = -0.75;
        add(new THREE.BoxGeometry(0.05, 0.55, 0.12), P2, sx * S.W * 0.37, 1.22, (cz0 + cz1) / 2 + 0.15);
        const c = add(new THREE.BoxGeometry(0.05, 0.6, 0.12), P2, sx * S.W * 0.36, 1.22, cz1 - 0.22); c.rotation.x = kind === 'pickup' ? 0.1 : 0.7;
      }
    } else {
      // windscreen frame + glass, folded soft top
      const ws = add(new THREE.BoxGeometry(S.W * 0.84, 0.42, 0.02), M.glass, 0, 1.18, -0.62); ws.rotation.x = -0.45;
      const fr = add(new THREE.BoxGeometry(S.W * 0.86, 0.04, 0.05), M.chrome, 0, 1.37, -0.53); fr.rotation.x = -0.45;
      add(new THREE.CylinderGeometry(0.12, 0.12, S.W * 0.82, 12).rotateZ(Math.PI / 2), M.dark, 0, 1.08, 1.5);
    }
    if (kind === 'pickup') { // bed with wooden floor & tailgate
      add(new THREE.BoxGeometry(S.W * 0.9, 0.05, 1.9), M.wood, 0, 0.98, 1.45);
      for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.06, 0.32, 1.95), P, sx * S.W * 0.46, 1.15, 1.45);
      add(new THREE.BoxGeometry(S.W * 0.92, 0.32, 0.06), P, 0, 1.15, 2.42);
    }
    // chrome bumpers, grille, trims
    add(new THREE.CapsuleGeometry(0.09, S.W * 0.92, 4, 10).rotateZ(Math.PI / 2), M.chrome, 0, 0.44, -hl - 0.02);
    add(new THREE.CapsuleGeometry(0.09, S.W * 0.92, 4, 10).rotateZ(Math.PI / 2), M.chrome, 0, 0.44, hl + 0.04);
    const grille = add(new THREE.BoxGeometry(S.W * 0.62, 0.2, 0.05), M.chrome, 0, 0.66, -hl - 0.0);
    for (let i = -5; i <= 5; i++) add(new THREE.BoxGeometry(0.018, 0.18, 0.03), M.dark, i * 0.1, 0.66, -hl - 0.03);
    for (const sx of [-1, 1]) {
      add(new THREE.BoxGeometry(0.02, 0.025, S.L * 0.82), M.chrome, sx * (S.W / 2 - 0.02), 0.8, 0.05);
      const hlm = add(new THREE.SphereGeometry(0.1, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2), M.head, sx * S.W * 0.36, 0.72, -hl + 0.02);
      parts.lightsF.push(hlm);
      add(new THREE.TorusGeometry(0.105, 0.015, 6, 18), M.chrome, sx * S.W * 0.36, 0.72, -hl + 0.02);
      const tl = add(new THREE.CapsuleGeometry(0.045, 0.14, 4, 8), M.tail, sx * S.W * 0.42, 0.9, hl + 0.06); tl.rotation.x = Math.PI / 2;
      parts.lightsR.push(tl);
      // side mirror on the driver side
      if (sx < 0) add(new THREE.SphereGeometry(0.05, 8, 6).scale(1, 0.8, 0.4), M.chrome, sx * (S.W / 2 + 0.05), 1.06, -0.62);
    }
    add(new THREE.SphereGeometry(0.06, 10, 8).scale(1, 0.5, 2), M.chrome, 0, 1.0, -hl + 0.55); // hood ornament
    // interior
    add(new THREE.BoxGeometry(S.W * 0.82, 0.22, 0.6), kind === 'convertible' ? M.interiorL : M.interior, 0, 0.62, 0.35);
    add(new THREE.BoxGeometry(S.W * 0.82, 0.5, 0.15), kind === 'convertible' ? M.interiorL : M.interior, 0, 0.9, 0.68);
    if (kind !== 'pickup') { add(new THREE.BoxGeometry(S.W * 0.82, 0.22, 0.6), M.interior, 0, 0.62, 1.15); add(new THREE.BoxGeometry(S.W * 0.82, 0.48, 0.15), M.interior, 0, 0.9, 1.45); }
    add(new THREE.BoxGeometry(S.W * 0.84, 0.18, 0.32), M.dash, 0, 0.95, -0.55);
  } else if (kind === 'jeep') {
    const O = M.olive;
    const g = sideBody((s) => {
      s.moveTo(-hl, 0.45); s.lineTo(-hl, 0.95); s.lineTo(-0.7, 1.02); s.lineTo(-0.55, 0.95); s.lineTo(hl - 0.05, 0.95); s.lineTo(hl, 0.45);
      arches(s, 0.45); s.lineTo(-hl, 0.45);
    }, S.W, { halfL: hl, bevel: 0.05, taper: 0.02 });
    add(g, O);
    add(new THREE.BoxGeometry(S.W * 0.9, 0.05, 0.03), M.dark, 0, 1.38, -0.68); // windshield frame
    const ws = add(new THREE.BoxGeometry(S.W * 0.86, 0.38, 0.015), M.glass, 0, 1.18, -0.68); ws.rotation.x = -0.12;
    // roll bar + seats + spare + grille slots + emblem
    const rb = new THREE.TorusGeometry(S.W * 0.42, 0.04, 6, 16, Math.PI);
    add(rb, M.dark, 0, 0.98, 0.55);
    for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.46, 0.18, 0.45), M.canvas, sx * 0.4, 0.72, 0.15);
    add(new THREE.BoxGeometry(S.W * 0.8, 0.18, 0.5), M.canvas, 0, 0.72, 1.0);
    const sp = wheelMesh(0.36, 0.22, false, 'olive'); sp.rotation.y = Math.PI / 2; sp.position.set(0, 0.8, hl + 0.14); body.add(sp);
    for (let i = -3; i <= 3; i++) add(new THREE.BoxGeometry(0.05, 0.3, 0.02), M.dark, i * 0.12, 0.72, -hl - 0.01);
    for (const sx of [-1, 1]) { const e = add(new THREE.PlaneGeometry(0.42, 0.42), M.emblem, sx * (S.W / 2 + 0.002), 0.72, 0.1); e.rotation.y = sx * Math.PI / 2; e.castShadow = false;
      const hlm = add(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 12).rotateX(Math.PI / 2), M.head, sx * 0.5, 0.8, -hl - 0.03); parts.lightsF.push(hlm);
      const tl = add(new THREE.BoxGeometry(0.08, 0.08, 0.03), M.tail, sx * 0.7, 0.7, hl + 0.01); parts.lightsR.push(tl); }
    add(new THREE.BoxGeometry(S.W * 0.9, 0.12, 0.12), M.dark, 0, 0.46, -hl - 0.06);
    add(new THREE.BoxGeometry(S.W * 0.84, 0.14, 0.25), M.dark, 0, 0.98, -0.5);
  } else if (kind === 'truck') {
    const O = M.olive;
    // cab
    const cab = sideBody((s) => {
      s.moveTo(-hl, 0.7); s.lineTo(-hl, 1.5); s.lineTo(-hl + 0.3, 1.55); s.lineTo(-hl + 0.75, 2.55); s.lineTo(-hl + 1.95, 2.6); s.lineTo(-hl + 1.95, 0.7);
      s.lineTo(-wbh + ar, 0.7); s.absarc(-wbh, 0.7, ar, 0, Math.PI, false); s.lineTo(-hl, 0.7);
    }, S.W, { halfL: hl, bevel: 0.08, taper: 0 });
    add(cab, O);
    const ws = add(new THREE.BoxGeometry(S.W * 0.82, 0.62, 0.02), M.glass, 0, 2.05, -hl + 0.55); ws.rotation.x = -0.4;
    for (const sx of [-1, 1]) { const w = add(new THREE.BoxGeometry(0.02, 0.5, 0.8), M.glass, sx * (S.W / 2 + 0.005), 2.0, -hl + 1.3); }
    // chassis + bed + canvas cover on hoops
    add(new THREE.BoxGeometry(S.W * 0.5, 0.25, S.L * 0.92), M.dark, 0, 0.7, 0.1);
    add(new THREE.BoxGeometry(S.W, 0.12, 4.4), M.wood, 0, 1.2, hl - 2.25);
    for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.06, 0.55, 4.4), O, sx * S.W / 2, 1.5, hl - 2.25);
    const cv = add(new THREE.CylinderGeometry(S.W / 2 + 0.02, S.W / 2 + 0.02, 4.3, 18, 1, true, -Math.PI / 2, Math.PI), M.canvas, 0, 1.75, hl - 2.25);
    cv.rotation.x = -Math.PI / 2;
    for (const sx of [-1, 1]) { const e = add(new THREE.PlaneGeometry(0.8, 0.8), M.emblem, sx * (S.W / 2 + 0.03), 2.1, hl - 2.2); e.rotation.y = sx * Math.PI / 2; e.castShadow = false;
      const hlm = add(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 12).rotateX(Math.PI / 2), M.head, sx * 0.72, 1.25, -hl - 0.03); parts.lightsF.push(hlm);
      const tl = add(new THREE.BoxGeometry(0.1, 0.1, 0.03), M.tail, sx * 0.95, 1.0, hl + 0.02); parts.lightsR.push(tl); }
    add(new THREE.BoxGeometry(S.W * 0.95, 0.16, 0.16), M.dark, 0, 0.75, -hl - 0.08);
    add(new THREE.BoxGeometry(S.W * 0.86, 0.22, 0.4), M.dash, 0, 1.6, -hl + 0.6);
  }
  // wheels
  const wh = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
  for (const [sx, sz] of wh) {
    const w = wheelMesh(S.wr, kind === 'truck' ? 0.34 : 0.24, !S.military, S.military ? 'olive' : 'chrome');
    const piv = new THREE.Group(); piv.position.set(sx * S.track / 2, S.wr, sz * wbh); piv.add(w);
    root.add(piv);
    parts.wheels.push({ piv, w, front: sz < 0, sx, sz });
  }
  // steering wheel
  const sw = new THREE.Group();
  const seat = S.seat;
  sw.position.set(seat[0], seat[1] + (kind === 'truck' ? 0.75 : 0.45), seat[2] - (kind === 'truck' ? 0.45 : 0.55));
  sw.rotation.x = kind === 'truck' ? -0.9 : -1.05;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.014, 8, 28), mats().dark); sw.add(rim);
  for (let i = 0; i < 3; i++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.012, 0.012), S.military ? mats().dark : mats().chrome); sp.position.set(Math.cos(i * 2.09 - 1.57) * 0.09, Math.sin(i * 2.09 - 1.57) * 0.09, 0); sp.rotation.z = i * 2.09 - 1.57; sw.add(sp); }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 12).rotateX(Math.PI / 2), mats().chrome); sw.add(hub);
  body.add(sw); parts.steering = sw;
  // each car owns its headlight material (switched on per car at night)
  const head = parts.lightsF[0]?.material.clone();
  for (const l of parts.lightsF) l.material = head;
  mergeByMaterial(body, new Set([sw, ...parts.lightsF]));
  mergeByMaterial(sw);
  for (const w of parts.wheels) mergeByMaterial(w.w);
  root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return { root, parts };
}

// ---------------------------------------------------------------- vehicle
let VID = 1;
export class Vehicle {
  constructor(mgr, kind, x, z, yaw, opts = {}) {
    this.id = VID++; this.mgr = mgr; this.kind = kind; this.S = SPECS[kind];
    this.name = opts.name || this.S.name;
    const R = mulberry32(opts.seed ?? this.id * 31);
    const color = opts.color ?? (this.S.military ? 0x4f5634 : PAINTS[Math.floor(R() * PAINTS.length)]);
    const color2 = opts.color2 ?? (R() < 0.5 ? 0xf2ead8 : color);
    const m = buildModel(kind, color, color2);
    this.root = m.root; this.parts = m.parts;
    G.scene.add(this.root);
    this.pos = new THREE.Vector3(x, 0, z);
    this.pos.y = G.world.col.groundAt(x, z, 1e9, 0);
    this.yaw = yaw; this.vel = new THREE.Vector3(); this.vy = 0;
    this.pitch = 0; this.roll = 0; this.steerA = 0; this.wheelRot = 0;
    this.throttle = 0; this.steer = 0; this.brake = false; this.handbrake = false;
    this.health = 1; this.dead = false; this.smokeT = 0; this.burnT = 0;
    this.faction = opts.faction || (this.S.military ? 'serpent' : 'civil');
    this.driver = null;       // 'player' | npc | 'ai'
    this.ai = opts.ai || null;
    this.occupants = [];      // NPCs riding
    this.grounded = true; this.airT = 0;
    this.speedKmh = 0; this.radio = 0;
    this.persistent = !!opts.persistent;
    this.camYaw = 0; this.camPitch = 0.12; this.camMode = 0; this.camT = 0; this.camPos = new THREE.Vector3();
    this.lastHit = 0;
    this.keepT = 0;
    this._updateTransform(0);
  }
  get fwd() { return _v.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }
  get radioName() { return this.driver === 'player' && RADIO[this.radio] !== 'off' ? RADIO[this.radio] : null; }
  get speed() { return this.vel.dot(_v3.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw))); }
  seatWorld(out, idx = 0) {
    const s = this.S.seat;
    return out.set(idx ? -s[0] : s[0], s[1] + 0.55, s[2]).applyMatrix4(this.root.matrixWorld);
  }

  // ------------------------------------------------------------ physics
  update(dt) {
    const S = this.S, col = G.world.col;
    if (this.dead) { this._deadUpdate(dt); return; }
    if (this.driver === 'player') this._playerInput(dt);
    else if (this.ai && this.driver) this._aiDrive(dt);
    else { this.throttle = 0; this.steer = 0; this.handbrake = true; }
    const fwd = _v.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = _v2.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    let vf = this.vel.dot(fwd), vr = this.vel.dot(right);
    const inWater = this.pos.y < -0.7;
    const power = this.health < 0.15 ? 0.45 : 1;
    if (this.grounded && !inWater) {
      if (this.throttle > 0) {
        if (vf < -0.5) vf += 22 * this.throttle * dt;
        else vf += this.throttle * S.accel * power * clamp(1 - vf / S.maxV, 0, 1) * (vf < 8 ? 1.25 : 1) * dt;
      } else if (this.throttle < 0) {
        if (vf > 0.5) vf += 22 * this.throttle * dt;
        else vf = Math.max(-12, vf + this.throttle * S.accel * 0.6 * dt);
      }
      // rolling resistance, aero drag, handbrake
      vf -= vf * (0.18 + Math.abs(vf) * 0.0045) * dt;
      if (this.throttle === 0 && Math.abs(vf) < 0.6) vf = damp(vf, 0, 4, dt);
      if (this.handbrake) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 9 * dt);
      // off-road slows you down a touch
      const rd = G.hm.roadDistAt(this.pos.x, this.pos.z);
      if (rd > 2) vf -= vf * 0.12 * dt;
    }
    if (inWater) { vf = damp(vf, 0, 2, dt); vr = damp(vr, 0, 2, dt); }
    // steering (bicycle model) with speed-sensitive lock
    const maxSteer = S.steer / (1 + Math.abs(vf) * 0.045);
    this.steerA = damp(this.steerA, this.steer * maxSteer, 7, dt);
    if (this.grounded) {
      let yawRate = vf / S.wb * Math.tan(this.steerA);
      if (this.handbrake && Math.abs(vf) > 4) yawRate *= 1.45;
      this.yaw -= yawRate * dt;
      const grip = this.handbrake ? 1.4 : Math.abs(vr) > 6 ? S.grip * 0.45 : S.grip;
      vr -= vr * Math.min(1, grip * dt);
    } else this.airT += dt;
    // recompose with the new heading
    const f2 = _v3.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const r2 = _v.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    this.vel.x = f2.x * vf + r2.x * vr; this.vel.z = f2.z * vf + r2.z * vr;
    this.drift = Math.abs(vr);
    // integrate
    const ox = this.pos.x, oz = this.pos.z;
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
    this._collide(dt, ox, oz);
    this._ground(dt);
    this.speedKmh = vf * 3.6;
    this.wheelRot += vf / S.wr * dt;
    // damage effects
    if (this.health < 0.5) { this.smokeT -= dt; if (this.smokeT <= 0) { this.smokeT = this.health < 0.25 ? 0.05 : 0.12; const p = _v.set(0, 0.95, -S.L / 2 + 0.6).applyMatrix4(this.root.matrixWorld); G.fx.alpha.spawn({ x: p.x, y: p.y, z: p.z, vx: (Math.random() - 0.5) * 0.4, vy: 1.5, vz: (Math.random() - 0.5) * 0.4, size: 0.5, size1: 2.4, life: 2.2, color: this.health < 0.25 ? 0x222222 : 0x777777, alpha: 0.5, frame: Math.floor(Math.random() * 4) }); } }
    if (this.health < 0.15) { this.burnT += dt; if (Math.random() < dt * 30) { const p = _v.set((Math.random() - 0.5) * 0.6, 1.0, -S.L / 2 + 0.7).applyMatrix4(this.root.matrixWorld); G.fx.add.spawn({ x: p.x, y: p.y, z: p.z, vx: 0, vy: 2, vz: 0, size: 0.6, size1: 0.2, life: 0.5, color: 0xff8030, alpha: 1, frame: 8 + Math.floor(Math.random() * 4) }); } if (this.burnT > 7) this.explode(); }
    this._updateTransform(dt);
  }

  _collide(dt, ox, oz) {
    const S = this.S, col = G.world.col;
    const f = _v.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const r = S.W * 0.52, off = S.L / 2 - r * 0.9;
    let hit = false;
    for (const k of [off, 0, -off]) {
      const c = _v2.set(this.pos.x + f.x * k, this.pos.y + 0.25, this.pos.z + f.z * k);
      const bx = c.x, bz = c.z;
      if (col.resolveCylinder(c, r, 1.3, 0.55)) { this.pos.x += c.x - bx; this.pos.z += c.z - bz; hit = true; }
    }
    // vehicles
    for (const o of this.mgr.list) {
      if (o === this) continue;
      const dx = this.pos.x - o.pos.x, dz = this.pos.z - o.pos.z, d2 = dx * dx + dz * dz, rr = (S.L + o.S.L) * 0.42;
      if (d2 < rr * rr && d2 > 1e-4) {
        const d = Math.sqrt(d2), push = (rr - d) * 0.5, nx = dx / d, nz = dz / d;
        this.pos.x += nx * push; this.pos.z += nz * push; if (!o.dead) { o.pos.x -= nx * push * 0.6; o.pos.z -= nz * push * 0.6; }
        const rv = (this.vel.x - o.vel.x) * nx + (this.vel.z - o.vel.z) * nz;
        if (rv < 0) { this.vel.x -= nx * rv * 0.8; this.vel.z -= nz * rv * 0.8; o.vel.x += nx * rv * 0.5 / o.S.mass; o.vel.z += nz * rv * 0.5 / o.S.mass; if (-rv > 6) { this.crash(-rv * 0.5); o.crash(-rv * 0.5); } }
      }
    }
    if (hit) {
      // reflect velocity along the push direction
      const nx = this.pos.x - (ox + this.vel.x * dt), nz = this.pos.z - (oz + this.vel.z * dt), nl = Math.hypot(nx, nz);
      if (nl > 1e-4) {
        const ux = nx / nl, uz = nz / nl, vn = this.vel.x * ux + this.vel.z * uz;
        if (vn < 0) { this.vel.x -= ux * vn * 1.3; this.vel.z -= uz * vn * 1.3; if (-vn > 5) this.crash(-vn); }
      }
      this.vel.multiplyScalar(Math.max(0, 1 - dt * 2));
    }
    // people: civilians dive away (never harmed); militia get knocked over
    if (Math.abs(this.speed) > 2.5 && G.npcs) {
      for (const n of G.npcs.list) {
        if (n.ko || n.inVehicle || this.occupants.includes(n)) continue;
        const dx = n.pos.x - this.pos.x, dz = n.pos.z - this.pos.z;
        const lz = dx * f.x + dz * f.z, lx = dx * f.z - dz * f.x;
        if (Math.abs(lz) > S.L / 2 + 1.6 || Math.abs(lx) > S.W / 2 + 0.6) continue;
        const sp = Math.abs(this.speed);
        if (n.faction === 'civil' || n.invuln || (n.faction === 'valenti' && this.driver === 'player')) {
          const side = Math.sign(lx) || 1;
          n.pos.x += f.z * side * 2.2; n.pos.z -= f.x * side * 2.2;
          if (n.faction === 'civil') G.npcs.flee(n, this.pos);
          G.audio?.play('scream', { pos: n.pos, vol: 0.4 });
        } else if (sp > 6 && Math.abs(lz) < S.L / 2 + 0.6 && Math.abs(lx) < S.W / 2 + 0.3) {
          G.npcs.damage(n, sp * 9, { dir: _v3.copy(f), source: this.driver === 'player' ? 'player' : 'vehicle' });
          this.vel.multiplyScalar(0.92);
          G.audio?.play('thump', { pos: n.pos, vol: 0.8 });
        } else { n.pos.x += f.z * Math.sign(lx || 1) * 0.6; n.pos.z -= f.x * Math.sign(lx || 1) * 0.6; }
      }
    }
    // the player on foot
    const P = G.player;
    if (P && !P.inVehicle && !P.dead && Math.abs(this.speed) > 4) {
      const dx = P.pos.x - this.pos.x, dz = P.pos.z - this.pos.z;
      const lz = dx * f.x + dz * f.z, lx = dx * f.z - dz * f.x;
      if (Math.abs(lz) < S.L / 2 + 0.4 && Math.abs(lx) < S.W / 2 + 0.4 && Math.abs(P.pos.y - this.pos.y) < 1.5 && G.time - this.lastHit > 1) {
        this.lastHit = G.time;
        P.hurt(Math.abs(this.speed) * 2.5, this.pos, 'vehicle');
        P.vel.x += f.x * Math.abs(this.speed) * 0.6 + f.z * Math.sign(lx) * 4; P.vel.z += f.z * Math.abs(this.speed) * 0.6 - f.x * Math.sign(lx) * 4; P.vel.y = 4;
      }
    }
  }
  crash(force) {
    if (G.time - this.lastHit < 0.4) return;
    this.lastHit = G.time;
    this.damage(force * 0.012 / this.S.hp, null, true);
    G.audio?.play('crash', { pos: this.pos, vol: clamp(force / 15, 0.3, 1) });
    if (this.driver === 'player') { G.fx.shake = Math.max(G.fx.shake, clamp(force / 20, 0.2, 1)); G.player.kick.vp -= force * 0.02; }
    G.fx.impact(_v.copy(this.pos).add(_v2.set(0, 0.7, 0)).addScaledVector(this.fwd, this.S.L / 2), _v2.copy(this.fwd).negate(), 'metal');
  }

  _ground(dt) {
    const S = this.S, col = G.world.col;
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    const hw = S.track / 2, hl = S.wb / 2;
    const maxY = this.pos.y + 1.1;
    // wheel contact points (FL, FR, RL, RR)
    const g = [];
    for (const [lx, lz] of [[-hw, -hl], [hw, -hl], [-hw, hl], [hw, hl]]) {
      const wx = this.pos.x + lx * cy + lz * sy, wz = this.pos.z - lx * sy + lz * cy;
      g.push(Math.max(col.groundAt(wx, wz, maxY, 0), -3));
    }
    this.contact = g;
    const front = (g[0] + g[1]) / 2, rear = (g[2] + g[3]) / 2, left = (g[0] + g[2]) / 2, rightH = (g[1] + g[3]) / 2;
    const gy = (front + rear) / 2;
    const targetPitch = Math.atan2(front - rear, S.wb), targetRoll = Math.atan2(left - rightH, S.track);
    if (this.pos.y > gy + 0.25 || this.vy > 0.5) {
      // airborne
      this.grounded = false;
      this.vy -= 22 * dt;
      this.pos.y += this.vy * dt;
      this.pitch = damp(this.pitch, targetPitch * 0.3 - 0.05, 1.5, dt);
      if (this.pos.y <= gy) {
        const impact = -this.vy;
        this.pos.y = gy; this.vy = 0; this.grounded = true;
        if (impact > 4) { this.crash(impact * 0.6); this.bounce = impact * 0.012; }
        if (this.driver === 'player' && this.airT > 0.6) { G.economy?.addXP(Math.round(this.airT * 30), 'Big air'); }
        this.airT = 0;
      }
    } else {
      const prevY = this.pos.y;
      this.pos.y = damp(this.pos.y, gy, 25, dt);
      const vyNew = (this.pos.y - prevY) / Math.max(dt, 1e-4);
      // keep upward momentum when cresting a hill so we can jump
      this.vy = clamp(vyNew, -30, 30);
      this.grounded = true;
      this.pitch = damp(this.pitch, targetPitch, 10, dt);
      this.roll = damp(this.roll, targetRoll, 10, dt);
      // crest detection: if the ground ahead falls away faster than we fall, take off
      const ahead = col.groundAt(this.pos.x - sy * 2.5, this.pos.z - cy * 2.5, maxY, 0);
      const sp = this.speed;
      if (sp > 14 && this.vy > 2 && ahead < this.pos.y - 0.6) { this.grounded = false; }
    }
  }

  _updateTransform(dt) {
    const S = this.S;
    this.root.position.copy(this.pos);
    // body lean from acceleration & cornering
    const lat = this.drift || 0;
    this.lean = damp(this.lean || 0, clamp(-this.steerA * this.speed * 0.012, -0.06, 0.06), 6, dt || 1);
    this.nose = damp(this.nose || 0, clamp(-this.throttle * 0.02 + (this.brake ? 0.02 : 0), -0.04, 0.04), 5, dt || 1);
    this.bounce = (this.bounce || 0) * Math.exp(-(dt || 0) * 6);
    _e.set(this.pitch, this.yaw, this.roll, 'YXZ');
    this.root.quaternion.setFromEuler(_e);
    this.parts.body.rotation.set(this.nose + Math.sin(G.time * 20) * this.bounce, 0, this.lean);
    this.parts.body.position.y = -this.bounce * 2;
    for (const w of this.parts.wheels) {
      w.w.rotation.x = -this.wheelRot;
      if (w.front) w.piv.rotation.y = -this.steerA;
    }
    if (this.parts.steering) this.parts.steering.rotation.z = this.steerA * 4;
    this.root.updateMatrixWorld(true);
  }

  // ------------------------------------------------------------ control
  _playerInput(dt) {
    const I = G.input;
    if (G.inMenu || G.player.dead || G.cine) { this.throttle = 0; this.steer = 0; this.handbrake = true; return; }
    const a = I.axis();
    this.throttle = a.y; this.steer = a.x;
    this.handbrake = I.down('handbrake');
    this.brake = a.y < 0 && this.speed > 1;
    if (I.hit('horn')) G.audio?.play('horn', { pos: this.pos, vol: 0.9 });
    if (I.hit('reload')) { this.radio = (this.radio + 1) % RADIO.length; G.audio?.radio?.(this.radio); G.ui?.toast('📻 ' + (RADIO[this.radio] === 'off' ? 'Radio off' : RADIO[this.radio]), 'info'); }
    if (I.hit('camera')) this.camMode = (this.camMode + 1) % 2;
    // honk: civilians nearby jump aside
    if (I.down('horn')) for (const n of G.npcs.list) if (n.faction === 'civil' && n.dist2(this.pos) < 64 && n.state !== 'flee') G.npcs.flee(n, this.pos);
  }

  _aiDrive(dt) {
    const A = this.ai, P = G.player;
    let tx, tz, targetSpeed = A.speed || 14;
    if (A.mode === 'road' && A.road) {
      const pts = A.road.pts;
      // advance the waypoint we're heading for
      for (let i = 0; i < 6; i++) {
        const p = pts[A.k];
        if (!p) break;
        if ((p.x - this.pos.x) ** 2 + (p.z - this.pos.z) ** 2 < 36) A.k += A.dir; else break;
      }
      if (A.k < 0 || A.k >= pts.length) { A.done = true; A.k = clamp(A.k, 0, pts.length - 1); if (A.loop) { A.dir *= -1; } }
      const p = pts[clamp(A.k, 0, pts.length - 1)];
      // drive on the right-hand lane
      const n = pts[clamp(A.k + A.dir, 0, pts.length - 1)];
      const dx = n.x - p.x, dz = n.z - p.z, dl = Math.hypot(dx, dz) || 1;
      const lane = (A.road.w || 7) * 0.25;
      tx = p.x - dz / dl * lane * -1; tz = p.z + dx / dl * lane * -1;
      // slow for curves
      const far = pts[clamp(A.k + A.dir * 6, 0, pts.length - 1)];
      const ang = Math.abs(angleDiff(Math.atan2(dx, dz), Math.atan2(far.x - p.x, far.z - p.z)));
      targetSpeed *= clamp(1.1 - ang * 1.2, 0.35, 1);
      if (A.done && !A.loop) targetSpeed = 0;
      // switch to direct chase when close to the player in pursuit
      if (A.chase && Math.hypot(P.pos.x - this.pos.x, P.pos.z - this.pos.z) < 70) A.mode = 'chase';
    } else if (A.mode === 'chase') {
      const tp = P.inVehicle ? P.inVehicle.pos : P.pos;
      tx = tp.x; tz = tp.z; targetSpeed = A.speed || 20;
      const d = Math.hypot(tx - this.pos.x, tz - this.pos.z);
      if (!P.inVehicle && d < 22) { targetSpeed = 0; if (Math.abs(this.speed) < 2) this.dismount(); }
      if (P.inVehicle && d < 12) targetSpeed = Math.abs(P.inVehicle.speed) + 3;
    } else { this.throttle = 0; this.handbrake = true; return; }
    // obstacle look-ahead: brake for the player / vehicles in front
    const f = this.fwd;
    for (const o of this.mgr.list) { if (o === this) continue; const dx = o.pos.x - this.pos.x, dz = o.pos.z - this.pos.z; const lz = dx * f.x + dz * f.z, lx = dx * f.z - dz * f.x; if (lz > 0 && lz < 12 && Math.abs(lx) < 2.5 && A.mode !== 'chase') targetSpeed = Math.min(targetSpeed, lz - 5); }
    if (!P.inVehicle && A.mode !== 'chase') { const dx = P.pos.x - this.pos.x, dz = P.pos.z - this.pos.z; const lz = dx * f.x + dz * f.z, lx = dx * f.z - dz * f.x; if (lz > 0 && lz < 10 && Math.abs(lx) < 2) { targetSpeed = 0; if (Math.random() < dt * 0.6) G.audio?.play('horn', { pos: this.pos, vol: 0.6 }); } }
    const want = Math.atan2(-(tx - this.pos.x), -(tz - this.pos.z));
    const da = angleDiff(this.yaw, want);
    this.steer = clamp(-da * 2.2, -1, 1);
    const sp = this.speed;
    this.throttle = clamp((targetSpeed - sp) * 0.3, -1, 1);
    this.handbrake = false;
    // stuck recovery: reverse briefly
    A.stuckT = (A.stuckT || 0) + (Math.abs(sp) < 1 && targetSpeed > 2 ? dt : -dt * 2);
    if (A.stuckT > 2.2) { A.revT = 1.2; A.stuckT = 0; }
    if (A.revT > 0) { A.revT -= dt; this.throttle = -0.8; this.steer = -this.steer; }
  }

  dismount() {
    if (!this.occupants.length && !this.crew) return;
    const k = this.crew || 0; this.crew = 0;
    const S = this.S, f = this.fwd;
    for (let i = 0; i < k; i++) {
      const side = i % 2 ? 1 : -1;
      const x = this.pos.x + f.z * side * (S.W / 2 + 0.9) * -1 + f.x * (i - 1) * 1.2, z = this.pos.z - f.x * side * (S.W / 2 + 0.9) * -1 + f.z * (i - 1) * 1.2;
      const n = G.npcs.spawn(i === 0 && (G.npcs.heat >= 4) ? 'heavy' : Math.random() < 0.3 ? 'shotgunner' : 'militia', x, z, {});
      n.pursuit = true; n.lastKnown.copy(G.player.pos); G.npcs.enterCombat(n);
    }
    if (this.driverNpc) { this.driverNpc.char.seat = null; this.driverNpc = null; }
    this.driver = null; this.ai = null;
    G.audio?.play('doorOpen', { pos: this.pos });
  }

  damage(d, point, quiet) {
    if (this.dead) return;
    this.health -= d / this.S.hp * (quiet ? 1 : 0.01);
    if (!quiet && this.driver && this.driver !== 'player' && this.ai) { this.ai.mode = 'chase'; this.ai.chase = true; }
    if (this.health <= 0) this.explode();
  }

  explode() {
    if (this.dead) return;
    this.dead = true; this.health = 0;
    const c = _v.copy(this.pos).add(_v2.set(0, 1, 0));
    G.fx.explosion(c.clone(), 1.4);
    G.audio?.play('explosion', { pos: c, vol: 1 });
    G.weapons?.explode(c.clone(), 7, 80, 'vehicle');
    // occupants are thrown clear and knocked out (cartoon-safe)
    if (this.driver === 'player') { G.player.hurt(45, this.pos, 'explosion'); this.mgr.exit(this, true); }
    if (this.driverNpc) { this.driverNpc.char.seat = null; G.npcs.knockOut(this.driverNpc, this.fwd.clone(), 'explosion'); this.driverNpc = null; }
    if (this.crew) { this.crew = 0; G.economy?.addXP(60, 'Vehicle destroyed'); }
    this.driver = null; this.ai = null;
    const wr = (m) => m === mats().tyre ? m : mats().wreck;
    this.root.traverse(o => { if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(wr) : wr(o.material); });
    this.vel.y = 0; this.vy = 7; this.grounded = false;
    this.deadT = 0;
    G.events.emit('vehicle:destroyed', this);
    if (this.faction === 'serpent') { G.economy?.addXP(80, 'Militia vehicle wrecked'); G.economy?.addCash(60, null, true); }
  }
  _deadUpdate(dt) {
    this.deadT += dt;
    this.vel.multiplyScalar(Math.max(0, 1 - dt * 1.5));
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
    this._ground(dt);
    this._updateTransform(dt);
    if (this.deadT < 14 && Math.random() < dt * 14) { const p = _v.set((Math.random() - 0.5) * this.S.W, 1, (Math.random() - 0.5) * this.S.L).applyMatrix4(this.root.matrixWorld); G.fx.alpha.spawn({ x: p.x, y: p.y, z: p.z, vx: 0, vy: 1.8, vz: 0, size: 0.8, size1: 3.5, life: 3, color: 0x1a1a1a, alpha: 0.5, frame: Math.floor(Math.random() * 4) }); if (this.deadT < 8) G.fx.add.spawn({ x: p.x, y: p.y, z: p.z, vx: 0, vy: 2.2, vz: 0, size: 0.9, size1: 0.3, life: 0.6, color: 0xff7a20, alpha: 1, frame: 8 + Math.floor(Math.random() * 4) }); }
  }

  // ------------------------------------------------------------ camera
  updateCamera(dt, cam, P) {
    const S = this.S, I = G.input;
    const L = G.inMenu ? { dx: 0, dy: 0 } : I.look();
    this.camYaw -= L.dx * 0.0022 * G.settings.sensitivity;
    this.camPitch = clamp(this.camPitch + L.dy * 0.0018 * G.settings.sensitivity * (G.settings.invertY ? -1 : 1), -0.5, 0.9);
    if (Math.abs(L.dx) + Math.abs(L.dy) > 0.5) this.camT = 1.6;
    this.camT -= dt;
    if (this.camT <= 0) { this.camYaw = damp(this.camYaw, 0, 2.2, dt); this.camPitch = damp(this.camPitch, this.camMode === 1 ? 0 : 0.14, 2, dt); }
    if (this.camMode === 1) {
      // cockpit: eyes behind the steering wheel
      const eye = _v.set(S.seat[0], S.seat[1] + (this.kind === 'truck' ? 1.25 : 0.95), S.seat[2] + 0.05).applyMatrix4(this.root.matrixWorld);
      cam.position.copy(eye);
      _e.set(this.pitch - this.camPitch * 0.8, this.yaw + this.camYaw, this.roll, 'YXZ');
      cam.quaternion.setFromEuler(_e);
    } else {
      // chase camera: lags behind the heading, swings into drifts
      const vy = Math.hypot(this.vel.x, this.vel.z) > 3 ? Math.atan2(-this.vel.x, -this.vel.z) : this.yaw;
      this._chaseYaw = this._chaseYaw === undefined ? this.yaw : dampAngle(this._chaseYaw, this.speed >= -1 ? vy : this.yaw, 3.2, dt);
      const yaw = this._chaseYaw + this.camYaw;
      const dist = S.cam + clamp(Math.abs(this.speed) * 0.04, 0, 2);
      const h = S.camH + this.camPitch * dist * 0.6;
      const target = _v.set(this.pos.x, this.pos.y + 1.3, this.pos.z);
      const want = _v2.set(this.pos.x + Math.sin(yaw) * dist, this.pos.y + h, this.pos.z + Math.cos(yaw) * dist);
      // keep above terrain & pull in when obstructed
      const dx = want.x - target.x, dy = want.y - target.y, dz = want.z - target.z, dl = Math.hypot(dx, dy, dz);
      const hit = G.world.col.raycast(target.x, target.y, target.z, dx / dl, dy / dl, dz / dl, dl, {});
      if (hit) want.set(target.x + dx / dl * (hit.t - 0.4), target.y + dy / dl * (hit.t - 0.4), target.z + dz / dl * (hit.t - 0.4));
      want.y = Math.max(want.y, G.hm.heightAt(want.x, want.z) + 0.6, 0.6);
      if (!this._camInit) { this.camPos.copy(want); this._camInit = true; }
      this.camPos.lerp(want, 1 - Math.exp(-dt * 10));
      cam.position.copy(this.camPos);
      const shake = (G.fx?.shake || 0) * 0.15;
      cam.lookAt(target.x + (Math.random() - 0.5) * shake, target.y + (Math.random() - 0.5) * shake, target.z);
    }
    const fovT = G.settings.fov * (1 + clamp(Math.abs(this.speed) / this.S.maxV, 0, 1) * 0.14);
    cam.fov = damp(cam.fov, fovT, 4, dt); cam.updateProjectionMatrix();
    if (G.R) { const U = G.R.grade.uniforms; U.uBlur && (U.uBlur.value = clamp((Math.abs(this.speed) - 20) / 30, 0, 0.6) * (G.settings.motionBlur ? 1 : 0)); }
  }
}

// ---------------------------------------------------------------- manager
export class Vehicles {
  constructor() {
    this.list = []; this.nearest = null; this.trafficT = 0; this.garage = [];
    this.headlight = new THREE.SpotLight(0xfff0d0, 0, 60, 0.55, 0.5, 1.2);
    this.headlight.castShadow = false;
    G.scene.add(this.headlight); G.scene.add(this.headlight.target);
    this._idle = 0;
  }
  spawn(kind, x, z, yaw, opts) { const v = new Vehicle(this, kind, x, z, yaw, opts); this.list.push(v); return v; }
  remove(v) {
    if (G.player?.inVehicle === v) return;
    G.scene.remove(v.root);
    v.root.traverse(o => { if (o.isMesh) o.geometry.dispose(); });
    if (v.driverNpc) G.npcs.remove(v.driverNpc);
    const i = this.list.indexOf(v); if (i >= 0) this.list.splice(i, 1);
  }

  init() {
    const W = G.world;
    // the family car at Villa Valenti + a few parked cruisers around town
    // carSpawn is a frame point [x, y, z] (older saves / layouts used {x, z})
    for (const s of W.safehouses) if (s.carSpawn) { const c = s.carSpawn; const v = this.spawn('convertible', c[0] ?? c.x, c[2] ?? c.z, s.carRy ?? 0, { color: 0xb02a30, color2: 0xf2ead8, persistent: true, faction: 'valenti', name: 'Valenti Riviera' }); v.family = true; }
    const R = mulberry32(99);
    const town = G.hm.roads.find(r => r.id === 'malecon');
    if (town) for (let k = 8; k < town.pts.length - 8; k += 22) {
      const p = town.pts[k], n = town.pts[k + 1];
      const dx = n.x - p.x, dz = n.z - p.z, dl = Math.hypot(dx, dz);
      const side = R() < 0.5 ? 1 : -1;
      this.spawn(R() < 0.75 ? 'sedan' : 'pickup', p.x - dz / dl * 4.2 * side, p.z + dx / dl * 4.2 * side, Math.atan2(-dx, -dz), { persistent: true, seed: k });
    }
    // militia vehicles at outposts (parked)
    for (const id in W.outposts) for (const pv of W.outposts[id].vehicles) {
      const v = this.spawn(pv.kind, pv.x, pv.z, pv.ry, { persistent: true });
      v.outpost = id;
    }
    G.events.on('outpost:liberated', (id) => { for (const v of this.list) if (v.outpost === id && !v.dead) v.faction = 'valenti'; });
  }

  // nearest enterable vehicle for the HUD prompt / E key
  findNearest() {
    const P = G.player; this.nearest = null;
    if (P.inVehicle || P.dead || P.swimming) return;
    let bd = 3.6 * 3.6;
    for (const v of this.list) {
      if (v.dead || (v.driver && v.driver !== 'player')) continue;
      const d2 = (v.pos.x - P.pos.x) ** 2 + (v.pos.z - P.pos.z) ** 2;
      if (d2 < bd && Math.abs(v.pos.y - P.pos.y) < 2.5) { bd = d2; this.nearest = v; }
    }
  }
  enter(v) {
    const P = G.player;
    if (!v || v.dead) return;
    if (v.faction === 'serpent' && v.outpost && !G.outposts.isLiberated(v.outpost)) {
      // stealing from the Serpent draws attention if anyone sees it
      G.events.emit('noise', v.pos, 18, 'impact');
    }
    P.inVehicle = v; v.driver = 'player'; v.ai = null;
    v.camYaw = 0; v.camPitch = 0.14; v._camInit = false; v._chaseYaw = v.yaw;
    G.weapons.cancelReload(); G.vm.cancel();
    G.vm.hidden = 1;
    G.audio?.play('doorOpen', { pos: v.pos }); setTimeout(() => G.audio?.play('doorClose', { pos: v.pos }), 450);
    G.audio?.engine?.(v);
    if (v.radio) G.audio?.radio?.(v.radio);
    G.events.emit('vehicle:enter', v);
  }
  exit(v, forced) {
    const P = G.player;
    if (P.inVehicle !== v) return;
    const S = v.S, f = v.fwd;
    // try driver side, then passenger side, then roof
    const sides = [-1, 1];
    let placed = false;
    for (const s of sides) {
      const x = v.pos.x + f.z * s * -(S.W / 2 + 0.8) * -1, z = v.pos.z - f.x * s * -(S.W / 2 + 0.8) * -1;
      const px = v.pos.x + (-f.z) * s * (S.W / 2 + 0.8), pz = v.pos.z + (f.x) * s * (S.W / 2 + 0.8);
      if (G.world.col.navFree(px, pz) || forced) { P.pos.set(px, G.world.col.groundAt(px, pz, v.pos.y + 2, 0.3), pz); placed = true; break; }
    }
    if (!placed) P.pos.set(v.pos.x, v.pos.y + 2.2, v.pos.z);
    P.inVehicle = null; P.vel.set(v.vel.x * 0.3, 0, v.vel.z * 0.3);
    P.yaw = v.yaw + v.camYaw; P.pitch = 0;
    v.driver = null;
    G.vm.hidden = 0;
    G.audio?.play('doorClose', { pos: v.pos });
    G.audio?.engine?.(null); G.audio?.radio?.(0, true);
    if (G.R?.grade.uniforms.uBlur) G.R.grade.uniforms.uBlur.value = 0;
    G.camera.fov = G.settings.fov; G.camera.updateProjectionMatrix();
    G.events.emit('vehicle:exit', v);
  }

  // Pursuit squad: a jeep (or truck at high heat) drives in along the roads
  spawnPursuit(heat, near) {
    const P = G.player, tp = near ? { x: near.x, z: near.z } : P.pos;
    let best = null;
    for (const r of G.hm.roads) for (let k = 0; k < r.pts.length; k += 3) {
      const p = r.pts[k], d = Math.hypot(p.x - tp.x, p.z - tp.z);
      if (d < 110 || d > 190) continue;
      if (Math.hypot(p.x - P.pos.x, p.z - P.pos.z) < 90) continue;
      if (!best || Math.random() < 0.15) best = { r, k, p };
    }
    if (!best) { G.npcs.spawnSquad(3); return; }
    // drive toward the road point nearest the target
    let kk = 0, bd = 1e18; best.r.pts.forEach((p, i) => { const d = (p.x - tp.x) ** 2 + (p.z - tp.z) ** 2; if (d < bd) { bd = d; kk = i; } });
    const dir = kk > best.k ? 1 : -1;
    const n = best.r.pts[best.k + dir] || best.p;
    const kind = heat >= 4 && Math.random() < 0.5 ? 'truck' : 'jeep';
    const v = this.spawn(kind, best.p.x, best.p.z, Math.atan2(-(n.x - best.p.x), -(n.z - best.p.z)), {});
    v.ai = { mode: 'road', road: best.r, k: best.k, dir, speed: 24, chase: true };
    v.driver = 'ai'; v.crew = kind === 'truck' ? 5 : 3; v.pursuit = true;
    this._seatDriver(v, 'militia');
    G.audio?.play('engineRev', { pos: v.pos, vol: 0.8 });
    return v;
  }
  _seatDriver(v, type) {
    const n = G.npcs.spawn(type, v.pos.x, v.pos.z, { unarmed: true });
    n.inVehicle = v; v.driverNpc = n; n.invulnDrive = true;
    n.char.seat = { wheel: { L: new THREE.Vector3(), R: new THREE.Vector3() } };
    return n;
  }

  // ambient traffic along the paved roads
  traffic(dt) {
    this.trafficT -= dt;
    if (this.trafficT > 0) return;
    this.trafficT = 2;
    const P = G.player.pos;
    const cars = this.list.filter(v => v.ai && v.traffic);
    for (const v of cars) if ((v.pos.x - P.x) ** 2 + (v.pos.z - P.z) ** 2 > 330 * 330 || v.ai.done) this.remove(v);
    const want = G.R.quality.lite ? 3 : 6;
    if (cars.length >= want) return;
    const roads = G.hm.roads.filter(r => r.type === 'paved');
    for (let tries = 0; tries < 8; tries++) {
      const r = roads[Math.floor(Math.random() * roads.length)];
      const k = Math.floor(Math.random() * r.pts.length), p = r.pts[k];
      const d = Math.hypot(p.x - P.x, p.z - P.z);
      if (d < 120 || d > 260) continue;
      if (this.list.some(o => (o.pos.x - p.x) ** 2 + (o.pos.z - p.z) ** 2 < 400)) continue;
      const dir = Math.random() < 0.5 ? 1 : -1;
      const n = r.pts[clamp(k + dir, 0, r.pts.length - 1)];
      const v = this.spawn(Math.random() < 0.15 ? 'pickup' : Math.random() < 0.2 ? 'convertible' : 'sedan', p.x, p.z, Math.atan2(-(n.x - p.x), -(n.z - p.z)), {});
      v.ai = { mode: 'road', road: r, k, dir, speed: 11 + Math.random() * 5 };
      v.driver = 'ai'; v.traffic = true;
      this._seatDriver(v, 'civilian');
      break;
    }
  }

  update(dt) {
    const P = G.player; if (!P) return;
    this.traffic(dt);
    for (let i = this.list.length - 1; i >= 0; i--) {
      const v = this.list[i];
      const d2 = (v.pos.x - P.pos.x) ** 2 + (v.pos.z - P.pos.z) ** 2;
      v.root.visible = d2 < 330 * 330 || v === P.inVehicle;
      // sleep far parked cars
      if (!v.driver && !v.dead && d2 > 160 * 160 && Math.abs(v.speed) < 0.1) continue;
      v.update(dt);
      // seated driver follows the car
      if (v.driverNpc) {
        const n = v.driverNpc;
        const sp = v.seatWorld(_v, 0);
        n.pos.set(sp.x, sp.y - 1.05, sp.z); n.yaw = v.yaw + Math.PI; n.wantYaw = n.yaw;
        n.char.group.position.copy(n.pos); n.char.group.rotation.set(0, n.yaw, 0);
        if (n.char.seat?.wheel) { const sw = v.parts.steering; sw.updateMatrixWorld(); n.char.seat.wheel.L.set(-0.17, 0, 0).applyMatrix4(sw.matrixWorld); n.char.seat.wheel.R.set(0.17, 0, 0).applyMatrix4(sw.matrixWorld); }
        if (n.ko) { n.char.seat = null; v.driverNpc = null; v.driver = null; v.ai = null; }
      }
      if (v.dead && v.deadT > 60 && d2 > 80 * 80) this.remove(v);
      if (!v.persistent && !v.driver && !v.dead && d2 > 400 * 400) this.remove(v);
    }
    this.findNearest();
    // headlights at night on the player's car
    const night = G.sky?.nightFactor || 0;
    const pv = P.inVehicle;
    for (const v of this.list) for (const l of v.parts.lightsF) l.material.emissiveIntensity = night > 0.3 && (v.driver) ? 3 : 0;
    if (pv && night > 0.3) {
      const S = pv.S;
      this.headlight.intensity = 400 * night;
      this.headlight.position.copy(_v.set(0, 0.8, -S.L / 2 - 0.1).applyMatrix4(pv.root.matrixWorld));
      this.headlight.target.position.copy(_v.set(0, -0.6, -S.L / 2 - 18).applyMatrix4(pv.root.matrixWorld));
    } else this.headlight.intensity = 0;
    // input: enter / exit
    const I = G.input;
    if (!G.inMenu && !P.dead && I.hit('interact')) {
      if (pv) { if (Math.abs(pv.speed) < 9) this.exit(pv); }
      else if (!P.interact && this.nearest) this.enter(this.nearest);
    }
  }

  // bullets
  raycast(o, d, maxT) {
    let best = null;
    for (const v of this.list) {
      if (G.player.inVehicle === v) continue;
      const dx = v.pos.x - o.x, dz = v.pos.z - o.z;
      if (dx * dx + dz * dz > (maxT + 8) ** 2) continue;
      // oriented box in local space
      const inv = _q.copy(v.root.quaternion).invert();
      const lo = _v.set(o.x - v.pos.x, o.y - v.pos.y, o.z - v.pos.z).applyQuaternion(inv);
      const ld = _v2.copy(d).applyQuaternion(inv);
      const hx = v.S.W / 2, hy0 = 0.3, hy1 = v.kind === 'truck' ? 2.8 : 1.5, hz = v.S.L / 2;
      let t0 = 0, t1 = maxT;
      for (const [o1, d1, mn, mx] of [[lo.x, ld.x, -hx, hx], [lo.y, ld.y, hy0, hy1], [lo.z, ld.z, -hz, hz]]) {
        if (Math.abs(d1) < 1e-8) { if (o1 < mn || o1 > mx) { t0 = 1e9; break; } continue; }
        let a = (mn - o1) / d1, b = (mx - o1) / d1; if (a > b) [a, b] = [b, a];
        t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) break;
      }
      if (t0 <= t1 && t0 < maxT && (!best || t0 < best.t)) best = { v, t: t0 };
    }
    return best;
  }
  damage(v, dmg, point) {
    if (v.dead) return;
    v.health -= dmg / (260 * v.S.hp);
    if (v.driver && v.driver !== 'player' && v.ai) { v.ai.chase = true; if (v.ai.mode !== 'chase') v.ai.mode = 'chase'; }
    if (v.faction === 'civil' && v.driverNpc) { v.ai.speed = 26; }
    if (v.health <= 0) v.explode();
  }
  explosion(p, r, dmg) {
    for (const v of this.list) {
      const d = v.pos.distanceTo(p);
      if (d < r * 1.5) {
        v.damage(dmg * (1 - d / (r * 1.5)) * 2.2 / 100 * v.S.hp, null, true);
        const k = (1 - d / (r * 1.5)) * 8 / v.S.mass;
        v.vel.x += (v.pos.x - p.x) / (d + 0.1) * k; v.vel.z += (v.pos.z - p.z) / (d + 0.1) * k; v.vy += k * 0.6; v.grounded = false;
      }
    }
  }
  clearPursuit() { for (const v of [...this.list]) if (v.pursuit && v.driver === 'ai') this.remove(v); }
}
