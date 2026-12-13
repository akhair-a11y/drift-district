// Stage 14.6: the parachute pack on your back. It shows whenever you have a parachute ready (from a jump high enough
// to open one, a helicopter bail or a plane drop) and while the canopy is out; once it's out the container is empty
// and sits flatter, and the pilot-chute handle is gone. After you land it stays on while the canopy folds, then goes.
// Built once per rig, sized to the torso it sits on. Friends see yours (sent as `pk`).
import * as THREE from "three";

const W = 0.34, H = 0.44, D = 0.13, R = 0.05;
let _geo = null;
function geos() {
  if (_geo) return _geo;
  // the container: a rounded block, bevelled so it reads as stuffed fabric
  const sh = new THREE.Shape(), x = W / 2 - R, y = H / 2 - R;
  sh.moveTo(-x, -H / 2); sh.lineTo(x, -H / 2); sh.quadraticCurveTo(W / 2, -H / 2, W / 2, -y); sh.lineTo(W / 2, y);
  sh.quadraticCurveTo(W / 2, H / 2, x, H / 2); sh.lineTo(-x, H / 2); sh.quadraticCurveTo(-W / 2, H / 2, -W / 2, y);
  sh.lineTo(-W / 2, -y); sh.quadraticCurveTo(-W / 2, -H / 2, -x, -H / 2);
  const body = new THREE.ExtrudeGeometry(sh, { depth: D - 0.05, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.022, bevelSegments: 2, curveSegments: 3 });
  body.translate(0, 0, -(D - 0.05) / 2);
  // the closing flap over the top of the back face, the pilot-chute handle at the bottom right, a grab loop on top
  const flap = new THREE.BoxGeometry(W - 0.04, 0.15, 0.012); flap.translate(0, H / 2 - 0.09, 0);
  const handle = new THREE.CylinderGeometry(0.022, 0.022, 0.03, 10); handle.rotateX(Math.PI / 2);
  const loop = new THREE.TorusGeometry(0.035, 0.008, 4, 10, Math.PI); loop.translate(0, H / 2 + 0.01, 0);
  _geo = { body, flap, handle, loop };
  return _geo;
}
let _mats = null;
function mats() {
  if (_mats) return _mats;
  _mats = {
    fabric: new THREE.MeshStandardMaterial({ color: 0x23262d, roughness: 0.92 }),
    trim: new THREE.MeshStandardMaterial({ color: 0x3a3f4a, roughness: 0.85 }),
    strap: new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.8 }),
    handle: new THREE.MeshStandardMaterial({ color: 0xff7a1f, roughness: 0.5 }),
  };
  return _mats;
}
// front and back of the torso (hips space) at chest height, so the pack and straps sit on this body
function torsoDepth(rig) {
  const ps = [rig.P.torso, rig.P.jacket && rig.P.jacket.visible ? rig.P.jacket : null].filter(Boolean);
  let back = -0.12, front = 0.12;
  for (const m of ps) {
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    const b = m.geometry.boundingBox;
    back = Math.min(back, b.min.z); front = Math.max(front, b.max.z);
  }
  return [back, front];
}
// harness straps: over each shoulder from the top of the pack, down the chest; a chest strap across
function strapGeo(back, front) {
  const g = new THREE.BufferGeometry(), pos = [], idx = [];
  for (const sd of [-1, 1]) {
    const c = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sd * 0.1, 0.5, back - 0.012), new THREE.Vector3(sd * 0.115, 0.585, back * 0.4),
      new THREE.Vector3(sd * 0.115, 0.59, front * 0.4), new THREE.Vector3(sd * 0.11, 0.5, front + 0.01),
      new THREE.Vector3(sd * 0.1, 0.3, front + 0.012), new THREE.Vector3(sd * 0.11, 0.1, front + 0.006)]);
    const n = 14, base = pos.length / 3;
    for (let i = 0; i <= n; i++) {
      const p = c.getPoint(i / n);
      pos.push(p.x - 0.022, p.y, p.z, p.x + 0.022, p.y, p.z);
      if (i < n) { const a = base + i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
  }
  const b = pos.length / 3;   // chest strap
  pos.push(-0.12, 0.37, front + 0.016, 0.12, 0.37, front + 0.016, -0.12, 0.4, front + 0.016, 0.12, 0.4, front + 0.016);
  idx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3);
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function build(rig) {
  const G = geos(), M = mats(), [back, front] = torsoDepth(rig);
  const g = new THREE.Group();
  const body = new THREE.Mesh(G.body, M.fabric); body.castShadow = true;
  const flap = new THREE.Mesh(G.flap, M.trim); flap.position.z = -(D / 2 + 0.006);
  const handle = new THREE.Mesh(G.handle, M.handle); handle.position.set(W / 2 - 0.06, -H / 2 + 0.06, -(D / 2 + 0.02));
  const loop = new THREE.Mesh(G.loop, M.strap);
  const pack = new THREE.Group(); pack.add(body, flap, handle, loop);
  pack.position.set(0, 0.33, back - D / 2 + 0.006);
  const straps = new THREE.Mesh(strapGeo(back, front), M.strap);
  straps.material.side = THREE.DoubleSide;
  g.add(pack, straps);
  g.userData = { pack, handle, show: 0 };
  g.visible = false;
  rig.hips.add(g);
  return g;
}
// state: 0 none, 1 packed, 2 open (canopy out: empty and flatter). Fades in and out over a fifth of a second.
export function setPack(rig, state, dt) {
  let g = rig.chutePack;
  if (!g && !state) return;
  const key = rig.P.torso.geometry.uuid + (rig.P.jacket && rig.P.jacket.visible ? "j" : "");
  if (g && g.userData.key !== key && state) {   // a new outfit or body: fit it again
    rig.hips.remove(g); g.children[1].geometry.dispose(); g = rig.chutePack = null;
  }
  if (!g) { g = rig.chutePack = build(rig); g.userData.key = key; }
  const U = g.userData;
  U.show += ((state ? 1 : 0) - U.show) * Math.min(1, dt * 10);
  if (!state && U.show < 0.02) U.show = 0;
  g.visible = U.show > 0.01;
  if (!g.visible) return;
  const s = 0.4 + 0.6 * U.show;
  U.pack.scale.set(s, s, s * (state === 2 ? 0.68 : 1));
  U.handle.visible = state !== 2;
  g.children[1].visible = U.show > 0.6;   // the straps once it's on
}
