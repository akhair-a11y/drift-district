// police helicopter, respray garage, Police HQ building
import * as THREE from "three";
import { scene } from "./00-scene.js";
import { BLOCK, addCollider, bcen } from "./01-city-layout.js";
import { lightsOn } from "./03-time-weather.js";
import { darkTrim, glassMat } from "./04-vehicles.js";
import { cV } from "./05-player.js";
import { focusPos } from "./07-traffic.js";
import { simNow } from "./10-damage-explosions.js";
import { law } from "./11-wanted.js";
import { whiteDoorMat } from "./12-police.js";

// state owned by this file
export let heli, _down, _hq, RESPRAY, PD, SPRAY_COLS;

export function updateHeli(dt) {
  const want = law.stars >= 5;
  if (want && !heli.on) {
    heli.on = true; heli.leaving = false;
    heli.pos.set(PD.x, PD.roofY + 1.5, PD.padZ);   // lifts off the HQ roof
    heli.group.visible = true;
  }
  if (!want && heli.on) heli.leaving = true;
  if (!heli.on) { heli.spot.intensity = 0; heli.beam.visible = false; return; }
  heli.t += dt;
  let tx, ty, tz;
  if (heli.leaving) {
    tx = heli.pos.x + Math.sin(heli.yaw) * 100; ty = 80; tz = heli.pos.z + Math.cos(heli.yaw) * 100;
    if (heli.pos.distanceTo(focusPos) > 280) { heli.on = false; heli.group.visible = false; }
  } else {
    tx = focusPos.x + Math.cos(heli.t * 0.3) * 24; ty = 38; tz = focusPos.z + Math.sin(heli.t * 0.3) * 24;
  }
  cV.set(tx - heli.pos.x, ty - heli.pos.y, tz - heli.pos.z);
  const dd = cV.length();
  cV.multiplyScalar(Math.min(30, dd * 0.9) / (dd || 1));
  heli.vel.lerp(cV, 1 - Math.exp(-1.2 * dt));
  heli.pos.addScaledVector(heli.vel, dt);
  const hs = Math.hypot(heli.vel.x, heli.vel.z);
  if (hs > 1) {
    let dh = Math.atan2(heli.vel.x, heli.vel.z) - heli.yaw;
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    heli.yaw += dh * Math.min(1, 1.5 * dt);
  }
  heli.group.position.copy(heli.pos);
  heli.group.rotation.set(Math.min(0.3, hs * 0.012), heli.yaw, 0, "YXZ");
  heli.rotor.rotation.y += dt * 38;
  heli.tail.rotation.x += dt * 40;
  heli.blink.visible = Math.sin(heli.t * 6) > 0.4;
  // searchlight locked onto you
  heli.spotTgt.position.copy(focusPos);
  heli.spot.position.copy(heli.pos).y -= 1;
  heli.spot.intensity = heli.leaving ? 0 : 0.6 + 5 * lightsOn;
  heli.beam.visible = !heli.leaving && lightsOn > 0.15;
  if (heli.beam.visible) {
    cV.subVectors(focusPos, heli.pos);
    const L = cV.length();
    heli.beam.position.copy(heli.pos);
    heli.beam.quaternion.copy(_hq.setFromUnitVectors(_down, cV.normalize()));
    heli.beam.scale.set(1, L, 1);
    heli.beam.material.opacity = 0.07 * lightsOn;
  }
}
export function updatePD(dt) {
  const on = law.stars > 0, ph = Math.sin(simNow * 9) > 0;
  PD.lamps.forEach((L, i) => L.m.color.setHex(L.c).multiplyScalar(on ? ((i % 2 === 0) === ph ? 2.6 : 0.25) : 0.4));
  PD.flag.rotation.y = Math.sin(simNow * 1.7) * 0.25;
}

export function init() {
  /* ---------------- police helicopter (4+ stars) ---------------- */
  heli = { on: false, leaving: false, pos: new THREE.Vector3(0, 60, -400), vel: new THREE.Vector3(), yaw: 0, t: 0 };
  {
    const g = new THREE.Group();
    const navy = new THREE.MeshStandardMaterial({ color: 0x1b2a4a, metalness: 0.5, roughness: 0.4 });
    const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
    add(new THREE.BoxGeometry(1.8, 1.6, 3.8), navy, 0, 0, 0);
    add(new THREE.BoxGeometry(1.6, 1.0, 1.2), glassMat, 0, 0.15, 1.9);
    add(new THREE.BoxGeometry(1.84, 0.25, 3.0), whiteDoorMat, 0, -0.35, 0);
    add(new THREE.BoxGeometry(0.35, 0.35, 4.2), navy, 0, 0.3, -3.8);
    add(new THREE.BoxGeometry(0.1, 1.1, 0.7), navy, 0, 0.8, -5.7);
    for (const x of [-0.8, 0.8]) add(new THREE.BoxGeometry(0.1, 0.1, 3.4), darkTrim, x, -1.1, 0);
    heli.rotor = new THREE.Group();
    heli.rotor.position.y = 1.0;
    for (const r of [0, Math.PI / 2]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(10, 0.05, 0.32), darkTrim);
      b.rotation.y = r;
      heli.rotor.add(b);
    }
    g.add(heli.rotor);
    heli.tail = add(new THREE.BoxGeometry(0.06, 1.6, 0.2), darkTrim, 0.2, 0.3, -5.7);
    heli.blink = add(new THREE.SphereGeometry(0.12, 6, 5), new THREE.MeshBasicMaterial({ color: 0xff2a2a }), 0, -0.85, 0);
    heli.group = g;
    g.visible = false;
    scene.add(g);
    heli.spot = new THREE.SpotLight(0xe8f0ff, 0, 160, 0.16, 0.5, 1);
    heli.spotTgt = new THREE.Object3D();
    heli.spot.target = heli.spotTgt;
    scene.add(heli.spot, heli.spotTgt);
    const coneG = new THREE.ConeGeometry(4.2, 1, 18, 1, true).translate(0, -0.5, 0);
    heli.beam = new THREE.Mesh(coneG, new THREE.MeshBasicMaterial({
      color: 0xdfe8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));
    heli.beam.visible = false;
    scene.add(heli.beam);
  }
  _down = new THREE.Vector3(0, -1, 0), _hq = new THREE.Quaternion();
  /* ---------------- respray garage: lose the heat, fix the car ---------------- */
  RESPRAY = { x: bcen(9), z: bcen(7) };
  {
    const post = new THREE.BoxGeometry(0.4, 5, 0.4);
    const pm = new THREE.MeshStandardMaterial({ color: 0x3a3d48, roughness: 0.6 });
    for (const [ox, oz] of [[-6, -7], [6, -7], [-6, 7], [6, 7]]) {
      const m = new THREE.Mesh(post, pm);
      m.position.set(RESPRAY.x + ox, 2.5, RESPRAY.z + oz);
      m.castShadow = true;
      scene.add(m);
      addCollider(RESPRAY.x + ox - 0.2, RESPRAY.x + ox + 0.2, RESPRAY.z + oz - 0.2, RESPRAY.z + oz + 0.2, 5);
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(13.5, 0.4, 15.5), new THREE.MeshStandardMaterial({ color: 0x2b2e38, roughness: 0.7 }));
    roof.position.set(RESPRAY.x, 5.2, RESPRAY.z);
    roof.castShadow = true;
    scene.add(roof);
    const cv = document.createElement("canvas");
    cv.width = 512; cv.height = 128;
    const g = cv.getContext("2d");
    g.fillStyle = "#14121e"; g.fillRect(0, 0, 512, 128);
    g.font = "italic 900 78px Arial, sans-serif";
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = "#ff4fd8"; g.fillText("RESPRAY", 256, 66);
    const tx = new THREE.CanvasTexture(cv);
    tx.encoding = THREE.sRGBEncoding;
    for (const s of [-1, 1]) {
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(8, 2), new THREE.MeshBasicMaterial({ map: tx }));
      sign.position.set(RESPRAY.x, 6.5, RESPRAY.z + s * 7.8);
      sign.rotation.y = s > 0 ? 0 : Math.PI;
      scene.add(sign);
    }
    const ring = new THREE.Mesh(new THREE.RingGeometry(3.6, 4.2, 40).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xff4fd8, transparent: true, opacity: 0.75 }));
    ring.position.set(RESPRAY.x, 0.05, RESPRAY.z);
    scene.add(ring);
    RESPRAY.ring = ring;
  }
  /* ---------------- police headquarters: every unit rolls out of here ---------------- */
  PD = { x: bcen(8), z: bcen(8) };
  PD.front = PD.z - BLOCK / 2;
                // faces the road on the -z side
  PD.roofY = 10.5;
  {
    const X = PD.x, Z = PD.z;
    const std = (c, r = 0.6, m = 0.1) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
    const put = (geo, mat, x, y, z, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true; scene.add(m); return m; };
    const BZ = Z + 8.5, BD = 15, BW = 30;     // main block at the back of the lot
    const wall = std(0xe4e7ee, 0.55), blue = std(0x1d3f8f, 0.4, 0.2), dark = std(0x1a1d26, 0.3, 0.4), glass = std(0x2a3d5c, 0.08, 0.85);
    put(new THREE.BoxGeometry(BW, PD.roofY, BD), wall, X, PD.roofY / 2, BZ);
    addCollider(X - BW / 2, X + BW / 2, BZ - BD / 2, BZ + BD / 2, PD.roofY);
    put(new THREE.BoxGeometry(BW + 0.3, 1.1, BD + 0.3), blue, X, 7.4, BZ, false);                // blue band
    put(new THREE.BoxGeometry(BW + 0.6, 0.5, BD + 0.6), std(0xcfd3db), X, PD.roofY + 0.25, BZ);   // parapet cap
    for (let i = 0; i < 6; i++) put(new THREE.BoxGeometry(3.2, 2.2, 0.12), glass, X - 12 + i * 4.8, 4.6, BZ - BD / 2 - 0.05, false);   // upstairs windows
    // entrance: glass doors under a canopy, two columns
    put(new THREE.BoxGeometry(6, 3.2, 0.12), glass, X, 1.6, BZ - BD / 2 - 0.05, false);
    put(new THREE.BoxGeometry(9, 0.35, 3.4), blue, X, 3.6, BZ - BD / 2 - 1.7);
    for (const sx of [-4.2, 4.2]) { put(new THREE.CylinderGeometry(0.25, 0.25, 3.6, 10), wall, X + sx, 1.8, BZ - BD / 2 - 3.2); addCollider(X + sx - 0.3, X + sx + 0.3, BZ - BD / 2 - 3.5, BZ - BD / 2 - 2.9, 3.6); }
    // garage bays the cars come out of
    for (const sx of [-10.5, 10.5]) {
      put(new THREE.BoxGeometry(5.6, 3.6, 0.12), dark, X + sx, 1.8, BZ - BD / 2 - 0.06, false);
      for (let k = 0; k < 6; k++) put(new THREE.BoxGeometry(5.4, 0.06, 0.16), std(0x2c313c), X + sx, 0.4 + k * 0.55, BZ - BD / 2 - 0.12, false);
    }
    // POLICE lettering
    const cv = document.createElement("canvas"); cv.width = 1024; cv.height = 160;
    const g = cv.getContext("2d");
    g.fillStyle = "#1d3f8f"; g.fillRect(0, 0, 1024, 160);
    g.font = "900 118px Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = "#ffffff"; g.fillText("POLICE", 512, 84);
    const tx = new THREE.CanvasTexture(cv); tx.encoding = THREE.sRGBEncoding;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(10, 1.56), new THREE.MeshBasicMaterial({ map: tx }));
    sign.position.set(X, 7.4, BZ - BD / 2 - 0.2); sign.rotation.y = Math.PI; scene.add(sign);
    // light bars over the bays, red / blue
    PD.lamps = [];
    for (const [sx, c] of [[-12.4, 0xff2030], [-8.6, 0x2060ff], [8.6, 0xff2030], [12.4, 0x2060ff]]) {
      const m = new THREE.MeshBasicMaterial({ color: c });
      put(new THREE.BoxGeometry(1.2, 0.3, 0.3), m, X + sx, 4.0, BZ - BD / 2 - 0.25, false);
      PD.lamps.push({ m, c });
    }
    // lot: dark asphalt, parking lines, a flag
    const lot = new THREE.Mesh(new THREE.PlaneGeometry(BLOCK, 18).rotateX(-Math.PI / 2), std(0x2a2c33, 0.9));
    lot.position.set(X, 0.025, PD.front + 9); lot.receiveShadow = true; scene.add(lot);
    const lineM = new THREE.MeshBasicMaterial({ color: 0xdfe2e8 });
    for (let i = 0; i < 9; i++) for (const zz of [PD.front + 13]) put(new THREE.PlaneGeometry(0.12, 4.6).rotateX(-Math.PI / 2), lineM, X - 16 + i * 4, 0.035, zz, false);
    put(new THREE.CylinderGeometry(0.08, 0.1, 12, 8), std(0xcfd3db, 0.3, 0.8), X + 15.5, 6, PD.front + 2);
    addCollider(X + 15.3, X + 15.7, PD.front + 1.8, PD.front + 2.2, 12);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.5), new THREE.MeshStandardMaterial({ color: 0x1d3f8f, side: THREE.DoubleSide, roughness: 0.8 }));
    flag.position.set(X + 14.15, 11, PD.front + 2); scene.add(flag); PD.flag = flag;
    // rooftop pad for the police helicopter
    const pad = new THREE.Mesh(new THREE.CircleGeometry(5, 32).rotateX(-Math.PI / 2), std(0x2b2e38, 0.8));
    pad.position.set(X, PD.roofY + 0.52, BZ); scene.add(pad);
    const hc = document.createElement("canvas"); hc.width = hc.height = 128;
    const hg = hc.getContext("2d"); hg.fillStyle = "#ffd34d"; hg.font = "900 100px Arial"; hg.textAlign = "center"; hg.textBaseline = "middle"; hg.fillText("H", 64, 70);
    const ht = new THREE.CanvasTexture(hc); ht.encoding = THREE.sRGBEncoding;
    const hm = new THREE.Mesh(new THREE.PlaneGeometry(5, 5).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: ht, transparent: true }));
    hm.position.set(X, PD.roofY + 0.54, BZ); scene.add(hm);
    PD.padZ = BZ;
    // where units roll out: in front of each bay, nose to the street
    PD.exits = [{ x: X - 10.5, z: PD.front + 7 }, { x: X + 10.5, z: PD.front + 7 }];
  }
  SPRAY_COLS = [0xb81d24, 0x1f4f9a, 0xe6e6e3, 0x16171b, 0xf2c12e, 0x2c8a5a, 0x6a2a8a, 0xd8641e, 0x8fa6b8];
}
