// race settings (laps), Race HQ garage, race bookkeeping on each car (flats)
import * as THREE from "three";
import { scene } from "./00-scene.js";
import { addCollider } from "./01-city-layout.js";
import { spawnP, vLocalToWorld } from "./05-player.js";
import { rr2 } from "./07-traffic.js";

// state owned by this file
export let RHQ, RACE, race, raceHint, raceCam, raceInviteSeen, raceBest, raceLock;
export let raceClock, raceReal, rtNow, fmtT, ordinal, wrapA, neonMat, ringWall;
export let ringFloor, ringSign, ringTex, RC, rcMats, _rsp;
// setters for other files
export function set_race(v) { return (race = v); }
export function set_raceHint(v) { return (raceHint = v); }
export function set_raceCam(v) { return (raceCam = v); }
export function set_raceInviteSeen(v) { return (raceInviteSeen = v); }
export function set_raceBest(v) { return (raceBest = v); }
export function set_raceLock(v) { return (raceLock = v); }
export function set_raceClock(v) { return (raceClock = v); }
export function set_raceReal(v) { return (raceReal = v); }

export function checkerTex(n, a, b) {
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d"), q = 64 / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { g.fillStyle = (i + j) % 2 ? a : b; g.fillRect(i * q, j * q, q, q); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.encoding = THREE.sRGBEncoding;
  return t;
}
export function canvasTex(w, h, draw) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
  return t;
}
export function textSprite(lines, w, h, col) {
  const t = canvasTex(512, 128, (g) => {
    g.fillStyle = "rgba(14,12,30,0.72)";
    g.beginPath(); g.roundRect ? g.roundRect(8, 8, 496, 112, 28) : g.rect(8, 8, 496, 112); g.fill();
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = col; g.font = "800 50px ui-sans-serif, system-ui, sans-serif"; g.fillText(lines[0], 256, lines[1] ? 50 : 64);
    if (lines[1]) { g.fillStyle = "#ffffff"; g.font = "600 26px ui-sans-serif, system-ui, sans-serif"; g.fillText(lines[1], 256, 96); }
  });
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false, transparent: true, toneMapped: false, fog: false }));
  sp.scale.set(w, h, 1);
  return sp;
}
// Racing keeps every car's own body (since batch 2: you race the car you drove in with). The "race skin" is now just the
// race bookkeeping on the car's own wheels: which tyres are flat (shot out), where each wheel sits, rim sparks.
// v.raceSkin.userData.wheels[k] = { g, t, sx, sz, front, flat, y0, s0 } — one entry per wheel of the car (2 on bikes).
export function setRaceSkin(v, on) {
  if (on && !v.raceSkin) {
    v.raceSkin = new THREE.Group();
    v.raceSkin.visible = false;
    const wheels = (v.wheels || []).map((w) => ({ g: w.g, t: w.t, sx: w.g.position.x, sz: w.g.position.z, front: w.front, flat: false, y0: w.g.position.y, s0: w.t.scale.clone() }));
    v.raceSkin.userData = { wheels, spin: 0 };
  }
  if (!v.raceSkin) return;
  if (on === !!v.raceSkinOn) return;
  v.raceSkinOn = on;
  if (!on) { setFlats(v, 0); v.group.rotation.set(0, v.heading, 0); }
}
export function setFlats(v, mask) {
  if (!v.raceSkin) return;
  v.raceSkin.userData.wheels.forEach((w, k) => {
    const f = !!(mask & (1 << k));
    if (f === w.flat) return;
    w.flat = f;
    w.t.scale.set(w.s0.x, w.s0.y * (f ? 0.72 : 1), w.s0.z * (f ? 0.72 : 1));
    w.g.position.y = w.y0 - (f ? (v.wr || 0.36) * 0.28 : 0);
  });
}
// sparks off bare rims (the car's own wheels spin and steer in its physics)
export function raceSkinTick(v, dt, speed, steerA) {
  const U = v.raceSkin.userData;
  for (const w of U.wheels) {
    if (w.flat && speed > 6 && Math.random() < dt * 30) {
      vLocalToWorld(v, w.sx, w.sz, _rsp);
      spawnP(_rsp.x, v.pos.y + 0.08, _rsp.z, -v.vel.x * 0.15 + rr2(-2, 2), rr2(0.5, 2.5), -v.vel.z * 0.15 + rr2(-2, 2), rr2(0.06, 0.12), 0.3, Math.random() < 0.7 ? 0xffc04a : 0xffffff, 1);
    }
  }
}

export function init() {
  /* =====================================================================
     STREET RACE — drive into RACE HQ (the garage across from Ayan Autos)
     and stop on the chequered pad. Friends get 20 s to join (solo races
     get three AI rivals), then every racer goes to the Drift District
     Raceway: a circuit far outside the city with hills, banked corners,
     crests, a tunnel, a bridge and two shortcuts (a dirt route with
     jumps, and a jump over the river). Racing handling, race cars,
     pickups (nitro, overdrive, repair, ammo), drive-by tyre shooting,
     live positions, results, a winner's lap of honour, then home.
     ===================================================================== */
  RHQ = { x0: 9, x1: 35, z0: -126, z1: -104, H: 6.5 };
  RACE = { ring: { x: 25, z: -115 }, ringR: 4.2, laps: 3, lobby: 20, sectors: 8, rivals: 3 };
  race = null, raceHint = "", raceCam = null, raceInviteSeen = "", raceBest = 0, raceLock = null;
  raceClock = 0, raceReal = 0;
               // real time, minus any pause (a solo game stops while the menu is open)
  rtNow = () => raceClock;
  fmtT = (t) => { const m = Math.floor(t / 60), sx = t - m * 60; return m + ":" + (sx < 10 ? "0" : "") + sx.toFixed(2); };
  ordinal = (n) => n + (n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th");
  wrapA = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  neonMat = (hex, k = 2.2) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k) });
  /* ---------- RACE HQ: a drive-in garage on the block east of spawn ---------- */
  ringWall = undefined, ringFloor = undefined, ringSign = undefined, ringTex = undefined;
  {
    const { x0, x1, z0, z1, H } = RHQ;
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x1d1b24, roughness: 0.75, metalness: 0.2 });
    const wall = (x, z, w, d) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, H, d), wallMat);
      m.position.set(x, H / 2, z); m.castShadow = true; m.receiveShadow = true; scene.add(m);
      addCollider(x - w / 2, x + w / 2, z - d / 2, z + d / 2, H);
    };
    wall(x1, (z0 + z1) / 2, 0.6, z1 - z0);
    wall((x0 + x1) / 2, z0, x1 - x0, 0.6);
    wall((x0 + x1) / 2, z1, x1 - x0, 0.6);
    wall(x0 + 0.3, z0 + 2.2, 0.6, 4.4);
    wall(x0 + 0.3, z1 - 2.2, 0.6, 4.4);
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.4, z1 - z0), wallMat);
    lintel.position.set(x0 + 0.3, H - 0.7, (z0 + z1) / 2); scene.add(lintel);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 + 0.8, 0.4, z1 - z0 + 0.8), wallMat);
    roof.position.set((x0 + x1) / 2, H + 0.2, (z0 + z1) / 2); roof.castShadow = true; scene.add(roof);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x24222b, roughness: 0.3, metalness: 0.4 }));
    floor.position.set((x0 + x1) / 2, 0.035, (z0 + z1) / 2); floor.receiveShadow = true; scene.add(floor);
    const strip = (mat, x, y, z, w, h, d) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); scene.add(m); };
    const red = neonMat(0xff2a3a), amber = neonMat(0xffc23a), white = neonMat(0xfff4e0, 1.8);
    strip(red, x1 - 0.35, 4.2, (z0 + z1) / 2, 0.05, 0.1, z1 - z0 - 1);
    strip(amber, (x0 + x1) / 2, 4.2, z0 + 0.35, x1 - x0 - 1, 0.1, 0.05);
    strip(amber, (x0 + x1) / 2, 4.2, z1 - 0.35, x1 - x0 - 1, 0.1, 0.05);
    for (const z of [-121, -115, -109]) strip(white, (x0 + x1) / 2 + 2, H - 0.06, z, 18, 0.06, 0.4);
    for (const dz of [-1.2, 1.2]) {
      const l = new THREE.Mesh(new THREE.PlaneGeometry(14, 0.5).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffc23a, transparent: true, opacity: 0.7 }));
      l.position.set(x0 + 8, 0.045, RACE.ring.z + dz); scene.add(l);
    }
    const tx = canvasTex(1024, 192, (g) => {
      g.fillStyle = "#120f1a"; g.fillRect(0, 0, 1024, 192);
      for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? "#eee" : "#111"; g.fillRect(i * 64, 0, 64, 14); g.fillRect(i * 64 + 32, 178, 32, 14); g.fillStyle = i % 2 ? "#111" : "#eee"; g.fillRect(i * 64 + 32, 0, 32, 14); }
      g.font = "italic 900 104px 'Segoe UI', Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.shadowColor = "#ff2a3a"; g.shadowBlur = 26; g.fillStyle = "#ffe2c2"; g.fillText("RACE HQ", 512, 100);
    });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(13, 2.4), new THREE.MeshBasicMaterial({ map: tx }));
    sign.position.set(x0 - 0.12, H + 1.5, (z0 + z1) / 2); sign.rotation.y = -Math.PI / 2; scene.add(sign);
    ringTex = checkerTex(4, "#ffffff", "#15151c"); ringTex.repeat.set(8, 1);
    ringWall = new THREE.Mesh(new THREE.CylinderGeometry(RACE.ringR, RACE.ringR, 1.3, 48, 1, true),
      new THREE.MeshBasicMaterial({ map: ringTex, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
    ringWall.position.set(RACE.ring.x, 0.65, RACE.ring.z);
    ringFloor = new THREE.Mesh(new THREE.RingGeometry(RACE.ringR - 0.45, RACE.ringR, 48),
      new THREE.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
    ringFloor.rotation.x = -Math.PI / 2; ringFloor.position.set(RACE.ring.x, 0.06, RACE.ring.z);
    ringSign = textSprite(["STREET RACE", "stop on the pad · ENTER"], 7, 1.75, "#ffd34d");
    ringSign.position.set(RACE.ring.x, 3.6, RACE.ring.z);
    scene.add(ringWall, ringFloor, ringSign);
  }
  /* ---------- race materials (track props) ---------- */
  RC = { W: 1.96, L: 4.55, wx: 0.86, wz: 1.42, wr: 0.36 };
  rcMats = {
    glass: new THREE.MeshStandardMaterial({ color: 0x0b0d14, metalness: 0.9, roughness: 0.08 }),
    black: new THREE.MeshStandardMaterial({ color: 0x111114, metalness: 0.3, roughness: 0.55 }),
    carbon: new THREE.MeshStandardMaterial({ color: 0x1c1d22, metalness: 0.6, roughness: 0.35 }),
    tyre: new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.92 }),
    rim: new THREE.MeshStandardMaterial({ color: 0xc8ccd4, metalness: 1, roughness: 0.22 }),
    head: neonMat(0xeaf6ff, 2.8), tail: neonMat(0xff1a2a, 2.4), white: new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.4 }),
  };
  _rsp = new THREE.Vector3();
}
