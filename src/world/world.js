// World assembly: static geometry batching, signs, flags, night lights.
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { GeoBuilder, makePropMaterial } from './builder.js';
import { CollisionWorld } from './collision.js';
import { buildTown } from './town.js';
import { buildOutposts } from './outposts.js';
import { buildRoads } from './roads.js';
import { Vegetation } from './vegetation.js';
import { textTexture, canvasTexture } from '../render/foliagetex.js';
import { WORLD_HALF } from './layout.js';

const BCHUNK = 128;

export class World {
  constructor(scene, hm) {
    this.scene = scene;
    this.hm = hm;
    this.col = new CollisionWorld(hm);
    this.builders = new Map();
    this.lamps = []; this.ladders = []; this.benches = []; this.fountains = []; this.signs = []; this.boats = [];
    this.palms = []; this.bushes = []; this.hedges = []; this.landmarks = []; this.chimneys = []; this.radars = [];
    this.coffeeRows = []; this.caneFields = []; this.safehouses = []; this.outposts = {}; this.shops = {};
    this.flags = [];
    this.geo = { sphere: new THREE.SphereGeometry(1, 8, 6) };
    G.world = this;
  }

  B(x, z) {
    const ci = Math.floor((x + WORLD_HALF) / BCHUNK), cj = Math.floor((z + WORLD_HALF) / BCHUNK);
    const k = ci * 1000 + cj;
    let b = this.builders.get(k);
    if (!b) { b = new GeoBuilder(); this.builders.set(k, b); }
    return b;
  }

  async build(progress) {
    const step = async (p, s) => { progress && progress(p, s); await new Promise(r => setTimeout(r, 0)); };
    buildTown(this);
    await step(0.2, 'Painting the town');
    buildOutposts(this);
    await step(0.4, 'Fortifying the Serpent\'s outposts');
    buildRoads(this, G.tex.props);
    this.propMat = makePropMaterial(G.tex.props);
    this.staticMeshes = [];
    for (const [k, b] of this.builders) {
      if (b.empty) continue;
      const geo = b.build();
      const m = new THREE.Mesh(geo, this.propMat);
      m.castShadow = true; m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      this.scene.add(m);
      this.staticMeshes.push(m);
    }
    this.builders.clear();
    await step(0.55, 'Hanging the shop signs');
    this.buildSigns();
    await step(0.6, 'Planting palm trees');
    this.veg = new Vegetation(this);
    await step(0.85, 'Charting paths');
    this.col.buildNav();
    this.setupLights();
    await step(1, 'World ready');
  }

  buildSigns() {
    const mats = new Map();
    for (const s of this.signs) {
      let mat = mats.get(s.text);
      if (!mat) {
        const t = textTexture([s.text], { w: 512, h: 96, size: 58, bg: '#f6ecd2', fg: '#2a1a12', border: '#7a2a2a' });
        mat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 });
        mats.set(s.text, mat);
      }
      const m = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.w * 96 / 512), mat);
      m.position.set(s.x, s.y, s.z); m.rotation.y = s.ry;
      m.receiveShadow = true;
      this.scene.add(m);
    }
  }

  // Animated cloth flag; faction: 'serpent' | 'valenti'
  makeFlag(pos, faction) {
    const geo = new THREE.PlaneGeometry(2.4, 1.5, 12, 6);
    geo.translate(1.2, -0.75, 0);
    const mat = new THREE.MeshStandardMaterial({ map: flagTexture(faction), side: THREE.DoubleSide, roughness: 0.85 });
    const U = { uTime: { value: 0 } };
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', `vec3 transformed = vec3(position); float k = position.x / 2.4; transformed.z += sin(uTime * 5.0 - position.x * 2.5) * 0.18 * k + sin(uTime * 8.0 - position.x * 4.0 + position.y * 2.0) * 0.05 * k; transformed.y -= k * k * 0.1;`);
    };
    mat.customProgramCacheKey = () => 'flag-v1';
    const m = new THREE.Mesh(geo, mat);
    m.position.set(pos.x, pos.y, pos.z);
    m.castShadow = true;
    this.scene.add(m);
    const f = { mesh: m, U, faction, mat, height: 0 };
    this.flags.push(f);
    return f;
  }
  setFlagFaction(f, faction) {
    f.faction = faction;
    f.mat.map = flagTexture(faction);
    f.mat.needsUpdate = true;
  }

  setupLights() {
    // pool of point lights assigned to nearest lamps at night
    this.lightPool = [];
    const n = G.R.quality.maxLights;
    for (let i = 0; i < n; i++) {
      const l = new THREE.PointLight(0xffb56a, 0, 18, 2);
      l.castShadow = false;
      this.scene.add(l);
      this.lightPool.push(l);
    }
    this.lightTimer = 0;
  }

  update(dt, cam) {
    for (const f of this.flags) f.U.uTime.value = G.time + f.mesh.position.x;
    const night = G.sky.nightFactor;
    this.propMat.userData.uniforms.uNight.value = night;
    this.propMat.userData.uniforms.uWet.value = G.sky.rain;
    if (this.roadUniforms) this.roadUniforms.uWet.value = G.sky.rain;
    this.lightTimer -= dt;
    if (this.lightTimer <= 0) {
      this.lightTimer = 0.5;
      if (night > 0.05) {
        const sorted = this.lamps.map(l => [l, (l.x - cam.x) ** 2 + (l.z - cam.z) ** 2]).sort((a, b) => a[1] - b[1]);
        this.lightPool.forEach((L, i) => {
          const e = sorted[i];
          if (!e || e[1] > 90 * 90) { L.intensity = 0; return; }
          const l = e[0];
          L.position.set(l.x, l.y, l.z); L.color.set(l.color); L.distance = l.r;
          L.userData.target = (l.flood ? 60 : 30) * night;
        });
      } else this.lightPool.forEach(L => { L.userData.target = 0; });
    }
    for (const L of this.lightPool) { const t = L.userData.target || 0; L.intensity += (t - L.intensity) * Math.min(1, dt * 4); }
    if (this.veg) this.veg.update(cam, dt);
  }
}

const flagCache = {};
export function flagTexture(faction) {
  if (flagCache[faction]) return flagCache[faction];
  const t = canvasTexture(256, 160, (g, w, h) => {
    if (faction === 'serpent') {
      g.fillStyle = '#141414'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#b8963a'; g.fillRect(0, h * 0.78, w, h * 0.08);
      // stylised serpent coiled around a palm
      g.strokeStyle = '#d8b24a'; g.lineWidth = 9; g.lineCap = 'round';
      g.beginPath(); g.moveTo(w * 0.5, h * 0.72); g.lineTo(w * 0.5, h * 0.18); g.stroke();
      g.lineWidth = 7; g.beginPath();
      for (let i = 0; i <= 40; i++) { const t2 = i / 40; const y = h * (0.7 - t2 * 0.5); const x = w * 0.5 + Math.sin(t2 * Math.PI * 3) * w * 0.12 * (1 - t2 * 0.4); i ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.stroke();
      g.fillStyle = '#d8b24a'; g.beginPath(); g.ellipse(w * 0.5 + w * 0.02, h * 0.18, 12, 8, 0.3, 0, Math.PI * 2); g.fill();
      for (let i = 0; i < 5; i++) { g.save(); g.translate(w * 0.5, h * 0.2); g.rotate(-Math.PI / 2 + (i - 2) * 0.55); g.fillStyle = '#2a6a3a'; g.beginPath(); g.ellipse(26, 0, 28, 6, 0, 0, Math.PI * 2); g.fill(); g.restore(); }
    } else {
      g.fillStyle = '#6e1424'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#f3ead8'; g.fillRect(0, 0, w * 0.12, h);
      // white rose
      const cx = w * 0.56, cy = h * 0.45;
      g.fillStyle = '#f3ead8';
      for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; g.beginPath(); g.ellipse(cx + Math.cos(a) * 14, cy + Math.sin(a) * 14, 16, 11, a, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = '#e2d6bc'; g.beginPath(); g.arc(cx, cy, 12, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#c9b48a'; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, 7, 0, Math.PI * 1.5); g.stroke();
      g.strokeStyle = '#2a6a3a'; g.lineWidth = 5; g.beginPath(); g.moveTo(cx, cy + 22); g.quadraticCurveTo(cx - 6, cy + 50, cx + 4, h * 0.92); g.stroke();
      g.fillStyle = '#e8c27a'; g.font = '700 20px Oswald, sans-serif'; g.textAlign = 'center'; g.fillText('VALENTI', cx, h * 0.97);
    }
  });
  flagCache[faction] = t;
  return t;
}
