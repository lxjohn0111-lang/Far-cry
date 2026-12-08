// Procedural first-person weapon models. Every gun is assembled from bevelled
// side-profile extrusions, rounded boxes and lathed cylinders, with named moving
// parts (slides, hammers, cylinders, levers, bolts, drums...) that the animation
// scripts drive. Local frame: muzzle -Z, top +Y, right +X, origin = right-hand grip.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { canvasTexture } from '../render/foliagetex.js';
import { mulberry32 } from '../core/math.js';

let MAT = null;
export function gunMaterials() {
  if (MAT) return MAT;
  const R = mulberry32(5);
  const wood = (base, dark, light) => {
    const map = canvasTexture(512, 512, (g, w, h) => {
      g.fillStyle = base; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 260; i++) {
        const y0 = R() * h, amp = 4 + R() * 14, f = 0.004 + R() * 0.01, ph = R() * 6;
        g.strokeStyle = R() < 0.6 ? dark : light; g.globalAlpha = 0.08 + R() * 0.22; g.lineWidth = 0.6 + R() * 2.4;
        g.beginPath();
        for (let x = 0; x <= w; x += 8) { const y = y0 + Math.sin(x * f + ph) * amp + Math.sin(x * f * 3.7 + ph) * amp * 0.3; x ? g.lineTo(x, y) : g.moveTo(x, y); }
        g.stroke();
      }
      g.globalAlpha = 1;
      for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(20,8,2,${0.05 + R() * 0.08})`; g.beginPath(); g.ellipse(R() * w, R() * h, 2 + R() * 12, 1 + R() * 3, 0, 0, 6.28); g.fill(); }
    });
    map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(5, 5);
    return map;
  };
  const walnut = wood('#5b2c14', '#2a1006', '#8a4a22');
  const maple = wood('#8a5426', '#4a2a10', '#b07a40');
  const checker = canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#202020'; g.lineWidth = 2.2;
    for (let i = -w; i < w * 2; i += 8) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke(); g.beginPath(); g.moveTo(i, h); g.lineTo(i + h, 0); g.stroke(); }
  }, false);
  checker.wrapS = checker.wrapT = THREE.RepeatWrapping; checker.repeat.set(40, 40);
  const engrave = canvasTexture(512, 256, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, w, h); grd.addColorStop(0, '#d8d8d4'); grd.addColorStop(1, '#a8a8a4');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(40,36,30,0.75)'; g.lineWidth = 1.6;
    for (let i = 0; i < 46; i++) {
      const cx = R() * w, cy = R() * h, r0 = 6 + R() * 18, turns = 1.5 + R() * 1.5, dir = R() < 0.5 ? 1 : -1;
      g.beginPath();
      for (let t = 0; t < turns * 6.28; t += 0.2) { const r = r0 * (1 - t / (turns * 6.28 + 1)); const x = cx + Math.cos(t * dir) * r, y = cy + Math.sin(t * dir) * r; t ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.stroke();
      for (let k = 0; k < 3; k++) { const a = R() * 6.28; g.beginPath(); g.ellipse(cx + Math.cos(a) * r0 * 1.4, cy + Math.sin(a) * r0 * 1.4, r0 * 0.5, r0 * 0.18, a, 0, 6.28); g.stroke(); }
    }
    g.strokeStyle = 'rgba(30,26,20,0.9)'; g.lineWidth = 3; g.strokeRect(6, 6, w - 12, h - 12);
  });
  engrave.wrapS = engrave.wrapT = THREE.RepeatWrapping; engrave.repeat.set(9, 9);
  const fabric = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#2c2d33'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) { g.fillStyle = `rgba(${y % 4 ? 255 : 0},${y % 4 ? 255 : 0},${y % 4 ? 255 : 0},0.025)`; g.fillRect(0, y, w, 1); }
    for (let x = 0; x < w; x += 32) { g.fillStyle = 'rgba(190,190,200,0.18)'; g.fillRect(x, 0, 1.2, h); }
    for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(255,255,255,${R() * 0.03})`; g.fillRect(R() * w, R() * h, 1, 2); }
  });
  fabric.wrapS = fabric.wrapT = THREE.RepeatWrapping; fabric.repeat.set(3, 3);
  const weave = canvasTexture(64, 64, (g, w, h) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = ((x >> 1) + (y >> 1)) % 2 ? 150 : 100; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, 1, 1); }
  }, false);
  weave.wrapS = weave.wrapT = THREE.RepeatWrapping; weave.repeat.set(30, 30);
  // sun-tanned skin: blotchy warm/cool variation + pores for the bump channel
  const skinTex = canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) { const r = 6 + R() * 18; const warm = R() < 0.55; g.fillStyle = warm ? `rgba(200,110,90,${0.05 + R() * 0.06})` : `rgba(120,110,90,${0.04 + R() * 0.05})`; g.beginPath(); g.arc(R() * w, R() * h, r, 0, 6.28); g.fill(); }
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(110,60,40,${R() * 0.12})`; g.fillRect(R() * w, R() * h, 1, 1); }
  });
  skinTex.wrapS = skinTex.wrapT = THREE.RepeatWrapping; skinTex.repeat.set(2, 2);
  const pores = canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1600; i++) { const v = 90 + R() * 30 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(R() * w, R() * h, 1, 1); }
    for (let i = 0; i < 40; i++) { g.strokeStyle = 'rgba(100,100,100,0.5)'; g.lineWidth = 0.6; const y = R() * h; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + R() * 6 - 3, w * 0.6, y + R() * 6 - 3, w, y); g.stroke(); }
  }, false);
  pores.wrapS = pores.wrapT = THREE.RepeatWrapping; pores.repeat.set(5, 5);
  const paper = canvasTexture(512, 256, (g, w, h) => {
    g.fillStyle = '#b3202c'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 64) { g.fillStyle = '#e8c27a'; g.fillRect(x, 0, 14, h); }
    g.fillStyle = '#f4e9d0'; g.font = '700 54px Oswald, Impact, sans-serif'; g.textAlign = 'center';
    g.save(); g.translate(w / 2, h / 2 + 18); g.fillText('★ FESTA ★', 0, 0); g.restore();
    for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(255,240,200,0.5)'; const x = R() * w, y = R() * h; g.beginPath(); g.arc(x, y, 1.5 + R() * 2, 0, 6.28); g.fill(); }
  });
  paper.wrapS = paper.wrapT = THREE.RepeatWrapping;
  MAT = {
    steel: new THREE.MeshPhysicalMaterial({ color: 0x2b2e34, metalness: 1, roughness: 0.32, clearcoat: 0.4, clearcoatRoughness: 0.25 }),
    steelDark: new THREE.MeshStandardMaterial({ color: 0x17181b, metalness: 0.9, roughness: 0.45 }),
    parkerized: new THREE.MeshStandardMaterial({ color: 0x3a3c38, metalness: 0.7, roughness: 0.62 }),
    chrome: new THREE.MeshPhysicalMaterial({ color: 0xd8d8d8, metalness: 1, roughness: 0.14, clearcoat: 0.6 }),
    engraved: new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: engrave, metalness: 1, roughness: 0.24, clearcoat: 0.5, bumpMap: engrave, bumpScale: 0.6 }),
    gold: new THREE.MeshPhysicalMaterial({ color: 0xe0b050, metalness: 1, roughness: 0.22, clearcoat: 0.5 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xc9a04a, metalness: 1, roughness: 0.3 }),
    wood: new THREE.MeshPhysicalMaterial({ map: walnut, roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.2, bumpMap: walnut, bumpScale: 0.3 }),
    woodLight: new THREE.MeshPhysicalMaterial({ map: maple, roughness: 0.5, clearcoat: 0.5, clearcoatRoughness: 0.3 }),
    gripCheck: new THREE.MeshPhysicalMaterial({ map: walnut, roughness: 0.6, bumpMap: checker, bumpScale: 1.5, clearcoat: 0.3 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.9, bumpMap: checker, bumpScale: 1 }),
    paper: new THREE.MeshStandardMaterial({ map: paper, roughness: 0.75 }),
    red: new THREE.MeshStandardMaterial({ color: 0xa82828, roughness: 0.45 }),
    shellRed: new THREE.MeshStandardMaterial({ color: 0xa31f22, roughness: 0.4 }),
    string: new THREE.MeshStandardMaterial({ color: 0xe8e0c8, roughness: 0.8 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x223344, metalness: 0.2, roughness: 0.05, transmission: 0, clearcoat: 1, emissive: 0x081420 }),
    sight: new THREE.MeshBasicMaterial({ color: 0xffd060 }),
    sightRed: new THREE.MeshBasicMaterial({ color: 0xff3030 }),
    leather: new THREE.MeshStandardMaterial({ color: 0x3a2214, roughness: 0.7 }),
    feather: new THREE.MeshStandardMaterial({ color: 0xc83040, roughness: 0.8, side: THREE.DoubleSide }),
    // character / arm materials
    skin: new THREE.MeshPhysicalMaterial({ color: 0xa8714f, map: skinTex, bumpMap: pores, bumpScale: 0.35, roughness: 0.58, sheen: 0.25, sheenColor: new THREE.Color(0xc8785a), sheenRoughness: 0.6 }),
    nail: new THREE.MeshPhysicalMaterial({ color: 0xd8b0a0, roughness: 0.3, clearcoat: 0.6 }),
    jacket: new THREE.MeshPhysicalMaterial({ map: fabric, roughness: 0.85, sheen: 1, sheenColor: new THREE.Color(0x8a8aa0), sheenRoughness: 0.7, bumpMap: weave, bumpScale: 0.5, side: THREE.DoubleSide }), // double-sided: a sleeve cut by the near plane shows its lining, not a hole
    shirt: new THREE.MeshPhysicalMaterial({ color: 0xe4e0d7, roughness: 0.8, specularIntensity: 0.4, sheen: 0.3, sheenColor: new THREE.Color(0xc8c4bc), bumpMap: weave, bumpScale: 0.3 }),
    bandage: new THREE.MeshStandardMaterial({ color: 0xf0ebe0, roughness: 0.95, bumpMap: weave, bumpScale: 1.2, side: THREE.DoubleSide }),
    dart: new THREE.MeshStandardMaterial({ color: 0x8a6a3a, roughness: 0.6 }),
  };
  MAT.textures = { walnut, maple, paper };
  return MAT;
}

// ---- geometry helpers ------------------------------------------------------
export const rbox = (w, h, d, r = 0.003, s = 2) => new RoundedBoxGeometry(w, h, d, s, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4));
export function cylZ(r1, r2, len, seg = 20, open = false) { const g = new THREE.CylinderGeometry(r1, r2, len, seg, 1, open); g.rotateX(-Math.PI / 2); return g; }
export function cylX(r1, r2, len, seg = 20) { const g = new THREE.CylinderGeometry(r1, r2, len, seg); g.rotateZ(Math.PI / 2); return g; }
// Side-profile extrusion. pts = [[z, y], ...] in the weapon's side plane, width along X.
export function profile(pts, width, bevel = 0.003, curveSeg = 3) {
  const s = new THREE.Shape();
  pts.forEach(([z, y], i) => i ? s.lineTo(-z, y) : s.moveTo(-z, y));
  const g = new THREE.ExtrudeGeometry(s, { depth: width, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: curveSeg, curveSegments: 6 });
  g.rotateY(Math.PI / 2);
  g.translate(-width / 2, 0, 0);
  g.computeVertexNormals();
  return g;
}
// lathe around Z axis: pts = [[radius, z], ...]
export function lathe(pts, seg = 24) {
  const g = new THREE.LatheGeometry(pts.map(([r, z]) => new THREE.Vector2(r, z)), seg);
  g.rotateX(-Math.PI / 2); // lathe Y -> -Z
  return g;
}
function add(parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
  parent.add(m); return m;
}
function pivot(parent, name, x = 0, y = 0, z = 0) { const o = new THREE.Group(); o.name = name; o.position.set(x, y, z); parent.add(o); return o; }

// Cartridge helper
function round(parent, M, x, y, z, len = 0.03, r = 0.0048, shot = false) {
  const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g);
  if (shot) {
    add(g, cylZ(r, r, len * 0.75, 12), M.shellRed, 0, 0, -len * 0.375 - len * 0.25);
    add(g, cylZ(r * 1.05, r * 1.05, len * 0.25, 12), M.brass, 0, 0, -len * 0.125);
    add(g, cylZ(r * 1.18, r * 1.18, 0.002, 12), M.brass, 0, 0, 0);
  } else {
    add(g, cylZ(r, r, len * 0.68, 10), M.brass, 0, 0, -len * 0.34);
    add(g, lathe([[0.0001, -len], [r * 0.55, -len * 0.92], [r * 0.95, -len * 0.75], [r, -len * 0.68]], 10), M.gold, 0, 0, 0);
    add(g, cylZ(r * 1.1, r * 1.1, 0.0015, 10), M.brass, 0, 0, 0);
  }
  return g;
}

// ---- weapon builders ---------------------------------------------------------
const B = {};

B.pistol = (M) => {
  const root = new THREE.Group(); const P = {};
  // frame + grip (side profile)
  add(root, profile([[0.03, 0.012], [-0.115, 0.012], [-0.115, 0.0], [-0.06, -0.004], [-0.052, -0.03], [-0.03, -0.038], [-0.014, -0.032], [-0.012, -0.006], [0.0, -0.006], [-0.006, -0.11], [0.04, -0.112], [0.043, -0.006], [0.046, 0.004]], 0.026, 0.0025), M.steel);
  // trigger guard hole fake: dark inset
  add(root, profile([[-0.016, -0.009], [-0.048, -0.009], [-0.046, -0.026], [-0.03, -0.031], [-0.017, -0.027]], 0.03, 0.001), M.steelDark);
  // grip panels (wood with gold medallion)
  for (const s of [-1, 1]) {
    add(root, profile([[-0.003, -0.012], [-0.006, -0.1], [0.036, -0.102], [0.039, -0.012]], 0.004, 0.0015), M.gripCheck, s * 0.0145);
    add(root, cylX(0.0055, 0.0055, 0.002, 16), M.gold, s * 0.0175, -0.055, 0.017);
  }
  // slide
  const slide = pivot(root, 'slide', 0, 0.026, 0);
  add(slide, rbox(0.027, 0.03, 0.2, 0.003), M.steel, 0, 0, -0.062);
  for (let i = 0; i < 7; i++) add(slide, new THREE.BoxGeometry(0.0285, 0.022, 0.0018), M.steelDark, 0, -0.002, 0.012 + i * 0.0045 - 0.004);
  add(slide, new THREE.BoxGeometry(0.012, 0.012, 0.038), M.steelDark, 0.012, 0.009, -0.03); // ejection port
  add(slide, rbox(0.004, 0.006, 0.006, 0.001), M.steelDark, 0, 0.018, -0.158); // front sight
  add(slide, new THREE.BoxGeometry(0.0016, 0.0016, 0.001), M.sight, 0, 0.02, -0.1612);
  add(slide, rbox(0.014, 0.006, 0.008, 0.001), M.steelDark, 0, 0.018, 0.026); // rear sight
  for (const s of [-1, 1]) add(slide, new THREE.BoxGeometry(0.0016, 0.0016, 0.001), M.sight, s * 0.004, 0.02, 0.0215);
  add(root, cylZ(0.0065, 0.0065, 0.012, 16), M.chrome, 0, 0.022, -0.163); // barrel bushing
  add(root, cylZ(0.0045, 0.0045, 0.013, 12), M.steelDark, 0, 0.022, -0.164);
  // hammer
  const hammer = pivot(root, 'hammer', 0, 0.016, 0.034);
  add(hammer, profile([[0, 0], [0.003, 0.02], [0.012, 0.024], [0.014, 0.018], [0.006, 0.0]], 0.007, 0.001), M.steelDark);
  // trigger
  const trig = pivot(root, 'trigger', 0, -0.006, -0.028);
  add(trig, profile([[0, 0], [-0.004, -0.016], [0.001, -0.017], [0.004, -0.001]], 0.006, 0.0008), M.chrome);
  // magazine
  const mag = pivot(root, 'mag', 0, -0.006, 0.019);
  add(mag, new THREE.BoxGeometry(0.02, 0.1, 0.03), M.steelDark, 0, -0.05, -0.0, 0.12);
  add(mag, rbox(0.026, 0.008, 0.038, 0.002), M.steelDark, 0, -0.106, 0.006, 0.12);
  round(mag, M, 0, -0.002, 0.006, 0.028, 0.0045).rotation.x = 0.12;
  Object.assign(P, { slide, hammer, trigger: trig, mag });
  return { root, parts: P, muzzle: new THREE.Vector3(0, 0.022, -0.172), eject: new THREE.Vector3(0.018, 0.036, -0.03), sightY: 0.047 };
};

B.revolver = (M) => {
  const root = new THREE.Group(); const P = {};
  // frame
  add(root, profile([[0.04, 0.03], [-0.04, 0.03], [-0.046, 0.012], [-0.046, -0.002], [-0.03, -0.006], [-0.02, -0.03], [-0.005, -0.034], [0.004, -0.01], [0.014, -0.004], [0.04, 0.006]], 0.028, 0.003), M.chrome);
  add(root, profile([[-0.01, -0.008], [-0.036, -0.008], [-0.032, -0.026], [-0.02, -0.03], [-0.008, -0.026]], 0.032, 0.001), M.steelDark);
  // grip (rounded wooden birdshead)
  add(root, profile([[0.006, -0.004], [0.002, -0.05], [-0.002, -0.09], [0.012, -0.108], [0.04, -0.104], [0.05, -0.07], [0.044, 0.006]], 0.032, 0.006, 5), M.wood);
  add(root, cylX(0.005, 0.005, 0.036, 16), M.gold, 0, -0.06, 0.024);
  // barrel with top rib & ejector shroud
  add(root, cylZ(0.0082, 0.0082, 0.125, 24), M.chrome, 0, 0.021, -0.1);
  add(root, rbox(0.006, 0.008, 0.125, 0.002), M.chrome, 0, 0.03, -0.1);
  add(root, rbox(0.004, 0.012, 0.008, 0.001), M.chrome, 0, 0.036, -0.158);
  add(root, new THREE.BoxGeometry(0.0016, 0.0016, 0.001), M.sight, 0, 0.041, -0.1625);
  add(root, cylZ(0.0045, 0.0045, 0.0128, 12), M.steelDark, 0, 0.021, -0.1626);
  // crane + cylinder (swings out to the left)
  const crane = pivot(root, 'crane', -0.008, 0.004, -0.04);
  const cyl = pivot(crane, 'cylinder', 0.008, 0.012, 0.022);
  const cg = lathe([[0.0001, 0.02], [0.016, 0.02], [0.0175, 0.017], [0.0175, -0.017], [0.016, -0.02], [0.0001, -0.02]], 30);
  add(cyl, cg, M.chrome);
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2;
    add(cyl, new THREE.BoxGeometry(0.004, 0.004, 0.03), M.steelDark, Math.cos(a) * 0.0178, Math.sin(a) * 0.0178, 0, 0, 0, a); // flutes
  }
  const rounds = pivot(cyl, 'rounds', 0, 0, 0);
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + Math.PI / 6; round(rounds, M, Math.cos(a) * 0.0105, Math.sin(a) * 0.0105, 0.0205, 0.03, 0.0042); }
  add(crane, cylZ(0.0025, 0.0025, 0.05, 8), M.chrome, 0.008, 0.012, -0.022); // ejector rod
  // hammer
  const hammer = pivot(root, 'hammer', 0, 0.026, 0.038);
  add(hammer, profile([[0, 0], [0.006, 0.018], [0.018, 0.024], [0.02, 0.016], [0.008, -0.004]], 0.007, 0.0012), M.steel);
  const trig = pivot(root, 'trigger', 0, -0.006, -0.02);
  add(trig, profile([[0, 0], [-0.006, -0.016], [-0.001, -0.019], [0.004, -0.001]], 0.006, 0.0008), M.gold);
  add(root, new THREE.BoxGeometry(0.003, 0.004, 0.008), M.steelDark, 0, 0.035, 0.024); // rear notch
  Object.assign(P, { crane, cylinder: cyl, rounds, hammer, trigger: trig });
  return { root, parts: P, muzzle: new THREE.Vector3(0, 0.021, -0.165), eject: new THREE.Vector3(0, 0.02, 0.01), sightY: 0.041 };
};

B.lupara = (M) => {
  const root = new THREE.Group(); const P = {};
  // stock: sawn-off pistol grip in walnut
  add(root, profile([[0.0, 0.018], [0.04, 0.008], [0.1, -0.024], [0.13, -0.075], [0.105, -0.1], [0.075, -0.09], [0.035, -0.045], [0.012, -0.03], [0.0, -0.006]], 0.034, 0.006, 5), M.gripCheck);
  // engraved receiver
  add(root, rbox(0.044, 0.044, 0.072, 0.006), M.engraved, 0, 0.012, -0.03);
  // trigger guard + double triggers
  add(root, new THREE.TorusGeometry(0.016, 0.0028, 8, 20, Math.PI), M.engraved, 0, -0.012, -0.012, 0, Math.PI / 2, Math.PI);
  const trig = pivot(root, 'trigger', 0, -0.009, -0.02);
  add(trig, profile([[0, 0], [-0.003, -0.014], [0.002, -0.015], [0.004, 0]], 0.005, 0.0007), M.gold, -0.004);
  add(trig, profile([[0.008, 0], [0.005, -0.013], [0.01, -0.014], [0.012, 0]], 0.005, 0.0007), M.gold, 0.004);
  // external hammers
  const hamL = pivot(root, 'hammerL', -0.012, 0.03, 0.004), hamR = pivot(root, 'hammerR', 0.012, 0.03, 0.004);
  for (const h of [hamL, hamR]) { add(h, profile([[0, 0], [0.002, 0.016], [0.01, 0.026], [0.018, 0.026], [0.016, 0.02], [0.008, 0.014], [0.006, -0.002]], 0.006, 0.001), M.engraved); }
  // barrel group pivots at the front of the receiver
  const barrels = pivot(root, 'barrels', 0, -0.002, -0.066);
  for (const s of [-1, 1]) {
    add(barrels, cylZ(0.0118, 0.0112, 0.36, 24), M.steel, s * 0.0118, 0.024, -0.18);
    add(barrels, cylZ(0.0082, 0.0082, 0.004, 20), M.steelDark, s * 0.0118, 0.024, -0.3605);
  }
  add(barrels, rbox(0.01, 0.008, 0.35, 0.002), M.steel, 0, 0.037, -0.18); // rib
  add(barrels, new THREE.SphereGeometry(0.0022, 8, 6), M.gold, 0, 0.042, -0.352); // bead sight
  add(barrels, rbox(0.04, 0.022, 0.13, 0.008), M.wood, 0, 0.004, -0.13); // forend
  add(barrels, rbox(0.044, 0.016, 0.02, 0.003), M.engraved, 0, 0.016, -0.006); // breech face
  // shells (visible in chambers when broken open)
  const shells = pivot(barrels, 'shells', 0, 0, 0);
  for (const s of [-1, 1]) round(shells, M, s * 0.0118, 0.024, 0.006, 0.066, 0.0098, true).rotation.y = 0;
  Object.assign(P, { barrels, shells, hammerL: hamL, hammerR: hamR, trigger: trig });
  return { root, parts: P, muzzle: new THREE.Vector3(0, 0.022, -0.43), eject: new THREE.Vector3(0, 0.03, -0.06), sightY: 0.044 };
};

B.smg = (M) => {
  const root = new THREE.Group(); const P = {};
  // receiver tube
  add(root, rbox(0.032, 0.04, 0.22, 0.006), M.parkerized, 0, 0.022, -0.07);
  // finned barrel + compensator
  add(root, cylZ(0.009, 0.009, 0.2, 16), M.steel, 0, 0.026, -0.27);
  for (let i = 0; i < 10; i++) add(root, cylZ(0.0145, 0.0145, 0.005, 16), M.steel, 0, 0.026, -0.19 - i * 0.012);
  add(root, rbox(0.022, 0.024, 0.04, 0.004), M.steel, 0, 0.028, -0.38);
  add(root, rbox(0.004, 0.014, 0.006, 0.001), M.steelDark, 0, 0.045, -0.385);
  add(root, rbox(0.012, 0.014, 0.012, 0.002), M.steelDark, 0, 0.046, 0.025);
  // rear pistol grip (wood) + trigger guard
  add(root, profile([[0.012, 0.0], [0.0, -0.06], [-0.004, -0.1], [0.03, -0.104], [0.036, -0.06], [0.04, 0.0]], 0.03, 0.005, 4), M.wood);
  add(root, new THREE.TorusGeometry(0.017, 0.003, 8, 20, Math.PI), M.parkerized, 0, 0.0, -0.018, 0, Math.PI / 2, Math.PI);
  const trig = pivot(root, 'trigger', 0, 0.0, -0.025);
  add(trig, profile([[0, 0], [-0.004, -0.016], [0.001, -0.017], [0.004, 0]], 0.006, 0.0008), M.steelDark);
  // butt stock
  add(root, profile([[0.03, 0.012], [0.08, 0.0], [0.3, -0.016], [0.31, -0.092], [0.28, -0.102], [0.12, -0.04], [0.04, -0.01]], 0.036, 0.006, 4), M.wood); // dropped comb: below the sight line
  add(root, rbox(0.04, 0.084, 0.012, 0.003), M.rubber, 0, -0.058, 0.31);
  // vertical foregrip
  add(root, profile([[-0.16, 0.0], [-0.17, -0.09], [-0.135, -0.094], [-0.13, 0.0]], 0.03, 0.006, 4), M.wood);
  // drum magazine
  const drum = pivot(root, 'drum', 0, -0.03, -0.075);
  add(drum, cylX(0.062, 0.062, 0.04, 36), M.parkerized, 0, -0.05, 0);
  add(drum, cylX(0.05, 0.05, 0.044, 28), M.steelDark, 0, -0.05, 0);
  add(drum, cylX(0.012, 0.012, 0.05, 16), M.chrome, 0, -0.05, 0);
  add(drum, new THREE.BoxGeometry(0.024, 0.03, 0.04), M.parkerized, 0, 0.0, 0);
  const key = pivot(drum, 'key', 0.028, -0.05, 0);
  add(key, rbox(0.004, 0.006, 0.03, 0.002), M.chrome, 0, 0, 0.0);
  // charging handle on top
  const bolt = pivot(root, 'bolt', 0, 0.045, -0.02);
  add(bolt, cylY(0.006, 0.006, 0.014), M.chrome, 0, 0.004, 0);
  add(bolt, new THREE.SphereGeometry(0.008, 12, 8), M.chrome, 0, 0.012, 0);
  Object.assign(P, { drum, bolt, trigger: trig, key });
  return { root, parts: P, muzzle: new THREE.Vector3(0, 0.028, -0.405), eject: new THREE.Vector3(0.02, 0.03, -0.04), sightY: 0.052 };
};
function cylY(r1, r2, len, seg = 12) { return new THREE.CylinderGeometry(r1, r2, len, seg); }

B.carbine = (M) => {
  const root = new THREE.Group(); const P = {};
  add(root, profile([[0.012, 0.042], [-0.12, 0.042], [-0.12, 0.004], [-0.04, 0.0], [-0.03, -0.008], [0.0, -0.008], [0.012, 0.004]], 0.03, 0.003), M.brass); // receiver
  for (const s of [-1, 1]) add(root, rbox(0.002, 0.026, 0.07, 0.001), M.engraved, s * 0.0158, 0.022, -0.06);
  add(root, cylZ(0.0105, 0.0095, 0.48, 20), M.steel, 0, 0.03, -0.36);           // barrel
  add(root, cylZ(0.0085, 0.0085, 0.42, 16), M.steel, 0, 0.011, -0.33);           // tube magazine
  add(root, cylZ(0.0115, 0.0115, 0.012, 16), M.steel, 0, 0.022, -0.54);           // barrel band
  add(root, rbox(0.004, 0.012, 0.006, 0.001), M.brass, 0, 0.044, -0.585);
  add(root, rbox(0.014, 0.008, 0.012, 0.001), M.steelDark, 0, 0.044, -0.16);
  add(root, rbox(0.036, 0.03, 0.22, 0.01), M.woodLight, 0, 0.016, -0.24);          // forend
  // stock
  add(root, profile([[0.012, 0.03], [0.055, 0.016], [0.32, -0.008], [0.33, -0.112], [0.3, -0.124], [0.12, -0.056], [0.04, -0.038], [0.012, -0.012]], 0.036, 0.007, 5), M.woodLight); // dropped comb: clears the sight line when aiming
  add(root, rbox(0.04, 0.116, 0.01, 0.004), M.brass, 0, -0.065, 0.333, 0.1);
  // loading gate (right side)
  add(root, rbox(0.002, 0.012, 0.024, 0.001), M.steelDark, 0.0158, 0.012, -0.05);
  // lever (pivots at front-bottom of the receiver)
  const lever = pivot(root, 'lever', 0, -0.006, -0.03);
  add(lever, profile([[0.0, 0.004], [0.04, 0.006], [0.06, -0.012], [0.055, -0.07], [0.03, -0.076], [0.0, -0.05], [0.0, -0.04], [0.026, -0.06], [0.044, -0.056], [0.046, -0.014], [0.012, -0.008], [-0.006, -0.006]], 0.008, 0.0018), M.steel);
  const hammer = pivot(root, 'hammer', 0, 0.034, 0.012);
  add(hammer, profile([[0, 0], [0.004, 0.02], [0.016, 0.026], [0.018, 0.02], [0.008, -0.002]], 0.007, 0.001), M.steel);
  const trig = pivot(root, 'trigger', 0, -0.008, -0.01);
  add(trig, profile([[0, 0], [-0.003, -0.014], [0.002, -0.015], [0.004, 0]], 0.005, 0.0007), M.gold);
  const bolt = pivot(root, 'bolt', 0, 0.032, -0.07);
  add(bolt, rbox(0.012, 0.012, 0.05, 0.002), M.chrome);
  Object.assign(P, { lever, hammer, trigger: trig, bolt });
  return { root, parts: P, muzzle: new THREE.Vector3(0, 0.03, -0.6), eject: new THREE.Vector3(0, 0.05, -0.07), sightY: 0.049 };
};

B.sniper = (M) => {
  const root = new THREE.Group(); const P = {};
  add(root, rbox(0.03, 0.03, 0.17, 0.006), M.steel, 0, 0.026, -0.08);              // receiver
  add(root, cylZ(0.012, 0.009, 0.62, 20), M.steel, 0, 0.026, -0.47);               // barrel
  add(root, rbox(0.02, 0.022, 0.05, 0.004), M.steel, 0, 0.026, -0.79);             // muzzle brake
  for (let i = 0; i < 3; i++) add(root, new THREE.BoxGeometry(0.024, 0.006, 0.006), M.steelDark, 0, 0.026, -0.775 - i * 0.012);
  // stock (walnut, cheek riser)
  add(root, profile([[-0.42, 0.024], [-0.04, 0.02], [0.012, 0.018], [0.06, 0.028], [0.34, 0.03], [0.35, -0.11], [0.32, -0.122], [0.13, -0.06], [0.05, -0.05], [0.03, -0.012], [-0.05, -0.012], [-0.42, 0.0]], 0.04, 0.007, 5), M.wood);
  add(root, rbox(0.044, 0.13, 0.014, 0.005), M.rubber, 0, -0.04, 0.35, 0.08);
  add(root, rbox(0.034, 0.012, 0.012, 0.003), M.steelDark, 0, -0.02, -0.39);
  // scope
  const scope = pivot(root, 'scope', 0, 0.072, -0.08);
  add(scope, cylZ(0.0135, 0.0135, 0.2, 24), M.steelDark);
  add(scope, lathe([[0.0135, -0.1], [0.022, -0.13], [0.022, -0.16], [0.0, -0.16]], 28), M.steelDark);
  add(scope, lathe([[0.0, 0.16], [0.018, 0.16], [0.018, 0.13], [0.0135, 0.1]], 28), M.steelDark);
  add(scope, cylZ(0.0205, 0.0205, 0.001, 28), M.glass, 0, 0, -0.159);
  add(scope, cylZ(0.0165, 0.0165, 0.001, 28), M.glass, 0, 0, 0.159);
  add(scope, cylY(0.008, 0.008, 0.016), M.steelDark, 0, 0.018, -0.02);
  add(scope, cylX(0.008, 0.008, 0.016), M.steelDark, 0.018, 0, -0.02);
  for (const z of [-0.06, 0.05]) add(root, rbox(0.012, 0.03, 0.014, 0.002), M.steelDark, 0, 0.05, -0.08 + z);
  // bolt (rotate + slide)
  const bolt = pivot(root, 'bolt', 0.0, 0.026, 0.0);
  add(bolt, cylZ(0.0085, 0.0085, 0.09, 16), M.chrome, 0, 0, -0.04);
  const handle = pivot(bolt, 'handle', 0, 0, 0.0);
  add(handle, cylX(0.0035, 0.0035, 0.04, 8), M.chrome, 0.022, 0, 0);
  add(handle, new THREE.SphereGeometry(0.0075, 14, 10), M.steelDark, 0.042, 0, 0);
  const trig = pivot(root, 'trigger', 0, -0.01, -0.03);
  add(trig, profile([[0, 0], [-0.003, -0.014], [0.002, -0.015], [0.004, 0]], 0.005, 0.0007), M.gold);
  add(root, new THREE.TorusGeometry(0.016, 0.0025, 8, 20, Math.PI), M.steelDark, 0, -0.012, -0.025, 0, Math.PI / 2, Math.PI);
  const round1 = round(root, M, 0, 0.026, -0.05, 0.055, 0.0055); round1.name = 'round';
  Object.assign(P, { bolt, handle, trigger: trig, round: round1 });
  return { root, parts: P, muzzle: new THREE.Vector3(0, 0.026, -0.82), eject: new THREE.Vector3(0.02, 0.04, -0.05), sightY: 0.072 };
};

B.crossbow = (M) => {
  const root = new THREE.Group(); const P = {};
  add(root, profile([[0.03, 0.03], [-0.36, 0.03], [-0.38, 0.012], [-0.06, 0.0], [-0.04, -0.012], [0.0, -0.012], [0.03, 0.0]], 0.034, 0.005, 4), M.woodLight); // tiller
  add(root, profile([[0.0, 0.0], [-0.006, -0.08], [0.028, -0.086], [0.038, 0.0]], 0.03, 0.006, 4), M.woodLight);    // grip
  add(root, profile([[0.03, 0.022], [0.08, 0.006], [0.26, -0.006], [0.27, -0.082], [0.24, -0.092], [0.1, -0.026], [0.04, -0.01]], 0.034, 0.006, 4), M.woodLight); // stock (dropped comb)
  add(root, rbox(0.012, 0.004, 0.36, 0.001), M.brass, 0, 0.034, -0.18); // rail
  // prod (limbs) with riser
  add(root, rbox(0.05, 0.03, 0.03, 0.006), M.steelDark, 0, 0.026, -0.37);
  const limbs = [];
  for (const s of [-1, 1]) {
    const limb = pivot(root, s < 0 ? 'limbL' : 'limbR', s * 0.025, 0.03, -0.37);
    for (let i = 0; i < 6; i++) { const seg = add(limb, rbox(0.04, 0.008, 0.02 - i * 0.0018, 0.002), M.steelDark, s * (0.02 + i * 0.038), 0, i * i * 0.0016, 0, -s * i * 0.06); seg.userData.i = i; }
    limbs.push(limb);
  }
  // stirrup
  add(root, new THREE.TorusGeometry(0.035, 0.004, 8, 20, Math.PI), M.steelDark, 0, 0.026, -0.4, Math.PI / 2, 0, 0);
  // string: two segments from limb tips to the nock point
  const string = pivot(root, 'string', 0, 0.036, 0);
  const sL = add(string, cylY(0.0016, 0.0016, 1, 5), M.string); const sR = add(string, cylY(0.0016, 0.0016, 1, 5), M.string);
  // red dot sight
  add(root, rbox(0.018, 0.02, 0.05, 0.004), M.steelDark, 0, 0.06, -0.04);
  add(root, cylZ(0.008, 0.008, 0.001, 16), M.glass, 0, 0.065, -0.066);
  add(root, new THREE.SphereGeometry(0.0012, 6, 4), M.sightRed, 0, 0.065, -0.0665);
  // bolt
  const bolt = pivot(root, 'bolt', 0, 0.042, -0.02);
  add(bolt, cylZ(0.0035, 0.0035, 0.38, 8), M.woodLight, 0, 0, -0.19);
  add(bolt, lathe([[0.0001, -0.42], [0.006, -0.39], [0.004, -0.38]], 10), M.chrome);
  for (let i = 0; i < 3; i++) { const f = add(bolt, new THREE.PlaneGeometry(0.012, 0.05), M.feather, 0, 0, -0.03, 0, Math.PI / 2, i / 3 * Math.PI * 2); f.position.set(Math.cos(i / 3 * 6.28) * 0.006, Math.sin(i / 3 * 6.28) * 0.006, -0.03); f.rotation.set(0, Math.PI / 2, i / 3 * Math.PI * 2); }
  const trig = pivot(root, 'trigger', 0, -0.012, -0.012);
  add(trig, profile([[0, 0], [-0.003, -0.016], [0.002, -0.017], [0.004, 0]], 0.005, 0.0007), M.steelDark);
  Object.assign(P, { limbs, string, sL, sR, bolt, trigger: trig });
  return { root, parts: P, muzzle: new THREE.Vector3(0, 0.042, -0.42), eject: null, sightY: 0.065 };
};

B.launcher = (M) => {
  const root = new THREE.Group(); const P = {};
  // big decorated cardboard tube on a wooden carrier
  const tube = add(root, cylZ(0.05, 0.05, 0.62, 32, true), M.paper, 0, 0.07, -0.18);
  M.textures.paper.repeat.set(1, 1);
  add(root, cylZ(0.046, 0.046, 0.62, 28, true), M.steelDark, 0, 0.07, -0.18).material = new THREE.MeshStandardMaterial({ color: 0x1a1210, side: THREE.BackSide, roughness: 1 });
  for (const z of [-0.47, 0.12]) add(root, cylZ(0.054, 0.054, 0.03, 32), M.brass, 0, 0.07, z);
  add(root, rbox(0.03, 0.02, 0.3, 0.004), M.woodLight, 0, 0.012, -0.14);
  add(root, profile([[0.0, 0.0], [-0.006, -0.085], [0.028, -0.09], [0.036, 0.0]], 0.03, 0.006, 4), M.woodLight);
  add(root, profile([[-0.26, 0.0], [-0.27, -0.07], [-0.235, -0.075], [-0.23, 0.0]], 0.028, 0.006, 4), M.woodLight);
  add(root, new THREE.TorusGeometry(0.016, 0.003, 8, 20, Math.PI), M.brass, 0, 0.0, -0.018, 0, Math.PI / 2, Math.PI);
  const trig = pivot(root, 'trigger', 0, 0.0, -0.024);
  add(trig, profile([[0, 0], [-0.004, -0.016], [0.001, -0.017], [0.004, 0]], 0.006, 0.0008), M.brass);
  // sight post with star
  add(root, rbox(0.006, 0.03, 0.006, 0.002), M.brass, 0, 0.13, -0.42);
  add(root, rbox(0.03, 0.02, 0.006, 0.002), M.brass, 0, 0.125, 0.06);
  // rocket in tube
  const rocket = pivot(root, 'rocket', 0, 0.07, -0.44);
  add(rocket, cylZ(0.032, 0.032, 0.2, 18), M.red, 0, 0, 0.0);
  add(rocket, lathe([[0.0001, -0.2], [0.02, -0.15], [0.032, -0.1]], 18), M.gold, 0, 0, 0);
  add(rocket, cylZ(0.033, 0.033, 0.02, 18), M.gold, 0, 0, 0.05);
  Object.assign(P, { rocket, trigger: trig, tube });
  return { root, parts: P, muzzle: new THREE.Vector3(0, 0.07, -0.5), eject: null, sightY: 0.13 };
};

// Petardo (firecracker cherry bomb) for the throw animation
export function buildPetardo(M) {
  const g = new THREE.Group();
  add(g, new THREE.SphereGeometry(0.03, 20, 14), M.red);
  add(g, cylY(0.006, 0.006, 0.012), M.gold, 0, 0.03, 0);
  const fuse = add(g, cylY(0.0018, 0.0018, 0.035, 6), M.string, 0.004, 0.048, 0, 0, 0, -0.3);
  g.userData.fuseTip = new THREE.Vector3(0.012, 0.064, 0);
  return g;
}
export function buildDart(M) {
  const g = new THREE.Group();
  add(g, cylZ(0.0022, 0.0006, 0.05, 6), M.dart, 0, 0, -0.025);
  add(g, cylZ(0.0028, 0.0028, 0.008, 6), M.steelDark, 0, 0, 0.002);
  for (let i = 0; i < 3; i++) { const f = add(g, new THREE.PlaneGeometry(0.008, 0.016), M.feather, 0, 0, 0.012); f.rotation.set(0, Math.PI / 2, i / 3 * Math.PI * 2); }
  return g;
}
export function buildShellPair(M) {
  const g = new THREE.Group();
  round(g, M, -0.0118, 0, 0, 0.066, 0.0098, true); round(g, M, 0.0118, 0, 0, 0.066, 0.0098, true);
  return g;
}
export function buildSpeedloader(M) {
  const g = new THREE.Group();
  add(g, cylZ(0.017, 0.017, 0.012, 20), M.steelDark, 0, 0, 0.012);
  add(g, cylZ(0.004, 0.004, 0.016, 10), M.chrome, 0, 0, 0.022);
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + Math.PI / 6; round(g, M, Math.cos(a) * 0.0105, Math.sin(a) * 0.0105, 0.004, 0.03, 0.0042); }
  return g;
}

export function buildGun(id) {
  const M = gunMaterials();
  const def = B[id](M);
  def.root.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false; } });
  return def;
}
