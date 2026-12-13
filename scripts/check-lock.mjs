// Missile lock (headless, real game code). Helicopter missiles and the rocket launcher only lock on when you hold a
// target inside a small window round the crosshair, in range and in clear view:
//  1. a target in the window turns the ring yellow (acquiring) at once, and only locks (red) after LOCK.time;
//  2. a target just outside the window, out of range or behind a building never locks; drifting out for good drops the lock;
//  3. works on a remote player online, on a parked car, and from a helicopter's missiles;
//  4. fired without a lock the rocket flies straight; with a lock it homes on that target.
// Exit code 1 on any failure.   npm run check:lock
import { bootGame } from "./headless.mjs";
import * as THREE from "three";

const m = await bootGame();
const C = m["18"], G = m["20"], P = m["05"], V = m["04"], D = m["10"], B = m["01"], T = m["07"], N = m["08"];
const H = await import("../src/game/35e-step-hud.js");
const { camera, remoteTargets, mount } = await import("../src/game/00-scene.js");
let bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const { hw, mouse, pl, LOCK } = C;
const dt = 1 / 60;

// a quiet straight road: no traffic or people to confuse the scan
for (const t of T.traffic) t.mode = "off";
for (const p of N.peds) p.pos.set(5000, 0, 5000);
for (const v of V.vehicles) if (v !== V.car) v.group.visible = false;
const x0 = B.roadPos[6], z0 = B.roadPos[3] + 4;
P.session.mode = "foot";
P.player.pos.set(x0, 0, z0);
const from = new THREE.Vector3(x0, 1.42, z0);
// camera behind your shoulder looking down the road (+z)
const look = () => {
  camera.position.set(x0, 2.2, z0 - 4);
  camera.lookAt(x0, 1.6, z0 + 60);
  camera.updateMatrixWorld(true);
  camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
};
look();
mouse.in = true; mouse.x = mount.clientWidth / 2; mouse.y = mount.clientHeight / 2;
// put the crosshair on a world point
const _p = new THREE.Vector3();
const aimAt = (x, y, z) => { _p.set(x, y, z).project(camera); mouse.x = (_p.x * 0.5 + 0.5) * mount.clientWidth; mouse.y = (-_p.y * 0.5 + 0.5) * mount.clientHeight; };
const hold = (sec, skip = null, min = 8, max = 180) => { for (let i = 0; i < Math.round(sec * 60); i++) { look(); G.updateLock(dt, true, from, skip, min, max); } };
const off = () => G.updateLock(dt, false);

// a remote player standing 45 m down the road
const foe = { pos: new THREE.Vector3(x0, 0, z0 + 45), state: "pvp", remote: true, pvp: true, ko: false, heading: 0, mad: 0 };
remoteTargets.length = 0; remoteTargets.push(foe);

/* 1. acquiring, then locked */
off(); aimAt(foe.pos.x, 1, foe.pos.z);
hold(0.1);
if (hw.cand !== foe) fail("a player under the crosshair isn't picked up at all");
if (hw.lock) fail("it locked at once (should take a moment)");
hold(LOCK.time * 0.6);
if (hw.lock) fail(`it locked after ${(0.1 + LOCK.time * 0.6).toFixed(2)} s (lock time is ${LOCK.time} s)`);
hold(LOCK.time * 0.6);
if (hw.lock !== foe) fail("holding a player in the window never locked on");
console.log(`player 45 m away: acquiring at 0.1 s, locked by ${(0.1 + LOCK.time * 1.2).toFixed(2)} s`);

/* 2. outside the window, out of range, drifting out */
const H720 = mount.clientHeight;
off(); aimAt(foe.pos.x, 1, foe.pos.z); mouse.x += LOCK.win * H720 * 1.6;   // just outside the small window
hold(2);
if (hw.cand || hw.lock) fail("a player just outside the lock window was locked");
const oldWin = 0.1 * H720;   // the old (wide) window would have taken it
console.log(`window: ${Math.round(LOCK.win * H720)} px round the crosshair at 720p (it used to be about ${Math.round(oldWin)} px wide)`);
off(); foe.pos.set(x0, 0, z0 + 230); aimAt(foe.pos.x, 1, foe.pos.z);
hold(2);
if (hw.cand || hw.lock) fail("a player 230 m away (out of range) was locked");
foe.pos.set(x0, 0, z0 + 45);
off(); aimAt(foe.pos.x, 1, foe.pos.z); hold(LOCK.time + 0.2);
if (hw.lock !== foe) fail("lock lost after the range test");
mouse.x += LOCK.win * H720 * 3; hold(0.5);
if (hw.lock) fail("the lock stayed after the crosshair moved well off the target");
// a short wobble out of the window doesn't reset it
off(); aimAt(foe.pos.x, 1, foe.pos.z); hold(LOCK.time + 0.2);
const mx = mouse.x; mouse.x += LOCK.win * H720 * 3; hold(0.06); mouse.x = mx; hold(0.05);
if (hw.lock !== foe) fail("a split-second wobble out of the window reset the lock");
// a player knocked down drops the lock
foe.state = "down"; hold(0.1);
if (hw.lock) fail("still locked on a downed player");
foe.state = "pvp";

// behind a building: no lock
{
  let spot = null;
  const o = from.clone(), d = new THREE.Vector3();
  for (let dz = 20; dz <= 120 && !spot; dz += 5) for (const dx of [-30, -20, 20, 30]) {
    const p = new THREE.Vector3(x0 + dx, 1, z0 + dz); d.subVectors(p, o); const L = d.length(); d.normalize();
    const h = C.rayHit(o.clone(), d, L, "player", null);
    if (h.kind === "wall" && h.t < L - 6) { spot = p; break; }
  }
  if (!spot) console.log("(no building next to this road to hide behind; skipped)");
  else {
    foe.pos.set(spot.x, 0, spot.z); off(); aimAt(spot.x, 1, spot.z); hold(2);
    if (hw.cand || hw.lock) fail("locked onto a player hidden behind a building");
    else console.log("player behind a building: no lock");
    foe.pos.set(x0, 0, z0 + 45);
  }
}

/* 3. a parked car, and the helicopter missiles */
const pc = V.buildFromTraffic(T.TTYPES[0], 0x3a6ea5);
if (!pc) fail("no parked car to test with");
else {
  remoteTargets.length = 0;
  pc.group.visible = true; pc.pos.set(x0 + 2, 0, z0 + 35); pc.group.position.copy(pc.pos);
  off(); aimAt(pc.pos.x, 0.9, pc.pos.z); hold(LOCK.time + 0.2);
  if (hw.lock !== pc) fail("couldn't lock onto a parked car in the window");
  else console.log("parked car 35 m away: locked");
  pc.group.visible = false;
  remoteTargets.push(foe);
}

/* 4. firing the rocket launcher: straight without a lock, homing with one */
pl.wi = C.WI.rpg; pl.inv.rpg.mag = 5; pl.reloadT = 0;
const fire = () => { const n = D.rockets.length; m["19"].playerFire(); return D.rockets[n]; };
off(); aimAt(foe.pos.x + 3, 1, foe.pos.z - 10); mouse.x += LOCK.win * H720 * 2;
const r1 = fire();
if (!r1) fail("the rocket launcher didn't fire");
else if (r1.tgt) fail("a rocket fired without a lock still homed in");
aimAt(foe.pos.x, 1, foe.pos.z); hold(LOCK.time + 0.2); pl.reloadT = 0;
const r2 = fire();
if (!r2) fail("the rocket launcher didn't fire the second time");
else if (!r2.tgt || !r2.tgt() || r2.tgt().distanceTo(foe.pos) > 2) fail("a rocket fired with a lock didn't home on the locked player");
else console.log("rocket launcher: straight without a lock, homes with one");

/* the HUD ring: white window, yellow while acquiring, red when locked */
const ch = { style: {}, dataset: {} };
const { ui } = await import("../src/game/ctx.js");
ui.crossRef.current = ch;
const hud = () => { look(); try { H.stepHud(dt, 1, false, { onFoot: true, fpos: P.player.pos, fvel: new THREE.Vector3(), fhead: 0, speed01: 0 }); } catch (e) { console.log("hud: " + e.message.split("\n")[0]); } return ch.dataset.lock; };
off(); mouse.x += LOCK.win * H720 * 3; G.updateLock(dt, true, from, null, 8, 180);
const s0 = hud();
aimAt(foe.pos.x, 1, foe.pos.z); hold(0.1); const s1 = hud(), c1 = ch.style.borderColor;
hold(LOCK.time + 0.2); const s2 = hud(), c2 = ch.style.borderColor;
console.log(`HUD ring: ${s0} -> ${s1} (${c1}) -> ${s2} (${c2})`);
if (s0 !== "none") fail(`HUD with no target reads "${s0}"`);
if (s1 !== "acq" || c1 !== "#ffd60a") fail("HUD isn't yellow while acquiring");
if (s2 !== "lock" || c2 !== "#ff3b30") fail("HUD isn't red when locked");

/* helicopter missiles use the same window */
const heli = V.buildHeli(0x2c8a5a);
heli.pos.set(x0, 40, z0); heli.group.position.copy(heli.pos); heli.heading = 0;
const hFrom = new THREE.Vector3(x0, 40, z0);
const lookH = () => { camera.position.set(x0, 44, z0 - 12); camera.lookAt(x0, 0, z0 + 60); camera.updateMatrixWorld(true); camera.matrixWorldInverse.copy(camera.matrixWorld).invert(); };
lookH();
foe.pos.set(x0, 0, z0 + 50);
off(); aimAt(foe.pos.x, 1, foe.pos.z);
for (let i = 0; i < 60 * (LOCK.time + 0.2); i++) { lookH(); G.updateLock(dt, true, hFrom, heli, 8, 200); }
if (hw.lock !== foe) fail("helicopter missiles couldn't lock a player in the window");
mouse.x += LOCK.win * H720 * 1.6; off();
for (let i = 0; i < 60 * 2; i++) { lookH(); G.updateLock(dt, true, hFrom, heli, 8, 200); }
if (hw.lock || hw.cand) fail("helicopter missiles locked a player outside the window");
else console.log("helicopter missiles: same small window");

console.log(bad ? `${bad} problem(s)` : "missile lock OK");
process.exit(bad ? 1 : 0);
