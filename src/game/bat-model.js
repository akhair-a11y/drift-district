// R15.7 the baseball bat: the CC0 Poly Haven "Baseball Bat" scan (Enrique Martin), its own photo colour and normal
// maps (public/tex/weapons/bat-*.webp, packed by tools/bat/pack-bat.py). Gun space: the handle runs through the fist
// along +z, the knob just under the gun hand, the barrel up past the thumb. Credits: assets/models/CREDITS-weapons.md.
import * as THREE from "three";
import { BAT } from "./models/bat.js";

const bytes = (b64) => (typeof atob === "function" ? Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) : new Uint8Array(Buffer.from(b64, "base64")));
let _geo = null, _mat = null;
export function batGeometry() {
  if (_geo) return _geo;
  const p = bytes(BAT.pos), n = bytes(BAT.nrm), u = bytes(BAT.uv), ix = bytes(BAT.idx);
  const pos = new Float32Array(p.buffer.slice(p.byteOffset, p.byteOffset + p.byteLength));
  const nrm = new Float32Array(BAT.verts * 3), uv = new Float32Array(BAT.verts * 2);
  const nv = new Int8Array(n.buffer, n.byteOffset, n.byteLength), uu = new DataView(u.buffer, u.byteOffset, u.byteLength);
  for (let i = 0; i < nrm.length; i++) nrm[i] = nv[i] / 127;
  for (let i = 0; i < BAT.verts; i++) { uv[i * 2] = uu.getUint16(i * 4, true) / 65535; uv[i * 2 + 1] = 1 - uu.getUint16(i * 4 + 2, true) / 65535; }
  const idv = new DataView(ix.buffer, ix.byteOffset, ix.byteLength), idx = new Uint16Array(BAT.tris * 3);
  for (let i = 0; i < idx.length; i++) idx[i] = idv.getUint16(i * 2, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingBox(); g.computeBoundingSphere();
  return (_geo = g);
}
function tex(file, srgb) {
  if (typeof document === "undefined") return null;   // headless: plain colour
  const base = (import.meta.env && import.meta.env.BASE_URL) || "/";
  const t = new THREE.TextureLoader().load(base + "tex/weapons/" + file);
  if (srgb) t.encoding = THREE.sRGBEncoding;
  t.anisotropy = 4;
  return t;
}
export function batMaterial() {
  if (_mat) return _mat;
  const map = tex("bat-diff.webp", true), normalMap = tex("bat-nor.webp", false);
  _mat = new THREE.MeshStandardMaterial({ color: map ? 0xffffff : 0x8a6a48, map, normalMap, roughness: 0.55, metalness: 0 });
  return _mat;
}
export function buildBat() {
  const g = new THREE.Group();
  const m = new THREE.Mesh(batGeometry(), batMaterial());
  m.castShadow = true;
  g.add(m);
  const muzzle = new THREE.Object3D();   // the barrel end (melee reach, trails)
  muzzle.position.set(0, 0, BAT.tip);
  g.add(muzzle);
  g.userData.muzzle = muzzle;
  g.userData.bat = true;
  return g;
}
