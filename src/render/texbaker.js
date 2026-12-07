// Bakes procedural PBR materials on the GPU, reads them back and packs them into
// DataArrayTextures (albedo+roughness / normal+height).
import * as THREE from 'three';
import { NOISE_GLSL } from './glsl.js';

const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;

function makeFrag(layerCode) {
  return `precision highp float; varying vec2 vUv; uniform int mode; uniform float texel;
${NOISE_GLSL}
${layerCode}
void main(){
  vec3 col; float rough; float h;
  layer(vUv, col, rough, h);
  if (mode == 0) { gl_FragColor = vec4(clamp(col, 0., 1.), clamp(rough, 0.02, 1.)); return; }
  vec3 c2; float r2; float hx; float hy;
  layer(fract(vUv + vec2(texel, 0.)), c2, r2, hx);
  layer(fract(vUv + vec2(0., texel)), c2, r2, hy);
  float strength = NSTRENGTH;
  vec3 n = normalize(vec3((h - hx) * strength, (h - hy) * strength, 1.));
  gl_FragColor = vec4(n * .5 + .5, clamp(h, 0., 1.));
}`;
}

export class TexBaker {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  // layers: [{code, nstrength}] ; returns { albedo: DataArrayTexture, normal: DataArrayTexture }
  bakeArray(layers, size) {
    const r = this.renderer;
    const rt = new THREE.WebGLRenderTarget(size, size, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: false });
    const n = layers.length;
    const albedo = new Uint8Array(size * size * 4 * n);
    const normal = new Uint8Array(size * size * 4 * n);
    const buf = new Uint8Array(size * size * 4);
    const prevRT = r.getRenderTarget();
    const prevAuto = r.autoClear;
    r.autoClear = true;
    for (let li = 0; li < n; li++) {
      const L = layers[li];
      const mat = new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: makeFrag(L.code).replace('NSTRENGTH', (L.nstrength ?? 6).toFixed(3)),
        uniforms: { mode: { value: 0 }, texel: { value: 1 / size } },
        depthTest: false, depthWrite: false,
      });
      this.quad.material = mat;
      for (let mode = 0; mode < 2; mode++) {
        mat.uniforms.mode.value = mode;
        r.setRenderTarget(rt);
        r.render(this.scene, this.cam);
        r.readRenderTargetPixels(rt, 0, 0, size, size, buf);
        (mode === 0 ? albedo : normal).set(buf, li * size * size * 4);
      }
      mat.dispose();
    }
    r.setRenderTarget(prevRT);
    r.autoClear = prevAuto;
    rt.dispose();
    const mk = (data, srgb) => {
      const t = new THREE.DataArrayTexture(data, size, size, n);
      t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = true;
      t.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy());
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.needsUpdate = true;
      return t;
    };
    return { albedo: mk(albedo, true), normal: mk(normal, false), count: n };
  }

  // Single 2D texture straight from a shader (no readback) - for masks/foliage etc.
  bake2D(code, size, opts = {}) {
    const r = this.renderer;
    const rt = new THREE.WebGLRenderTarget(size, size, {
      type: THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
      wrapS: opts.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping, wrapT: opts.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping,
    });
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: `precision highp float; varying vec2 vUv; ${NOISE_GLSL}\n${code}`,
      depthTest: false, depthWrite: false,
    });
    this.quad.material = mat;
    const prev = r.getRenderTarget();
    r.setRenderTarget(rt); r.render(this.scene, this.cam); r.setRenderTarget(prev);
    mat.dispose();
    rt.texture.colorSpace = opts.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    return rt.texture;
  }
}
