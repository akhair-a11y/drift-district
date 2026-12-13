// character rig (faces, hair, hats), look editor apply, pushing/collisions, door enter/exit sequences, roofs you stand on
import * as THREE from "three";
import { doorSeat } from "./seat-fit.js";
import { camera, gfxFlags, scene } from "./00-scene.js";
import { WALL, circlePush, nearColliders } from "./01-city-layout.js";
import { landHeightAt } from "./02-city-build.js";
import { attachHeadlights, car, darkTrim, set_car, vehicles } from "./04-vehicles.js";
import { traffic } from "./07-traffic.js";
import { crime } from "./11-wanted.js";

// state owned by this file
export let player, chars, appliedLook, session, cV, cV2, seatQ, _vb;
export let standOn, tTop, PCOUNT, pGeoP, pMatP, pAlpha, pAlphaAttr, P_ALPHA;
export let pMesh2, parts, pHead, _q, _m, _s, _c, zeroM;
export let GLOW_HEX;
// setters for other files
export function set_appliedLook(v) { return (appliedLook = v); }

/* ---------------- people: player ---------------- */
export function makeBackLabel(lines, w, h, fontPx, color) {
  const cv = document.createElement("canvas");
  cv.width = 256; cv.height = 128;
  const c2 = cv.getContext("2d");
  c2.textAlign = "center"; c2.textBaseline = "middle";
  c2.font = `900 ${fontPx}px Arial, sans-serif`;
  c2.fillStyle = color;
  const lh = fontPx * 1.15;
  lines.forEach((ln, i) =>
    c2.fillText(ln, 128, 64 + (i - (lines.length - 1) / 2) * lh));
  const tx = new THREE.CanvasTexture(cv);
  tx.encoding = THREE.sRGBEncoding;
  tx.anisotropy = 4;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: tx, transparent: true }));
}
export function makeHuman(cfg) {
  const mSkin = new THREE.MeshStandardMaterial({ color: cfg.skin, roughness: 0.75 });
  const mHair = new THREE.MeshStandardMaterial({ color: cfg.hair, roughness: 0.5 });
  const mTop = new THREE.MeshStandardMaterial({ color: cfg.top, roughness: 0.6 });
  const mBot = new THREE.MeshStandardMaterial({ color: cfg.bottom, roughness: 0.7 });
  const mShoe = new THREE.MeshStandardMaterial({ color: cfg.shoe, roughness: 0.4, metalness: 0.25 });
  const g = new THREE.Group();
  g.userData.isRig = true;   // seat fitting ignores people
  const hips = new THREE.Group();
  hips.position.y = 0.94;
  g.add(hips);
  const tw = 0.46;
  const torso = new THREE.Mesh(new THREE.BoxGeometry(tw, 0.52, 0.21), mTop);
  torso.position.y = 0.3;
  hips.add(torso);
  let label = null;
  if (cfg.backLabel) {   // printed on the back of the shirt / dress
    label = makeBackLabel(cfg.backLabel, tw * 0.94, 0.24,
      cfg.backFont || 40, cfg.labelColor || "#ffffff");
    label.position.set(0, 0.3, -0.108);
    label.rotation.y = Math.PI;
    hips.add(label);
  }
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.2, 0.22), mBot);
  pelvis.position.y = -0.05;
  hips.add(pelvis);
  const headG = new THREE.Group();
  headG.position.y = 0.7;
  hips.add(headG);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 9), mSkin);
  headG.add(head);
  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(0.15, 10, 8, 0, Math.PI * 2, 0, 1.6), mHair);
  cap.position.y = 0.02;
  headG.add(cap);
  const hairLen = cfg.hairLen || 0.34;   // long hair down the back (hidden unless chosen)
  const mane = new THREE.Mesh(new THREE.BoxGeometry(0.21, hairLen, 0.1), mHair);
  mane.position.set(0, 0.08 - hairLen / 2, -0.13);
  mane.visible = !!cfg.hairLen;
  headG.add(mane);
  // face: eyes, brows, nose, mouth; facial hair; extra hair styles; hats
  const mEye = new THREE.MeshStandardMaterial({ color: 0x3b2a1a, roughness: 0.3 }), mWhite = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.4 });
  const mLip = new THREE.MeshStandardMaterial({ color: 0x8a3a34, roughness: 0.6 });
  const mStub = new THREE.MeshStandardMaterial({ color: cfg.hair, roughness: 0.9, transparent: true, opacity: 0.35 });
  const fb = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); headG.add(o); return o; };
  for (const sx of [-0.048, 0.048]) { fb(0.04, 0.024, 0.012, mWhite, sx, 0.02, 0.128); fb(0.019, 0.019, 0.01, mEye, sx, 0.02, 0.135); fb(0.052, 0.012, 0.014, mHair, sx, 0.056, 0.129); }
  fb(0.032, 0.05, 0.035, mSkin, 0, -0.006, 0.137);
  fb(0.056, 0.012, 0.01, mLip, 0, -0.062, 0.125);
  const face = {
    mustache: fb(0.074, 0.02, 0.022, mHair, 0, -0.042, 0.133),
    goatee: fb(0.052, 0.05, 0.04, mHair, 0, -0.1, 0.112),
    beard: fb(0.235, 0.105, 0.17, mHair, 0, -0.072, 0.045),
    stubble: fb(0.232, 0.1, 0.168, mStub, 0, -0.072, 0.046),
  };
  const hb = (geo, x, y, z) => { const o = new THREE.Mesh(geo, mHair); o.position.set(x, y, z); headG.add(o); return o; };
  const styles = {
    mohawk: hb(new THREE.BoxGeometry(0.05, 0.13, 0.27), 0, 0.17, -0.01),
    afro: hb(new THREE.SphereGeometry(0.2, 12, 10), 0, 0.07, -0.025),
    pony: hb(new THREE.BoxGeometry(0.06, 0.18, 0.06), 0, -0.04, -0.175),
    bun: hb(new THREE.SphereGeometry(0.065, 10, 8), 0, 0.12, -0.12),
    spiky: hb(new THREE.ConeGeometry(0.16, 0.14, 7), 0, 0.15, 0),
  };
  const mHat = new THREE.MeshStandardMaterial({ color: 0x1d1d22, roughness: 0.7 });
  const hats = { cap: new THREE.Group(), beanie: new THREE.Group() };
  { const d = new THREE.Mesh(new THREE.SphereGeometry(0.155, 12, 8, 0, Math.PI * 2, 0, 1.5), mHat); d.position.y = 0.025; const br = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.015, 0.12), mHat); br.position.set(0, 0.035, 0.16); hats.cap.add(d, br); }
  { const d = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8, 0, Math.PI * 2, 0, 1.7), mHat); d.position.y = 0.02; d.scale.y = 1.15; hats.beanie.add(d); }
  for (const h of Object.values(hats)) { h.visible = false; headG.add(h); }
  for (const o of [...Object.values(face), ...Object.values(styles)]) o.visible = false;
  const shades = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.05, 0.05), darkTrim);
  shades.position.set(0, 0.03, 0.12);
  shades.visible = !!cfg.shades;
  headG.add(shades);
  const rig = { g, hips, headG, tw, label, mane, shades, cap, face, styles, hats, mats: { skin: mSkin, hair: mHair, top: mTop, bot: mBot, shoe: mShoe, eye: mEye, stub: mStub, hat: mHat } };
  for (const s of [-1, 1]) {
    // two-segment arm: shoulder -> elbow -> hand, so guards and punches can bend and extend
    const arm = new THREE.Group();
    arm.position.set(s * (tw / 2 + 0.06), 0.5, 0);
    const ab = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.28, 0.1), mTop);
    ab.position.y = -0.13;
    arm.add(ab);
    const fore = new THREE.Group();
    fore.position.y = -0.27;
    arm.add(fore);
    const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 6), mTop);
    fore.add(elbow);
    const fb = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.22, 0.092), mTop);
    fb.position.y = -0.11;
    fore.add(fb);
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.09), mSkin);
    hand.position.y = -0.255;
    fore.add(hand);
    hips.add(arm);
    rig[s < 0 ? "armL" : "armR"] = arm;
    rig[s < 0 ? "foreL" : "foreR"] = fore;
    const leg = new THREE.Group();
    leg.position.set(s * 0.13, -0.05, 0);
    const lb = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.8, 0.15), mBot);
    lb.position.y = -0.43;
    leg.add(lb);
    const shoe = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.08, 0.24), mShoe);
    shoe.position.set(0, -0.85, 0.05);
    leg.add(shoe);
    hips.add(leg);
    rig[s < 0 ? "legL" : "legR"] = leg;
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  scene.add(g);
  return rig;
}
export function makeChar(cfg) {
  return {
    rig: makeHuman(cfg), pos: new THREE.Vector3(), heading: 0,
    vel: new THREE.Vector3(), walkT: Math.random() * 7,
    animSpeed: 0, seat: 0, lean: 0, reach: 0, attached: false,
    seq: { phase: "idle", t: 0 }, door: -1, path: null,
    down: 0, dvel: new THREE.Vector3(), tilt: 0,
  };
}
// character customisation (from the menu): colours, hair, shades, the print on your back
export function applyLook(rig, L) {
  if (!L) return;
  rig.mats.skin.color.setHex(L.skin); rig.mats.hair.color.setHex(L.hair);
  rig.mats.top.color.setHex(L.top); rig.mats.bot.color.setHex(L.bot); rig.mats.shoe.color.setHex(L.shoe);
  const st = L.style || "short";
  rig.cap.visible = !["bald", "mohawk", "afro"].includes(st);
  rig.mane.visible = st === "long";
  rig.cap.scale.setScalar(st === "buzz" ? 0.97 : 1);
  if (rig.styles) for (const k in rig.styles) rig.styles[k].visible = st === k;
  if (rig.face) for (const k in rig.face) rig.face[k].visible = L.facial === k || (L.facial === "full" && (k === "beard" || k === "mustache"));
  if (rig.hats) { for (const k in rig.hats) rig.hats[k].visible = L.hat === k; if (L.hat && L.hat !== "none") { rig.cap.visible = rig.cap.visible && L.hat !== "beanie"; if (rig.styles) { rig.styles.mohawk.visible = rig.styles.spiky.visible = false; } } }
  if (rig.mats.eye) rig.mats.eye.color.setHex(L.eyes ?? 0x3b2a1a);
  if (rig.mats.stub) rig.mats.stub.color.setHex(L.hair);
  if (rig.mats.hat) rig.mats.hat.color.setHex(L.hatCol ?? 0x1d1d22);
  rig.shades.visible = !!L.shades;
  const text = String(L.back || "").toUpperCase().slice(0, 30);
  if (text !== rig.backText) {
    rig.backText = text;
    if (rig.label) { rig.hips.remove(rig.label); rig.label.geometry.dispose(); if (rig.label.material.map) rig.label.material.map.dispose(); rig.label.material.dispose(); rig.label = null; }
    const lines = text.split("\n").map((t) => t.trim().slice(0, 14)).filter(Boolean).slice(0, 2);
    if (lines.length) {
      rig.label = makeBackLabel(lines, rig.tw * 0.94, 0.24, lines.length > 1 ? 33 : 40, "#ffffff");
      rig.label.position.set(0, 0.3, -0.108);
      rig.label.rotation.y = Math.PI;
      rig.hips.add(rig.label);
    }
  }
}
export function vLocalToWorld(v, lx, lz, out) {
  const c = Math.cos(v.heading), s = Math.sin(v.heading);
  return out.set(c * lx + s * lz + v.pos.x, v.pos.y, -s * lx + c * lz + v.pos.z);
}
// distance from a point to an oriented box (0 = touching / inside)
export function boxDist(px, pz, x, z, h, hw, hl) {
  const c = Math.cos(h), s = Math.sin(h);
  const dx = px - x, dz = pz - z;
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  return Math.hypot(Math.max(Math.abs(lx) - hw, 0), Math.max(Math.abs(lz) - hl, 0));
}
export function pushWorld(ch, r) {
  ch.pos.x = THREE.MathUtils.clamp(ch.pos.x, -WALL, WALL);
  ch.pos.z = THREE.MathUtils.clamp(ch.pos.z, -WALL, WALL);
  for (const c of nearColliders(ch.pos.x, ch.pos.z, 2)) if (c.h > ch.pos.y + 0.4) circlePush(ch.pos, null, c, r, 0);   // skip what you're standing on
}
export function vehTop(v) {   // roof height above the vehicle's base
  if (v.topH == null) {
    if (v.type && v.type.up) v.topH = Math.max(v.type.body[3] + v.type.body[1] / 2, v.type.up[3] + v.type.up[1] / 2) + (v.bodyY || 0) * 0;
    else { v.group.updateMatrixWorld(true); _vb.setFromObject(v.body || v.group); v.topH = THREE.MathUtils.clamp(_vb.max.y - v.group.position.y, 0.8, 3.5); }
  }
  return v.topH;
}
// the highest car roof / bonnet under (x, z) you could be standing on (traffic too); remembers which one
export function vehicleTopAt(x, z, y) {
  let g = -1e9; standOn = null;
  for (const v of vehicles) {
    if (v.isHeli || v.isBike || !v.group.visible || (v === car && session.mode !== "foot")) continue;
    const dx = x - v.pos.x, dz = z - v.pos.z;
    if (Math.abs(dx) > 7 || Math.abs(dz) > 7) continue;
    const c = Math.cos(v.heading), s = Math.sin(v.heading), lx = dx * c - dz * s, lz = dx * s + dz * c;
    if (Math.abs(lx) > v.halfW || Math.abs(lz) > v.halfL) continue;
    let h = v.pos.y + vehTop(v);
    if (v.type && v.type.up) {   // bonnet and boot sit lower than the roof
      const b = v.type.body, u = v.type.up;
      h = v.pos.y + ((Math.abs(lz - u[4]) < u[2] / 2 && Math.abs(lx) < u[0] / 2) ? u[3] + u[1] / 2 : b[3] + b[1] / 2);
    }
    if (h <= y + 0.6 && h > g) { g = h; standOn = v; }
  }
  for (const t of traffic) {
    if (t.mode === "off" || t.type.bike) continue;
    const dx = x - t.pos.x, dz = z - t.pos.z;
    if (Math.abs(dx) > 7 || Math.abs(dz) > 7) continue;
    const c = Math.cos(t.heading), s = Math.sin(t.heading), lx = dx * c - dz * s, lz = dx * s + dz * c;
    const b = t.type.body, u = t.type.up;
    if (Math.abs(lx) > b[0] / 2 || Math.abs(lz) > b[2] / 2) continue;
    const h = (Math.abs(lz - u[4]) < u[2] / 2 && Math.abs(lx) < u[0] / 2) ? u[3] + u[1] / 2 : b[3] + b[1] / 2;
    if (h <= y + 0.6 && h > g) { g = h; standOn = t; }
  }
  return g;
}
export function pushFromVehicles(ch) {
  for (const v of vehicles) {
    const dx = ch.pos.x - v.pos.x, dz = ch.pos.z - v.pos.z;
    if (Math.abs(dx) > 7 || Math.abs(dz) > 7 || Math.abs(v.pos.y - ch.pos.y) > 1.6) continue;
    if (ch === player && !v.isHeli && !v.isBike && ch.pos.y > v.pos.y + vehTop(v) - 0.45) continue;   // up on top of it
    const c = Math.cos(v.heading), s = Math.sin(v.heading);
    let lx = dx * c - dz * s, lz = dx * s + dz * c;
    const HX = v.halfW + 0.37, HZ = v.halfL + 0.4;
    if (Math.abs(lx) < HX && Math.abs(lz) < HZ) {
      if (HX - Math.abs(lx) < HZ - Math.abs(lz)) lx = Math.sign(lx || 1) * HX;
      else lz = Math.sign(lz || 1) * HZ;
      ch.pos.x = v.pos.x + lx * c + lz * s;
      ch.pos.z = v.pos.z - lx * s + lz * c;
    }
  }
}
// waypoints in the car's local frame (so they follow a car that's still rolling)
export function buildDoorPath(ch, v, di) {
  const d = v.doors[di];
  const c = Math.cos(v.heading), s = Math.sin(v.heading);
  const dx = ch.pos.x - v.pos.x, dz = ch.pos.z - v.pos.z;
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  const ex = v.halfW + 1.05, ez = v.halfL + 1.0;
  const doorZ = d.hingeZ - 0.45;
  const pts = [];
  const mySide = lx >= 0 ? 1 : -1;
  if (mySide !== d.side) {
    // wrong side: walk around whichever bumper is the shorter trip
    const viaFront = Math.abs(ez - lz) + (ez - doorZ);
    const viaRear = Math.abs(-ez - lz) + (doorZ + ez);
    const endZ = viaFront <= viaRear ? ez : -ez;
    pts.push([mySide * ex, endZ], [d.side * ex, endZ]);
  }
  pts.push([d.side * (v.halfW + 1.0), doorZ]);
  return pts;
}
export function nearestVehicle(maxD) {
  let best = null, bd = maxD;
  for (const v of vehicles) {
    if (v.wreck || (v.kind === "police" && v.ai && v.ai.active && !v.ai.deployed)) continue;
    if (Math.abs(v.pos.y - player.pos.y) > 1.6) continue;   // a helicopter hovering overhead isn't in reach
    if ((v.kind === "ems" || v.kind === "fire") && v.ai && v.ai.active && v.ai.phase !== "work") continue;
    const d = boxDist(player.pos.x, player.pos.z, v.pos.x, v.pos.z, v.heading, v.halfW, v.halfL);
    if (d < bd) { bd = d; best = v; }
  }
  return best;
}
export function startEnter(v) {
  session.mode = "enter";
  set_car(v);                       // camera + headlights follow the car you're getting into
  attachHeadlights(v);
  v.lastUsed = performance.now();
  if (v.kind === "police") { if (v.ai) v.ai.active = false; crime("copcar"); }
  if ((v.kind === "ems" || v.kind === "fire") && v.ai && v.ai.active) { v.ai.active = false; crime("jack"); }
  v.fallen = false;   // pick the bike back up
  for (const ch of chars) {
    ch.veh = v; ch.door = entryDoor(ch, v);   // the front door on your side; you slide across if it's the passenger's
    ch.path = buildDoorPath(ch, v, ch.door);
    ch.lean = 0; ch.reach = 0;
    ch.seq = { phase: "walk", t: 0 };
  }
}
// which door to get in by: the driver's, or the front passenger door when you're standing on that side
// (then you slide over behind the wheel). Someone still at the wheel has to be pulled out of the driver's door.
export function entryDoor(ch, v) {
  if (!v.doors || v.doors.length < 2 || v.isBike || v.isHeli || (v.victim && v.victim.state === "seated")) return 0;
  const c = Math.cos(v.heading), s = Math.sin(v.heading);
  const lx = (ch.pos.x - v.pos.x) * c - (ch.pos.z - v.pos.z) * s;
  const drv = v.doors[0].side;
  if ((lx >= 0 ? 1 : -1) === drv) return 0;
  let best = 0;
  for (let k = 1; k < v.doors.length; k++)
    if (v.doors[k].side === -drv && (best === 0 || v.doors[k].hingeZ > v.doors[best].hingeZ)) best = k;
  return best;
}
export function startExit() {
  session.mode = "exit";
  for (const ch of chars) {
    ch.veh = car; ch.door = 0;
    ch.lean = 0; ch.reach = 0;
    ch.seq = { phase: "open2", t: 0 };
    car.doors[0].target = 1;
  }
}
export function beginSit(ch, v) {
  v.body.attach(ch.rig.g);        // keep world pose, join the car
  ch.attached = true;
  ch.seq.p0 = ch.rig.g.position.clone();
  ch.seq.q0 = ch.rig.g.quaternion.clone();
  ch.seq.phase = "sit"; ch.seq.t = 0;
}
export function updateSeq(ch, dt) {
  const sq = ch.seq, v = ch.veh;
  const d = v.doors[ch.door];
  if (sq.phase === "walk") {          // follow waypoints around the car
    sq.t += dt;
    const last = ch.path.length === 1;
    vLocalToWorld(v, ch.path[0][0], ch.path[0][1], cV);
    cV2.subVectors(cV, ch.pos); cV2.y = 0;
    const dist = cV2.length();
    if (dist < 0.3 || sq.t > 10) {
      if (!last && sq.t <= 10) ch.path.shift();
      else if (v.vel.length() > 1.0) {
        // car still braking to a stop: jog alongside the door
        ch.pos.x = cV.x; ch.pos.z = cV.z;
        ch.heading = v.heading; ch.animSpeed = Math.min(6, v.vel.length());
      } else {
        ch.pos.x = cV.x; ch.pos.z = cV.z;
        ch.animSpeed = 0;
        // square up to the door before reaching for the handle
        vLocalToWorld(v, d.side * v.halfW, d.hingeZ - 0.25, cV2);
        ch.heading = Math.atan2(cV2.x - ch.pos.x, cV2.z - ch.pos.z);
        d.target = 1;
        sq.phase = "open"; sq.t = 0;
      }
    } else {
      cV2.normalize();
      const sp = Math.min(6, 2 + dist * 2);
      ch.pos.addScaledVector(cV2, Math.min(sp * dt, dist));
      ch.heading = Math.atan2(cV2.x, cV2.z);
      ch.animSpeed = sp;
    }
    pushFromVehicles(ch);             // hard guarantee: no clipping
    ch.pos.y = landHeightAt(ch.pos.x, ch.pos.z, ch.pos.y);
  } else if (sq.phase === "open") {   // arm out, pull the handle
    ch.animSpeed = 0;
    ch.reach = Math.min(1, ch.reach + dt * 5);
    if (d.open > 0.82) {
      if (v.victim && v.victim.state === "seated") {
        v.victim.state = "pulled"; v.victim.timer = 0;
        sq.phase = "pull"; sq.t = 0;
      } else beginSit(ch, v);
    }
  } else if (sq.phase === "pull") {   // grab the driver and haul them out
    sq.t += dt;
    ch.reach = 1;
    ch.lean = -0.2 * Math.sin(Math.min(1, sq.t / 0.6) * Math.PI);
    if (!v.victim || v.victim.state !== "pulled" || sq.t > 2) {
      v.victim = null; ch.lean = 0;
      beginSit(ch, v);
    }
  } else if (sq.phase === "sit") {    // duck under the roof, fold in
    sq.t = Math.min(1, sq.t + dt / 0.7);
    const e = sq.t * sq.t * (3 - 2 * sq.t);
    const arc = Math.sin(Math.PI * e);
    ch.reach = Math.max(0, ch.reach - dt * 4);
    ch.lean = arc * 0.55;              // bend forward through the frame
    const st = doorSeat(v, ch.door);     // fitted so nobody pokes out of the car
    cV.set(st.x, st.y, st.z);
    ch.seatRec = st.rec; ch.seatLeg = st.leg ?? 1.5;
    ch.rig.g.position.lerpVectors(sq.p0, cV, e);
    ch.rig.g.position.y -= arc * 0.16; // crouch dip mid-entry
    ch.rig.g.quaternion.copy(sq.q0).slerp(seatQ, e);
    ch.seat = e;
    if (sq.t >= 1) {
      ch.lean = 0; d.target = 0;
      if (ch.door !== 0) { sq.phase = "shift"; sq.t = 0; sq.from = ch.door; }   // came in the passenger side
      else sq.phase = "seated";
    }
  } else if (sq.phase === "shift") {  // slide across the front seats to the wheel
    sq.t = Math.min(1, sq.t + dt / 0.75);
    const e = sq.t * sq.t * (3 - 2 * sq.t), arc = Math.sin(Math.PI * e);
    const a = doorSeat(v, sq.from), b = doorSeat(v, 0);
    ch.rig.g.position.set(a.x + (b.x - a.x) * e, a.y + (b.y - a.y) * e, a.z + (b.z - a.z) * e);
    ch.rig.g.quaternion.copy(seatQ);
    ch.seatRec = Math.max(a.rec + (b.rec - a.rec) * e, Math.max(a.rec, b.rec) * arc);
    ch.seatLeg = (a.leg ?? 1.5) + ((b.leg ?? 1.5) - (a.leg ?? 1.5)) * e;
    if (sq.t >= 1) {
      ch.door = 0; ch.reach = 0;
      ch.rig.g.position.set(b.x, b.y, b.z); ch.rig.g.quaternion.copy(seatQ);
      ch.seatRec = b.rec; ch.seatLeg = b.leg ?? 1.5;
      sq.phase = "seated";
    }
  } else if (sq.phase === "open2") {  // exiting: push the door open
    ch.reach = Math.min(1, ch.reach + dt * 5);
    if (d.open > 0.82) {
      sq.p0 = ch.rig.g.position.clone();
      sq.phase = "out"; sq.t = 0;
    }
  } else if (sq.phase === "out") {    // swing out, duck, stand up
    sq.t = Math.min(1, sq.t + dt / 0.6);
    const e = sq.t * sq.t * (3 - 2 * sq.t);
    const arc = Math.sin(Math.PI * e);
    ch.reach = Math.max(0, 1 - e * 2);
    ch.lean = arc * 0.55;
    cV.set(d.side * (v.halfW + 0.65), 0, d.hingeZ - 0.45);
    ch.rig.g.position.lerpVectors(sq.p0, cV, e);
    ch.rig.g.position.y -= arc * 0.16;
    ch.seat = 1 - e;
    if (sq.t >= 1) {
      scene.attach(ch.rig.g);
      ch.attached = false;
      ch.lean = 0; ch.reach = 0;
      ch.pos.copy(ch.rig.g.position);
      pushFromVehicles(ch);
      ch.pos.y = landHeightAt(ch.pos.x, ch.pos.z, v.pos.y + 0.5);
      ch.heading = v.heading;
      ch.vel.set(0, 0, 0);
      d.target = 0;
      sq.phase = "idle";
    }
  }
}
export function spawnP(x, y, z, vx, vy, vz, size, life, hex, alphaK = 1) {
  const i = pHead;
  pHead = (pHead + 1) % PCOUNT;
  const pt = parts[i];
  pt.p.set(x, y, z);
  pt.v.set(vx, vy, vz);
  pt.life = pt.max = life;
  pt.size = size;
  pt.alive = true;
  pt.alpha = (P_ALPHA[hex] !== undefined ? P_ALPHA[hex] : 0.62) * alphaK;
  pMesh2.setColorAt(i, _c.setHex(hex).multiplyScalar((0.85 + Math.random() * 0.3) * (gfxFlags.hdr ? GLOW_HEX[hex] || 1 : 1)));
  if (pMesh2.instanceColor) pMesh2.instanceColor.needsUpdate = true;
}
export function updateParts(dt) {
  for (let i = 0; i < PCOUNT; i++) {
    const pt = parts[i];
    if (!pt.alive) continue;
    pt.life -= dt;
    if (pt.life <= 0) {
      pt.alive = false;
      pMesh2.setMatrixAt(i, zeroM);
      pAlpha[i] = 0;
      continue;
    }
    pt.v.y += 1.4 * dt;
    pt.v.multiplyScalar(1 - 1.6 * dt);
    pt.p.addScaledVector(pt.v, dt);
    const t = 1 - pt.life / pt.max;
    let sc = pt.size * (0.4 + 1.8 * t);
    if (t > 0.7) sc *= 1 - (t - 0.7) / 0.3;
    _s.setScalar(Math.max(sc, 0.001));
    _m.compose(pt.p, _q, _s);
    pMesh2.setMatrixAt(i, _m);
    // fade in, fade out, and thin out anything drifting right in front of the lens
    const camD = pt.p.distanceTo(camera.position) - sc;
    pAlpha[i] = pt.alpha * Math.min(1, t / 0.12) * (t > 0.45 ? 1 - (t - 0.45) / 0.55 : 1) * THREE.MathUtils.clamp((camD - 0.8) / 4, 0, 1);
  }
  pMesh2.instanceMatrix.needsUpdate = true;
  pAlphaAttr.needsUpdate = true;
}

export function init() {
  player = makeChar({
    skin: 0xd9a878, hair: 0x20242c, top: 0x002a5c, bottom: 0x2b3a55, shoe: 0xe8e8ea,
    backLabel: ["UNIVERSITY", "OF TORONTO"], backFont: 33,   // varsity merch
  });
  chars = [player];
  player.rig.backText = "UNIVERSITY\nOF TORONTO";
  appliedLook = null;
  session = { mode: "foot" };
 // foot | enter | drive | exit

  cV = new THREE.Vector3(), cV2 = new THREE.Vector3();
  seatQ = new THREE.Quaternion();
  _vb = new THREE.Box3();
  standOn = null;
  tTop = (t) => Math.max(t.type.body[3] + t.type.body[1] / 2, t.type.up[3] + t.type.up[1] / 2);
  PCOUNT = 320;
  pGeoP = new THREE.SphereGeometry(1, 6, 5);
  pMatP = new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 1, depthWrite: false,
  });
  pAlpha = new Float32Array(PCOUNT);
  pAlphaAttr = new THREE.InstancedBufferAttribute(pAlpha, 1).setUsage(THREE.DynamicDrawUsage);
  pGeoP.setAttribute("aAlpha", pAlphaAttr);
  pMatP.onBeforeCompile = (sh) => {   // per-particle opacity
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float aAlpha;\nvarying float vAlpha;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvAlpha = aAlpha;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vAlpha;")
      .replace("vec4 diffuseColor = vec4( diffuse, opacity );", "vec4 diffuseColor = vec4( diffuse, opacity * vAlpha );");
  };
  // how opaque each kind of particle starts (smoke is thin, sparks / blood / fire are solid)
  P_ALPHA = { 0x9a9ca4: 0.26, 0x2a2a2e: 0.34, 0xd8d9de: 0.22, 0x777c88: 0.2, 0x9aa0aa: 0.3, 0xb9a184: 0.35, 0xb8b2a8: 0.45 };
  pMesh2 = new THREE.InstancedMesh(pGeoP, pMatP, PCOUNT);
  pMesh2.frustumCulled = false;
  pMesh2.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(pMesh2);
  parts = [];
  for (let i = 0; i < PCOUNT; i++)
    parts.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, max: 1, size: 1, alive: false, alpha: 0.6 });
  pHead = 0;
  _q = new THREE.Quaternion();
  _m = new THREE.Matrix4();
  _s = new THREE.Vector3();
  _c = new THREE.Color();
  zeroM = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < PCOUNT; i++) pMesh2.setMatrixAt(i, zeroM);
  pMesh2.instanceMatrix.needsUpdate = true;
  // fire, sparks and nitro are emitters: in HDR they get pushed past white so they bloom
  GLOW_HEX = { 0xff7a1a: 2.6, 0xffc23a: 3.2, 0xffd04a: 3.6, 0xffb347: 2.8, 0xffc06a: 3, 0xffd07a: 3.4, 0x4aa8ff: 3.2, 0xc8ecff: 3.6 };
}
