// Boot sequence + main loop.
import * as THREE from 'three';
import { G } from './core/ctx.js';
import { sdk } from './core/sdk.js';
import { Input, touchText } from './core/input.js';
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
import { CharacterFactory } from './game/characters.js';
import { Game } from './game/game.js';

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
  document.getElementById('ld-tip').textContent = touchText(TIPS[Math.floor(Math.random() * TIPS.length)]);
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
  const texSize = G.R.quality.lite ? 256 : 512;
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

  G.fx = new FX(scene);
  G.vm = new ViewModel(vmScene, vmCamera);
  camera.rotation.order = 'YXZ';
  setLoading(0.78, 'Tailoring the suits');
  await frame();
  G.chars = new CharacterFactory();
  await G.chars.load();
  await G.vm.loadHands();
  setLoading(0.88, 'Calling the family');
  const game = new Game();
  await game.init((p, st) => setLoading(0.88 + p * 0.1, st));
  // debug: teleport / time of day / camera
  if (params.get('at')) { const a = params.get('at').split(',').map(Number); G.player.spawn(a[0], a[1], a[2] || 0); }
  setLoading(1, 'Ready');
  await sdkReady;
  sdk.loadingStop();
  document.getElementById('loading').classList.add('hide');
  G.started = true;
  sdk.gameplayStart();
  const fixedQ = params.get('q');
  let last = performance.now();
  const loop = (now) => {
    requestAnimationFrame(loop);
    // rAF timestamps can be earlier than the performance.now() taken before the
    // first frame: never feed a negative step into the simulation
    const rawDt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = Math.max(last, now);
    G.rawDt = rawDt; G.dt = rawDt * G.timeScale; G.time += G.dt; G.realTime += rawDt; G.frame++;
    try { game.update(rawDt); } catch (e) { console.error(e); if (!window.__errLogged) { window.__errLogged = true; window.__err = String(e.stack || e); } }
    if (!G.noRender) {
      // dynamic resolution keeps weak GPUs (phones) smooth; a quality forced in the URL stays fixed
      if (fixedQ === null && !G.inMenu && !G.rotatePause && !document.hidden) R.adapt(rawDt);
      R.render(rawDt);
    }
    G.input.endFrame();
  };
  G.noRender = !!params.get('norender');
  requestAnimationFrame(loop);
  window.__ready = true;
}

boot().catch(e => { console.error(e); window.__failed = true; setLoading(1, 'Error: ' + e.message); });
