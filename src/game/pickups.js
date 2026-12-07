// World pickups (cash bundles, ammo boxes, med kits, crossbow bolts, collectibles)
// with bobbing, glinting loot meshes and magnet-style collection.
import * as THREE from 'three';
import { G } from '../core/ctx.js';

const GEO = {};
function mats() {
  if (GEO.m) return GEO.m;
  GEO.m = {
    cash: new THREE.MeshStandardMaterial({ color: 0x6aa86a, roughness: 0.7, emissive: 0x0a200a }),
    band: new THREE.MeshStandardMaterial({ color: 0xe8c27a, roughness: 0.4, metalness: 0.6 }),
    ammo: new THREE.MeshStandardMaterial({ color: 0x4a5236, roughness: 0.6 }),
    med: new THREE.MeshStandardMaterial({ color: 0xf2efe8, roughness: 0.5 }),
    cross: new THREE.MeshBasicMaterial({ color: 0xd6374e }),
    gold: new THREE.MeshStandardMaterial({ color: 0xe0b050, metalness: 1, roughness: 0.2, emissive: 0x3a2a08 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x8a5a2a, roughness: 0.7 }),
  };
  return GEO.m;
}
function meshFor(kind) {
  const M = mats(), g = new THREE.Group();
  const add = (geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
  if (kind === 'cash') { add(new THREE.BoxGeometry(0.16, 0.05, 0.08), M.cash); add(new THREE.BoxGeometry(0.03, 0.052, 0.082), M.band); }
  else if (kind === 'ammo') { add(new THREE.BoxGeometry(0.28, 0.16, 0.16), M.ammo); add(new THREE.BoxGeometry(0.29, 0.03, 0.03), M.band, 0, 0.06, 0); }
  else if (kind === 'med') { add(new THREE.BoxGeometry(0.24, 0.16, 0.12), M.med); add(new THREE.BoxGeometry(0.1, 0.03, 0.125), M.cross, 0, 0, 0); add(new THREE.BoxGeometry(0.03, 0.1, 0.125), M.cross, 0, 0, 0); }
  else if (kind === 'bolt') { add(new THREE.CylinderGeometry(0.006, 0.006, 0.42, 6).rotateZ(Math.PI / 2), M.wood); }
  else if (kind === 'relic') { add(new THREE.TorusKnotGeometry(0.08, 0.025, 48, 8), M.gold); }
  else if (kind === 'petardo') { add(new THREE.SphereGeometry(0.06, 12, 8), new THREE.MeshStandardMaterial({ color: 0xa82828 })); }
  return g;
}

export class Pickups {
  constructor() { this.list = []; }
  add(p) {
    p.mesh = meshFor(p.kind); p.t = 0; p.life = p.life ?? 1e9;
    p.mesh.position.set(p.x, p.y, p.z);
    G.scene.add(p.mesh);
    this.list.push(p);
    return p;
  }
  remove(p) { G.scene.remove(p.mesh); const i = this.list.indexOf(p); if (i >= 0) this.list.splice(i, 1); }
  update(dt) {
    const P = G.player; if (!P) return;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.t += dt; p.life -= dt;
      if (p.life <= 0) { this.remove(p); continue; }
      const g = G.world.col.groundAt(p.x, p.z, p.y + 0.5, 0);
      if (p.y > g + 0.15) p.y = Math.max(g + 0.15, p.y - dt * 4);
      p.mesh.position.set(p.x, p.y + Math.sin(p.t * 2.5) * 0.05 + 0.05, p.z);
      p.mesh.rotation.y += dt * 1.5;
      if (P.dead || P.inVehicle) continue;
      const dx = P.pos.x - p.x, dz = P.pos.z - p.z, dy = P.pos.y + 0.8 - p.y, d2 = dx * dx + dz * dz + dy * dy;
      if (d2 < 2.6 * 2.6) {
        // magnet
        const k = Math.min(1, dt * 8);
        p.x += dx * k * 0.5; p.z += dz * k * 0.5; p.y += dy * k * 0.5;
      }
      if (d2 < 1.0) { this.collect(p); this.remove(p); }
    }
  }
  collect(p) {
    const W = G.weapons;
    switch (p.kind) {
      case 'cash': G.economy?.addCash(p.amount || 25, null, true); G.audio?.play('cash', { vol: 0.6 }); break;
      case 'ammo': {
        for (const id in W.owned) { const a = W.ammo[id]; a.reserve = Math.min(a.reserve + Math.ceil(W.magSize(id) * 0.6), 999); }
        if (Math.random() < 0.3) W.petardos = Math.min(W.maxPetardos, W.petardos + 1);
        G.ui?.toast('+ Ammo', 'pickup'); G.audio?.play('ammo', { vol: 0.6 }); break;
      }
      case 'med': G.player.medkits = Math.min(G.player.maxMedkits, G.player.medkits + 1); G.ui?.toast('+ Med kit', 'pickup'); G.audio?.play('ammo'); break;
      case 'bolt': W.ammo.crossbow.reserve++; G.ui?.toast('+ Bolt', 'pickup'); G.audio?.play('ammo', { vol: 0.4 }); break;
      case 'petardo': W.petardos = Math.min(W.maxPetardos, W.petardos + 1); G.ui?.toast('+ Petardo', 'pickup'); break;
      case 'relic': G.collectibles?.found(p); break;
    }
    G.events.emit('arsenal:changed');
  }
}
