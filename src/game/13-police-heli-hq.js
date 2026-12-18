// police helicopters (chase from 3 stars, can be shot down), respray garage, police stations (HQ + precinct)
import * as THREE from "three";
import { scene } from "./00-scene.js";
import { addCollider, addRoofOf, bcen, BLOCK, nearColliders } from "./01-city-layout.js";
import { site } from "./world-sites.js";
import { lightsOn } from "./03-time-weather.js";
import { darkTrim, glassMat } from "./04-vehicles.js";
import { hiddenDiver } from "./cop-targets.js";
import { cV, spawnP } from "./05-player.js";
import { focusPos, rr2 } from "./07-traffic.js";
import { boomFx, explodeAt, simNow } from "./10-damage-explosions.js";
import { crime, law } from "./11-wanted.js";
import { whiteDoorMat } from "./12-police.js";
import { flash, overlayT } from "./14-law-loop.js";
import { rayBox } from "./18-combat-core.js";
import { npcFire } from "./19-melee-npc.js";
import { buildHeliModel, heliRotorFx } from "./heli-model.js";
import { groundDecal } from "./ground-order.js";

// state owned by this file
export let heli, helis, heliStartT, heliNextT, _down, _hq, RESPRAY, PD, PRECINCT, STATIONS, SPRAY_COLS;
export const PRECINCT_BLOCK = [2, 4];   // the precinct's block (i, j); 01-city-layout marks it "precinct" so nothing else is built there

// ---------------- police helicopters ----------------
// From 3 stars a helicopter lifts off the nearest station roof and circles you; from 4 stars its door gunner
// shoots at you; at 5 stars a second one joins. They can be shot down: bullets wear them down, a rocket or a
// blast right next to one brings it down. A downed helicopter spins, trails smoke and explodes where it lands.
export const HELI_COUNT = [0, 0, 0, 1, 1, 2];   // helicopters on you per star level
export const HELI_HP = 520;                      // pistol 34, rifle 27, sniper 130 a hit; any rocket is a kill
const HELI_DELAY = 6, HELI_RESPAWN = 30;         // lift-off after reaching 3 stars; wait after one is shot down
export function liveHelis() { return helis.filter((h) => h.on && !h.dead); }
// a blast or a hit: bring it down at 0 hp
export function damagePoliceHeli(h, amt, byPlayer, px, py, pz) {
  if (!h.on || h.dead || amt <= 0) return;
  h.hp -= amt;
  h.hurtT = simNow;
  if (px !== undefined) for (let i = 0; i < 2; i++) spawnP(px, py, pz, rr2(-2, 2), rr2(0, 2.5), rr2(-2, 2), 0.08, 0.2, 0xffd07a);
  if (byPlayer) crime("ramcop", true);
  if (h.hp <= 0) {
    h.dead = true; h.wreck = true; h.hp = 0; h.spin = rr2(2.2, 3.4) * (Math.random() < 0.5 ? -1 : 1);
    h.vel.y = Math.max(h.vel.y, 2); h.burnT = 0;
    h.paint.color.setHex(0x2a2526);
    boomFx(h.pos.x, h.pos.y, h.pos.z, 0.7);
    if (byPlayer) { crime("copkill"); flash("HELICOPTER DOWN", "#ffb25c", 2); }
    if (h.lead) { h.spot.intensity = 0; }
    h.beam.visible = false;
    heliNextT = simNow + HELI_RESPAWN;
  }
}
// hitboxes: cabin and tail boom, as oriented boxes (same test the guns use on cars)
export function rayPoliceHeli(o, d, best, shooter) {
  let hit = null;
  for (const h of helis) {
    if (!h.on || h.dead || h === shooter || h.gunner === shooter) continue;
    if (Math.abs(h.pos.x - o.x) > best + 10 || Math.abs(h.pos.z - o.z) > best + 10) continue;
    const s = Math.sin(h.yaw), c = Math.cos(h.yaw);
    const t1 = rayBox(o, d, h.pos.x + s * 0.33, h.pos.z + c * 0.33, h.yaw, 1.2, h.pos.y - 1.25, h.pos.y + 1.15, 2.65);
    const t2 = rayBox(o, d, h.pos.x - s * 4.55, h.pos.z - c * 4.55, h.yaw, 0.45, h.pos.y - 0.2, h.pos.y + 1.4, 2.25);
    const t = Math.min(t1, t2);
    if (t < best) { best = t; hit = h; }
  }
  return hit ? { h: hit, t: best } : null;
}
// within r metres of a helicopter (rockets, blasts)
export function heliNear(x, y, z, r) {
  for (const h of helis) if (h.on && !h.dead && Math.hypot(h.pos.x - x, h.pos.y - 0.2 - y, h.pos.z - z) < r) return h;
  return null;
}
// can this helicopter see you? close enough and nothing solid between (rooftops, a covered garage...)
export function heliSees(h) {
  const dx = focusPos.x - h.pos.x, dz = focusPos.z - h.pos.z;
  if (Math.hypot(dx, dz) > 85) return false;
  const y1 = focusPos.y + 1.2, dy = y1 - h.pos.y, L = Math.hypot(dx, dy, dz), n = Math.ceil(L / 2.5);
  for (let k = 1; k < n; k++) {
    const u = k / n, x = h.pos.x + dx * u, y = h.pos.y + dy * u, z = h.pos.z + dz * u;
    for (const c of nearColliders(x, z, 0.5)) if (y < c.h && !(y < (c.y0 || 0)) && x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1) return false;
  }
  return true;
}
function nearestPad() {
  let best = STATIONS[0], bd = 1e9;
  for (const S of STATIONS) { const d = Math.hypot(S.x - focusPos.x, S.z - focusPos.z); if (d < bd) { bd = d; best = S; } }
  return best;
}
function launch(h) {
  const S = nearestPad();
  h.on = true; h.leaving = false; h.dead = false; h.wreck = false; h.hp = HELI_HP; h.burnT = 0; h.spin = 0;
  h.pos.set(S.x, S.roofY + 1.5, S.padZ);   // lifts off the station roof
  h.vel.set(0, 0, 0); h.t = Math.random() * 10; h.gunT = rr2(3, 5); h.sees = false; h.seeT = 0;
  h.track.copy(focusPos);
  h.paint.color.setHex(0x1b2a4a);
  h.group.visible = true;
}
export function hideHeli(h) {
  h.on = false; h.dead = false; h.wreck = false; h.group.visible = false; h.beam.visible = false;
  if (h.lead) h.spot.intensity = 0;
}
export function updateHeli(dt) {
  const want = overlayT > 0 ? 0 : HELI_COUNT[law.stars];
  if (law.stars < 3) heliStartT = -1;
  else if (heliStartT < 0) heliStartT = simNow + HELI_DELAY;
  const active = helis.filter((h) => h.on && !h.dead && !h.leaving).length;
  if (active < want && heliStartT >= 0 && simNow >= heliStartT && simNow >= heliNextT) {
    const h = helis.find((q) => !q.on);
    if (h) { launch(h); heliNextT = simNow + 8; }   // the second one follows a little later
  } else if (active > want) {
    const h = helis.slice().reverse().find((q) => q.on && !q.dead && !q.leaving);
    if (h) h.leaving = true;
  }
  helis.forEach((h, i) => updateOne(h, i, dt));
}
function updateOne(h, i, dt) {
  if (!h.on) return;
  h.t += dt;
  if (h.dead) { fallOne(h, dt); return; }
  let tx, ty, tz;
  if (h.leaving) {
    tx = h.pos.x + Math.sin(h.yaw) * 100; ty = 80; tz = h.pos.z + Math.cos(h.yaw) * 100;
    if (h.pos.distanceTo(focusPos) > 280) { hideHeli(h); return; }
  } else {
    // it follows you while police have eyes on you (its own or any unit's over the radio); lose them all and it
    // circles wider over where you were last seen. It tops out at 30 m/s, so a fast car can outrun it.
    h.seeT -= dt;
    if (hiddenDiver()) h.sees = false;
    else if (h.seeT <= 0) { h.seeT = 0.25; h.sees = heliSees(h); }
    if (h.sees || law.seen) h.track.copy(focusPos);
    const a = simNow * 0.3 + i * Math.PI, R = (h.sees ? 24 : 34) + i * 6;   // shared clock: the two stay on opposite sides
    tx = h.track.x + Math.cos(a) * R; tz = h.track.z + Math.sin(a) * R;
    // fly well clear of the rooftops around the orbit
    let top = 0;
    for (const c of nearColliders(tx, tz, 14)) top = Math.max(top, c.h);
    ty = Math.max(38 + i * 6, top + 14);
  }
  cV.set(tx - h.pos.x, ty - h.pos.y, tz - h.pos.z);
  const dd = cV.length();
  cV.multiplyScalar(Math.min(30, dd * 0.9) / (dd || 1));
  h.vel.lerp(cV, 1 - Math.exp(-1.2 * dt));
  h.pos.addScaledVector(h.vel, dt);
  const hs = Math.hypot(h.vel.x, h.vel.z);
  // fly nose first; once it's circling you, turn side-on so the door gunner faces you
  let wantYaw = h.yaw;
  if (hs > 6 || h.leaving) wantYaw = Math.atan2(h.vel.x, h.vel.z);
  else wantYaw = Math.atan2(focusPos.x - h.pos.x, focusPos.z - h.pos.z) - Math.PI / 2;
  let dh = wantYaw - h.yaw;
  while (dh > Math.PI) dh -= Math.PI * 2;
  while (dh < -Math.PI) dh += Math.PI * 2;
  h.yaw += dh * Math.min(1, 1.5 * dt);
  pose(h, Math.min(0.3, hs * 0.012), 0, dt);
  // a smoking engine once it's badly hurt
  if (h.hp < HELI_HP * 0.4 && Math.random() < dt * 14) spawnP(h.pos.x, h.pos.y + 0.6, h.pos.z, rr2(-0.5, 0.5), rr2(0.5, 1.5), rr2(-0.5, 0.5), rr2(0.4, 0.8), 1.4, 0x3a3a3e);
  // searchlight (the first helicopter) and the light cone
  const lit = !h.leaving;
  if (h.lead) {
    h.spotTgt.position.copy(h.sees ? focusPos : h.track);
    h.spot.position.copy(h.pos).y -= 1;
    h.spot.intensity = lit ? 0.6 + 5 * lightsOn : 0;
  }
  h.beam.visible = lit && lightsOn > 0.15;
  if (h.beam.visible) {
    cV.subVectors(h.sees ? focusPos : h.track, h.pos);
    const L = cV.length();
    h.beam.position.copy(h.pos);
    h.beam.quaternion.copy(_hq.setFromUnitVectors(_down, cV.normalize()));
    h.beam.scale.set(1, L, 1);
    h.beam.material.opacity = 0.07 * lightsOn;
  }
  // door gunner from 4 stars
  h.gunT -= dt;
  if (!h.leaving && h.sees && law.stars >= 4 && overlayT <= 0 && h.gunT <= 0) {
    h.gunT = rr2(1.1, 2.1);
    const d = h.pos.distanceTo(focusPos);
    if (d < 75) {
      // fire from the side door nearest you
      const s = Math.sin(h.yaw), c = Math.cos(h.yaw);
      const side = (focusPos.x - h.pos.x) * c - (focusPos.z - h.pos.z) * s > 0 ? 1 : -1;
      h.gunner.pos.set(h.pos.x + c * side * 1.3, h.pos.y - 0.4 - 1.4, h.pos.z - s * side * 1.3);
      h.gunner.heading = Math.atan2(focusPos.x - h.gunner.pos.x, focusPos.z - h.gunner.pos.z);
      npcFire(h.gunner, 9, Math.max(0.2, 0.5 - d * 0.004));
    }
  }
}
// shot down: spin, drop, explode where it lands, then burn out
function fallOne(h, dt) {
  if (!h.landed) {
    h.vel.y -= 9.8 * dt;
    h.vel.x *= Math.exp(-0.4 * dt); h.vel.z *= Math.exp(-0.4 * dt);
    h.pos.addScaledVector(h.vel, dt);
    h.yaw += h.spin * dt;
    if (Math.random() < dt * 30) spawnP(h.pos.x, h.pos.y + 0.4, h.pos.z, rr2(-0.6, 0.6), rr2(0.5, 1.5), rr2(-0.6, 0.6), rr2(0.6, 1.1), 1.8, Math.random() < 0.3 ? 0xff7a1a : 0x2a2a2e);
    let floor = 0.9;
    for (const c of nearColliders(h.pos.x, h.pos.z, 2)) if (h.pos.x > c.x0 && h.pos.x < c.x1 && h.pos.z > c.z0 && h.pos.z < c.z1) floor = Math.max(floor, c.h + 0.9);
    if (h.pos.y <= floor) {
      h.pos.y = floor; h.landed = true; h.vel.set(0, 0, 0);
      explodeAt(h.pos.x, h.pos.z, 1.3, null, false, h.pos.y);
    }
    pose(h, 0.35, 0.25 * Math.sin(h.t * 5), dt);
  } else {
    h.burnT += dt;
    if (Math.random() < dt * 10) spawnP(h.pos.x, h.pos.y + 0.6, h.pos.z, rr2(-0.4, 0.4), rr2(1.2, 2.4), rr2(-0.4, 0.4), rr2(0.5, 0.9), 1.6, Math.random() < 0.4 ? 0xff7a1a : 0x2a2a2e);
    if (h.burnT > 9 || h.pos.distanceTo(focusPos) > 300) { h.landed = false; hideHeli(h); }
  }
}
function pose(h, pitch, roll, dt) {
  h.group.position.copy(h.pos);
  h.group.rotation.set(pitch, h.yaw, roll, "YXZ");
  if (!h.landed) {
    h.rotor.rotation.y += dt * (h.dead ? 22 : 38);
    h.tail.rotation.x += dt * (h.dead ? 8 : 40);
  }
  heliRotorFx(h.parts, h.landed ? 0 : h.dead ? 0.6 : 1, h.t);
}
export function updatePD(dt) {
  const on = law.stars > 0, ph = Math.sin(simNow * 9) > 0;
  for (const S of STATIONS) {
    S.lamps.forEach((L, i) => L.m.color.setHex(L.c).multiplyScalar(on ? ((i % 2 === 0) === ph ? 2.6 : 0.25) : 0.4));
    S.flag.rotation.y = Math.sin(simNow * 1.7) * 0.25;
  }
}

export function buildStation(PD, BW = 30) {   // a station block: building with bays, lot, light bars, flag, roof helipad
  const X = PD.x, Z = PD.z;
  PD.front = Z - BLOCK / 2;   // faces the road on the -z side
  const std = (c, r = 0.6, m = 0.1) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
  const put = (geo, mat, x, y, z, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true; scene.add(m); return m; };
  const BZ = Z + 8.5, BD = 15, bay = BW / 2 - 4.5;     // main block at the back of the lot
  const wall = std(0xe4e7ee, 0.55), blue = std(0x1d3f8f, 0.4, 0.2), dark = std(0x1a1d26, 0.3, 0.4), glass = std(0x2a3d5c, 0.08, 0.85);
  put(new THREE.BoxGeometry(BW, PD.roofY, BD), wall, X, PD.roofY / 2, BZ);
  addCollider(X - BW / 2, X + BW / 2, BZ - BD / 2, BZ + BD / 2, PD.roofY);
  put(new THREE.BoxGeometry(BW + 0.3, 1.1, BD + 0.3), blue, X, 7.4, BZ, false);                // blue band
  put(new THREE.BoxGeometry(BW + 0.6, 0.5, BD + 0.6), std(0xcfd3db), X, PD.roofY + 0.25, BZ);   // parapet cap
  const nw = Math.round(BW / 5); for (let i = 0; i < nw; i++) put(new THREE.BoxGeometry(3.2, 2.2, 0.12), glass, X - (nw - 1) * 2.4 + i * 4.8, 4.6, BZ - BD / 2 - 0.05, false);   // upstairs windows
  // entrance: glass doors under a canopy, two columns
  put(new THREE.BoxGeometry(6, 3.2, 0.12), glass, X, 1.6, BZ - BD / 2 - 0.05, false);
  put(new THREE.BoxGeometry(9, 0.35, 3.4), blue, X, 3.6, BZ - BD / 2 - 1.7);
  for (const sx of [-4.2, 4.2]) { put(new THREE.CylinderGeometry(0.25, 0.25, 3.6, 10), wall, X + sx, 1.8, BZ - BD / 2 - 3.2); addCollider(X + sx - 0.3, X + sx + 0.3, BZ - BD / 2 - 3.5, BZ - BD / 2 - 2.9, 3.6); }
  // garage bays the cars come out of
  for (const sx of [-bay, bay]) {
    put(new THREE.BoxGeometry(5.6, 3.6, 0.12), dark, X + sx, 1.8, BZ - BD / 2 - 0.06, false);
    for (let k = 0; k < 6; k++) put(new THREE.BoxGeometry(5.4, 0.06, 0.16), std(0x2c313c), X + sx, 0.4 + k * 0.55, BZ - BD / 2 - 0.12, false);
  }
  // POLICE lettering
  const cv = document.createElement("canvas"); cv.width = 1024; cv.height = 160;
  const g = cv.getContext("2d");
  g.fillStyle = "#1d3f8f"; g.fillRect(0, 0, 1024, 160);
  g.font = "900 118px Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillStyle = "#ffffff"; g.fillText(PD.sign || "POLICE", 512, 84);
  const tx = new THREE.CanvasTexture(cv); tx.encoding = THREE.sRGBEncoding;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(10, 1.56), new THREE.MeshBasicMaterial({ map: tx }));
  sign.position.set(X, 7.4, BZ - BD / 2 - 0.2); sign.rotation.y = Math.PI; scene.add(sign);
  // light bars over the bays, red / blue
  PD.lamps = [];
  for (const [sx, c] of [[-bay - 1.9, 0xff2030], [-bay + 1.9, 0x2060ff], [bay - 1.9, 0xff2030], [bay + 1.9, 0x2060ff]]) {
    const m = new THREE.MeshBasicMaterial({ color: c });
    put(new THREE.BoxGeometry(1.2, 0.3, 0.3), m, X + sx, 4.0, BZ - BD / 2 - 0.25, false);
    PD.lamps.push({ m, c });
  }
  // lot: dark asphalt, parking lines, a flag
  const lot = new THREE.Mesh(new THREE.PlaneGeometry(BLOCK, 18).rotateX(-Math.PI / 2), groundDecal(std(0x2a2c33, 0.9), 0.025));
  lot.position.set(X, 0.025, PD.front + 9); lot.receiveShadow = true; scene.add(lot);
  const lineM = groundDecal(new THREE.MeshBasicMaterial({ color: 0xdfe2e8 }), 0.035);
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
  PD.exits = [{ x: X - bay, z: PD.front + 7 }, { x: X + bay, z: PD.front + 7 }];
  return PD;
}

export function init() {
  /* ---------------- police helicopters (3+ stars): built once up front so a launch never stutters ---------------- */
  helis = [0, 1].map((i) => {
    const h = { on: false, leaving: false, dead: false, wreck: false, landed: false, lead: i === 0, pos: new THREE.Vector3(0, 60, -400), vel: new THREE.Vector3(),
      yaw: 0, t: 0, hp: HELI_HP, gunT: 0, burnT: 0, spin: 0, hurtT: -99, gunner: { pos: new THREE.Vector3(), heading: 0 },
      sees: false, seeT: 0, track: new THREE.Vector3() };
    h.gunner.heli = h;
    const g = new THREE.Group();
    // same airframe as the flyable helicopters, in police navy with a white stripe and a searchlight pod
    const navy = new THREE.MeshPhysicalMaterial({ color: 0x1b2a4a, metalness: 0.5, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.1 });
    const airframe = new THREE.Group(); airframe.position.y = -1.15; g.add(airframe);
    const parts = buildHeliModel(airframe, { paint: navy, glass: glassMat, accent: whiteDoorMat });
    h.parts = parts; h.rotor = parts.rotor; h.tail = parts.tailRotor; h.paint = navy;
    const pod = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), darkTrim); pod.position.set(0.55, 0.62, 2.0); airframe.add(pod);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.15, 12), new THREE.MeshBasicMaterial({ color: 0xe8f0ff })); lens.position.set(0.55, 0.5, 2.15); lens.rotation.x = Math.PI / 2 - 0.6; airframe.add(lens);
    h.group = g;
    g.visible = false;
    scene.add(g);
    if (h.lead) {   // one real searchlight only: every extra light costs on every lit surface
      h.spot = new THREE.SpotLight(0xe8f0ff, 0, 160, 0.16, 0.5, 1);
      h.spotTgt = new THREE.Object3D();
      h.spot.target = h.spotTgt;
      scene.add(h.spot, h.spotTgt);
    }
    const coneG = new THREE.ConeGeometry(4.2, 1, 18, 1, true).translate(0, -0.5, 0);
    h.beam = new THREE.Mesh(coneG, new THREE.MeshBasicMaterial({
      color: 0xdfe8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));
    h.beam.visible = false;
    scene.add(h.beam);
    return h;
  });
  heli = helis[0];
  heliStartT = -1; heliNextT = -99;
  _down = new THREE.Vector3(0, -1, 0), _hq = new THREE.Quaternion();
  /* ---------------- respray garage: lose the heat, fix the car ---------------- */
  RESPRAY = { x: site("respray").x, z: site("respray").z };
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
    addRoofOf(roof);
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
      groundDecal(new THREE.MeshBasicMaterial({ color: 0xff4fd8, transparent: true, opacity: 0.75 }), 0.05));
    ring.position.set(RESPRAY.x, 0.05, RESPRAY.z);
    scene.add(ring);
    RESPRAY.ring = ring;
  }
  /* ---------------- police stations: every unit rolls out of the one nearest you ---------------- */
  // HQ in the middle of town, and a smaller precinct out west so the far side of the city isn't a long drive
  PD = buildStation({ x: site("pd").x, z: site("pd").z, roofY: 10.5 }, 30);
  PRECINCT = buildStation({ x: site("precinct").x, z: site("precinct").z, roofY: 9, sign: "PRECINCT" }, 22);
  STATIONS = [PD, PRECINCT];
  SPRAY_COLS = [0xb81d24, 0x1f4f9a, 0xe6e6e3, 0x16171b, 0xf2c12e, 0x2c8a5a, 0x6a2a8a, 0xd8641e, 0x8fa6b8];
}
