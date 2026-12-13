// P1 melee overhaul (GTA-style feel) in the real game code:
//  1. the moves are pushed further: bigger wind-ups and twist, heavier timing on the big shots, more knockback;
//  2. your body coils back in the wind-up and leans through the hit; a big swing at nothing carries you forward;
//  3. hit-stop: a short freeze on a jab, a longer one on a heavy, the longest on a knockout;
//  4. knockback: a cross shoves them back, a heavy that floors them launches them (airborne, spinning), they land,
//     slide, lie limp and get back up;
//  5. springy reactions: a hit rocks the body, it wobbles past and settles; same for you when you're hit;
//  6. mid-combo you go after the one you hit even with auto-aim off, so a combo still lands;
//  7. online: your hits reach friends as a per-hit counter, their body rocks once per hit (not twice when you
//     already showed it), old games still get the plain hit pose; friends' swings use the same body motion;
//  8. nothing turns into NaN; per-frame cost in a brawl.
// Exit code 1 on any failure.   npm run check:meleefx
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const THREE = await import("three");
const P = m["05"], S = m["35"], C = m["18"], K = m["06"].keys, W = m["11"], N = m["19"], X = m["10"], PD = m["08"], O = m["31"], ON = m["23"];
const F = await import("../src/game/melee-feel.js");
const { ui } = await import("../src/game/ctx.js");
const pl = P.player, cp = C.pl, mouse = C.mouse, ATK = PD.ATK;
m["07"].traffic.length = 0;
PD.peds.length = 1;
const foe = PD.peds[0];
let t = 0, bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const calm = () => { W.law.stars = 0; W.law.heat = 0; W.law.reports.length = 0; cp.hp = 100; };
const keysOff = () => { for (const k of ["f", "b", "l", "r", "hb", "nitro", "atk"]) K[k] = false; mouse.l = mouse.r = mouse.m = false; };
let nan = false;
const finite = (...v) => v.every((x) => Number.isFinite(x));
const step = (n = 1) => {
  for (let i = 0; i < n; i++) {
    t += 1 / 60; S.step(1 / 60, t); calm();
    const r = pl.rig;
    if (!nan && !finite(pl.pos.x, pl.pos.z, r.hips.rotation.x, r.hips.rotation.y, r.hips.rotation.z, r.headG.rotation.x, foe.pos.x, foe.pos.y, foe.pos.z, foe.heading)) { nan = true; fail("NaN in a pose or position"); }
  }
};
const SP = { x: 30, z: 0 };
function setup(d, opts = {}) {
  keysOff(); calm();
  ui.cfgRef.current.autoAim = !!opts.auto;
  P.session.mode = "foot"; pl.air = null; pl.down = 0; pl.tumble = null; pl.tilt = 0;
  pl.pos.set(SP.x, 0, SP.z); pl.vel.set(0, 0, 0); pl.heading = 0;
  cp.wi = C.WI[opts.weapon || "fists"]; cp.inv[opts.weapon || "fists"].owned = true;
  Object.assign(cp, { atk: null, cool: 0, comboT: 0, combo: 0, queued: false, kickT: 0, block: false, react: 0, poiseT: 0, chainN: 0, punchWas: false, kickWas: false, kbx: 0, kbz: 0, whiff: 0, lastHit: null });
  if (cp.sw) cp.sw = F.newSway();
  Object.assign(foe, { state: "fight", fighter: true, armed: false, mad: 12, hp: 5000, ko: false, seat: 0, fs: "circle", fsT: 99, fsDur: 99, react: 0, kbx: 0, kbz: 0, poiseT: 0, chainN: 0, cop: false, tilt: 0, lift: 0, spinV: 0, sw: F.newSway(), vel: foe.vel || new THREE.Vector3() });
  foe.vel.set(0, 0, 0);
  foe.pos.set(SP.x, 0, SP.z + d);
  foe.heading = Math.PI;
  step(2);
}
const hold = (sec, fn) => { for (let i = 0; i < Math.round(sec * 60); i++) { fn && fn(i); step(); } };
const still = () => { if (foe.state === "fight") { foe.fsT = Math.max(foe.fsT, 0.5); if (foe.fs === "windup" || foe.fs === "strike") foe.fs = "circle"; } };
function tap(btn) { mouse[btn] = true; step(); mouse[btn] = false; }
const rnd = Math.random;
const noKnock = () => { Math.random = () => 0.999; };
const yesKnock = () => { Math.random = () => 0.001; };

/* ---- 1. the moves are pushed further ---- */
{
  const gd = (a) => { const g = a.side ? PD.GUARD_R : PD.GUARD_L; return Math.hypot(...a.wind.map((v, i) => v - g[i])); };
  console.log(`wind-up reach from guard: jab ${gd(ATK.jab).toFixed(2)} hook ${gd(ATK.hook).toFixed(2)} heavy ${gd(ATK.heavy).toFixed(2)} · heavy hits at ${ATK.heavy.at}s of ${ATK.heavy.dur}s · kb jab ${ATK.jab.kb.toFixed(1)} heavy ${ATK.heavy.kb.toFixed(1)}`);
  if (!(gd(ATK.hook) > 1.6)) fail("the hook's wind-up isn't pulled back further");
  if (!(ATK.heavy.at >= 0.34 && ATK.upper.at >= 0.26)) fail("the big shots don't take longer to wind up");
  if (!(ATK.heavy.kb >= 7 && ATK.jab.kb >= 2.2)) fail("knockback wasn't raised");
  if (!(Math.abs(ATK.cross.tw[1]) > 0.5)) fail("the hips don't unwind further on a cross");
}
/* ---- 2. body through a swing, whiff ---- */
{
  setup(1.15); noKnock();
  let lo = 9, hi = -9;
  mouse.r = true; step(); mouse.l = true; step(); mouse.l = false;
  hold(0.75, () => { still(); if (cp.atk) { lo = Math.min(lo, pl.rig.hips.rotation.x); hi = Math.max(hi, pl.rig.hips.rotation.x); } });
  mouse.r = false; keysOff();
  console.log(`heavy punch: hips lean ${lo.toFixed(2)} (coiled) to ${hi.toFixed(2)} (through the hit)`);
  if (!(hi - lo > 0.3)) fail(`the body barely moves through a heavy punch (${(hi - lo).toFixed(2)} rad)`);
  setup(6); const z0 = pl.pos.z;
  mouse.r = true; step(); mouse.l = true; step(); mouse.l = false;
  hold(0.9); keysOff();
  const fwd = pl.pos.z - z0;
  console.log(`heavy punch at nothing: carried ${fwd.toFixed(2)} m forward`);
  if (!(fwd > 0.2 && fwd < 0.95)) fail(`a whiffed heavy carries you ${fwd.toFixed(2)} m (want 0.2 to 0.95)`);
}
/* ---- 3. hit-stop ---- */
{
  setup(1.15); noKnock(); tap("l"); let mxJ = 0; hold(0.3, () => { still(); mxJ = Math.max(mxJ, C.hitStop); });
  setup(1.15); noKnock(); mouse.r = true; step(); mouse.l = true; step(); mouse.l = false; let mxH = 0; hold(0.6, () => { still(); mxH = Math.max(mxH, C.hitStop); }); keysOff();
  setup(1.15); noKnock(); foe.hp = 5; mouse.r = true; step(); mouse.l = true; step(); mouse.l = false; let mxK = 0; hold(0.6, () => { still(); mxK = Math.max(mxK, C.hitStop); }); keysOff();
  console.log(`hit-stop: jab ${mxJ.toFixed(3)} s, heavy ${mxH.toFixed(3)} s, knockout ${mxK.toFixed(3)} s`);
  if (!(mxJ > 0.03 && mxJ <= 0.08)) fail(`jab hit-stop ${mxJ.toFixed(3)} s`);
  if (!(mxH >= 0.1)) fail(`heavy hit-stop only ${mxH.toFixed(3)} s`);
  if (!(mxK > mxH)) fail("a knockout doesn't freeze longer than a heavy");
}
/* ---- 4. knockback and launches ---- */
{
  setup(1.15); noKnock();
  tap("l"); hold(0.4, still);
  const z1 = foe.pos.z; tap("l"); hold(0.5, still);
  const shove = foe.pos.z - z1;
  console.log(`cross: shoved back ${shove.toFixed(2)} m`);
  if (!(shove > 0.4)) fail(`a cross only shoves ${shove.toFixed(2)} m`);
  setup(1.15); yesKnock();
  const z0 = foe.pos.z; let maxY = 0, spin = 0, gotUp = false, downT = 0, last = null, flew = 0;
  mouse.r = true; step(); mouse.l = true; step(); mouse.l = false; mouse.r = false;
  hold(7, () => {
    if (!cp.atk || cp.atk.done) Math.random = rnd;
    if (foe.state === "down") {
      downT += 1 / 60; maxY = Math.max(maxY, foe.pos.y); flew = Math.max(flew, foe.pos.z - z0);
      if (last != null) { let d = foe.heading - last; d = Math.atan2(Math.sin(d), Math.cos(d)); spin += Math.abs(d); }
      last = foe.heading;
    }
    if (foe.state === "fight" && downT > 0) gotUp = true;
    if (foe.state === "fight") still();
  });
  console.log(`heavy that floors: flew ${flew.toFixed(2)} m, ${maxY.toFixed(2)} m up, spun ${spin.toFixed(2)} rad, down ${downT.toFixed(1)} s, back up ${gotUp ? "yes" : "no"}`);
  if (!(downT > 0)) fail("a heavy with a knockdown roll didn't floor them");
  if (!(flew > 2.5)) fail(`a floored foe only went back ${flew.toFixed(2)} m`);
  if (!(maxY > 0.15)) fail("a launch never leaves the ground");
  if (!(spin > 0.2)) fail("a launch doesn't twist them");
  if (!gotUp) fail("they never got back up after a launch");
  if (foe.pos.y < -0.01 || foe.pos.y > 0.01) fail(`they ended at y ${foe.pos.y.toFixed(2)}`);
  Math.random = rnd;
}
/* ---- 5. springy reactions (them, then you) ---- */
{
  setup(1.15); noKnock();
  tap("l"); hold(0.4, still); tap("l"); hold(0.4, still);   // jab, cross
  foe.sw = F.newSway();
  tap("l");                                                  // hook
  let peak = 0, signs = 0, prev = 0, settle = -1;
  hold(2.2, (i) => {
    still(); const v = foe.sw.t;
    if (Math.abs(v) > Math.abs(peak)) peak = v;
    if (prev && v && Math.sign(v) !== Math.sign(prev) && Math.abs(v) > 0.004) signs++;
    if (v) prev = v;
    if (settle < 0 && !foe.sw.on && peak) settle = i / 60;
  });
  Math.random = rnd;
  console.log(`hook on them: twist peak ${peak.toFixed(2)} rad, swung back past centre ${signs}×, settled after ${settle.toFixed(2)} s`);
  if (!(Math.abs(peak) > 0.12)) fail("a hook barely turns them");
  if (signs < 1) fail("no wobble: the body doesn't swing back past centre");
  if (settle < 0 || settle > 2.0) fail("the body never settles after a hook");
  setup(1.0); foe.atkKind = "cross"; const n0 = cp.hitN | 0;
  let mx = 0, dev0 = 0; cp.sw = F.newSway();
  N.npcStrike(foe, 1.0, 0, -1);
  hold(2.0, (i) => { still(); mx = Math.max(mx, Math.abs(cp.sw.l) + Math.abs(cp.sw.hx)); if (i === 119) dev0 = Math.abs(cp.sw.l) + Math.abs(cp.sw.hx); });
  console.log(`a cross on you: rocked ${mx.toFixed(2)} rad, ${dev0.toFixed(3)} left after 2 s, hit counter ${n0} -> ${cp.hitN}`);
  if (!(mx > 0.12)) fail("you barely rock when hit");
  if (dev0 > 0.02) fail("you're still rocking 2 s after a hit");
  if ((cp.hitN | 0) === n0) fail("the hit counter friends watch didn't move");
}
/* ---- 6. combo chases with auto-aim off ---- */
{
  setup(1.15); noKnock(); let landed = 0, hp = foe.hp;
  for (let i = 0; i < 4; i++) {
    tap("l"); let k = 0; while (cp.atk && k++ < 90) { still(); step(); }
    if (foe.hp < hp) landed++; hp = foe.hp; hold(0.05, still);
  }
  Math.random = rnd;
  console.log(`a four-punch combo with auto-aim off: ${landed} of 4 landed (foe ended ${(foe.pos.z - SP.z).toFixed(2)} m away)`);
  if (landed < 4) fail(`only ${landed} of the 4 combo punches landed`);
}
/* ---- 7. online ---- */
{
  const rig = P.makeHuman({ skin: 0xc68642, hair: 0x222222, top: 0x3366aa, bottom: 0x222233, shoe: 0x111111 });
  const peer = { rig, gun: new THREE.Group(), x: 50, y: 0, z: 0, h: 0, walkT: 0 };
  const base = { sp: 0, h: 0, w: 0, p: [50, 0, 0], g: 1 };
  const pose = (s, n = 1) => { for (let i = 0; i < n; i++) O.posePeer(peer, { ...base, ...s }, 1 / 60, 0); };
  pose({ rn: 0 }, 5);
  const calmX = rig.hips.rotation.x;
  pose({ rn: 1, rk: "upper", ra: 1, rs: 1 }, 1);
  let mx = 0; for (let i = 0; i < 20; i++) { pose({ rn: 1, rk: "upper", ra: 1, rs: 1 }); mx = Math.max(mx, Math.abs(rig.hips.rotation.x - calmX) + Math.abs(rig.headG.rotation.x)); }
  for (let i = 0; i < 150; i++) pose({ rn: 1 });
  const settled = !peer.sw.on;
  // a hit you already showed: the update that follows doesn't rock them again
  peer.sw = F.newSway(); F.swayHit(peer.sw, "head", 1, 1); peer.predN = 1; peer.predT = performance.now();
  for (let i = 0; i < 150; i++) pose({ rn: 1 });
  pose({ rn: 2, rk: "head", ra: 1, rs: 1 });
  const double = peer.sw.on;
  pose({ rn: 3, rk: "head", ra: 1, rs: 1 });
  const next = peer.sw.on;
  console.log(`friend hit (upper): rocked ${mx.toFixed(2)} rad, settled ${settled ? "yes" : "no"} · your shown hit not doubled ${double ? "no" : "yes"}, the next hit shows ${next ? "yes" : "no"}`);
  if (!(mx > 0.15)) fail("a friend's hit doesn't rock their body");
  if (!settled) fail("a friend's body never settles");
  if (double) fail("a hit you showed rocks them again when their update arrives");
  if (!next) fail("the friend's next hit doesn't show");
  // old game without the counter: the plain hit pose
  const peer2 = { rig: P.makeHuman({ skin: 0xc68642, hair: 0x222222, top: 0x3366aa, bottom: 0x222233, shoe: 0x111111 }), gun: new THREE.Group(), x: 50, y: 0, z: 0, h: 0, walkT: 0 };
  O.posePeer(peer2, { ...base, rk: "hook" }, 1 / 60, 0);
  if (Math.abs(peer2.rig.headG.rotation.y - 0.6) > 1e-6) fail("an older friend's game lost the plain hit pose");
  // friends' swings lean and coil like yours
  const lean = [];
  for (const at of [ATK.heavy.at * 0.95, ATK.heavy.at + 0.12]) { O.posePeer(peer2, { ...base, ak: "heavy", at }, 1 / 60, 0); lean.push(peer2.rig.hips.rotation.x); }
  console.log(`a friend's heavy: hips ${lean[0].toFixed(2)} (wind-up) -> ${lean[1].toFixed(2)} (through)`);
  if (!(lean[1] - lean[0] > 0.2)) fail("a friend's heavy punch has no body motion");
  // what you send
  cp.hitN = 7; cp.reactAmp = 1.4; cp.reactSide = -1;
  const sent = [];
  const n0 = m["00"].net;
  const ws = n0.ws; n0.ws = { readyState: 1, send: (x) => sent.push(JSON.parse(x)) };
  try { ON.sendState(); } catch (e) { fail("sendState throws: " + e.message); }
  n0.ws = ws;
  const st = sent.find((x) => x.t === "s") || {};
  if (st.rn !== 7 || st.ra !== 1.4 || st.rs !== -1) fail(`your state doesn't carry the hit counter (rn ${st.rn}, ra ${st.ra}, rs ${st.rs})`);
  // a friend's punch on you
  setup(3); const s0 = F.newSway(); cp.sw = s0; const h0 = cp.hitN | 0;
  try { ON.directMsg({ k: "pvp", f: "x", d: 20, dx: 0, dz: -1, kb: 7, kn: 0, r: "hook" }); } catch (e) { fail("a friend's punch throws: " + e.message); }
  if (!cp.sw.on || (cp.hitN | 0) === h0) fail("a friend's punch doesn't rock you");
}
/* ---- 8. cost ---- */
{
  PD.peds.length = 1;
  setup(1.15); noKnock();
  const t0 = performance.now(); let n = 0;
  hold(4, (i) => { mouse.l = i % 20 < 2; if (i % 40 === 0) { foe.fs = "windup"; foe.fsT = foe.fsDur = 0.3; } n++; });
  keysOff(); Math.random = rnd;
  console.log(`brawl: ${((performance.now() - t0) / n).toFixed(3)} ms per frame (headless, full world)`);
}
Math.random = rnd;
if (bad) { console.log(`${bad} melee feel check(s) failed`); process.exit(1); }
console.log("melee feel OK");
process.exit(0);
