// Particle & effects system: instanced camera-facing sprites from the shared atlas,
// tracers, shell casings, bullet-hole decals, explosions, fireworks, KO stars,
// splashes and pooled dynamic lights. Everything is allocation-free per frame.
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { spriteAtlas } from '../render/foliagetex.js';
import { clamp, lerp } from '../core/math.js';

const MAX = 4000;
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _c = new THREE.Color();

function spriteMaterial(atlas, additive) {
  return new THREE.ShaderMaterial({
    uniforms: { uAtlas: { value: atlas }, uFogColor: { value: new THREE.Color() }, uFogDensity: { value: 0 }, uLight: { value: new THREE.Color(1, 1, 1) } },
    vertexShader: /* glsl */`
      attribute vec4 iPos;   // xyz, size
      attribute vec4 iCol;   // rgb, alpha
      attribute vec4 iMisc;  // rotation, frame, stretch, emissive
      attribute vec3 iVel;
      varying vec2 vUv; varying vec4 vCol; varying float vFog; varying float vEm;
      void main(){
        vec3 camR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 camU = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        float c = cos(iMisc.x), s = sin(iMisc.x);
        vec2 p = vec2(position.x * c - position.y * s, position.x * s + position.y * c) * iPos.w;
        vec3 wp;
        if (iMisc.z > 0.0) {
          // velocity-stretched streak
          vec3 vd = iVel; float vl = length(vd) + 1e-4; vd /= vl;
          vec3 toCam = normalize(cameraPosition - iPos.xyz);
          vec3 side = normalize(cross(vd, toCam));
          wp = iPos.xyz + side * position.x * iPos.w + vd * position.y * (iPos.w + vl * iMisc.z);
        } else wp = iPos.xyz + camR * p.x + camU * p.y;
        vec4 mv = viewMatrix * vec4(wp, 1.0);
        gl_Position = projectionMatrix * mv;
        float f = floor(iMisc.y + 0.5);
        vUv = (uv + vec2(mod(f, 4.0), 3.0 - floor(f / 4.0))) / 4.0;
        vCol = iCol; vEm = iMisc.w;
        float d = -mv.z;
        vFog = 1.0 - exp(-0.0007 * d * d * 0.002 - 0.0004 * d);
        // fade sprites that are almost touching the camera
        vCol.a *= smoothstep(0.15, 0.9, d);
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uAtlas; uniform vec3 uFogColor; uniform vec3 uLight;
      varying vec2 vUv; varying vec4 vCol; varying float vFog; varying float vEm;
      void main(){
        vec4 t = texture2D(uAtlas, vUv);
        vec3 col = vCol.rgb * t.rgb * mix(uLight, vec3(1.0), vEm);
        float a = t.a * vCol.a;
        ${additive ? 'col *= a; col = mix(col, vec3(0.0), vFog * 0.7); gl_FragColor = vec4(col, 1.0);' : 'col = mix(col, uFogColor, vFog * 0.8); if (a < 0.004) discard; gl_FragColor = vec4(col, a);'}
      }`,
    transparent: true, depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}

class SpritePool {
  constructor(scene, atlas, additive) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.iPos = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.iCol = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.iMisc = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.iVel = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPos', this.iPos); g.setAttribute('iCol', this.iCol); g.setAttribute('iMisc', this.iMisc); g.setAttribute('iVel', this.iVel);
    g.instanceCount = 0;
    this.mat = spriteMaterial(atlas, additive);
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 12 : 10;
    scene.add(this.mesh);
    this.geo = g;
    // particle state (SoA)
    this.n = 0;
    this.px = new Float32Array(MAX); this.py = new Float32Array(MAX); this.pz = new Float32Array(MAX);
    this.vx = new Float32Array(MAX); this.vy = new Float32Array(MAX); this.vz = new Float32Array(MAX);
    this.life = new Float32Array(MAX); this.max = new Float32Array(MAX);
    this.s0 = new Float32Array(MAX); this.s1 = new Float32Array(MAX);
    this.r = new Float32Array(MAX); this.g = new Float32Array(MAX); this.b = new Float32Array(MAX); this.a = new Float32Array(MAX);
    this.rot = new Float32Array(MAX); this.spin = new Float32Array(MAX);
    this.frame = new Float32Array(MAX); this.frames = new Float32Array(MAX);
    this.grav = new Float32Array(MAX); this.drag = new Float32Array(MAX);
    this.stretch = new Float32Array(MAX); this.em = new Float32Array(MAX);
    this.fadeIn = new Float32Array(MAX); this.colEnd = new Float32Array(MAX * 3); this.colShift = new Float32Array(MAX);
    this.bounce = new Float32Array(MAX); this.flicker = new Float32Array(MAX);
  }
  spawn(o) {
    if (this.n >= MAX) return -1;
    const i = this.n++;
    this.px[i] = o.x; this.py[i] = o.y; this.pz[i] = o.z;
    this.vx[i] = o.vx || 0; this.vy[i] = o.vy || 0; this.vz[i] = o.vz || 0;
    this.life[i] = 0; this.max[i] = o.life || 1;
    this.s0[i] = o.size ?? 1; this.s1[i] = o.size1 ?? this.s0[i];
    const c = o.color ?? 0xffffff;
    _c.set(c); this.r[i] = _c.r * (o.intensity || 1); this.g[i] = _c.g * (o.intensity || 1); this.b[i] = _c.b * (o.intensity || 1);
    if (o.color1 !== undefined) { _c.set(o.color1); this.colEnd[i * 3] = _c.r * (o.intensity || 1); this.colEnd[i * 3 + 1] = _c.g * (o.intensity || 1); this.colEnd[i * 3 + 2] = _c.b * (o.intensity || 1); this.colShift[i] = 1; }
    else this.colShift[i] = 0;
    this.a[i] = o.alpha ?? 1;
    this.rot[i] = o.rot ?? Math.random() * 6.283; this.spin[i] = o.spin ?? 0;
    this.frame[i] = o.frame ?? 0; this.frames[i] = o.frames ?? 1;
    this.grav[i] = o.gravity ?? 0; this.drag[i] = o.drag ?? 0;
    this.stretch[i] = o.stretch ?? 0; this.em[i] = o.emissive ?? (o.additive ? 1 : 0);
    this.fadeIn[i] = o.fadeIn ?? 0.05; this.bounce[i] = o.bounce ?? 0; this.flicker[i] = o.flicker ?? 0;
    return i;
  }
  kill(i) {
    const j = --this.n;
    if (i === j) return;
    for (const k of ['px', 'py', 'pz', 'vx', 'vy', 'vz', 'life', 'max', 's0', 's1', 'r', 'g', 'b', 'a', 'rot', 'spin', 'frame', 'frames', 'grav', 'drag', 'stretch', 'em', 'fadeIn', 'colShift', 'bounce', 'flicker']) this[k][i] = this[k][j];
    this.colEnd[i * 3] = this.colEnd[j * 3]; this.colEnd[i * 3 + 1] = this.colEnd[j * 3 + 1]; this.colEnd[i * 3 + 2] = this.colEnd[j * 3 + 2];
  }
  update(dt) {
    const P = this.iPos.array, C = this.iCol.array, M = this.iMisc.array, V = this.iVel.array;
    const hm = G.hm;
    for (let i = 0; i < this.n; i++) {
      this.life[i] += dt;
      if (this.life[i] >= this.max[i]) { this.kill(i); i--; continue; }
      const d = Math.max(0, 1 - this.drag[i] * dt);
      this.vx[i] *= d; this.vy[i] = this.vy[i] * d - this.grav[i] * dt; this.vz[i] *= d;
      this.px[i] += this.vx[i] * dt; this.py[i] += this.vy[i] * dt; this.pz[i] += this.vz[i] * dt;
      if (this.bounce[i] > 0 && hm) {
        const gy = hm.heightAt(this.px[i], this.pz[i]);
        if (this.py[i] < gy + 0.03) { this.py[i] = gy + 0.03; this.vy[i] = Math.abs(this.vy[i]) * this.bounce[i]; this.vx[i] *= 0.6; this.vz[i] *= 0.6; }
      }
      this.rot[i] += this.spin[i] * dt;
    }
    for (let i = 0; i < this.n; i++) {
      const t = this.life[i] / this.max[i];
      const size = lerp(this.s0[i], this.s1[i], 1 - (1 - t) * (1 - t));
      P[i * 4] = this.px[i]; P[i * 4 + 1] = this.py[i]; P[i * 4 + 2] = this.pz[i]; P[i * 4 + 3] = size;
      let fade = Math.min(1, this.life[i] / Math.max(0.001, this.fadeIn[i] * this.max[i])) * (1 - t * t);
      if (this.flicker[i] > 0) fade *= 1 - this.flicker[i] * Math.random();
      let r = this.r[i], g = this.g[i], b = this.b[i];
      if (this.colShift[i] > 0) { r = lerp(r, this.colEnd[i * 3], t); g = lerp(g, this.colEnd[i * 3 + 1], t); b = lerp(b, this.colEnd[i * 3 + 2], t); }
      C[i * 4] = r; C[i * 4 + 1] = g; C[i * 4 + 2] = b; C[i * 4 + 3] = this.a[i] * fade;
      M[i * 4] = this.rot[i]; M[i * 4 + 1] = this.frame[i] + Math.min(this.frames[i] - 1, Math.floor(t * this.frames[i])); M[i * 4 + 2] = this.stretch[i]; M[i * 4 + 3] = this.em[i];
      V[i * 3] = this.vx[i]; V[i * 3 + 1] = this.vy[i]; V[i * 3 + 2] = this.vz[i];
    }
    this.geo.instanceCount = this.n;
    this.iPos.needsUpdate = this.iCol.needsUpdate = this.iMisc.needsUpdate = this.iVel.needsUpdate = true;
    this.iPos.clearUpdateRanges(); this.iPos.addUpdateRange(0, this.n * 4);
    this.iCol.clearUpdateRanges(); this.iCol.addUpdateRange(0, this.n * 4);
    this.iMisc.clearUpdateRanges(); this.iMisc.addUpdateRange(0, this.n * 4);
    this.iVel.clearUpdateRanges(); this.iVel.addUpdateRange(0, this.n * 3);
  }
}

// Instanced rigid debris (shell casings, splinters, bolts) with simple physics
class Debris {
  constructor(scene, geo, mat, max = 160) {
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.castShadow = false;
    scene.add(this.mesh);
    this.items = []; this.max = max;
  }
  spawn(pos, vel, life = 6, scale = 1, spin = 12) {
    if (this.items.length >= this.max) this.items.shift();
    this.items.push({ p: pos.clone(), v: vel.clone(), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6)), w: new THREE.Vector3((Math.random() - 0.5) * spin, (Math.random() - 0.5) * spin, (Math.random() - 0.5) * spin), life, s: scale, rest: false });
  }
  update(dt) {
    const it = this.items;
    for (let k = it.length - 1; k >= 0; k--) {
      const d = it[k];
      d.life -= dt;
      if (d.life <= 0) { it.splice(k, 1); continue; }
      if (!d.rest) {
        d.v.y -= 9.8 * dt;
        d.p.addScaledVector(d.v, dt);
        const gy = G.world?.col ? G.world.col.groundAt(d.p.x, d.p.z, d.p.y + 0.3) : G.hm.heightAt(d.p.x, d.p.z);
        if (d.p.y < gy + 0.01) {
          d.p.y = gy + 0.01;
          if (Math.abs(d.v.y) < 1.2) { d.rest = true; d.w.set(0, 0, 0); }
          d.v.y = -d.v.y * 0.35; d.v.x *= 0.5; d.v.z *= 0.5; d.w.multiplyScalar(0.5);
          if (!d.rest && d.onBounce) d.onBounce(d);
          if (d.tink !== false && G.audio && d.v.lengthSq() > 0.5) G.audio.play('shell', { pos: d.p, vol: 0.25 }), d.tink = false;
        }
        _q.setFromEuler(new THREE.Euler(d.w.x * dt, d.w.y * dt, d.w.z * dt));
        d.q.multiply(_q);
      }
    }
    this.mesh.count = it.length;
    for (let k = 0; k < it.length; k++) {
      const d = it[k]; const s = d.s * Math.min(1, d.life * 2);
      _m.compose(d.p, d.q, _v.set(s, s, s));
      this.mesh.setMatrixAt(k, _m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// Bullet-hole / scorch decals: small quads oriented to surface normal
class Decals {
  constructor(scene, atlasTex) {
    this.max = 260;
    const g = new THREE.PlaneGeometry(1, 1);
    const tex = this._tex();
    this.mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, roughness: 0.9, color: 0xffffff });
    this.mesh = new THREE.InstancedMesh(g, this.mat, this.max);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; this.mesh.receiveShadow = true;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.mesh);
    this.i = 0;
  }
  _tex() {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 30);
    grd.addColorStop(0, 'rgba(10,8,6,1)'); grd.addColorStop(0.22, 'rgba(20,16,12,0.95)'); grd.addColorStop(0.35, 'rgba(60,50,40,0.5)'); grd.addColorStop(1, 'rgba(60,50,40,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  add(p, n, size = 0.12) {
    _v.copy(p).addScaledVector(n, 0.01);
    _q.setFromUnitVectors(_v2.set(0, 0, 1), n);
    _m.compose(_v, _q, _v2.set(size, size, size));
    this.mesh.setMatrixAt(this.i, _m);
    this.i = (this.i + 1) % this.max;
    this.mesh.count = Math.max(this.mesh.count, this.i === 0 ? this.max : this.i);
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

export class FX {
  constructor(scene) {
    this.scene = scene;
    this.atlas = spriteAtlas();
    this.alpha = new SpritePool(scene, this.atlas, false);
    this.add = new SpritePool(scene, this.atlas, true);
    // shells
    const shellGeo = new THREE.CylinderGeometry(0.0055, 0.0055, 0.026, 8); shellGeo.rotateZ(Math.PI / 2);
    const brass = new THREE.MeshStandardMaterial({ color: 0xd4a548, metalness: 1, roughness: 0.3 });
    this.shells = new Debris(scene, shellGeo, brass, 120);
    const redShell = new THREE.CylinderGeometry(0.011, 0.011, 0.06, 10); redShell.rotateZ(Math.PI / 2);
    this.shotShells = new Debris(scene, redShell, new THREE.MeshStandardMaterial({ color: 0xa32222, roughness: 0.5 }), 40);
    const chunk = new THREE.DodecahedronGeometry(0.08, 0);
    this.chunks = new Debris(scene, chunk, new THREE.MeshStandardMaterial({ color: 0x6b5a48, roughness: 1 }), 120);
    const bolt = new THREE.CylinderGeometry(0.006, 0.006, 0.42, 6); bolt.rotateX(Math.PI / 2);
    this.decals = new Decals(scene);
    // dynamic lights (constant count to avoid shader recompiles)
    this.lights = [];
    for (let i = 0; i < 3; i++) { const l = new THREE.PointLight(0xffaa55, 0, 20, 2); scene.add(l); this.lights.push({ l, t: 0, max: 0, i0: 0 }); }
    this.trails = []; // fireworks rockets & projectile trails
    this.koStars = [];
    this.shake = 0;
  }

  light(pos, color, intensity, range, dur) {
    let best = this.lights[0];
    for (const L of this.lights) if (L.t <= 0) { best = L; break; } else if (L.t < best.t) best = L;
    best.l.position.copy(pos); best.l.color.set(color); best.l.distance = range; best.t = dur; best.max = dur; best.i0 = intensity;
  }

  // ---- presets -------------------------------------------------------------
  muzzle(pos, dir, scale = 1, color = 0xffc070) {
    this.add.spawn({ x: pos.x, y: pos.y, z: pos.z, size: 0.35 * scale, size1: 0.6 * scale, life: 0.06, color, frame: 6, intensity: 2.5, fadeIn: 0 });
    for (let i = 0; i < 3; i++) this.add.spawn({ x: pos.x + dir.x * 0.1 * i, y: pos.y + dir.y * 0.1 * i, z: pos.z + dir.z * 0.1 * i, size: 0.25 * scale, size1: 0.1, life: 0.05, color, frame: 4, intensity: 2, fadeIn: 0 });
    for (let i = 0; i < 4; i++) this.alpha.spawn({ x: pos.x, y: pos.y, z: pos.z, vx: dir.x * 2 + (Math.random() - 0.5), vy: dir.y * 2 + Math.random() * 0.6, vz: dir.z * 2 + (Math.random() - 0.5), size: 0.15 * scale, size1: 0.8 * scale, life: 0.9 + Math.random() * 0.6, color: 0xbbbbbb, alpha: 0.18, frame: Math.floor(Math.random() * 4), drag: 2.5, gravity: -0.3, spin: (Math.random() - 0.5) * 2 });
    this.light(pos, color, 22 * scale, 12, 0.06);
  }

  impact(p, n, mat = 'concrete') {
    const isMetal = mat === 'metal', isWood = mat === 'wood', isLeaf = mat === 'leaf', isWater = mat === 'water', isDirt = mat === 'dirt' || mat === 'sand' || mat === 'grass';
    if (isWater) { this.splash(p, 0.5); return; }
    const dust = isDirt ? 0x8a7458 : isWood ? 0x8a6a48 : isLeaf ? 0x3f6a2a : 0xb8b0a0;
    for (let i = 0; i < 5; i++) this.alpha.spawn({ x: p.x, y: p.y, z: p.z, vx: n.x * (1 + Math.random() * 2) + (Math.random() - 0.5), vy: n.y * (1 + Math.random() * 2) + Math.random(), vz: n.z * (1 + Math.random() * 2) + (Math.random() - 0.5), size: 0.12, size1: 0.6 + Math.random() * 0.4, life: 0.7 + Math.random() * 0.6, color: dust, alpha: 0.5, frame: isLeaf ? 13 : Math.floor(Math.random() * 4), drag: 3, gravity: isLeaf ? 2 : 0.4, spin: 3 });
    if (isMetal) {
      for (let i = 0; i < 9; i++) { const s = 3 + Math.random() * 5; this.add.spawn({ x: p.x, y: p.y, z: p.z, vx: (n.x + (Math.random() - 0.5) * 1.4) * s, vy: (n.y + Math.random() * 0.8) * s, vz: (n.z + (Math.random() - 0.5) * 1.4) * s, size: 0.025, life: 0.25 + Math.random() * 0.3, color: 0xffc070, intensity: 3, frame: 5, stretch: 0.03, gravity: 9, fadeIn: 0 }); }
      this.add.spawn({ x: p.x, y: p.y, z: p.z, size: 0.25, life: 0.05, color: 0xffd090, intensity: 2, frame: 4, fadeIn: 0 });
    } else {
      for (let i = 0; i < 6; i++) { const s = 2 + Math.random() * 3; this.alpha.spawn({ x: p.x, y: p.y, z: p.z, vx: (n.x + (Math.random() - 0.5)) * s, vy: (n.y + Math.random()) * s, vz: (n.z + (Math.random() - 0.5)) * s, size: 0.035, life: 0.6, color: isLeaf ? 0x4a7a2a : dust, frame: 13, gravity: 9.8, spin: 10, bounce: 0.3 }); }
    }
    if (!isLeaf && !isDirt) this.decals.add(p, n, isMetal ? 0.07 : 0.1);
  }

  tracer(a, b, color = 0xffd9a0) {
    _v.subVectors(b, a); const L = _v.length(); _v.normalize();
    const speed = 380;
    this.add.spawn({ x: a.x, y: a.y, z: a.z, vx: _v.x * speed, vy: _v.y * speed, vz: _v.z * speed, size: 0.018, life: Math.min(0.2, L / speed), color, intensity: 2.2, frame: 5, stretch: 0.018, fadeIn: 0 });
  }

  splash(p, s = 1) {
    for (let i = 0; i < 10 * s + 4; i++) { const a = Math.random() * 6.28, r = Math.random() * 0.6 * s; this.alpha.spawn({ x: p.x + Math.cos(a) * r * 0.3, y: p.y, z: p.z + Math.sin(a) * r * 0.3, vx: Math.cos(a) * r * 2, vy: 2 + Math.random() * 4 * s, vz: Math.sin(a) * r * 2, size: 0.2 * s, size1: 0.5 * s, life: 0.8, color: 0xe8f4ff, alpha: 0.85, frame: 14, gravity: 9, spin: 1 }); }
    this.alpha.spawn({ x: p.x, y: p.y + 0.05, z: p.z, size: 0.5 * s, size1: 2.5 * s, life: 1.2, color: 0xffffff, alpha: 0.5, frame: 12, rot: 0 });
  }

  dust(p, s = 1, color = 0xa89070) {
    for (let i = 0; i < 4 * s; i++) this.alpha.spawn({ x: p.x + (Math.random() - 0.5) * s, y: p.y + 0.1, z: p.z + (Math.random() - 0.5) * s, vx: (Math.random() - 0.5) * 1.5, vy: 0.4 + Math.random() * 0.5, vz: (Math.random() - 0.5) * 1.5, size: 0.3 * s, size1: 1.4 * s, life: 1.2 + Math.random(), color, alpha: 0.35, frame: 7, drag: 1.5, spin: 0.5 });
  }

  explosion(p, s = 1) {
    this.shake = Math.max(this.shake, 1.2 * s);
    this.light(p, 0xff9a40, 900 * s, 40 * s, 0.5);
    this.add.spawn({ x: p.x, y: p.y + 0.5, z: p.z, size: 2 * s, size1: 9 * s, life: 0.22, color: 0xfff2c0, intensity: 4, frame: 4, fadeIn: 0 });
    for (let i = 0; i < 26 * s; i++) {
      const a = Math.random() * 6.28, u = Math.random() * 2 - 1, r = Math.sqrt(1 - u * u), sp = 4 + Math.random() * 7;
      this.add.spawn({ x: p.x, y: p.y + 0.6, z: p.z, vx: Math.cos(a) * r * sp * s, vy: Math.abs(u) * sp * s + 2, vz: Math.sin(a) * r * sp * s, size: 1.2 * s, size1: 3.2 * s, life: 0.5 + Math.random() * 0.5, color: 0xffd080, color1: 0xb83010, intensity: 3, frame: 8 + Math.floor(Math.random() * 4), drag: 4, gravity: -1.5, spin: (Math.random() - 0.5) * 3, fadeIn: 0 });
    }
    for (let i = 0; i < 18 * s; i++) {
      const a = Math.random() * 6.28, sp = 1 + Math.random() * 4;
      this.alpha.spawn({ x: p.x + (Math.random() - 0.5) * 2 * s, y: p.y + 0.5 + Math.random() * 2 * s, z: p.z + (Math.random() - 0.5) * 2 * s, vx: Math.cos(a) * sp, vy: 1.5 + Math.random() * 3, vz: Math.sin(a) * sp, size: 2 * s, size1: 7 * s, life: 3 + Math.random() * 3, color: 0x3a3530, color1: 0x8a8580, alpha: 0.75, frame: Math.floor(Math.random() * 4), drag: 1.2, gravity: -0.6, spin: (Math.random() - 0.5), fadeIn: 0.08 });
    }
    for (let i = 0; i < 30 * s; i++) { const a = Math.random() * 6.28, u = Math.random(), sp = 10 + Math.random() * 18; this.add.spawn({ x: p.x, y: p.y + 0.5, z: p.z, vx: Math.cos(a) * sp * (1 - u * 0.5), vy: u * sp + 3, vz: Math.sin(a) * sp * (1 - u * 0.5), size: 0.06, life: 0.6 + Math.random() * 0.9, color: 0xffb050, intensity: 3, frame: 5, stretch: 0.02, gravity: 12, fadeIn: 0 }); }
    this.add.spawn({ x: p.x, y: p.y + 0.3, z: p.z, size: 1, size1: 18 * s, life: 0.4, color: 0xffe0b0, alpha: 0.5, frame: 12, rot: 0, fadeIn: 0 });
    for (let i = 0; i < 10 * s; i++) { _v.set((Math.random() - 0.5) * 12, 6 + Math.random() * 8, (Math.random() - 0.5) * 12); this.chunks.spawn(_v2.set(p.x, p.y + 0.5, p.z), _v, 5, 0.5 + Math.random()); }
    this.decals.add(_v.set(p.x, G.hm.heightAt(p.x, p.z) + 0.02, p.z), _v2.set(0, 1, 0), 3.5 * s);
  }

  // fireworks rocket: rises with sparkling trail then bursts into a coloured shell
  firework(p, opts = {}) {
    const dir = opts.dir ? opts.dir.clone() : new THREE.Vector3((Math.random() - 0.5) * 0.25, 1, (Math.random() - 0.5) * 0.25).normalize();
    const speed = opts.speed ?? 34;
    const palette = [0xff3355, 0x33ddff, 0xffd040, 0x66ff66, 0xff66ff, 0xffffff, 0xff8020];
    this.trails.push({
      kind: 'rocket', p: p.clone(), v: dir.multiplyScalar(speed), t: 0, fuse: opts.fuse ?? (1.1 + Math.random() * 0.6),
      color: opts.color ?? palette[Math.floor(Math.random() * palette.length)], color2: palette[Math.floor(Math.random() * palette.length)],
      big: opts.big ?? 1, onBurst: opts.onBurst, hitCheck: opts.hitCheck, style: opts.style ?? Math.floor(Math.random() * 4),
    });
    if (G.audio) G.audio.play('whistle', { pos: p, vol: 0.6 });
  }

  burst(p, color, color2, big = 1, style = 0) {
    const n = Math.floor(90 * big);
    this.light(p, color, 1400 * big, 120 * big, 0.9);
    this.add.spawn({ x: p.x, y: p.y, z: p.z, size: 3 * big, size1: 14 * big, life: 0.3, color: 0xffffff, intensity: 3, frame: 4, fadeIn: 0 });
    for (let i = 0; i < n; i++) {
      const u = Math.random() * 2 - 1, a = Math.random() * 6.283, r = Math.sqrt(1 - u * u);
      let sp = (14 + Math.random() * 3) * big;
      let dx = Math.cos(a) * r, dy = u, dz = Math.sin(a) * r;
      if (style === 1) { dy *= 0.15; sp *= 1.1; }           // ring
      if (style === 2 && i % 2) { sp *= 0.5; }              // double shell
      const c = style === 2 && i % 2 ? color2 : color;
      this.add.spawn({ x: p.x, y: p.y, z: p.z, vx: dx * sp, vy: dy * sp, vz: dz * sp, size: 0.35 * big, size1: 0.15, life: 1.6 + Math.random() * 0.9, color: c, color1: style === 3 ? 0xffd070 : c, intensity: 5, frame: 15, drag: 1.6, gravity: 3.2, stretch: 0.06, flicker: style === 3 ? 0.7 : 0.25, fadeIn: 0 });
    }
    for (let i = 0; i < 8; i++) this.alpha.spawn({ x: p.x + (Math.random() - 0.5) * 6, y: p.y + (Math.random() - 0.5) * 6, z: p.z + (Math.random() - 0.5) * 6, size: 4, size1: 12, life: 4, color: 0x8a8890, alpha: 0.12, frame: i % 4, drag: 0.5, gravity: -0.2 });
    if (G.audio) G.audio.play('fireworkBoom', { pos: p, vol: 1 * big });
  }

  koStars(npc) { this.koStars.push({ npc, t: 0, life: 4 }); }

  update(dt) {
    // fireworks / rockets
    for (let k = this.trails.length - 1; k >= 0; k--) {
      const r = this.trails[k];
      r.t += dt;
      const prev = _v2.copy(r.p);
      r.v.y -= 4 * dt;
      r.p.addScaledVector(r.v, dt);
      for (let i = 0; i < 3; i++) this.add.spawn({ x: r.p.x, y: r.p.y, z: r.p.z, vx: (Math.random() - 0.5) * 2, vy: (Math.random() - 0.5) * 2 - 1, vz: (Math.random() - 0.5) * 2, size: 0.14, size1: 0.02, life: 0.5 + Math.random() * 0.4, color: 0xffcc66, intensity: 3, frame: 15, gravity: 2, flicker: 0.6, fadeIn: 0 });
      this.alpha.spawn({ x: r.p.x, y: r.p.y, z: r.p.z, size: 0.25, size1: 1.6, life: 1.6, color: 0xb8b0a8, alpha: 0.3, frame: Math.floor(Math.random() * 4), drag: 1, gravity: -0.2 });
      let hit = null;
      if (r.hitCheck) hit = r.hitCheck(prev, r.p);
      if (r.t >= r.fuse || hit) {
        this.burst(r.p, r.color, r.color2, r.big, r.style);
        if (r.onBurst) r.onBurst(r.p.clone(), hit);
        this.trails.splice(k, 1);
      }
    }
    // KO stars orbiting knocked-out heads (cartoon, PEGI friendly)
    for (let k = this.koStars.length - 1; k >= 0; k--) {
      const s = this.koStars[k]; s.t += dt;
      if (s.t > s.life || !s.npc.headPos) { this.koStars.splice(k, 1); continue; }
      const h = s.npc.headPos(_v);
      if (Math.random() < dt * 30) {
        const a = s.t * 5 + Math.random() * 0.3;
        this.add.spawn({ x: h.x + Math.cos(a) * 0.3, y: h.y + 0.25, z: h.z + Math.sin(a) * 0.3, size: 0.12, size1: 0.05, life: 0.35, color: 0xffe060, intensity: 2, frame: 15, fadeIn: 0 });
      }
    }
    for (const L of this.lights) {
      if (L.t > 0) { L.t -= dt; L.l.intensity = L.i0 * Math.max(0, L.t / L.max); } else L.l.intensity = 0;
    }
    const sky = G.sky;
    if (sky) {
      const day = 1 - sky.nightFactor * 0.85;
      this.alpha.mat.uniforms.uLight.value.setRGB(day, day * 0.98, day * 0.95);
      this.alpha.mat.uniforms.uFogColor.value.copy(sky.fog.color);
    }
    this.alpha.update(dt); this.add.update(dt);
    this.shells.update(dt); this.shotShells.update(dt); this.chunks.update(dt);
    this.shake = Math.max(0, this.shake - dt * 2.5);
  }
}
