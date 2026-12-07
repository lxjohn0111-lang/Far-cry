// Destructible mission targets: vintage twin-prop cargo planes, radio
// transmitters, supply crates. They take bullet / explosion damage, smoke, burn
// and blow up (no people involved).
import * as THREE from 'three';
import { G } from '../core/ctx.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion();

function planeModel(color = 0x8a8f7a) {
  const g = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ color, metalness: 0.55, roughness: 0.45 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.6 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x1a2a34, metalness: 0.3, roughness: 0.1 });
  const prof = [];
  for (let i = 0; i <= 24; i++) { const t = i / 24; const r = 1.25 * Math.sin(Math.min(1, t * 2.2) * Math.PI / 2) * (t > 0.6 ? 1 - (t - 0.6) * 1.6 : 1); prof.push(new THREE.Vector2(Math.max(0.05, r), t * 17 - 7)); }
  const fus = new THREE.Mesh(new THREE.LatheGeometry(prof, 20).rotateX(-Math.PI / 2), body); g.add(fus);
  const cock = new THREE.Mesh(new THREE.SphereGeometry(0.9, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2.4), glass); cock.position.set(0, 0.55, 6.0); cock.scale.set(1, 0.7, 1.4); g.add(cock);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(24, 0.28, 2.6), body); wing.position.set(0, 0.6, 1.0); g.add(wing);
  const tailH = new THREE.Mesh(new THREE.BoxGeometry(7, 0.2, 1.6), body); tailH.position.set(0, 0.8, -9.2); g.add(tailH);
  const tailV = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3, 2.2), body); tailV.position.set(0, 2.1, -9.3); tailV.rotation.x = -0.25; g.add(tailV);
  for (const sx of [-1, 1]) {
    const eng = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.5, 2.6, 14).rotateX(Math.PI / 2), body); eng.position.set(sx * 4.2, 0.4, 2.0); g.add(eng);
    const prop = new THREE.Group(); prop.position.set(sx * 4.2, 0.4, 3.35);
    for (let k = 0; k < 3; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.7, 0.05), dark); b.rotation.z = k * 2.09; b.position.set(0, 0, 0); b.geometry.translate(0, 0.85, 0); prop.add(b); }
    g.add(prop);
    const gear = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.3, 14).rotateZ(Math.PI / 2), dark); gear.position.set(sx * 4.2, -1.0, 1.7); g.add(gear);
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.2, 0.15), dark); strut.position.set(sx * 4.2, -0.4, 1.7); g.add(strut);
  }
  const tw = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.2, 10).rotateZ(Math.PI / 2), dark); tw.position.set(0, -0.6, -8.4); g.add(tw);
  // serpent roundels
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  x.fillStyle = '#d8b24a'; x.beginPath(); x.arc(32, 32, 30, 0, 7); x.fill(); x.fillStyle = '#141414'; x.beginPath(); x.arc(32, 32, 22, 0, 7); x.fill(); x.fillStyle = '#d8b24a'; x.beginPath(); x.arc(32, 32, 8, 0, 7); x.fill();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  for (const sx of [-1, 1]) { const r = new THREE.Mesh(new THREE.CircleGeometry(0.9, 20), new THREE.MeshStandardMaterial({ map: tex, polygonOffset: true, polygonOffsetFactor: -2 })); r.rotation.x = -Math.PI / 2; r.position.set(sx * 8, 0.75, 1.0); g.add(r); }
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return { g, half: new THREE.Vector3(12, 1.6, 9), center: new THREE.Vector3(0, 0.5, -1.5) };
}
function transmitterModel() {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: 0x6a6f60, metalness: 0.6, roughness: 0.4 });
  const box = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.8, 1.0), m); box.position.y = 0.9; g.add(box);
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.8), new THREE.MeshStandardMaterial({ color: 0x223322, emissive: 0x30ff60, emissiveIntensity: 0.4 })); panel.position.set(0, 1.2, 0.51); g.add(panel);
  for (let i = 0; i < 6; i++) { const k = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 8).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xd0c090 })); k.position.set(-0.5 + i * 0.2, 0.6, 0.52); g.add(k); }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return { g, half: new THREE.Vector3(0.8, 0.9, 0.5), center: new THREE.Vector3(0, 0.9, 0) };
}
function crateModel() {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: 0x5a5a3a, roughness: 0.8 });
  const b = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.1, 1.1), m); b.position.y = 0.55; g.add(b);
  const s = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.12, 1.12), new THREE.MeshStandardMaterial({ color: 0xb02a2a })); s.position.y = 0.8; g.add(s);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return { g, half: new THREE.Vector3(0.8, 0.55, 0.55), center: new THREE.Vector3(0, 0.55, 0) };
}

export class Targets {
  constructor() { this.list = []; }
  add(kind, x, z, ry = 0, opts = {}) {
    const M = kind === 'plane' ? planeModel(opts.color) : kind === 'transmitter' ? transmitterModel() : crateModel();
    const y = opts.y ?? G.world.col.groundAt(x, z, 1e9, 0) + (kind === 'plane' ? 1.45 : 0);
    M.g.position.set(x, y, z); M.g.rotation.y = ry;
    G.scene.add(M.g);
    const t = { kind, mesh: M.g, half: M.half, center: M.center, hp: opts.hp ?? (kind === 'plane' ? 600 : 150), maxHp: 0, dead: false, onDestroy: opts.onDestroy, label: opts.label, smokeT: 0 };
    t.maxHp = t.hp;
    if (opts.marker !== false) { t.marker = { x, y: y + (kind === 'plane' ? 4 : 2.4), z, label: opts.label || 'Destroy', color: '#ff5a4a', range: 400 }; G.worldMarkers.push(t.marker); }
    // collision so you can't walk through it
    t.col = G.world.col.box(x, y + M.center.y, z, M.half.x * (kind === 'plane' ? 0.18 : 2), M.half.y * 2, M.half.z * 2, ry, 'metal', {});
    this.list.push(t);
    return t;
  }
  remove(t) {
    G.scene.remove(t.mesh); t.col.enabled = false;
    if (t.marker) { const i = G.worldMarkers.indexOf(t.marker); if (i >= 0) G.worldMarkers.splice(i, 1); }
    const i = this.list.indexOf(t); if (i >= 0) this.list.splice(i, 1);
  }
  raycast(o, d, maxT) {
    let best = null;
    for (const t of this.list) {
      if (t.dead) continue;
      const m = t.mesh;
      const inv = _q.copy(m.quaternion).invert();
      const lo = _v.copy(o).sub(m.position).applyQuaternion(inv).sub(t.center), ld = _v2.copy(d).applyQuaternion(inv);
      let t0 = 0, t1 = maxT;
      for (const ax of ['x', 'y', 'z']) {
        const h = t.half[ax];
        if (Math.abs(ld[ax]) < 1e-8) { if (Math.abs(lo[ax]) > h) { t0 = 1e9; break; } continue; }
        let a = (-h - lo[ax]) / ld[ax], b = (h - lo[ax]) / ld[ax]; if (a > b) [a, b] = [b, a];
        t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) break;
      }
      if (t0 <= t1 && t0 < maxT && (!best || t0 < best.t)) best = { target: t, t: t0 };
    }
    return best;
  }
  damage(t, dmg) {
    if (t.dead) return;
    t.hp -= dmg;
    G.ui?.hitmarker(false, false);
    if (t.hp <= 0) this.destroy(t);
  }
  explosion(p, r, dmg) {
    for (const t of this.list) { if (t.dead) continue; const d = t.mesh.position.distanceTo(p) - Math.max(t.half.x, t.half.z) * 0.5; if (d < r * 1.6) this.damage(t, dmg * 3 * (1 - Math.max(0, d) / (r * 1.6))); }
  }
  destroy(t) {
    t.dead = true;
    const p = _v.copy(t.center).applyMatrix4(t.mesh.matrixWorld);
    G.fx.explosion(p.clone(), t.kind === 'plane' ? 2.2 : 1.2);
    G.audio?.play('explosion', { pos: p, vol: 1.2 });
    if (t.kind === 'plane') setTimeout(() => { G.fx.explosion(p.clone().add(new THREE.Vector3(4, 0, 0)), 1.6); G.audio?.play('explosion', { pos: p, vol: 1 }); }, 350);
    G.npcs?.explosion(p, 6, 60);
    t.mesh.traverse(o => { if (o.isMesh) o.material = new THREE.MeshStandardMaterial({ color: 0x1b1714, roughness: 1 }); });
    if (t.marker) { const i = G.worldMarkers.indexOf(t.marker); if (i >= 0) G.worldMarkers.splice(i, 1); t.marker = null; }
    t.burnT = 12;
    G.economy?.addXP(t.kind === 'plane' ? 150 : 60, t.kind === 'plane' ? 'Plane destroyed' : 'Target destroyed');
    t.onDestroy?.(t);
    G.events.emit('target:destroyed', t);
  }
  update(dt) {
    for (const t of this.list) {
      if (!t.dead && t.hp < t.maxHp * 0.5 || t.burnT > 0) {
        t.smokeT -= dt;
        if (t.smokeT <= 0) {
          t.smokeT = t.dead ? 0.05 : 0.15;
          const p = _v.set((Math.random() - 0.5) * t.half.x, t.half.y, (Math.random() - 0.5) * t.half.z).add(t.center).applyMatrix4(t.mesh.matrixWorld);
          G.fx.alpha.spawn({ x: p.x, y: p.y, z: p.z, vx: 0, vy: 2, vz: 0, size: 1, size1: 4, life: 3, color: 0x1e1e1e, alpha: 0.5, frame: Math.floor(Math.random() * 4) });
          if (t.dead && t.burnT > 4) G.fx.add.spawn({ x: p.x, y: p.y, z: p.z, vx: 0, vy: 2.5, vz: 0, size: 1.2, size1: 0.3, life: 0.7, color: 0xff7a20, alpha: 1, frame: 8 + Math.floor(Math.random() * 4) });
        }
        if (t.dead) t.burnT -= dt;
      }
      // idle propellers
      if (t.kind === 'plane' && !t.dead) t.mesh.children.forEach(c => { if (c.isGroup) c.rotation.z += dt * 0.5; });
    }
  }
}
