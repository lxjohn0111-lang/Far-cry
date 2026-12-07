// Sky dome (analytic atmosphere + clouds + stars + moon), sun/moon lighting,
// time of day, weather and image based lighting (PMREM env map).
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { clamp, smoothstep, lerp, damp } from '../core/math.js';
import { NOISE_GLSL } from '../render/glsl.js';

const SKY_GLSL = /* glsl */`
uniform vec3 uSunDir; uniform vec3 uMoonDir; uniform vec3 uSunColor; uniform float uTime; uniform float uCloudCover; uniform float uCloudDark;
uniform float uEnvMode; uniform float uCloudOct; uniform float uStorm;
${NOISE_GLSL}
vec3 atmosphere(vec3 dir){
  vec3 sunDir = uSunDir;
  float sunH = sunDir.y;
  float y = max(dir.y, 0.0);
  float mu = dot(dir, sunDir);
  float day = smoothstep(-0.06, 0.32, sunH);
  float setF = 1.0 - smoothstep(0.0, 0.38, abs(sunH - 0.02));
  float night = smoothstep(0.02, -0.22, sunH);
  vec3 zen = mix(vec3(0.10, 0.16, 0.40), vec3(0.16, 0.38, 0.92), day);
  vec3 hor = mix(vec3(0.95, 0.52, 0.30), vec3(0.62, 0.80, 1.00), day);
  zen = mix(zen, vec3(0.004, 0.008, 0.022), night);
  hor = mix(hor, vec3(0.018, 0.03, 0.065), night);
  float toward = pow(max(mu * 0.5 + 0.5, 0.0), 4.0);
  hor = mix(hor, vec3(1.25, 0.50, 0.18), setF * toward * (1.0 - night));
  hor = mix(hor, vec3(0.75, 0.40, 0.55), setF * (1.0 - toward) * 0.35 * (1.0 - night));
  float t = pow(1.0 - y, 3.2);
  vec3 col = mix(zen, hor, t);
  col = mix(col, col * vec3(0.55, 0.6, 0.65), uStorm * 0.7);
  float mie = pow(max(mu, 0.0), 10.0) * 0.45 + pow(max(mu, 0.0), 120.0) * 1.2;
  col += mie * uSunColor * (1.0 - night) * (1.0 - uStorm * 0.7);
  if (uEnvMode < 0.5) {
    col += smoothstep(0.99955, 0.99985, mu) * uSunColor * 60.0 * (1.0 - night) * (1.0 - uStorm);
  }
  return col * 1.25;
}
vec4 clouds(vec3 dir, vec3 base){
  if (dir.y < 0.01) return vec4(0.);
  vec2 p = dir.xz / (dir.y + 0.08) * 1.2;
  vec2 wind = vec2(uTime * 0.004, uTime * 0.0016);
  int oct = int(uCloudOct);
  float d = fbm(p * 1.3 + wind, oct);
  float d2 = fbm(p * 3.1 - wind * 1.7 + 4.0, 3);
  float cover = mix(0.62, 0.30, uCloudCover);
  float dens = smoothstep(cover, cover + 0.25, d * 0.8 + d2 * 0.28);
  // light march toward sun for self shadowing
  vec2 sp = uSunDir.xz * 0.12;
  float ds = fbm((p + sp) * 1.3 + wind, oct) * 0.8 + d2 * 0.28;
  float shade = clamp(1.0 - (smoothstep(cover, cover + 0.3, ds)) * 0.75, 0.0, 1.0);
  float sunUp = clamp(uSunDir.y * 3.0 + 0.3, 0.0, 1.0);
  float night = smoothstep(0.02, -0.22, uSunDir.y);
  vec3 lit = mix(vec3(1.0), uSunColor * 1.2, 0.55) * (0.6 + 0.8 * shade) * mix(0.03, 1.0, sunUp);
  vec3 dark = base * 0.55 + vec3(0.06, 0.07, 0.09) * (1.0 - night);
  vec3 c = mix(dark, lit, shade);
  c *= 1.0 - uCloudDark * 0.65;
  float mu = dot(dir, uSunDir);
  c += uSunColor * pow(max(mu, 0.0), 8.0) * 0.9 * (1.0 - dens * 0.6) * (1.0 - night);
  float fade = smoothstep(0.01, 0.18, dir.y);
  return vec4(c, dens * fade);
}
vec3 stars(vec3 dir){
  float night = smoothstep(-0.02, -0.2, uSunDir.y);
  if (night <= 0.0 || dir.y < 0.0) return vec3(0.0);
  vec3 d = normalize(dir);
  vec2 sph = vec2(atan(d.z, d.x), asin(d.y)) * 140.0;
  vec2 cell = floor(sph); vec2 f = fract(sph) - 0.5;
  float h = hash12(cell);
  float s = step(0.965, h) * smoothstep(0.32, 0.0, length(f));
  float tw = 0.6 + 0.4 * sin(uTime * 3.0 + h * 100.0);
  vec3 sc = mix(vec3(0.8, 0.85, 1.0), vec3(1.0, 0.85, 0.7), hash12(cell + 3.0));
  float band = smoothstep(0.35, 0.0, abs(dot(d, normalize(vec3(0.3, 0.2, 1.0))))) * fbm(sph * 0.05, 4) * 0.06;
  return (sc * s * tw * 2.5 + vec3(0.5, 0.55, 0.8) * band) * night * smoothstep(0.0, 0.2, dir.y);
}
vec3 moon(vec3 dir){
  float m = dot(dir, uMoonDir);
  float disc = smoothstep(0.99935, 0.99955, m);
  float crater = fbm(dir.xy * 900.0, 3);
  vec3 c = vec3(0.9, 0.92, 1.0) * (0.75 + crater * 0.4) * disc * 3.0;
  c += vec3(0.25, 0.3, 0.45) * pow(max(m, 0.0), 400.0) * 0.5;
  return c * smoothstep(-0.05, 0.1, uMoonDir.y);
}
vec3 skyFull(vec3 dir){
  vec3 base = atmosphere(dir);
  vec3 col = base + stars(dir) + moon(dir);
  vec4 cl = clouds(dir, base);
  col = mix(col, cl.rgb, cl.a);
  if (dir.y < 0.0) {
    vec3 h = atmosphere(vec3(dir.x, 0.0, dir.z));
    vec3 ground = vec3(0.10, 0.11, 0.07) * (0.25 + max(uSunDir.y, 0.0) * 1.6) * uSunColor;
    col = uEnvMode > 0.5 ? mix(h, ground, smoothstep(0.0, -0.25, dir.y)) : h;
  }
  return col;
}
`;

export class Sky {
  constructor(scene) {
    this.scene = scene;
    this.tod = 17.2;           // hour of day
    this.daySpeed = 1 / 60;    // in-game hours per real second (1 hour = 60 s)
    this.sunDir = new THREE.Vector3(0, 1, 0);
    this.moonDir = new THREE.Vector3(0, -1, 0);
    this.sunColor = new THREE.Color(1, 0.9, 0.8);
    this.cloudCover = 0.35;
    this.targetCover = 0.35;
    this.rain = 0; this.targetRain = 0;
    this.storm = 0;
    this.weatherTimer = 240;
    this.lightning = 0;
    this.nightFactor = 0;

    this.uniforms = {
      uSunDir: { value: this.sunDir }, uMoonDir: { value: this.moonDir }, uSunColor: { value: new THREE.Vector3(1, 0.9, 0.8) },
      uTime: { value: 0 }, uCloudCover: { value: 0.35 }, uCloudDark: { value: 0 }, uEnvMode: { value: 0 }, uCloudOct: { value: 5 }, uStorm: { value: 0 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize((modelMatrix * vec4(position, 0.0)).xyz); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
      fragmentShader: `varying vec3 vDir; ${SKY_GLSL} void main(){ vec3 d = normalize(vDir); gl_FragColor = vec4(skyFull(d), 1.0); }`,
      side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(5000, 48, 24), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
    scene.add(this.mesh);

    // Env-map scene (no sun disc, ground hemisphere)
    this.envUniforms = { ...this.uniforms, uEnvMode: { value: 1 }, uCloudOct: { value: 3 } };
    const envMat = new THREE.ShaderMaterial({ uniforms: this.envUniforms, vertexShader: mat.vertexShader, fragmentShader: mat.fragmentShader, side: THREE.BackSide, depthWrite: false, fog: false });
    this.envScene = new THREE.Scene();
    this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), envMat));
    this.pmrem = new THREE.PMREMGenerator(G.renderer);
    this.envRT = null;
    this.envTimer = 0;
    this.lastEnvSun = new THREE.Vector3(0, -2, 0);

    // Lights
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    scene.add(this.sun); scene.add(this.sun.target);
    this.ambient = new THREE.HemisphereLight(0x9ab8ff, 0x4a3a20, 0.15);
    scene.add(this.ambient);
    this.fog = new THREE.FogExp2(0xa8c4e0, 0.0007);
    scene.fog = this.fog;
    this.shadowSize = 2048; this.shadowDist = 120;
  }

  setQuality(q) {
    this.uniforms.uCloudOct.value = q.clouds;
    this.shadowSize = q.shadows; this.shadowDist = q.shadowDist;
    const s = this.sun.shadow;
    if (s.map) { s.map.dispose(); s.map = null; }
    s.mapSize.set(q.shadows, q.shadows);
    const cam = s.camera;
    cam.left = -q.shadowDist; cam.right = q.shadowDist; cam.top = q.shadowDist; cam.bottom = -q.shadowDist;
    cam.near = 1; cam.far = 900;
    cam.updateProjectionMatrix();
  }

  // CPU mirror of the shader's atmosphere for fog / light colours
  horizonColor(viewDirX, viewDirZ, out) {
    const sunH = this.sunDir.y;
    const day = smoothstep(-0.06, 0.32, sunH);
    const setF = 1 - smoothstep(0, 0.38, Math.abs(sunH - 0.02));
    const night = smoothstep(0.02, -0.22, sunH);
    let r = lerp(0.95, 0.62, day), g = lerp(0.52, 0.80, day), b = lerp(0.30, 1.0, day);
    r = lerp(r, 0.018, night); g = lerp(g, 0.03, night); b = lerp(b, 0.065, night);
    const l = Math.hypot(this.sunDir.x, this.sunDir.z) || 1;
    const mu = (viewDirX * this.sunDir.x + viewDirZ * this.sunDir.z) / l;
    const toward = Math.pow(Math.max(mu * 0.5 + 0.5, 0), 4);
    const k = setF * toward * (1 - night);
    r = lerp(r, 1.25, k); g = lerp(g, 0.5, k); b = lerp(b, 0.18, k);
    const st = this.storm * 0.6;
    r = lerp(r, r * 0.6, st); g = lerp(g, g * 0.65, st); b = lerp(b, b * 0.7, st);
    out.setRGB(r * 1.0, g * 1.0, b * 1.0);
    return out;
  }

  update(dt, camera, focus) {
    const speed = this.daySpeed * ((this.tod > 20.5 || this.tod < 5.5) ? 2.2 : 1);
    this.tod = (this.tod + dt * speed) % 24;
    const t = this.tod;
    // sun path: rises in the east (+x) at 6, sets west at 18, tilted to the south
    const ang = (t - 6) / 12 * Math.PI;
    const elev = Math.sin(ang);
    this.sunDir.set(Math.cos(ang), elev * 0.92, 0.38 + elev * 0.05).normalize();
    this.moonDir.set(-this.sunDir.x * 0.9, -this.sunDir.y, -0.3).normalize();
    if (this.moonDir.y < 0.15 && this.sunDir.y < 0) this.moonDir.y = Math.max(this.moonDir.y, 0.25), this.moonDir.normalize();

    // weather cycle
    this.weatherTimer -= dt;
    if (this.weatherTimer <= 0) {
      const r = Math.random();
      if (r < 0.18) { this.targetCover = 0.95; this.targetRain = 1; this.weatherTimer = 120 + Math.random() * 120; }
      else if (r < 0.5) { this.targetCover = 0.6; this.targetRain = 0; this.weatherTimer = 200 + Math.random() * 200; }
      else { this.targetCover = 0.15 + Math.random() * 0.3; this.targetRain = 0; this.weatherTimer = 240 + Math.random() * 240; }
      if (G.forceClear) { this.targetCover = 0.3; this.targetRain = 0; }
    }
    this.cloudCover = damp(this.cloudCover, this.targetCover, 0.08, dt);
    this.rain = damp(this.rain, this.targetRain, this.targetRain > this.rain ? 0.06 : 0.12, dt);
    this.storm = smoothstep(0.1, 0.9, this.rain);
    if (this.storm > 0.6 && Math.random() < dt * 0.05) { this.lightning = 1; G.events.emit('thunder', 0.8 + Math.random() * 2.5); }
    this.lightning = Math.max(0, this.lightning - dt * 3);

    const sunH = this.sunDir.y;
    this.nightFactor = smoothstep(0.05, -0.15, sunH);
    // sun colour from elevation
    const warm = 1 - smoothstep(0.0, 0.45, sunH);
    const sc = this.sunColor.setRGB(1.0, lerp(0.96, 0.58, warm), lerp(0.9, 0.32, warm));
    this.uniforms.uSunColor.value.set(sc.r, sc.g, sc.b);
    this.uniforms.uTime.value = G.time;
    this.uniforms.uCloudCover.value = this.cloudCover;
    this.uniforms.uCloudDark.value = this.storm * 0.8;
    this.uniforms.uStorm.value = this.storm;

    // directional light: sun by day, moon by night
    const useMoon = sunH < -0.04;
    const L = useMoon ? this.moonDir : this.sunDir;
    const dayI = smoothstep(-0.04, 0.25, sunH) * 3.6 * (1 - this.storm * 0.65);
    const moonI = useMoon ? 0.32 * smoothstep(0, 0.3, this.moonDir.y) : 0;
    this.sun.intensity = useMoon ? moonI : dayI;
    if (useMoon) this.sun.color.setRGB(0.55, 0.65, 1.0); else this.sun.color.copy(sc);
    if (this.lightning > 0) { this.sun.intensity += this.lightning * 6; this.sun.color.setRGB(0.8, 0.85, 1); }

    // shadow camera follows the focus point, snapped to texels to avoid shimmering
    const fx = focus.x, fy = focus.y, fz = focus.z;
    const texel = (this.shadowDist * 2) / this.shadowSize;
    const lx = L.x, ly = Math.max(L.y, 0.12), lz = L.z;
    const ln = Math.hypot(lx, ly, lz);
    const dist = 400;
    const sx = Math.round(fx / texel) * texel, sz = Math.round(fz / texel) * texel;
    this.sun.position.set(sx + lx / ln * dist, fy + ly / ln * dist, sz + lz / ln * dist);
    this.sun.target.position.set(sx, fy, sz);
    this.sun.target.updateMatrixWorld();

    this.ambient.intensity = 0.06 + this.nightFactor * 0.22 + this.lightning * 0.5;
    this.ambient.color.setRGB(lerp(0.6, 0.35, this.nightFactor), lerp(0.72, 0.42, this.nightFactor), lerp(1.0, 0.75, this.nightFactor));
    G.scene.environmentIntensity = lerp(1.0, 0.35, this.nightFactor) * (1 - this.storm * 0.35);

    // fog colour follows the horizon in view direction
    const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd);
    const fc = this.horizonColor(fwd.x, fwd.z, this.fog.color);
    fc.multiplyScalar(0.92);
    const baseDensity = 0.00062 + this.storm * 0.0016 + this.nightFactor * 0.0002;
    this.fog.density = baseDensity * (G.player?.underwater ? 40 : 1);
    if (G.player?.underwater) this.fog.color.setRGB(0.02, 0.2, 0.25);

    this.mesh.position.copy(camera.position);

    // re-bake environment map when the sun has moved enough
    this.envTimer -= dt;
    if (this.envTimer <= 0 || this.sunDir.distanceTo(this.lastEnvSun) > 0.08) {
      this.envTimer = 6;
      this.lastEnvSun.copy(this.sunDir);
      this.bakeEnv();
    }
  }

  bakeEnv() {
    const old = this.envRT;
    this.envRT = this.pmrem.fromScene(this.envScene, 0, 0.1, 200);
    G.scene.environment = this.envRT.texture;
    if (G.vmScene) G.vmScene.environment = this.envRT.texture;
    if (old) old.dispose();
  }

  get isNight() { return this.nightFactor > 0.5; }
  timeString() { const h = Math.floor(this.tod), m = Math.floor((this.tod - h) * 60); return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; }
}
