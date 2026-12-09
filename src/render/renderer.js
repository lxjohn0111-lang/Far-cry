// Renderer, post-processing chain (bloom, cinematic grade, god rays, AA) and
// dynamic resolution scaling.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { G } from '../core/ctx.js';
import { clamp, damp } from '../core/math.js';

export const QUALITY = {
  // phones / tablets: device pixel ratio capped at 1.5, short shadow range, sparse grass
  mobile: { pixel: 0.75, maxPixel: 0.9, dprCap: 1.5, shadowEvery: 2, shadows: 1024, shadowDist: 45, bloom: false, rays: false, grassCount: 5000, grassRadius: 18, treeDist: 420, aa: true, maxLights: 1, clouds: 2, shadowCascade: false, lite: true },
  low: { pixel: 0.6, maxPixel: 0.85, lite: true, shadows: 1024, shadowDist: 60, bloom: false, rays: false, grassCount: 12000, grassRadius: 26, treeDist: 600, aa: true, maxLights: 2, clouds: 3, shadowCascade: false },
  medium: { pixel: 0.85, maxPixel: 1.0, shadows: 2048, shadowDist: 90, bloom: true, rays: false, grassCount: 30000, grassRadius: 38, treeDist: 900, aa: true, maxLights: 4, clouds: 4, shadowCascade: false },
  high: { pixel: 1.0, maxPixel: 1.25, shadows: 2048, shadowDist: 120, bloom: true, rays: true, grassCount: 52000, grassRadius: 48, treeDist: 1300, aa: true, maxLights: 6, clouds: 5, shadowCascade: true },
  ultra: { pixel: 1.25, maxPixel: 1.6, shadows: 4096, shadowDist: 150, bloom: true, rays: true, grassCount: 80000, grassRadius: 60, treeDist: 1800, aa: true, maxLights: 8, clouds: 5, shadowCascade: true },
};

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uExposure: { value: 1.0 },
    uSat: { value: 1.12 },
    uContrast: { value: 1.08 },
    uTint: { value: new THREE.Vector3(1.0, 0.98, 0.94) },
    uShadowTint: { value: new THREE.Vector3(0.95, 1.0, 1.06) },
    uVignette: { value: 0.32 },
    uDamage: { value: 0 },
    uLowHealth: { value: 0 },
    uUnder: { value: 0 },
    uFlash: { value: 0 },
    uDesat: { value: 0 },
    uCA: { value: 0.0015 },
    uSunPos: { value: new THREE.Vector2(0.5, 0.5) },
    uSunVis: { value: 0 },
    uSunColor: { value: new THREE.Vector3(1, 0.9, 0.7) },
    uRays: { value: 1 },
    uAspect: { value: 1.77 },
    uAim: { value: 0 },
    uSlowmo: { value: 0 },
    uBlur: { value: 0 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  fragmentShader: /* glsl */`
uniform sampler2D tDiffuse; uniform float uTime, uExposure, uSat, uContrast, uVignette, uDamage, uLowHealth, uUnder, uFlash, uDesat, uCA, uSunVis, uRays, uAspect, uAim, uSlowmo, uBlur;
uniform vec3 uTint, uShadowTint, uSunColor; uniform vec2 uSunPos;
varying vec2 vUv;
float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main(){
  vec2 uv = vUv;
  if (uUnder > 0.) { uv += vec2(sin(uv.y * 24. + uTime * 2.), cos(uv.x * 20. + uTime * 1.7)) * .0025 * uUnder; }
  vec2 dc = uv - .5;
  float r2 = dot(dc * vec2(uAspect, 1.), dc * vec2(uAspect, 1.)) / (uAspect * uAspect * .25 + .25);
  float ca = uCA * (.3 + r2 * 2.) + uDamage * .006 + uSlowmo * .004;
  vec3 c;
  c.r = texture2D(tDiffuse, uv - dc * ca).r;
  c.g = texture2D(tDiffuse, uv).g;
  c.b = texture2D(tDiffuse, uv + dc * ca).b;
  // radial speed blur (sprint / slow-mo / explosions)
  if (uBlur > .001) {
    vec3 acc = c; float wsum = 1.;
    for (int i = 1; i < 8; i++) { float k = float(i) / 8.; vec2 suv = uv - dc * k * uBlur * .08 * r2; acc += texture2D(tDiffuse, suv).rgb; wsum += 1.; }
    c = acc / wsum;
  }
  // god rays from the sun position
  if (uRays > 0. && uSunVis > 0.) {
    vec2 toSun = uSunPos - uv;
    float rays = 0.;
    vec2 st = toSun / 18.;
    vec2 p = uv + st * h12(uv * 913. + uTime);
    for (int i = 0; i < 18; i++) {
      vec3 s = texture2D(tDiffuse, p).rgb;
      float l = dot(s, vec3(.3, .55, .15));
      rays += smoothstep(1.4, 4.0, l);
      p += st;
    }
    rays /= 18.;
    float falloff = exp(-length(toSun * vec2(uAspect, 1.)) * 2.2);
    c += uSunColor * rays * falloff * uSunVis * .55 * uRays;
    // lens glow + ghosts
    float d = length((uv - uSunPos) * vec2(uAspect, 1.));
    c += uSunColor * exp(-d * 9.) * .25 * uSunVis;
    vec2 ghostDir = (vec2(.5) - uSunPos);
    for (int g = 1; g < 4; g++) {
      vec2 gp = uSunPos + ghostDir * (float(g) * .55);
      float gd = length((uv - gp) * vec2(uAspect, 1.));
      c += uSunColor * smoothstep(.05 + float(g) * .02, 0., gd) * .035 * uSunVis * vec3(.6 + float(g) * .1, .8, 1.);
    }
  }
  c *= uExposure;
  float l = dot(c, vec3(.2126, .7152, .0722));
  // split toning: cool shadows, warm highlights
  c *= mix(uShadowTint, uTint, smoothstep(.02, .6, l));
  c = mix(vec3(l), c, uSat * (1. - uDesat) * (1. - uLowHealth * .6));
  c = pow(max(c, 0.) / .18, vec3(uContrast)) * .18;
  // underwater
  c = mix(c, c * vec3(.25, .75, .85) + vec3(0., .02, .03), uUnder * .85);
  // damage / low health: darkened, desaturated edges with a warm pulse (no gore)
  float vig = smoothstep(.15, 1.1, r2);
  float pulse = .6 + .4 * sin(uTime * 6.);
  c = mix(c, c * vec3(.55, .12, .1), vig * (uDamage * .9 + uLowHealth * .45 * pulse));
  c *= 1. - uVignette * vig * (1. + uAim * .6);
  c += uFlash;
  // film grain (subtle)
  c += (h12(uv * 1024. + fract(uTime) * 97.) - .5) * .012 * (1. + uSlowmo);
  gl_FragColor = vec4(c, 1.);
}`,
};

export class Renderer {
  constructor(canvas) {
    const r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: true, preserveDrawingBuffer: false });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.info.autoReset = false;
    this.r = r;
    G.renderer = r;
    this.pixelScale = 1;
    this.fpsAvg = 60;
    this.dynTimer = 0;
    this.quality = QUALITY.high;
    this.qualityName = 'high';
  }

  setupComposer(scene, camera, vmScene, vmCamera) {
    const r = this.r;
    const w = window.innerWidth, h = window.innerHeight;
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: true, samples: 0 });
    this.composer = new EffectComposer(r, rt);
    this.worldPass = new RenderPass(scene, camera);
    this.vmPass = new RenderPass(vmScene, vmCamera);
    this.vmPass.clear = false;
    this.vmPass.clearDepth = true;
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0.32, 0.55, 0.92);
    this.grade = new ShaderPass(GradeShader);
    this.output = new OutputPass();
    this.fxaa = new FXAAPass();
    // the viewmodel is drawn after bloom: sunlit cuffs and chrome a few centimetres
    // from the lens would otherwise smear a halo over the bottom of the screen
    this.composer.addPass(this.worldPass);
    this.composer.addPass(this.bloom);
    this.composer.addPass(this.vmPass);
    this.composer.addPass(this.grade);
    this.composer.addPass(this.output);
    this.composer.addPass(this.fxaa);
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  setQuality(name) {
    if (name === 'auto') name = this.detectQuality();
    this.qualityName = name;
    this.quality = QUALITY[name] || QUALITY.high;
    G.quality = name;
    this.pixelScale = this.quality.pixel;
    if (this.bloom) this.bloom.enabled = this.quality.bloom;
    if (this.grade) this.grade.uniforms.uRays.value = this.quality.rays ? 1 : 0;
    this.resize();
    G.events.emit('quality', name, this.quality);
  }

  detectQuality() {
    const dbg = this.r.getContext().getExtension('WEBGL_debug_renderer_info');
    const gpu = dbg ? String(this.r.getContext().getParameter(dbg.UNMASKED_RENDERER_WEBGL)).toLowerCase() : '';
    const mobile = /android|iphone|ipad|mobile/i.test(navigator.userAgent);
    if (mobile || G.input?.isTouch) return 'mobile';
    if (/swiftshader|llvmpipe|software/.test(gpu)) return 'low';
    if (/intel|uhd|iris|mali|adreno|powervr/.test(gpu)) return 'medium';
    return 'high';
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    const pr = Math.min(window.devicePixelRatio || 1, this.quality.dprCap || 2) * this.pixelScale;
    this.r.setPixelRatio(pr);
    this.r.setSize(w, h, false);
    if (this.composer) {
      this.composer.setPixelRatio(pr);
      this.composer.setSize(w, h);
      this.grade.uniforms.uAspect.value = w / h;
    }
    if (G.camera) { G.camera.aspect = w / h; G.camera.updateProjectionMatrix(); }
    if (G.vmCamera) { G.vmCamera.aspect = w / h; G.vmCamera.updateProjectionMatrix(); }
  }

  // Dynamic resolution to keep the frame rate smooth on weak machines.
  adapt(rawDt) {
    const fps = 1 / Math.max(rawDt, 1e-4);
    this.fpsAvg = damp(this.fpsAvg, fps, 2, rawDt);
    this.dynTimer += rawDt;
    if (this.dynTimer < 1.5) return;
    this.dynTimer = 0;
    const q = this.quality;
    let s = this.pixelScale;
    if (this.fpsAvg < 40) s -= 0.1; else if (this.fpsAvg < 50) s -= 0.05; else if (this.fpsAvg > 58) s += 0.05;
    s = clamp(s, 0.45, q.maxPixel);
    if (Math.abs(s - this.pixelScale) > 0.01) { this.pixelScale = s; this.resize(); }
    // still struggling at minimum resolution: step the auto-picked tier down once
    if (s <= 0.5 && this.fpsAvg < 30 && !G.inMenu && G.started) this.slowT = (this.slowT || 0) + 1.5; else this.slowT = 0;
    const tiers = ['mobile', 'low', 'medium', 'high', 'ultra'], ti = tiers.indexOf(this.qualityName);
    if (this.slowT >= 9 && ti > 0 && (G.settings?.quality ?? 'auto') === 'auto') {
      this.slowT = 0;
      this.setQuality(tiers[ti - 1]);
      G.sky?.setQuality?.(this.quality);
      G.ui?.toast(`Graphics set to ${tiers[ti - 1]} for a smoother game (change it in Settings).`, 'info');
    }
  }

  render(dt) {
    this.r.info.reset();
    // phones: re-render the sun's shadow map every other frame (map and its matrix stay
    // in step, so shadows never slide; only the covered area trails by a frame)
    const every = this.quality.shadowEvery || 1;
    this.r.shadowMap.autoUpdate = every === 1;
    if (every > 1 && G.frame % every === 0) this.r.shadowMap.needsUpdate = true;
    this.grade.uniforms.uTime.value = G.realTime;
    this.composer.render(dt);
  }
}
