// Player movement (stage 14.1) in the real game code:
//  1. planted feet: while a foot is on the ground it stays put (walk, sprint, strafing and backing up while aiming),
//     and no foot sinks into the ground;
//  2. quick starts and stops, the same distance at 30, 60 and 144 fps;
//  3. turning takes a body's time (no instant snap) but a full turn-around is still quick;
//  4. a landing dips the knees and you can run on straight away; sprint and the double-tap dash still work;
//  5. friends online walk with planted feet too (posePeer);
//  6. nothing turns into NaN.
// Exit code 1 on any failure.   npm run check:move
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const THREE = await import("three");
const P = m["05"], S = m["35"], C = m["18"], K = m["06"].keys, W = m["11"];
const pl = P.player;
m["07"].traffic.length = 0; m["08"].peds.length = 0;   // an empty street, so nothing bumps into the test
let t = 0, bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const calm = () => { W.law.stars = 0; W.law.heat = 0; W.law.reports.length = 0; C.pl.hp = 100; };
const keysOff = () => { for (const k of ["f", "b", "l", "r", "hb", "nitro", "atk"]) K[k] = false; };
// (the redeveloped map, stage 27: an open level spot of its own instead of the old map's middle)
const NEWM = (await import("../src/game/map-mode.js")).NEWMAP, ORG = NEWM ? (await import("./test-spots.mjs")).openSpot(60, 0, [-3, 24], 15) : { x: 0, y: 0, z: 0 };   // (room for the 20 m strafe to the left and the back-up too, not just the walk ahead)
function reset() {
  keysOff(); calm(); P.session.mode = "foot"; pl.air = null; pl.down = 0; pl.tumble = null; pl.tilt = 0;
  pl.pos.set(ORG.x, ORG.y, ORG.z); pl.vel.set(0, 0, 0); pl.heading = 0; C.pl.stam = 1; C.pl.stamOut = 0; C.pl.aimT = 0; C.pl.dodgeT = 0; C.pl.dodgeCD = 0;
}
const _v = new THREE.Vector3();
const sole = (shin) => { shin.updateWorldMatrix(true, false); return shin.localToWorld(_v.set(0, -0.45, 0.05)).clone(); };
let nan = false;
function run(sec, dt, cb) {
  for (let i = 0; i < Math.round(sec / dt); i++) {
    t += dt; S.step(dt, t); if (i % 30 === 0) calm(); cb && cb(dt);
    const r = pl.rig;
    if (!nan && [pl.pos.x, pl.pos.y, pl.pos.z, pl.heading, r.hips.position.y, r.legL.rotation.x, r.legR.rotation.x, r.shinL.rotation.x, r.shinR.rotation.x, r.legL.rotation.z].some((x) => !Number.isFinite(x))) { nan = true; fail("NaN in the player pose"); }
  }
}
const wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

/* ---- 1. planted feet ---- */
function feet(label, keys, aim, maxRatio) {
  reset(); run(0.4, 1 / 60); Object.assign(K, keys);
  const hold = () => { if (aim) C.pl.aimT = 0.3; };
  run(1.0, 1 / 60, hold);
  let a0 = sole(pl.rig.shinL), b0 = sole(pl.rig.shinR), slip = 0, n = 0, low = 0, body = 0, frames = 0;
  const down = [0, 0];
  run(3, 1 / 60, (dt) => {
    hold();
    const a = sole(pl.rig.shinL), b = sole(pl.rig.shinR);
    [[a, a0], [b, b0]].forEach(([f, f0], i) => {
      if (f.y - pl.pos.y < 0.03) { slip += Math.hypot(f.x - f0.x, f.z - f0.z) / dt; n++; down[i]++; }
      low = Math.min(low, f.y - pl.pos.y);
    });
    body += pl.vel.length(); frames++;
    a0 = a; b0 = b;
  });
  keysOff();
  const ratio = slip / Math.max(1, n) / (body / frames);
  console.log(`${label}: ${(body / frames).toFixed(1)} m/s, planted foot drifts ${(slip / Math.max(1, n)).toFixed(2)} m/s (${(ratio * 100).toFixed(1)}% of body speed), feet down ${down[0]}/${down[1]} frames, lowest ${low.toFixed(3)} m`);
  if (down[0] < 20 || down[1] < 20) fail(`${label}: a foot hardly touches the ground (${down})`);
  if (ratio > maxRatio) fail(`${label}: feet slide (${(ratio * 100).toFixed(1)}% of body speed)`);
  if (low < -0.03) fail(`${label}: a foot sinks ${(-low).toFixed(3)} m into the ground`);
  return body / frames;
}
const walkV = feet("walk", { f: true }, false, 0.08);
const sprintV = feet("sprint", { f: true, nitro: true }, false, 0.08);
feet("aim + strafe", { l: true }, true, 0.12);
feet("aim + back up", { b: true }, true, 0.1);
if (walkV < 5 || walkV > 5.6) fail(`walk speed changed (${walkV.toFixed(2)})`);
if (sprintV < 8.4 || sprintV > 9) fail(`sprint speed changed (${sprintV.toFixed(2)})`);

/* ---- 2. starts, stops, frame rate ---- */
reset(); run(0.3, 1 / 60); K.f = true;
let ta = 0; run(0.8, 1 / 60, (dt) => { if (pl.vel.length() < 5.3 * 0.9) ta += dt; });
K.f = false; let ts = 0; run(0.8, 1 / 60, (dt) => { if (pl.vel.length() > 0.3) ts += dt; });
console.log(`start: 90% of walking speed in ${ta.toFixed(2)} s · stop in ${ts.toFixed(2)} s`);
if (ta > 0.35) fail(`starting feels slow (${ta.toFixed(2)} s)`);
if (ts > 0.3 || ts < 0.08) fail(`stopping is ${ts < 0.08 ? "instant" : "slidey"} (${ts.toFixed(2)} s)`);
const dist = [];
for (const fps of [30, 60, 144]) {
  reset(); run(0.3, 1 / fps); const p0 = pl.pos.clone();
  K.f = true; run(1.5, 1 / fps); K.f = false; run(0.8, 1 / fps);
  dist.push(pl.pos.distanceTo(p0));
}
console.log(`1.5 s of walking: ${dist.map((d) => d.toFixed(2)).join(" / ")} m at 30 / 60 / 144 fps`);
if (Math.max(...dist) - Math.min(...dist) > 0.02 * Math.max(...dist)) fail("movement depends on the frame rate");

/* ---- 3. turning ---- */
for (const [label, sprint] of [["walking", false], ["sprinting", true]]) {
  reset(); run(0.3, 1 / 60); K.f = true; K.nitro = sprint; run(1.2, 1 / 60);
  const h0 = pl.heading; let prev = pl.heading, maxRate = 0, done = -1, tt = 0;
  K.f = false; K.b = true;
  run(1, 1 / 60, (dt) => { maxRate = Math.max(maxRate, Math.abs(wrap(pl.heading - prev)) / dt); prev = pl.heading; tt += dt; if (done < 0 && Math.abs(Math.abs(wrap(pl.heading - h0)) - Math.PI) < 0.1) done = tt; });
  keysOff();
  console.log(`turn back while ${label}: fastest ${maxRate.toFixed(1)} rad/s, turned round in ${done.toFixed(2)} s`);
  if (maxRate > 16.5) fail(`turning snaps while ${label} (${maxRate.toFixed(1)} rad/s)`);
  if (done < 0 || done > 0.6) fail(`turning round takes too long while ${label} (${done.toFixed(2)} s)`);
}

/* ---- 4. landing, sprint, dash ---- */
reset(); run(0.5, 1 / 60);
const standY = pl.rig.hips.position.y;
K.hb = true; run(0.1, 1 / 60); K.hb = false;
let airT = 0; run(2, 1 / 60, (dt) => { if (pl.air) airT += dt; });
if (airT < 0.5) fail(`jump too short (${airT.toFixed(2)} s in the air)`);
reset(); run(0.4, 1 / 60); K.hb = true; run(0.05, 1 / 60); K.hb = false;
let landed = -1, minY = 9, k2 = 0;
run(2, 1 / 60, () => { k2++; if (landed < 0 && !pl.air && k2 > 3) landed = k2; if (landed > 0 && k2 - landed < 30) minY = Math.min(minY, pl.rig.hips.position.y); });
const dip = standY - minY, back = Math.abs(pl.rig.hips.position.y - standY);
console.log(`landing: knees take ${(dip * 100).toFixed(1)} cm, back up to within ${(back * 100).toFixed(1)} cm`);
if (dip < 0.02) fail("no landing dip");
if (back > 0.01) fail("hips don't come back up after a landing");
reset(); run(0.4, 1 / 60); K.f = true; K.hb = true; run(0.05, 1 / 60); K.hb = false;
let runOn = -1; run(1.6, 1 / 60, () => { if (!pl.air && runOn < 0 && k2 >= 0) runOn = 0; });
if (pl.vel.length() < 4.5) fail(`can't run on after landing (${pl.vel.length().toFixed(1)} m/s)`);
keysOff();
reset(); run(0.4, 1 / 60); K.f = true; run(0.5, 1 / 60);
const d0 = pl.pos.clone(); C.pl.dashReq = true; run(0.38, 1 / 60);
const dashD = pl.pos.distanceTo(d0);
console.log(`dash: ${dashD.toFixed(2)} m in 0.38 s (walking alone covers ${(5.3 * 0.38).toFixed(2)})`);
if (dashD < 5.3 * 0.38 + 1.5) fail("the dash burst is gone");
keysOff();

/* ---- 5. friends online ---- */
{
  const O = m["31"], rig = P.makeHuman({ skin: 0xc68642, hair: 0x222222, top: 0x3366aa, bottom: 0x222233, shoe: 0x111111 });
  const peer = { rig, gun: new THREE.Group(), x: 40, y: 0, z: 0, h: 0, walkT: 0 };
  const st = { sp: 5.3, h: 0, w: 0, p: [40, 0, 0] };
  let f0 = null, slip = 0, n = 0;
  for (let i = 0; i < 240; i++) {
    peer.z += 5.3 / 60;
    O.posePeer(peer, st, 1 / 60, 0);
    rig.g.updateMatrixWorld(true);
    const a = rig.shinL.localToWorld(_v.set(0, -0.45, 0.05)).clone();
    if (i > 60 && f0 && a.y < 0.03) { slip += Math.hypot(a.x - f0.x, a.z - f0.z) * 60; n++; }
    f0 = a;
  }
  const ratio = slip / Math.max(1, n) / 5.3;
  console.log(`a friend walking: planted foot drifts ${(ratio * 100).toFixed(1)}% of body speed (${n} frames down)`);
  if (n < 20 || ratio > 0.08) fail("friends' feet slide");
}

// Exercise the same physical-key path as the window listeners.
{
  const { ui } = await import("../src/game/ctx.js");
  ui.menuCtl.current = { isOpen: false };
  m["06"].set_startedFlag(true);
  const H = m["33"];
  const ev = (code, repeat = false) => ({ code, repeat, preventDefault() {} });
  const down = (code, repeat) => H.onKeyDown(ev(code, repeat));
  const up = code => H.onKeyUp(ev(code));
  const cfg = ui.cfgRef.current;
  ui.cfgRef.current = { ...cfg, binds: undefined };
  keysOff();
  for (const [a,b,k] of [["KeyW","ArrowUp","f"], ["KeyS","ArrowDown","b"], ["KeyA","ArrowLeft","l"],
                          ["KeyD","ArrowRight","r"], ["ShiftLeft","ShiftRight","nitro"]]) {
    for (const [x,y] of [[a,b],[b,a]]) {
      down(x); down(y); down(y,true); up(x);
      if (!K[k]) fail("lost held " + y);
      up(y);
      if (K[k]) fail("stuck " + y);
    }
  }
  ui.cfgRef.current = { ...cfg, binds: { fwd: "KeyI", shift: "ShiftLeft" } };
  down("KeyW");
  if (K.f) fail("original forward binding still active");
  down("KeyI"); down("KeyD"); down("ShiftLeft");
  if (!K.f || !K.r || !K.nitro) fail("remapped simultaneous inputs");
  C.mouse.l = C.mouse.r = C.mouse.m = true;
  H.onWindowBlur();
  down("KeyI",true);
  if (K.f || K.r || K.nitro || C.mouse.l || C.mouse.r || C.mouse.m) fail("stuck inputs after focus loss");
  up("KeyI"); down("KeyI");
  if (!K.f) fail("fresh input ignored after focus returned");
  ui.gameApi.current.releaseInputs();
  down("ArrowUp"); up("ArrowUp");
  if (K.f) fail("menu retained old movement keys");
  ui.cfgRef.current = cfg;
}
if (bad) { console.log(`${bad} movement check(s) failed`); process.exit(1); }
console.log("movement OK");
process.exit(0);
