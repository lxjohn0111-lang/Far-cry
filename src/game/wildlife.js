// Ambient wildlife: parrots and storks gliding over the island, flamingos
// wading in the shallows, horses grazing on the plains. Purely decorative —
// animals can't be harmed.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { G } from '../core/ctx.js';
import { loadModel } from '../core/models.js';

export class Wildlife {
  constructor() { this.flocks = []; this.ground = []; this.ready = false; }
  async load() {
    const L = new GLTFLoader();
    const get = (n) => loadModel(L, 'assets/models/' + n + '.glb').catch(() => null);
    const [parrot, flamingo, stork, horse] = await Promise.all([get('Parrot'), get('Flamingo'), get('Stork'), get('Horse')]);
    this.src = { parrot, flamingo, stork, horse };
    this.ready = true;
  }
  _inst(src, scale) {
    const m = src.scene.children[0].clone();
    m.scale.setScalar(scale);
    m.traverse(o => { if (o.isMesh) { o.castShadow = true; o.material = o.material.clone(); o.material.metalness = 0; o.material.roughness = 0.8; } });
    const mixer = new THREE.AnimationMixer(m);
    const a = mixer.clipAction(src.animations[0]); a.play(); a.time = Math.random() * 2;
    G.scene.add(m);
    return { m, mixer, a };
  }
  init() {
    if (!this.ready) return;
    const S = this.src, hm = G.hm;
    // flocks circling landmarks: parrots over town & jungle, storks over the plains
    const spots = [[-440, 330, 'parrot', 7, 0.035], [-175, 285, 'parrot', 5, 0.035], [30, -70, 'parrot', 6, 0.035], [330, 410, 'stork', 4, 0.05], [-150, -700, 'stork', 3, 0.05], [560, -20, 'parrot', 5, 0.035]];
    for (const [x, z, k, n, sc] of spots) {
      if (!S[k]) continue;
      const f = { cx: x, cz: z, r: 30 + Math.random() * 40, h: hm.heightAt(x, z) + 28 + Math.random() * 20, birds: [] };
      for (let i = 0; i < n; i++) { const b = this._inst(S[k], sc); b.ph = i / n * 6.28 + Math.random() * 0.3; b.dr = (Math.random() - 0.5) * 8; b.dh = (Math.random() - 0.5) * 5; b.sp = 0.14 + Math.random() * 0.05; b.a.timeScale = k === 'stork' ? 0.6 : 1.4; f.birds.push(b); }
      this.flocks.push(f);
    }
    // flamingos in shallow water along the coast
    if (S.flamingo) {
      let placed = 0;
      for (let t = 0; t < 400 && placed < 14; t++) {
        const x = -700 + Math.random() * 1400, z = -700 + Math.random() * 1400, h = hm.heightAt(x, z);
        if (h > -0.6 || h < -1.4) continue;
        for (let i = 0; i < 3 && placed < 14; i++) {
          const b = this._inst(S.flamingo, 0.018); b.m.position.set(x + i * 2, -0.35, z + (i % 2) * 2); b.m.rotation.y = Math.random() * 6.28; b.a.timeScale = 0.25; b.wade = { x: x + i * 2, z: z + (i % 2) * 2, t: Math.random() * 10 };
          this.ground.push(b); placed++;
        }
      }
    }
    if (S.horse) {
      for (const [x, z] of [[300, 260], [320, 270], [-250, 200], [460, 140]]) { const b = this._inst(S.horse, 0.011); const y = hm.heightAt(x, z); b.m.position.set(x, y, z); b.a.timeScale = 0.6; b.graze = { x, z, yaw: Math.random() * 6.28, t: 0 }; this.ground.push(b); }
    }
  }
  update(dt) {
    if (!this.flocks.length && !this.ground.length) return;
    const cam = G.camera.position;
    for (const f of this.flocks) {
      const far = (f.cx - cam.x) ** 2 + (f.cz - cam.z) ** 2 > 700 * 700;
      for (const b of f.birds) {
        b.m.visible = !far; if (far) continue;
        b.ph += dt * b.sp;
        const r = f.r + b.dr + Math.sin(b.ph * 3) * 6;
        const x = f.cx + Math.cos(b.ph) * r, z = f.cz + Math.sin(b.ph) * r, y = f.h + b.dh + Math.sin(b.ph * 2.3) * 3;
        b.m.position.set(x, y, z);
        b.m.rotation.set(0, -b.ph + Math.PI, Math.sin(b.ph * 3) * 0.2 + 0.25);
        b.mixer.update(dt);
      }
    }
    for (const b of this.ground) {
      const d2 = (b.m.position.x - cam.x) ** 2 + (b.m.position.z - cam.z) ** 2;
      b.m.visible = d2 < 400 * 400; if (!b.m.visible) continue;
      if (b.wade) { b.wade.t += dt; b.m.position.x = b.wade.x + Math.sin(b.wade.t * 0.1) * 3; b.m.rotation.y = Math.cos(b.wade.t * 0.1) > 0 ? Math.PI / 2 : -Math.PI / 2; }
      if (b.graze) { b.graze.t += dt; const g = b.graze; const walk = Math.sin(g.t * 0.15) > 0.3; b.a.timeScale = walk ? 0.5 : 0.05; if (walk) { g.yaw += Math.sin(g.t * 0.05) * dt * 0.3; b.m.position.x += Math.sin(g.yaw) * dt * 0.8; b.m.position.z += Math.cos(g.yaw) * dt * 0.8; b.m.position.y = G.hm.heightAt(b.m.position.x, b.m.position.z); b.m.rotation.y = g.yaw; } }
      if (d2 < 150 * 150) b.mixer.update(dt);
      // scare: wildlife scatters from the player (just moves away)
      if (d2 < 36 && b.wade) { b.wade.x += (b.m.position.x - cam.x) * 0.5; b.wade.z += (b.m.position.z - cam.z) * 0.5; b.m.position.z = b.wade.z; }
    }
  }
}
