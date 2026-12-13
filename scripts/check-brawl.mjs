// Big, physical hand-to-hand fighting (stage 14.9), in the real game code:
//  1. your swings are exaggerated: the body leans back in the wind-up and drives well forward through the hit, the
//     shoulders turn a long way, the punching arm draws right back, and a free swing lunges you a step forward
//     (never through someone standing in front of you); heavier moves take longer to land;
//  2. knockback: a jab shoves, a cross sends them stumbling back with arms windmilling, much further;
//  3. a knock-down is a limp fall: it tips over faster and faster (not at a steady rate), lands in a fraction of a
//     second, bounces once, the arms flop, it slides on; a bat swing spins the body round, a jab doesn't;
//  4. someone floored gets back up and stands normally; a car knock-down falls the same way;
//  5. a friend online throwing a heavy punch leans into it on your screen;
//  6. no NaN, nobody sinks into the road.
// Exit code 1 on any failure.   npm run check:brawl
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const THREE = await import("three");
const P = m["05"], S = m["35"], C = m["18"], K = m["06"].keys, W = m["11"], PD = m["08"];
const MF = await import("../src/game/melee-feel.js");
const { ui } = await import("../src/game/ctx.js");
const pl = P.player, cp = C.pl, mouse = C.mouse, ATK = PD.ATK;
m["07"].traffic.length = 0;
PD.peds.length = 1;
const foe = PD.peds[0];
let t = 0, bad = 0, nan = false;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const step = (n = 1, each) => {
  for (let i = 0; i < n; i++) {
    t += 1 / 60; S.step(1 / 60, t);
    W.law.stars = 0; W.law.heat = 0; W.law.reports.length = 0; cp.hp = 100;
    each && each(i);
    const r = pl.rig;
    if (!nan && [pl.pos.x, pl.pos.z, r.hips.rotation.x, r.hips.rotation.y, r.armR.rotation.x, foe.pos.x, foe.pos.y, foe.tilt, foe.heading].some((x) => !Number.isFinite(x))) { nan = true; fail("NaN in a pose"); }
    if (foe.pos.y < -0.01) fail(`the floored body sank into the road (${foe.pos.y.toFixed(2)})`);
  }
};
const SP = { x: 30, z: 0 };
function setup(d, opts = {}) {
  for (const k of ["f", "b", "l", "r", "hb", "nitro", "atk"]) K[k] = false;
  mouse.l = mouse.r = mouse.m = false;
  ui.cfgRef.current.autoAim = !!opts.auto;
  P.session.mode = "foot"; pl.air = null; pl.down = 0; pl.tumble = null; pl.tilt = 0;
  pl.pos.set(SP.x, 0, SP.z); pl.vel.set(0, 0, 0); pl.heading = 0;
  const wid = opts.weapon || "fists"; cp.wi = C.WI[wid]; cp.inv[wid].owned = true;
  cp.atk = null; cp.cool = 0; cp.comboT = 0; cp.combo = 0; cp.queued = false; cp.kickT = 0; cp.block = false; cp.react = 0; cp.poiseT = 0; cp.chainN = 0; cp.punchWas = cp.kickWas = false;
  Object.assign(foe, { state: opts.walker ? "walk" : "fight", fighter: !opts.walker, armed: false, mad: 12, hp: opts.hp ?? 5000, ko: false, seat: 0, fs: "circle", fsT: 99, fsDur: 99, react: 0, kbx: 0, kbz: 0, poiseT: 0, chainN: 0, cop: false, tilt: 0, lift: 0, stumbleT: 0, walkSpd: 0 });
  MF.endFall(foe);
  foe.pos.set(SP.x, 0, SP.z + d); foe.vel.set(0, 0, 0); foe.heading = Math.PI;
  step(2);
}
const calmFoe = () => { foe.fsT = 9; if (foe.fs === "windup" || foe.fs === "strike") foe.fs = "circle"; };
const tap = (btn) => { mouse[btn] = true; step(); mouse[btn] = false; };

/* ---- 1. your swing ---- */
{
  setup(6);   // nobody in reach: a free swing
  const r = pl.rig, z0 = pl.pos.z, gR = r.armR.rotation.x;
  mouse.r = true; step(3); mouse.l = true; step(1); mouse.l = false; mouse.r = false;
  let leanMin = 9, leanMax = -9, twMin = 9, twMax = -9, armBack = -9;
  step(50, () => {
    if (!cp.atk) return;
    leanMin = Math.min(leanMin, r.hips.rotation.x); leanMax = Math.max(leanMax, r.hips.rotation.x);
    twMin = Math.min(twMin, r.hips.rotation.y); twMax = Math.max(twMax, r.hips.rotation.y);
    if (cp.atk.t < ATK.heavy.at) armBack = Math.max(armBack, r.armR.rotation.x - gR);
  });
  const lunge = pl.pos.z - z0;
  console.log(`heavy punch: body lean ${leanMin.toFixed(2)} to ${leanMax.toFixed(2)} rad, shoulders turn ${(twMax - twMin).toFixed(2)} rad, arm drawn back ${armBack.toFixed(2)} rad, lunge ${lunge.toFixed(2)} m, lands at ${ATK.heavy.at.toFixed(2)} s`);
  if (!(leanMin < 0)) fail("the heavy punch doesn't lean back into the wind-up");
  if (!(leanMax > 0.45)) fail(`the heavy punch doesn't drive the body forward (${leanMax.toFixed(2)})`);
  if (!(twMax - twMin > 1.6)) fail(`the shoulders barely turn (${(twMax - twMin).toFixed(2)} rad)`);
  if (!(armBack > 0.35)) fail(`the punching arm isn't drawn back (${armBack.toFixed(2)})`);
  if (!(lunge > 0.38 && lunge < 0.6)) fail(`a free heavy punch lunges ${lunge.toFixed(2)} m (want about half a metre)`);
  if (!(ATK.heavy.at > ATK.jab.at * 2.5 && ATK.bat.at >= 0.33)) fail("heavy moves don't take longer to land than a jab");
  // lunging at someone standing close in front: stops short of them
  setup(1.0, { walker: true }); foe.hp = 1e9;
  mouse.r = true; step(3); mouse.l = true; step(1); mouse.l = false; mouse.r = false;
  let closest = 9; step(50, () => { closest = Math.min(closest, Math.hypot(foe.pos.x - pl.pos.x, foe.pos.z - pl.pos.z)); });
  console.log(`heavy punch with someone 1 m in front: closest ${closest.toFixed(2)} m`);
  if (closest < 0.55) fail(`the lunge walked you into them (${closest.toFixed(2)} m)`);
}

/* ---- 2. knockback ---- */
const shove = (moves) => {
  setup(1.15); foe.hp = 1e9; foe.poiseT = 0;
  const z0 = foe.pos.z; let stumble = 0, armsUp = 0;
  const save = Math.random; Math.random = () => 0.999;   // no knock-downs here
  for (const mv of moves) tap(mv);
  step(80, (i) => { calmFoe(); if (foe.stumbleT > 0) stumble = Math.max(stumble, foe.stumbleT); if (i === 8) armsUp = foe.stumbleT > 0 ? 1 : 0; });
  Math.random = save;
  return { d: foe.pos.z - z0, stumble, armsUp };
};
{
  const jab = shove(["l"]);
  setup(1.15); cp.combo = 1; cp.comboT = 0.5;   // the next tap is a cross
  const z0 = foe.pos.z; let st = 0;
  const save = Math.random; Math.random = () => 0.999;
  tap("l"); const kind = cp.atk && cp.atk.kind;
  step(80, () => { calmFoe(); st = Math.max(st, foe.stumbleT || 0); });
  Math.random = save;
  const cross = { d: foe.pos.z - z0, stumble: st };
  console.log(`knockback: a jab shoves ${jab.d.toFixed(2)} m (stumble ${jab.stumble > 0 ? "yes" : "no"}); a ${kind} ${cross.d.toFixed(2)} m, stumbling back ${cross.stumble.toFixed(2)} s`);
  if (kind !== "cross") fail(`expected a cross, threw a ${kind}`);
  if (!(jab.d > 0.25 && jab.d < 1.5)) fail(`a jab shoves them ${jab.d.toFixed(2)} m`);
  if (jab.stumble > 0) fail("a jab sends them stumbling");
  if (!(cross.stumble > 0.4)) fail("a cross doesn't send them stumbling back");
  if (!(cross.d > jab.d * 1.4 && cross.d > 0.9)) fail(`a cross only shoves them ${cross.d.toFixed(2)} m`);
}

/* ---- 3. the fall ---- */
function fallFrom(weapon, kind) {
  setup(weapon === "bat" ? 1.6 : 1.15, { weapon, walker: true, hp: 5 });
  let h0 = 0;
  tap("l");
  const s = { tilts: [], land: -1, bounce: 0, flop: 0, w: [], spin: 0, rest: 0, hit: -1, dist: 0 };
  const z0 = foe.pos.z;
  step(120, (i) => {
    if (foe.state !== "down") return;
    if (s.hit < 0) { s.hit = i; h0 = foe.heading; }   // (knockPed turns them to face the hit first)
    s.tilts.push(foe.tilt); s.w.push(foe.fallW || 0);
    if (s.land < 0 && foe.landT >= 0) s.land = i;
    if (s.land >= 0 && i - s.land < 20) s.bounce = Math.max(s.bounce, foe.tilt + Math.PI / 2);
    if (s.land >= 0) s.flop = Math.max(s.flop, Math.abs(MF.flop(foe, m["10"].simNow)));
  });
  s.spin = Math.abs(foe.heading - h0); s.rest = foe.tilt; s.dist = Math.hypot(foe.pos.x - SP.x, foe.pos.z - (SP.z + 1.15));
  s.kind = kind; return s;
}
{
  for (const [wp, kind] of [["fists", "jab"], ["bat", "bat"]]) {
    const s = fallFrom(wp, kind);
    if (s.hit < 0) { fail(`a ${kind} on someone with 5 hp didn't floor them`); continue; }
    const fallT = s.land >= 0 ? (s.land - s.hit) / 60 : -1;
    // speeding up: the tilt changes faster near the end of the fall than at the start
    const n = s.tilts.length, early = Math.abs(s.tilts[Math.min(n - 1, 4)] - s.tilts[0]), lateI = Math.max(5, s.land - s.hit - 1), late = Math.abs(s.tilts[lateI] - s.tilts[lateI - 4]);
    console.log(`${kind} knock-out: flat in ${fallT.toFixed(2)} s (speeding up: ${early.toFixed(2)} then ${late.toFixed(2)} rad per 4 frames), bounce ${s.bounce.toFixed(2)} rad, arms flop ${s.flop.toFixed(2)}, spun ${s.spin.toFixed(2)} rad, slid ${s.dist.toFixed(2)} m, resting at ${s.rest.toFixed(2)}`);
    if (!(fallT > 0.2 && fallT < 0.9)) fail(`a ${kind} knock-out takes ${fallT.toFixed(2)} s to hit the ground`);
    if (!(late > early * 1.5)) fail(`a ${kind} knock-out falls at a steady rate, not like a limp body`);
    if (!(s.bounce > 0.03)) fail(`a ${kind} knock-out doesn't bounce off the ground`);
    if (!(s.flop > 0.3)) fail(`the arms don't flop when a ${kind} knock-out lands`);
    if (Math.abs(s.rest + Math.PI / 2) > 0.02) fail(`a ${kind} knock-out doesn't come to rest flat (${s.rest.toFixed(2)})`);
    if (kind === "bat" && s.spin < 0.8) fail(`a bat knock-out doesn't spin the body (${s.spin.toFixed(2)} rad)`);
    if (kind === "jab" && s.spin > 0.05) fail(`a jab knock-out spins the body (${s.spin.toFixed(2)} rad)`);
    if (!(s.dist > 1.2)) fail(`a ${kind} knock-out barely moves the body (${s.dist.toFixed(2)} m)`);
  }
}

/* ---- 4. getting back up; a car knock-down ---- */
{
  setup(1.15, { walker: true }); foe.hp = 1e9;
  PD.knockPed(foe, 0, 6, 8);
  if (!(foe.fallW > 1)) fail("a car knock-down doesn't start a fall");
  let up = false, maxDownT = 0;
  step(60 * 7, () => { if (foe.state === "down") maxDownT += 1 / 60; if (foe.state !== "down" && foe.state !== "getup") up = true; });
  console.log(`knocked over (not out): down ${maxDownT.toFixed(1)} s, back up ${up ? "yes" : "no"}, tilt ${foe.tilt.toFixed(2)}, fall cleared ${foe.fallA == null ? "yes" : "no"}`);
  if (!up) fail("a floored person never got back up");
  if (Math.abs(foe.tilt) > 0.01) fail(`back up but still tilted (${foe.tilt.toFixed(2)})`);
  if (foe.fallA != null) fail("the fall wasn't cleared after getting up");
}

/* ---- 5. a friend's heavy punch ---- */
{
  const O = m["31"], ON = m["23"], net = m["00"].net;
  net.state = "on"; net.id = "me"; net.host = "me"; net.name = "Abby";
  net.ws = { readyState: 1, send() {}, close() {} };
  ON.addPeer("fr", "Sam");
  const peer = net.peers.get("fr");
  let lean = -9;
  for (let i = 0; i < 30; i++) {
    O.posePeer(peer, { sp: 0, h: 0, w: 0, p: [50, 0, 0], g: 1, ak: "heavy", at: ATK.heavy.at }, 1 / 60, 0);
    lean = Math.max(lean, peer.rig.hips.rotation.x);
  }
  console.log(`a friend's heavy punch: body leans ${lean.toFixed(2)} rad into it`);
  if (!(lean > 0.2)) fail(`a friend's heavy punch doesn't lean into the hit (${lean.toFixed(2)})`);
  ON.removePeer("fr");
  net.state = "off"; net.ws = null;
}

console.log(bad ? `\n${bad} brawl check(s) failed` : "brawl OK");
process.exit(bad ? 1 : 0);
