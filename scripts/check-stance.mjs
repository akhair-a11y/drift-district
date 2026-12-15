// Priority edit P2 (crouch, prone, body lean) in the real game code:
//  1. C crouches and SHIFT + C lies prone (again: stand up); walking speed drops to about half / a crawl, no sprint, no dash;
//     SPACE stands you up first (no jump), holding SHIFT while moving gets you up from a crouch; getting in a car stands you up;
//  2. crouched, the feet stay planted and nothing goes into the ground; prone, the body lies flat on the ground, not in it;
//  3. the camera, the bullet's start and where NPCs aim all come down with you;
//  4. the hitbox: a shot at head height misses you crouched, a shot at the waist misses you prone, a low shot still hits;
//  5. aiming crouched and prone puts the barrel on the aim point;
//  6. you can't lie down with your head in a wall, and crawling into one keeps your head out of it;
//  7. friends online see you crouch / lie down (posePeer), and their hitbox follows;
//  8. the body leans into a start, rocks back on a stop and banks into a turn, then settles;
//  9. nothing turns into NaN, and the stance costs next to nothing per frame.
// Exit code 1 on any failure.   npm run check:stance
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const THREE = await import("three");
const ST = await import("../src/game/stance.js");
const { ui } = await import("../src/game/ctx.js");
const P = m["05"], S = m["35"], C = m["18"], K = m["06"].keys, W = m["11"], L = m["01"], NPC = m["19"];
const pl = P.player, cp = C.pl;
m["07"].traffic.length = 0; m["08"].peds.length = 0;
let t = 0, bad = 0, nan = false;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const calm = () => { W.law.stars = 0; W.law.heat = 0; W.law.reports.length = 0; cp.hp = 100; };
const keysOff = () => { for (const k of ["f", "b", "l", "r", "hb", "nitro", "atk"]) K[k] = false; };
// (the redeveloped map, stage 27: an open level spot of its own instead of the old map's middle)
const NEWM = (await import("../src/game/map-mode.js")).NEWMAP, ORG = NEWM ? (await import("./test-spots.mjs")).openSpot(60, 0, [-3, 12]) : { x: 0, y: 0, z: 0 };   // (open 12 m to the left: the hitbox shots come from 10 m to that side)
const SP = { x: ORG.x, z: ORG.z };
function reset(x = SP.x, z = SP.z, h = 0) {
  keysOff(); calm(); P.session.mode = "foot"; pl.air = null; pl.down = 0; pl.tumble = null; pl.tilt = 0;
  pl.pos.set(x, ORG.y, z); pl.vel.set(0, 0, 0); pl.heading = h; cp.stam = 1; cp.stamOut = 0; cp.aimT = 0; cp.dodgeT = 0; cp.dodgeCD = 0; cp.lock = null;
  C.mouse.r = C.mouse.l = false; cp.wi = 0;
  ST.resetStance();
}
function run(sec, cb, dt = 1 / 60) {
  for (let i = 0; i < Math.round(sec / dt); i++) {
    t += dt; S.step(dt, t); if (i % 30 === 0) calm(); cb && cb(dt);
    const r = pl.rig;
    if (!nan && [pl.pos.x, pl.pos.z, pl.heading, r.hips.position.y, r.hips.rotation.x, r.hips.rotation.z, r.g.rotation.x, ST.STANCE.c, ST.STANCE.p, ST.STANCE.lp, ST.STANCE.lr].some((x) => !Number.isFinite(x))) { nan = true; fail("NaN in the stance or the pose"); }
  }
}
const _v = new THREE.Vector3();
const sole = (shin) => { shin.updateWorldMatrix(true, false); return shin.localToWorld(_v.set(0, -0.45, 0.05)).clone(); };
function extent() {   // lowest and highest point of the player's visible body (not the gun)
  const r = pl.rig; r.g.updateMatrixWorld(true);
  let lo = 9, hi = -9;
  const gun = C.gunGroup, b = new THREE.Box3();
  r.g.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    for (let q = o; q; q = q.parent) if (q === gun) return;
    b.setFromObject(o); lo = Math.min(lo, b.min.y); hi = Math.max(hi, b.max.y);
  });
  return [lo - pl.pos.y, hi - pl.pos.y];
}
const speed = (sec = 1.5) => { const p0 = pl.pos.clone(); run(sec); return pl.pos.distanceTo(p0) / sec; };

/* ---- 1. keys, speeds, getting up ---- */
reset(); run(0.3);
ST.toggleStance(false); run(0.6);
if (ST.STANCE.want !== "crouch" || ST.STANCE.c < 0.95) fail(`C doesn't crouch (c ${ST.STANCE.c.toFixed(2)})`);
K.f = true; run(0.5); const vC = speed(); K.f = false; run(0.4);
K.f = true; K.nitro = true; run(0.15); const sprintWhileLow = cp.sprint; K.f = K.nitro = false; run(0.3);
ST.toggleStance(true); run(1.2);
if (ST.STANCE.want !== "prone" || ST.STANCE.p < 0.99) fail(`SHIFT + C doesn't go prone (p ${ST.STANCE.p.toFixed(2)})`);
K.f = true; run(0.5); const vP = speed(); K.f = false; run(0.4);
cp.dashReq = true; run(0.1); const dashed = cp.dodgeT > 0;
K.hb = true; run(0.05); K.hb = false; run(0.05);
const jumpedFromProne = !!pl.air, upAfterSpace = ST.STANCE.want === "stand";
run(1.2);
K.hb = true; run(0.05); K.hb = false; const jumpsWhenUp = !!pl.air; run(1.5);
console.log(`speeds: crouch ${vC.toFixed(2)} m/s, prone ${vP.toFixed(2)} m/s (walk 5.3); sprint while low ${sprintWhileLow}, dash while prone ${dashed}; SPACE from prone: stands ${upAfterSpace}, jumps ${jumpedFromProne}; next SPACE jumps ${jumpsWhenUp}`);
if (vC < 2.2 || vC > 2.8) fail(`crouch-walk speed ${vC.toFixed(2)} m/s`);
if (vP < 0.9 || vP > 1.4) fail(`crawl speed ${vP.toFixed(2)} m/s`);
if (sprintWhileLow) fail("you can sprint while crouched");
if (dashed) fail("you can dash while prone");
if (!upAfterSpace || jumpedFromProne) fail("SPACE while prone should stand you up, not jump");
if (!jumpsWhenUp) fail("SPACE no longer jumps once you're standing");
reset(); run(0.2); ST.toggleStance(false); run(0.5); K.f = true; K.nitro = true; run(0.6);
const upOnShift = ST.STANCE.want === "stand"; K.f = K.nitro = false; run(0.5);
if (!upOnShift) fail("holding SHIFT while moving doesn't get you up from a crouch");
reset(); run(0.2); ST.toggleStance(true); run(1.0);
P.session.mode = "drive"; run(0.1);
if (ST.STANCE.want !== "stand" || ST.STANCE.c || ST.STANCE.p) fail("getting into a vehicle leaves the stance on");
P.session.mode = "foot"; run(0.3);
// toggles: C from prone -> crouch, C from crouch -> stand, SHIFT+C from prone -> stand
reset(); run(0.2); ST.toggleStance(true); run(1.0); ST.toggleStance(false);
const pc = ST.STANCE.want; ST.toggleStance(false); const cs = ST.STANCE.want;
ST.toggleStance(true); ST.toggleStance(true); const ps = ST.STANCE.want;
if (pc !== "crouch" || cs !== "stand" || ps !== "stand") fail(`toggles: prone+C=${pc}, crouch+C=${cs}, prone+SHIFT C=${ps}`);

/* ---- 2. feet planted, nothing in the ground ---- */
for (const [lbl, prone] of [["crouch", false], ["prone", true]]) {
  reset(); run(0.2); ST.toggleStance(prone); run(1.4);
  const [lo0, hi0] = extent();
  K.f = true; run(0.6);
  // the ankle (the shoe turns about it, flat on the ground when crouched): a foot is down when its ankle is at its lowest
  const ank = (shin) => { shin.updateWorldMatrix(true, false); return shin.localToWorld(_v.set(0, -0.4, 0)).clone(); };
  const tr = [[], []];
  let body = 0, f = 0, lo = lo0, hi = hi0;
  run(2, () => {
    tr[0].push(ank(pl.rig.shinL)); tr[1].push(ank(pl.rig.shinR));
    body += pl.vel.length(); f++;
    if (f % 10 === 0) { const e = extent(); lo = Math.min(lo, e[0]); hi = Math.max(hi, e[1]); }
  });
  let slip = 0, n = 0;
  if (!prone) for (const T of tr) {
    const floor = Math.min(...T.map((q) => q.y));
    for (let i = 1; i < T.length; i++) if (T[i].y < floor + 0.015 && T[i - 1].y < floor + 0.015) { slip += Math.hypot(T[i].x - T[i - 1].x, T[i].z - T[i - 1].z) * 60; n++; }
  }
  K.f = false; run(0.4);
  const ratio = slip / Math.max(1, n) / (body / f);
  console.log(`${lbl}: body from ${lo.toFixed(2)} to ${hi.toFixed(2)} m` + (prone ? "" : `, planted foot drifts ${(ratio * 100).toFixed(1)}% of body speed (${n} frames down)`));
  if (!prone && (n < 40 || ratio > 0.1)) fail(`crouch-walking: feet slide (${(ratio * 100).toFixed(1)}%, ${n} frames down)`);
  if (lo < (prone ? -0.12 : -0.05)) fail(`${lbl}: the body goes ${(-lo).toFixed(2)} m into the ground`);
  if (!prone && (hi > 1.5 || hi < 1.25)) fail(`crouch: the top of the body is at ${hi.toFixed(2)} m`);
  if (prone && hi > 0.75) fail(`prone: something sticks up to ${hi.toFixed(2)} m`);
}

/* ---- 3. camera, bullet start, where NPCs aim ---- */
{
  const cam = m["00"].camera.position, res = {};
  for (const [lbl, s] of [["stand", null], ["crouch", false], ["prone", true]]) {
    reset(); run(0.2); if (s !== null) ST.toggleStance(s); run(2.0);
    res[lbl] = { cam: cam.y - pl.pos.y, aim: ST.stanceAimY(), drop: ST.stanceDrop() };
  }
  console.log(`camera height: stand ${res.stand.cam.toFixed(2)}, crouch ${res.crouch.cam.toFixed(2)}, prone ${res.prone.cam.toFixed(2)} m; NPCs aim at ${res.stand.aim.toFixed(2)} / ${res.crouch.aim.toFixed(2)} / ${res.prone.aim.toFixed(2)} m; shots leave from ${(1.42 - res.crouch.drop).toFixed(2)} (crouch) / ${(1.42 - res.prone.drop).toFixed(2)} (prone) m`);
  if (!(res.stand.cam - res.crouch.cam > 0.3 && res.crouch.cam - res.prone.cam > 0.4)) fail("the camera doesn't come down with you");
  if (res.prone.cam < 0.6) fail(`the prone camera is ${res.prone.cam.toFixed(2)} m up, too close to the ground`);
  if (!(res.crouch.aim < 0.9 && res.prone.aim < 0.3 && res.stand.aim === 1.15)) fail("NPCs don't aim lower at a crouched or prone player");
}

/* ---- 4. hitbox ---- */
{
  const shoot = (y, side = false) => {   // a shot from 10 m to the side (or in front) at height y: does it hit the player?
    const o = side ? new THREE.Vector3(pl.pos.x + 10, pl.pos.y + y, pl.pos.z) : new THREE.Vector3(pl.pos.x, pl.pos.y + y, pl.pos.z + 10);
    const d = side ? new THREE.Vector3(-1, 0, 0) : new THREE.Vector3(0, 0, -1);
    const h = C.rayHit(o, d, 30, null, null);
    return h.kind === "player";
  };
  const rows = [];
  for (const [lbl, s, want] of [
    ["stand", null, { 1.68: true, 1.0: true, 0.25: false }],
    ["crouch", false, { 1.68: false, 1.0: true, 0.5: true }],
    ["prone", true, { 1.68: false, 1.0: false, 0.6: false, 0.25: true }],
  ]) {
    reset(); run(0.2); if (s !== null) ST.toggleStance(s); run(1.6);
    for (const [y, hit] of Object.entries(want)) for (const side of [false, true]) {
      const got = shoot(+y, side);
      if (got !== hit) fail(`${lbl}: a shot at ${y} m from the ${side ? "side" : "front"} ${got ? "hits" : "misses"}`);
    }
    rows.push(lbl);
  }
  // a crouched friend online: their proxy carries the stance and the hit test uses it
  const pr = { pos: new THREE.Vector3(0, 0, 0), heading: 0, stc: [1, 0], state: "pvp" };
  const o = new THREE.Vector3(0, 1.68, 10), d = new THREE.Vector3(0, 0, -1);
  const tC = C.personHit(o, d, pr.pos, false, pr), tS = C.personHit(o, d, pr.pos, false);
  if (tC !== Infinity || tS === Infinity) fail("a crouched friend's hitbox doesn't follow their stance");
  const pr2 = { pos: new THREE.Vector3(0, 0, 0), heading: 0, stc: [1, 1], state: "pvp" };
  const tP = C.personHit(new THREE.Vector3(0, 0.32, 10), d, pr2.pos, false, pr2);
  const head = ST.stanceHead(new THREE.Vector3(0, 0.38, 0.86), pr2.pos, 0, 1, 1), body = ST.stanceHead(new THREE.Vector3(0, 0.22, -0.4), pr2.pos, 0, 1, 1);
  if (tP === Infinity || !head || body) fail("a prone friend: head and body hits aren't told apart");
  console.log(`hitbox: standing / crouched / prone checked from the front and the side; friends' proxies follow their stance`);
}

/* ---- 5. aiming crouched and prone ---- */
{
  const tgt = { pos: new THREE.Vector3(), seat: 0, state: "walk", ko: false };
  const out = [];
  for (const id of ["pistol", "rifle", "sniper"]) for (const [lbl, s] of [["crouch", false], ["prone", true]]) {
    reset(); run(0.1); if (s) ST.toggleStance(true); else ST.toggleStance(false); run(1.4);
    cp.inv[id].owned = true; cp.wi = C.WI[id]; cp.inv[id].mag = C.WEAPONS[cp.wi].mag || 1; cp.reloadT = 0;
    const ay = s ? 0.35 : 1.0, aimAt = new THREE.Vector3(pl.pos.x, ay, pl.pos.z + 20);
    const lock = () => { tgt.pos.set(aimAt.x, ay - 1.15, aimAt.z); cp.lock = { ped: tgt, pos: tgt.pos }; cp.lockHold = 9; ui.cfgRef.current.autoAim = true; C.mouse.r = true; };
    lock(); run(0.8, lock);
    const model = C.gunModels[cp.wi];
    model.updateWorldMatrix(true, false);
    const bar = new THREE.Vector3(0, -1, 0).transformDirection(model.matrixWorld);
    const mz = model.userData.muzzle.getWorldPosition(new THREE.Vector3());
    const off = (Math.acos(Math.min(1, bar.dot(aimAt.clone().sub(mz).normalize()))) * 180) / Math.PI;
    out.push(`${id} ${lbl} ${off.toFixed(1)}° (muzzle ${mz.y.toFixed(2)} m)`);
    if (off > 4) fail(`${id} aiming ${lbl}: the barrel is ${off.toFixed(1)}° off the aim point`);
    if (mz.y - pl.pos.y < 0.05) fail(`${id} aiming ${lbl}: the muzzle is in the ground`);
    C.mouse.r = false; cp.lock = null; run(0.3);
  }
  console.log("aiming: " + out.join(", "));
}

/* ---- 6. walls ---- */
{
  const wall = L.colliders.find((c) => c.y0 === 0 && c.h > 4 && c.x1 - c.x0 > 6 && c.z1 - c.z0 > 6 &&
    L.nearColliders(c.x0 - 2.5, (c.z0 + c.z1) / 2, 2.6).length === 1);
  if (!wall) fail("no clear wall to test against");
  else {
    const z = (wall.z0 + wall.z1) / 2, gy = m["02"].landHeightAt(wall.x0 - 2, z, 0);
    reset(wall.x0 - 0.9, z, Math.PI / 2); pl.pos.y = gy; run(0.2);
    ST.toggleStance(true); run(0.3);
    const refused = ST.STANCE.want !== "prone";
    reset(wall.x0 - 2.6, z, Math.PI / 2); pl.pos.y = gy; run(0.2);
    ST.toggleStance(true); run(1.2);
    const allowed = ST.STANCE.want === "prone";
    let worst = -9;
    K.f = true; run(3, () => { worst = Math.max(worst, pl.pos.x + Math.sin(pl.heading) * 0.85 * ST.STANCE.p - wall.x0); }); K.f = false;
    console.log(`walls: lying down with the head in a wall ${refused ? "refused" : "ALLOWED"}, in the open ${allowed ? "allowed" : "REFUSED"}; crawling into it the head stays ${(-worst).toFixed(2)} m out`);
    if (!refused) fail("you can lie down with your head inside a wall");
    if (!allowed) fail("you can't lie down in the open");
    if (worst > -0.12) fail(`crawling into a wall puts the head ${(worst + 0.12).toFixed(2)} m into it`);
  }
}

/* ---- 7. friends online ---- */
{
  const O = m["31"], rig = P.makeHuman({ skin: 0xc68642, hair: 0x222222, top: 0x3366aa, bottom: 0x222233, shoe: 0x111111 });
  const peer = { rig, gun: new THREE.Group(), x: 40, y: 0, z: 0, h: 0, walkT: 0 };
  const st = { sp: 0, h: 0, w: 0, p: [40, 0, 0], stc: [1, 0] };
  for (let i = 0; i < 90; i++) O.posePeer(peer, st, 1 / 60, 0);
  rig.g.updateMatrixWorld(true);
  const hC = rig.headG.getWorldPosition(new THREE.Vector3()).y;
  st.stc = [1, 1]; let jump = 0, prev = null;
  for (let i = 0; i < 120; i++) {
    O.posePeer(peer, st, 1 / 60, 0); rig.g.updateMatrixWorld(true);
    const hp = rig.headG.getWorldPosition(new THREE.Vector3());
    if (prev) jump = Math.max(jump, hp.distanceTo(prev)); prev = hp;
  }
  const hP = prev.y;
  st.stc = undefined; for (let i = 0; i < 90; i++) O.posePeer(peer, st, 1 / 60, 0);
  rig.g.updateMatrixWorld(true);
  const hS = rig.headG.getWorldPosition(new THREE.Vector3()).y, shoeBack = rig.legPartsL.shoe.rotation.x === 0;
  console.log(`a friend online: head at ${hS.toFixed(2)} standing, ${hC.toFixed(2)} crouched, ${hP.toFixed(2)} prone; biggest head move in one frame ${(jump * 100).toFixed(1)} cm`);
  if (!(hS > 1.5 && hC < 1.35 && hP < 0.5)) fail("friends don't crouch / lie down when you do");
  if (jump > 0.12) fail(`a friend going prone jumps ${(jump * 100).toFixed(0)} cm in one frame (not smooth)`);
  if (!shoeBack) fail("a friend's shoes stay turned after standing up");
}

/* ---- 8. body lean ---- */
{
  reset(); run(0.5);
  let peak = 0, low = 0, settle = 0;
  K.f = true; K.nitro = true;
  run(1.2, () => { peak = Math.max(peak, ST.STANCE.lp); });
  K.f = K.nitro = false;
  run(1.2, (dt) => { low = Math.min(low, ST.STANCE.lp); if (Math.abs(ST.STANCE.lp) > 0.01) settle += dt; });
  let roll = 0;
  reset(); run(0.3); K.f = true; run(0.8);
  K.f = false; K.l = true; K.f = true;
  run(0.6, () => { roll = Math.abs(ST.STANCE.lr) > Math.abs(roll) ? ST.STANCE.lr : roll; }); keysOff(); run(1);
  const rest = Math.abs(ST.STANCE.lp) + Math.abs(ST.STANCE.lr);
  console.log(`lean: into a sprint start ${(peak * 57.3).toFixed(1)}°, back on the stop ${(low * 57.3).toFixed(1)}°, settles in ${settle.toFixed(2)} s; banks ${(roll * 57.3).toFixed(1)}° in a turn; at rest ${(rest * 57.3).toFixed(2)}°`);
  if (peak < 0.06) fail("no forward lean when you start running");
  if (low > -0.04) fail("no rock back when you stop");
  if (settle > 1.0) fail("the lean takes too long to settle");
  if (Math.abs(roll) < 0.04) fail("no bank into a turn");
  if (rest > 0.01) fail("the body doesn't come back upright");
}

/* ---- 9. cost ---- */
{
  const per = {};
  for (const [lbl, s] of [["stand", null], ["crouch", false], ["prone", true]]) {
    reset(); run(0.2); if (s !== null) ST.toggleStance(s); run(1.0); K.f = true; run(0.5);
    const t0 = performance.now(); run(3); per[lbl] = (performance.now() - t0) / 180; keysOff(); run(0.3);
  }
  const s0 = performance.now(); for (let i = 0; i < 20000; i++) { ST.stepLean(1 / 60, pl.vel, pl.heading, false); ST.stanceHit(pl.pos, pl.vel, pl.pos, 0, 1, 1); }
  const own = (performance.now() - s0) / 20000;
  console.log(`frame step: stand ${per.stand.toFixed(2)} ms, crouch ${per.crouch.toFixed(2)} ms, prone ${per.prone.toFixed(2)} ms; the stance's own maths ${(own * 1000).toFixed(2)} µs`);
  if (own > 0.02) fail(`the stance maths costs ${(own * 1000).toFixed(1)} µs a frame`);
  if (per.crouch > per.stand * 1.5 + 0.3 || per.prone > per.stand * 1.5 + 0.3) fail("crouching or lying down makes frames noticeably slower");
}

if (bad) { console.log(`${bad} stance check(s) failed`); process.exit(1); }
console.log("stance OK");
process.exit(0);
