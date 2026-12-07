// Model loading. The normal build ships binary .glb files. The artifact build
// (vite --mode artifact) ships the same models as standard glTF JSON with the
// binary buffer embedded as base64 ("<name>.gltf.json"), because that host only
// serves web types. Here the JSON is turned back into an in-memory GLB and
// parsed directly, so no data: or blob: URL ever has to be fetched.

/* global __ARTIFACT__ */
const ARTIFACT = typeof __ARTIFACT__ !== 'undefined' && __ARTIFACT__;

function b64ToBytes(b64) {
  const s = atob(b64), out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

function toGLB(gltf) {
  const uri = gltf.buffers[0].uri;
  const bin = b64ToBytes(uri.slice(uri.indexOf(',') + 1));
  delete gltf.buffers[0].uri;
  let json = new TextEncoder().encode(JSON.stringify(gltf));
  const jsonLen = (json.length + 3) & ~3, binLen = (bin.length + 3) & ~3;
  const total = 12 + 8 + jsonLen + 8 + binLen;
  const buf = new ArrayBuffer(total), dv = new DataView(buf), u8 = new Uint8Array(buf);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, jsonLen, true); dv.setUint32(16, 0x4e4f534a, true);
  u8.set(json, 20); for (let i = 20 + json.length; i < 20 + jsonLen; i++) u8[i] = 0x20;
  const b0 = 20 + jsonLen;
  dv.setUint32(b0, binLen, true); dv.setUint32(b0 + 4, 0x004e4942, true);
  u8.set(bin, b0 + 8);
  return buf;
}

export async function loadModel(loader, url) {
  if (!ARTIFACT) return loader.loadAsync(url);
  const res = await fetch(url.replace(/\.glb$/, '.gltf.json'));
  if (!res.ok) throw new Error('model ' + url + ': HTTP ' + res.status);
  const glb = toGLB(await res.json());
  return new Promise((resolve, reject) => loader.parse(glb, '', resolve, reject));
}
