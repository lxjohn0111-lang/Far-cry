// Canvas-drawn alpha textures for foliage cards (palm fronds, leaves, ferns, flowers)
// and HUD/FX sprites.
import * as THREE from 'three';
import { mulberry32 } from '../core/math.js';

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function tex(c, srgb = true, repeat = false) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
const rgb = (r, g, b, a = 1) => `rgba(${r | 0},${g | 0},${b | 0},${a})`;

// Palm frond: rachis along x (0 -> 1), leaflets hanging to both sides.
export function palmFrondTexture() {
  const W = 512, H = 256, c = canvas(W, H), g = c.getContext('2d');
  const R = mulberry32(42);
  g.clearRect(0, 0, W, H);
  const cy = H / 2;
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < 46; i++) {
      const t = i / 46;
      const x0 = 14 + t * (W - 40);
      const len = (Math.sin(Math.min(1, t * 1.25) * Math.PI) * 0.85 + 0.15) * (H * 0.47) * (0.85 + R() * 0.2);
      const ang = side * (0.9 + R() * 0.25) + 0.35 * (t - 0.5);
      const x1 = x0 + Math.cos(ang) * len * 0.55 + len * 0.35, y1 = cy + Math.sin(ang) * len;
      const shade = 0.75 + R() * 0.35;
      const grd = g.createLinearGradient(x0, cy, x1, y1);
      grd.addColorStop(0, rgb(48 * shade, 92 * shade, 26 * shade));
      grd.addColorStop(0.7, rgb(78 * shade, 128 * shade, 38 * shade));
      grd.addColorStop(1, rgb(150 * shade, 150 * shade, 60 * shade));
      g.strokeStyle = grd;
      g.lineCap = 'round';
      const wdt = 5.5 * (1 - t * 0.5) + R() * 1.5;
      g.lineWidth = wdt;
      g.beginPath();
      g.moveTo(x0, cy);
      g.quadraticCurveTo((x0 + x1) / 2 + 6, (cy + y1) / 2 + side * 6, x1, y1);
      g.stroke();
      // midrib highlight
      g.strokeStyle = rgb(170, 190, 90, 0.35); g.lineWidth = 1;
      g.beginPath(); g.moveTo(x0, cy); g.quadraticCurveTo((x0 + x1) / 2 + 6, (cy + y1) / 2 + side * 6, x1, y1); g.stroke();
    }
  }
  g.strokeStyle = rgb(120, 110, 60); g.lineWidth = 6; g.lineCap = 'round';
  g.beginPath(); g.moveTo(0, cy); g.lineTo(W - 20, cy); g.stroke();
  g.strokeStyle = rgb(170, 160, 90); g.lineWidth = 2; g.beginPath(); g.moveTo(0, cy - 1); g.lineTo(W - 20, cy - 1); g.stroke();
  return tex(c);
}

// Broadleaf canopy card: a dense cluster of leaves, centered.
export function leafClusterTexture(seed = 7, hue = [60, 110, 40], flowers = null) {
  const W = 512, c = canvas(W, W), g = c.getContext('2d');
  const R = mulberry32(seed);
  for (let i = 0; i < 230; i++) {
    const a = R() * Math.PI * 2, r = Math.pow(R(), 0.6) * W * 0.42;
    const x = W / 2 + Math.cos(a) * r, y = W / 2 + Math.sin(a) * r * 0.9;
    const s = 16 + R() * 26, rot = R() * Math.PI * 2;
    const sh = 0.55 + R() * 0.6 * (1 - r / (W * 0.5)) + (y < W / 2 ? 0.15 : 0);
    g.save(); g.translate(x, y); g.rotate(rot);
    g.fillStyle = rgb(hue[0] * sh, hue[1] * sh, hue[2] * sh);
    g.beginPath(); g.ellipse(0, 0, s, s * 0.42, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = rgb(hue[0] * sh * 1.4, hue[1] * sh * 1.3, hue[2] * sh * 1.2, 0.5); g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(-s, 0); g.lineTo(s, 0); g.stroke();
    g.restore();
  }
  if (flowers) {
    for (let i = 0; i < 26; i++) {
      const a = R() * Math.PI * 2, r = Math.pow(R(), 0.5) * W * 0.38;
      const x = W / 2 + Math.cos(a) * r, y = W / 2 + Math.sin(a) * r;
      const s = 9 + R() * 7;
      for (let p = 0; p < 5; p++) {
        const pa = p / 5 * Math.PI * 2 + R();
        g.fillStyle = rgb(flowers[0] * (0.85 + R() * 0.2), flowers[1] * (0.85 + R() * 0.2), flowers[2]);
        g.beginPath(); g.ellipse(x + Math.cos(pa) * s * 0.6, y + Math.sin(pa) * s * 0.6, s * 0.7, s * 0.45, pa, 0, Math.PI * 2); g.fill();
      }
      g.fillStyle = rgb(250, 220, 90); g.beginPath(); g.arc(x, y, 2.5, 0, Math.PI * 2); g.fill();
    }
  }
  return tex(c);
}

export function fernTexture() {
  const W = 256, c = canvas(W, W), g = c.getContext('2d');
  const R = mulberry32(5);
  for (let f = 0; f < 9; f++) {
    const a = -Math.PI / 2 + (f / 8 - 0.5) * 2.6;
    const len = W * (0.38 + R() * 0.1);
    for (let i = 0; i < 26; i++) {
      const t = i / 26, px = W / 2 + Math.cos(a) * len * t, py = W * 0.95 + Math.sin(a) * len * t * 1.6;
      const ll = (1 - t) * 18 + 3;
      for (const s of [-1, 1]) {
        const la = a + s * 1.2;
        g.strokeStyle = rgb(50 + R() * 20, 100 + R() * 30, 30); g.lineWidth = 3 * (1 - t) + 1; g.lineCap = 'round';
        g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(la) * ll, py + Math.sin(la) * ll); g.stroke();
      }
    }
  }
  return tex(c);
}

// Soft radial sprite for particles. kind: 'smoke' | 'glow' | 'spark' | 'flash' | 'dust' | 'fire' | 'ring' | 'debris'
export function spriteAtlas() {
  // 4x4 atlas, 128px cells
  const C = 128, N = 4, c = canvas(C * N, C * N), g = c.getContext('2d');
  const R = mulberry32(99);
  const cell = (k, fn) => { const x = (k % N) * C, y = Math.floor(k / N) * C; g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, C, C); g.clip(); fn(); g.restore(); };
  // 0-3 smoke puffs
  for (let k = 0; k < 4; k++) cell(k, () => {
    for (let i = 0; i < 40; i++) {
      const a = R() * Math.PI * 2, r = R() * C * 0.25;
      const x = C / 2 + Math.cos(a) * r, y = C / 2 + Math.sin(a) * r, s = C * (0.12 + R() * 0.16);
      const grd = g.createRadialGradient(x, y, 0, x, y, s);
      const v = 200 + R() * 55;
      grd.addColorStop(0, rgb(v, v, v, 0.22)); grd.addColorStop(1, rgb(v, v, v, 0));
      g.fillStyle = grd; g.beginPath(); g.arc(x, y, s, 0, Math.PI * 2); g.fill();
    }
  });
  // 4 glow
  cell(4, () => { const grd = g.createRadialGradient(C / 2, C / 2, 0, C / 2, C / 2, C / 2); grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.25, 'rgba(255,255,255,0.6)'); grd.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = grd; g.fillRect(0, 0, C, C); });
  // 5 spark streak
  cell(5, () => { const grd = g.createLinearGradient(0, C / 2, C, C / 2); grd.addColorStop(0, 'rgba(255,255,255,0)'); grd.addColorStop(0.5, 'rgba(255,255,255,1)'); grd.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = grd; g.fillRect(0, C / 2 - 5, C, 10); const g2 = g.createRadialGradient(C / 2, C / 2, 0, C / 2, C / 2, 18); g2.addColorStop(0, 'rgba(255,255,255,1)'); g2.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = g2; g.fillRect(0, 0, C, C); });
  // 6 muzzle flash star
  cell(6, () => {
    g.translate(C / 2, C / 2);
    for (let i = 0; i < 7; i++) {
      g.rotate(Math.PI * 2 / 7 + R() * 0.3);
      const L = C * (0.3 + R() * 0.2);
      const grd = g.createLinearGradient(0, 0, L, 0); grd.addColorStop(0, 'rgba(255,255,230,1)'); grd.addColorStop(1, 'rgba(255,200,80,0)');
      g.fillStyle = grd; g.beginPath(); g.moveTo(0, -7); g.lineTo(L, 0); g.lineTo(0, 7); g.fill();
    }
    const grd = g.createRadialGradient(0, 0, 0, 0, 0, C * 0.25); grd.addColorStop(0, 'rgba(255,255,240,1)'); grd.addColorStop(1, 'rgba(255,180,60,0)');
    g.fillStyle = grd; g.beginPath(); g.arc(0, 0, C * 0.25, 0, Math.PI * 2); g.fill();
  });
  // 7 dust (soft brown)
  cell(7, () => { for (let i = 0; i < 25; i++) { const x = C / 2 + (R() - 0.5) * C * 0.5, y = C / 2 + (R() - 0.5) * C * 0.5, s = C * (0.1 + R() * 0.2); const grd = g.createRadialGradient(x, y, 0, x, y, s); grd.addColorStop(0, 'rgba(255,255,255,0.3)'); grd.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = grd; g.beginPath(); g.arc(x, y, s, 0, Math.PI * 2); g.fill(); } });
  // 8-11 fire flames
  for (let k = 8; k < 12; k++) cell(k, () => {
    for (let i = 0; i < 30; i++) {
      const x = C / 2 + (R() - 0.5) * C * 0.4, y = C * 0.6 + (R() - 0.5) * C * 0.35, s = C * (0.08 + R() * 0.18);
      const grd = g.createRadialGradient(x, y, 0, x, y, s);
      grd.addColorStop(0, 'rgba(255,240,200,0.5)'); grd.addColorStop(0.4, 'rgba(255,150,40,0.35)'); grd.addColorStop(1, 'rgba(200,40,0,0)');
      g.fillStyle = grd; g.beginPath(); g.arc(x, y, s, 0, Math.PI * 2); g.fill();
    }
  });
  // 12 ring (shockwave)
  cell(12, () => { g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 6; g.shadowColor = 'white'; g.shadowBlur = 12; g.beginPath(); g.arc(C / 2, C / 2, C * 0.4, 0, Math.PI * 2); g.stroke(); });
  // 13 debris chunk / leaf
  cell(13, () => { g.fillStyle = 'rgba(255,255,255,1)'; g.beginPath(); g.moveTo(C * 0.3, C * 0.2); g.lineTo(C * 0.8, C * 0.35); g.lineTo(C * 0.7, C * 0.8); g.lineTo(C * 0.25, C * 0.7); g.fill(); });
  // 14 water splash droplets
  cell(14, () => { for (let i = 0; i < 30; i++) { const x = C / 2 + (R() - 0.5) * C * 0.7, y = C / 2 + (R() - 0.5) * C * 0.7, s = 2 + R() * 6; g.fillStyle = 'rgba(255,255,255,0.8)'; g.beginPath(); g.arc(x, y, s, 0, Math.PI * 2); g.fill(); } });
  // 15 star (firework sparkle)
  cell(15, () => { g.translate(C / 2, C / 2); for (let i = 0; i < 4; i++) { g.rotate(Math.PI / 4); const grd = g.createLinearGradient(-C / 2, 0, C / 2, 0); grd.addColorStop(0, 'rgba(255,255,255,0)'); grd.addColorStop(0.5, 'rgba(255,255,255,1)'); grd.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = grd; g.fillRect(-C / 2, -2, C, 4); } const grd = g.createRadialGradient(0, 0, 0, 0, 0, 20); grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = grd; g.fillRect(-C / 2, -C / 2, C, C); });
  const t = tex(c, true);
  return t;
}

// Generic canvas texture helper for signs / posters / flags
export function textTexture(lines, opts = {}) {
  const W = opts.w || 512, H = opts.h || 128, c = canvas(W, H), g = c.getContext('2d');
  g.fillStyle = opts.bg || '#f2e6c8'; g.fillRect(0, 0, W, H);
  if (opts.border) { g.strokeStyle = opts.border; g.lineWidth = 10; g.strokeRect(8, 8, W - 16, H - 16); }
  g.fillStyle = opts.fg || '#1a1a1a';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const fs = opts.size || 64;
  lines.forEach((ln, i) => {
    g.font = `${opts.weight || 700} ${i === 0 ? fs : fs * 0.55}px Oswald, Impact, sans-serif`;
    g.fillText(ln, W / 2, H / 2 + (i - (lines.length - 1) / 2) * fs * 0.95);
  });
  if (opts.grunge !== false) {
    const R = mulberry32(W + H + lines.join('').length);
    for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(80,60,40,${R() * 0.12})`; g.fillRect(R() * W, R() * H, 1 + R() * 6, 1 + R() * 3); }
  }
  return tex(c);
}

export function canvasTexture(w, h, draw, srgb = true) { const c = canvas(w, h); draw(c.getContext('2d'), w, h); return tex(c, srgb); }
