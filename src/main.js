// Boot sequence + main loop.
import * as THREE from 'three';
import { G } from './core/ctx.js';
import { sdk } from './core/sdk.js';
import { Input } from './core/input.js';
import { Renderer } from './render/renderer.js';
import { TexBaker } from './render/texbaker.js';
import { TERRAIN_LAYERS, PROP_LAYERS } from './render/materials.js';
import { Heightmap } from './world/heightmap.js';
import { Sky } from './world/sky.js';
import { Terrain } from './world/terrain.js';
import { Water } from './world/water.js';
import { World } from './world/world.js';
import { FX } from './game/fx.js';
import { ViewModel } from './game/viewmodel.js';

const params = new URLSearchParams(location.search);
G.params = params;
window.__G = G;

const TIPS = [
  'Tag enemies with your phone camera [Q] before you storm an outpost.',
  'Takedowns [F] from behind are silent. A ghost is worth double respect.',
  'Hold [H] to patch yourself up. Every scar tells a story.',
  'Liberated outposts become safehouses and fast-travel points.',
  'Heat rises when the Serpent\'s men see you misbehave. Break line of sight to cool off.',
  'Shoot the red barrels. Trust us.',
  'Fill your VENDETTA meter with takedowns, then press [X] for fireworks.',
  'Sprint + crouch to slide into cover like a professional.',
];

function setLoading(p, status) {
  const f = document.getElementById('ld-fill'); if (f) f.style.width = Math.round(p * 100) + '%';
  if (status) { const s = document.getElementById('ld-status'); if (s) s.textContent = status; }
}
const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));

async function boot() {
  document.getElementById('ld-tip').textContent = TIPS[Math.floor(Math.random() * TIPS.length)];
  G.sdk = sdk;
  const sdkReady = sdk.init().then(() => sdk.loadingStart());

  const canvas = document.getElementById('game');
  const R = new Renderer(canvas);
  G.R = R;
  G.input = new Input(canvas);

  const scene = new THREE.Scene();
  G.scene = scene;
  const camera = new THREE.PerspectiveCamera(G.settings.fov, innerWidth / innerHeight, 0.08, 6000);
  G.camera = camera;
  const vmScene = new THREE.Scene();
  const vmCamera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, 0.01, 10);
  G.vmScene = vmScene; G.vmCamera = vmCamera;
  R.setupComposer(scene, camera, vmScene, vmCamera);
  R.setQuality(params.get('q') || G.settings.quality);

  setLoading(0.03, 'Mixing the paint');
  await frame();
  const baker = new TexBaker(R.r);
  const texSize = G.quality === 'low' ? 256 : 512;
  G.tex = {};
  G.tex.terrain = baker.bakeArray(TERRAIN_LAYERS, texSize);
  setLoading(0.08, 'Laying cobblestones');
  await frame();
  G.tex.props = baker.bakeArray(PROP_LAYERS, texSize);
  G.baker = baker;

  setLoading(0.12, 'Raising the island');
  await frame();
  const hm = new Heightmap(7);
  await hm.generateAsync(p => setLoading(0.12 + p * 0.25));
  G.hm = hm;

  setLoading(0.4, 'Painting the sky');
  await frame();
  const sky = new Sky(scene);
  G.sky = sky;
  sky.setQuality(R.quality);
  if (params.get('tod')) sky.tod = parseFloat(params.get('tod'));
  const terrain = new Terrain(scene, hm, G.tex.terrain);
  G.terrain = terrain;
  const waterNormals = await new THREE.TextureLoader().loadAsync('assets/textures/waternormals.jpg');
  const water = new Water(scene, hm, waterNormals);
  G.water = water;
  const world = new World(scene, hm);
  await world.build((p, st) => setLoading(0.45 + p * 0.3, st));
  for (const id in world.outposts) { const o = world.outposts[id]; if (o.flag) o.flagObj = world.makeFlag(o.flag, 'serpent'); }
  if (world.villaFlag) world.makeFlag(world.villaFlag, 'valenti');

  // debug camera
  const c = (params.get('cam') || '-440,12,420,0,-0.05').split(',').map(Number);
  camera.position.set(c[0], c[1], c[2]);
  camera.rotation.order = 'YXZ';
  camera.rotation.set(c[4] || 0, c[3] || 0, 0);
  if (params.get('ground')) camera.position.y = hm.heightAt(c[0], c[2]) + c[1];

  G.fx = new FX(scene);
  G.vm = new ViewModel(vmScene, vmCamera);
  if (params.get('vm')) {
    G.vm.setWeapon(params.get('vm'), true);
    G.vm.aim = params.get('ads') ? 1 : 0;
    G.vm.hidden = 0;
    if (params.get('vmcam')) { const v = params.get('vmcam').split(',').map(Number); vmCamera.position.set(v[0], v[1], v[2]); vmCamera.rotation.set(v[4] || 0, v[3] || 0, 0, 'YXZ'); }
  }
  setLoading(1, 'Ready');
  await sdkReady;
  sdk.loadingStop();
  document.getElementById('loading').classList.add('hide');
  let last = performance.now();
  const loop = (now) => {
    requestAnimationFrame(loop);
    const rawDt = Math.min(0.1, (now - last) / 1000); last = now;
    G.rawDt = rawDt; G.dt = rawDt * G.timeScale; G.time += G.dt; G.realTime += rawDt; G.frame++;
    sky.update(G.dt, camera, camera.position);
    terrain.update(camera.position, G.dt);
    water.update(camera.position);
    world.update(G.dt, camera.position);
    G.fx.update(G.dt);
    if (G.vm) {
      const va = params.get('va');
      if (va && !G.vm.action) G.vm.play(va, { empty: params.get('empty') === '1' });
      if (va && params.get('vt')) { G.vm.action.t = parseFloat(params.get('vt')) - G.dt; G.vm.X.t = G.vm.action.t; }
      G.vm.update(G.dt, { aim: !!params.get('ads'), sprint: !!params.get('sprint'), crouch: false, speed: 0, grounded: true, look: { dx: 0, dy: 0 } });
    }
    R.render(rawDt);
    G.input.endFrame();
  };
  requestAnimationFrame(loop);
  window.__ready = true;
}

boot().catch(e => { console.error(e); window.__failed = true; setLoading(1, 'Error: ' + e.message); });
