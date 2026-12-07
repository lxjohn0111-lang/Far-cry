// Turns dist-artifact/ (from `vite build --mode artifact`) into a page that runs
// inside a strict content-security-policy viewer such as a Claude artifact:
//  - three.js comes from the jsDelivr CDN through an import map (same version
//    as package.json), so the bundle only holds the game's own code
//  - fonts come from Google Fonts instead of bundled woff2 files
//  - the CrazyGames SDK tag is removed (the game runs standalone without it)
import fs from 'fs';
import path from 'path';

const dir = path.resolve('dist-artifact');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const three = pkg.dependencies.three;
const cdn = `https://cdn.jsdelivr.net/npm/three@${three}`;

const indexPath = path.join(dir, 'index.html');
let html = fs.readFileSync(indexPath, 'utf8');

html = html.replace(/\s*<script src="https:\/\/sdk\.crazygames\.com[^>]*><\/script>/, '');
const importMap = JSON.stringify({ imports: {
  three: `${cdn}/build/three.module.js`,
  'three/addons/': `${cdn}/examples/jsm/`,
  'three/examples/jsm/': `${cdn}/examples/jsm/`,
} });
const search = 'A first-person open-world action game on a sunny Caribbean island: you play Luca Valenti, home to free his family\'s island from a crime boss. Liberate outposts, sneak, drive classic cars and run contracts across a port town, sugar mill, airfield and fortress. Enemies are knocked out, not killed. Similar to open-world shooters and mafia sandbox games.';
const fonts = '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>'
  + '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600;700&family=Oswald:wght@400;500;600;700&display=swap">';
html = html.replace(/(<title>[^<]*<\/title>)/, `$1\n  <meta name="claude:search" content="${search.replace(/"/g, '&quot;')}">\n  <script type="importmap">${importMap}</script>\n  ${fonts}`);
if (!html.includes('importmap')) throw new Error('could not inject the import map');
fs.writeFileSync(indexPath, html);

// drop bundled fonts: strip @font-face rules and delete the woff2 files
const assets = path.join(dir, 'assets');
for (const f of fs.readdirSync(assets)) {
  if (f.endsWith('.css')) {
    const p = path.join(assets, f);
    fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(/@font-face\{[^}]*\}/g, ''));
  }
  if (f.endsWith('.woff2')) fs.rmSync(path.join(assets, f));
}
// models: binary GLB -> standard glTF JSON with the buffer embedded as base64
// (src/core/models.js rebuilds the GLB in memory when __ARTIFACT__ is set)
const models = path.join(assets, 'models');
for (const f of fs.readdirSync(models).filter(f => f.endsWith('.glb'))) {
  const b = fs.readFileSync(path.join(models, f));
  if (b.toString('ascii', 0, 4) !== 'glTF') throw new Error(f + ' is not a GLB');
  let off = 12, json = null, bin = null;
  while (off < b.readUInt32LE(8)) {
    const len = b.readUInt32LE(off), type = b.readUInt32LE(off + 4), data = b.subarray(off + 8, off + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(data.toString('utf8').replace(/[\s\0]+$/, ''));
    else if (type === 0x004e4942) bin = data;
    off += 8 + len;
  }
  json.buffers[0].uri = 'data:application/octet-stream;base64,' + bin.toString('base64');
  json.buffers[0].byteLength = bin.length;
  fs.writeFileSync(path.join(models, f.replace(/\.glb$/, '.gltf.json')), JSON.stringify(json));
  fs.rmSync(path.join(models, f));
}
const left = fs.readdirSync(assets).filter(f => f.endsWith('.js'));
for (const f of left) {
  const js = fs.readFileSync(path.join(assets, f), 'utf8');
  if (/WebGLRenderer\s*=\s*class|class WebGLRenderer/.test(js)) throw new Error('three.js got bundled into ' + f);
}
console.log('artifact build ready in', dir);
