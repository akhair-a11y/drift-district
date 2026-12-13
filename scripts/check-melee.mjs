// Hand-to-hand fighting (stage 14.2) in the real game code:
//  1. punches only land within arm's reach and in front of you; stepping in never teleports you;
//  2. LMB taps chain jab → cross → hook → uppercut; holding or mashing can't throw punches faster than they animate;
//  3. RMB + LMB throws a heavy punch that breaks a raised guard (a jab doesn't); F kicks, a second F the roundhouse;
//     the kicking foot really comes up;
//  4. no stun-lock: a brawler you keep hitting shakes it off, and so do you;
//  5. the bat still swings; a friend's kick poses without errors; nothing turns into NaN.
// Exit code 1 on any failure.   npm run check:melee
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const THREE = await import("three");
const P = m["05"], S = m["35"], C = m["18"], K = m["06"].keys, W = m["11"], N = m["19"], X = m["10"], PD = m["08"];
const { ui } = await import("../src/game/ctx.js");
const pl = P.player, cp = C.pl, mouse = C.mouse;
m["07"].traffic.length = 0;
PD.peds.length = 1;                      // one opponent, no passers-by
const foe = PD.peds[0];
let t = 0, bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const calm = () => { W.law.stars = 0; W.law.heat = 0; W.law.reports.length = 0; cp.hp = 100; };
const keysOff = () => { for (const k of ["f", "b", "l", "r", "hb", "nitro", "atk"]) K[k] = false; mouse.l = mouse.r = mouse.m = false; };
let nan = false;
const step = (n = 1) => {
  for (let i = 0; i < n; i++) {
    t += 1 / 60; S.step(1 / 60, t); calm();
    const r = pl.rig;
    if (!nan && [pl.pos.x, pl.pos.z, r.legR.rotation.x, r.legR.rotation.z, r.shinR.rotation.x, r.hips.position.y, r.armR.rotation.x].some((x) => !Number.isFinite(x))) { nan = true; fail("NaN in the player pose"); }
  }
};
const SP = { x: 30, z: 0 };
// you at SP facing +z, the opponent `d` metres away at angle `ang` (0 = straight ahead), not swinging back
function setup(d, ang = 0, opts = {}) {
  keysOff(); calm();
  ui.cfgRef.current.autoAim = !!opts.auto;
  P.session.mode = "foot"; pl.air = null; pl.down = 0; pl.tumble = null; pl.tilt = 0;
  pl.pos.set(SP.x, 0, SP.z); pl.vel.set(0, 0, 0); pl.heading = 0;
  cp.wi = C.WI[opts.weapon || "fists"]; cp.inv[opts.weapon || "fists"].owned = true;
  cp.atk = null; cp.cool = 0; cp.comboT = 0; cp.combo = 0; cp.queued = false; cp.kickT = 0; cp.block = false; cp.react = 0; cp.poiseT = 0; cp.chainN = 0;
  cp.punchWas = cp.kickWas = false;
  Object.assign(foe, { state: "fight", fighter: true, armed: false, mad: 12, hp: 5000, ko: false, seat: 0, fs: "circle", fsT: 99, fsDur: 99, react: 0, kbx: 0, kbz: 0, poiseT: 0, chainN: 0, cop: false, tilt: 0, lift: 0, vel: foe.vel || new THREE.Vector3() });
  foe.pos.set(SP.x + Math.sin(ang) * d, 0, SP.z + Math.cos(ang) * d);
  foe.heading = Math.atan2(SP.x - foe.pos.x, SP.z - foe.pos.z);   // facing you
  step(2);
}
const hold = (sec, fn) => { for (let i = 0; i < Math.round(sec * 60); i++) { fn && fn(i); step(); } };
const pin = () => { foe.pos.set(foe.pos.x, 0, foe.pos.z); foe.fsT = Math.max(foe.fsT, 0.5); foe.fs = foe.fs === "windup" || foe.fs === "strike" ? "circle" : foe.fs; };
function tap(btn) { mouse[btn] = true; step(); mouse[btn] = false; }
function kickTap() { K.atk = true; step(); K.atk = false; }
const dmgOf = (fn, sec = 0.9) => { const h0 = foe.hp; fn(); hold(sec, () => { foe.fsT = 9; if (foe.fs === "windup" || foe.fs === "strike") foe.fs = "circle"; }); return h0 - foe.hp; };

/* ---- 1. reach and aim ---- */
{
  setup(1.2); const dmg = dmgOf(() => tap("l"));
  if (dmg <= 0) fail("a jab at arm's length (1.2 m) didn't land");
  setup(2.3); const p0 = pl.pos.clone(); const dmg2 = dmgOf(() => tap("l"));
  if (dmg2 > 0) fail("a jab landed from 2.3 m");
  setup(2.3, 0, { auto: true }); const q0 = pl.pos.clone(); const dmg3 = dmgOf(() => tap("l"), 0.4); const moved = pl.pos.distanceTo(q0);
  setup(1.2, 1.9); const dmg4 = dmgOf(() => tap("l"));
  console.log(`jab: lands at 1.2 m (${dmg}), misses at 2.3 m (${dmg2}), auto-aim step-in ${moved.toFixed(2)} m (${dmg3 > 0 ? "landed" : "short"}), to the side ${dmg4}`);
  if (moved > 0.95) fail(`the step-in moves you ${moved.toFixed(2)} m in one punch (teleport)`);
  if (dmg4 > 0) fail("a jab landed on someone beside you");
}
/* ---- 2. combos and spam ---- */
{
  setup(1.15); const kinds = [];
  for (let i = 0; i < 4; i++) { tap("l"); if (cp.atk) kinds.push(cp.atk.kind); let k = 0; while (cp.atk && k++ < 90) { pin(); step(); } hold(0.05, pin); }
  console.log(`taps: ${kinds.join(" → ")}`);
  if (kinds.join() !== "jab,cross,hook,upper") fail(`combo order ${kinds.join()}`);
  const count = (pattern) => {
    setup(1.15); let n = 0, last = 0; foe.hp = 1e9;
    hold(3, (i) => { pattern(i); pin(); if (cp.atk && cp.atk.id !== last) { last = cp.atk.id; n++; } });
    keysOff(); return n;
  };
  const held = count(() => { mouse.l = true; });
  const mashed = count((i) => { mouse.l = i % 2 === 0; });
  console.log(`3 s holding LMB: ${held} punches · mashing every frame: ${mashed}`);
  if (held < 3) fail("holding LMB no longer keeps punching");
  if (held > 7 || mashed > 8) fail("punches can be spammed faster than they animate");
}
/* ---- 3. heavy punch, guard break, kicks ---- */
{
  setup(1.15); mouse.r = true; step(3); tap("l"); const kind = cp.atk && cp.atk.kind;
  const dmg = dmgOf(() => {}, 0.9); mouse.r = false;
  setup(1.15); const jab = dmgOf(() => tap("l"));
  console.log(`heavy punch (RMB + LMB): ${kind}, ${dmg} damage (a jab: ${jab})`);
  if (kind !== "heavy") fail("RMB + LMB didn't throw a heavy punch");
  if (!(dmg > jab * 1.8)) fail("the heavy punch doesn't hit harder");
  setup(1.15); foe.fs = "block"; foe.fsT = 5; const blockedJab = dmgOf(() => tap("l"), 0.5);
  setup(1.15); foe.fs = "block"; foe.fsT = 5; mouse.r = true; step(2); tap("l"); let broke = false;
  const h0 = foe.hp; hold(0.8, () => { if (foe.fs === "stagger") broke = true; }); mouse.r = false;
  console.log(`against a raised guard: jab ${blockedJab} damage, heavy ${h0 - foe.hp} damage${broke ? ", guard broken" : ""}`);
  if (blockedJab > 0) fail("a jab went through a raised guard");
  if (!(h0 - foe.hp > 0) || !broke) fail("the heavy punch doesn't break a guard");
  setup(1.5); kickTap(); const k1 = cp.atk && cp.atk.kind;
  let footUp = 0; const kh0 = foe.hp;
  const sole = new THREE.Vector3();
  hold(0.4, () => { pl.rig.shinR.updateWorldMatrix(true, false); footUp = Math.max(footUp, pl.rig.shinR.localToWorld(sole.set(0, -0.45, 0.05)).y - pl.pos.y); });
  const kickDmg = kh0 - foe.hp;
  hold(0.1); kickTap(); let k2 = null; hold(1, () => { if (cp.atk && cp.atk.kind !== "kick" && !k2) k2 = cp.atk.kind; });
  console.log(`F: ${k1} (foot ${footUp.toFixed(2)} m up, ${kickDmg} damage at 1.5 m), F again: ${k2}`);
  if (k1 !== "kick") fail("F with fists doesn't kick");
  if (k2 !== "round") fail("a second F doesn't throw the roundhouse");
  if (kickDmg <= 0) fail("the kick didn't land at 1.5 m");
  if (footUp < 0.55) fail(`the kicking foot only comes ${footUp.toFixed(2)} m up`);
  setup(1.15); mouse.m = true; step(); mouse.m = false;
  if (!cp.atk || cp.atk.kind !== "kick") fail("the middle mouse button doesn't kick");
}
/* ---- 4. no stun-lock ---- */
{
  setup(1.1); foe.fsT = 0.3; foe.fs = "circle"; foe.hp = 1e9;
  let stun = 0, worst = 0, shook = 0;
  hold(8, (i) => {
    mouse.l = i % 6 < 3;                                    // keep tapping
    if (foe.state === "down" || foe.state === "getup") { stun = 0; if (foe.state === "down") foe.timer = Math.min(foe.timer, 0.2); }
    else if (foe.fs === "stagger" || foe.react > 0.2) { stun += 1 / 60; worst = Math.max(worst, stun); } else stun = 0;
    if ((foe.poiseT || 0) > X.simNow) shook++;   // (any frame: a 1-in-60 sample could miss a short shake-off)
    foe.pos.set(SP.x, 0, SP.z + 1.1);
  });
  keysOff();
  console.log(`8 s of non-stop punching: longest the brawler stayed stunned ${worst.toFixed(2)} s, shook it off ${shook > 0 ? "yes" : "no"}`);
  if (worst > 2.2) fail(`stun-lock: the brawler stayed stunned ${worst.toFixed(2)} s`);
  // bigger swings and knock-downs can break a run up before it gets long, so if 8 s of punching never built one, land
  // a fourth quick hit on purpose and check that one is shaken off
  if (!shook) {
    setup(1.1); foe.hp = 1e9; foe.fs = "circle"; foe.fsT = 9; foe.chainN = 3; foe.chainT0 = X.simNow; foe.poiseT = 0;
    tap("l"); hold(0.6, (i) => { foe.pos.set(SP.x, 0, SP.z + 1.1); if ((foe.poiseT || 0) > X.simNow) shook++; });
    keysOff();
    console.log(`  a fourth quick hit on purpose: shook it off ${shook > 0 ? "yes" : "no"}`);
  }
  if (!shook) fail("the brawler never shook off a string of hits");
  setup(1.0); foe.atkKind = "jab";
  const kb = [];
  for (let i = 0; i < 5; i++) { cp.kbx = cp.kbz = 0; N.npcStrike(foe, 1.0, 0, -1); kb.push(Math.abs(cp.kbz)); hold(0.25); }
  console.log(`five jabs in a row on you: knockback ${kb.map((k) => k.toFixed(1)).join(" ")}`);
  if (!(kb[3] < 0.01 && kb[4] < 0.01) && !(kb[2] < 0.01 && kb[3] < 0.01)) fail("you can be stun-locked by a string of punches");
}
/* ---- 5. bat, friends, NaN ---- */
{
  setup(1.9, 0, { weapon: "bat" }); const d = dmgOf(() => tap("l"));
  console.log(`bat at 1.9 m: ${d} damage`);
  if (d <= 0) fail("the bat swing misses at 1.9 m");
  const O = m["31"], rig = P.makeHuman({ skin: 0xc68642, hair: 0x222222, top: 0x3366aa, bottom: 0x222233, shoe: 0x111111 });
  const peer = { rig, gun: new THREE.Group(), x: 50, y: 0, z: 0, h: 0, walkT: 0 };
  for (const ak of ["kick", "round", "heavy"]) {
    try { O.posePeer(peer, { sp: 0, h: 0, w: 0, p: [50, 0, 0], g: 1, ak, at: 0.2 }, 1 / 60, 0); }
    catch (e) { fail(`a friend's ${ak} pose throws: ${e.message}`); }
    if (!Number.isFinite(rig.armR.rotation.x)) fail(`a friend's ${ak} pose is NaN`);
  }
}

if (bad) { console.log(`${bad} melee check(s) failed`); process.exit(1); }
console.log("melee OK");
process.exit(0);
