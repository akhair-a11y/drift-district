// check:vehsound — stage 15.2 vehicle sound gaps. Headless, real game code, with the recording Web Audio stand-in:
//  1. driving: a soft gearbox clunk on each upshift; a sporty car's exhaust pops on a shift and crackles when you
//     lift off at speed; an ordinary sedan clunks but never pops;
//  2. getting out switches the engine off (one engine-off sound), and the engine and tyre loops fall silent, even if
//     you got out mid-skid; getting out of a wreck makes no engine-off sound;
//  3. a car that names its engine sound gets it (the muscle car's deep V8, for stage 15.4);
//  4. a friend's car driving past online gets an engine voice (it used to be silent).
// Exit code 1 on any failure.   npm run check:vehsound
import { bootGame } from "./headless.mjs";
import { REC, FakeCtx } from "./fake-audio.mjs";

let t = 0, fails = 0;
performance.now = () => 1e6 + t * 1000;
const m = await bootGame();
globalThis.AudioContext = class extends FakeCtx {};
const LST = [];
globalThis.addEventListener = (ev, fn) => LST.push([ev, fn]);
globalThis.removeEventListener = () => {};
const { ui } = await import("../src/game/ctx.js");
const AU = await import("../src/game/37-audio.js");
const SC = await import("../src/game/00-scene.js");
const V = m["04"], P = m["05"], S = m["35"], W = m["11"], L = m["14"], C = m["18"], T = m["07"], K = m["06"].keys;
AU.stopAudio(); AU.init();
const fail = (msg) => { fails++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
const guard = (name, fn) => { try { fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };
const key = (type, code) => { for (const [ev, fn] of LST) if (ev === type) fn({ code, repeat: false, shiftKey: false, target: {}, preventDefault() {} }); };
ui.cfgRef.current = { ...ui.cfgRef.current, musicMode: "off", radioOff: true };
key("keydown", "KeyW"); key("keyup", "KeyW");   // the first key press turns sound on
const ctx = () => AU.A && AU.A.ctx;
if (!ctx()) { console.log("FAIL no audio after a key press"); process.exit(1); }
const D = () => AU.audioDebug();
const by = (k) => D().stats.by[k] || 0;
const calm = () => { W.law.stars = 0; W.law.heat = 0; W.law.reports.length = 0; C.pl.hp = 100; L.clearPolice && L.clearPolice(); };
const frame = (dt = 1 / 60) => { t += dt; S.step(dt, t); ctx().currentTime += dt; AU.updateAudio(dt); calm(); };
const run = (sec) => { for (let a = 0; a < sec; a += 1 / 60) frame(); };
const ty = (n) => T.TTYPES.find((x) => x.name === n);
const START = { pos: V.ownCar.pos.clone(), h: V.ownCar.heading };   // where your car starts: open road ahead

// put a car on a long straight with nothing in front, then drive it: full throttle, then lift off
function drive(v, name) {
  P.session.mode = "foot"; K.f = false; run(0.4);
  v.wreck = false; v.health = 100; v.vel.set(0, 0, 0);
  v.pos.copy(START.pos); v.heading = START.h; v.group.position.copy(v.pos); v.group.rotation.y = v.heading;
  if (v !== V.ownCar) { V.ownCar.pos.x += 30; V.ownCar.group.position.copy(V.ownCar.pos); }
  V.set_car(v); P.session.mode = "drive"; run(0.6);
  const c0 = by("clunk"), p0 = by("pop"), k0 = by("crackle");
  K.f = true; let top = 0;
  let gear = 1, rpm = 0;
  // full throttle, then lift off once the engine is revving hard at speed (not on a fixed clock: a new map can put
  // something in the road that stops the car and starts it again; R10, Dec 15)
  for (let a = 0; a < 8; a += 1 / 60) {
    frame(); top = Math.max(top, v.vel.length()); gear = D().gear; rpm = D().rpm;
    if (gear >= 2 && rpm > 0.65 && v.vel.length() > 18) break;
  }
  if (gear < 2 || rpm <= 0.6 || v.vel.length() <= 12) fail(name + ": did not reach high-rev lift-off conditions");
  const spd = v.vel.length(); K.f = false; run(1.2);
  console.log(`  ${name}: top ${top.toFixed(1)} m/s, ${spd.toFixed(1)} m/s, gear ${gear} and revs ${rpm.toFixed(2)} at lift-off`);
  return { name, clunks: by("clunk") - c0, pops: by("pop") - p0, crackles: by("crackle") - k0, top, kind: D().engineKind };
}

/* 1. shifts, pops and lift-off crackle */
guard("shifts", () => {
  const gt = drive(V.ownCar, "your car");
  if (!(gt.top > 15)) fail(`your car only reached ${gt.top.toFixed(1)} m/s, too slow to test shifting`);
  if (!(gt.clunks >= 1)) fail(`your car (${gt.kind}): no gearbox clunk on an upshift`);
  if (["sports", "super", "muscle", "bike"].includes(gt.kind)) {
    if (!(gt.pops >= 1)) fail(`your ${gt.kind} car: no exhaust pop on an upshift`);
    if (!(gt.crackles >= 1)) fail(`your ${gt.kind} car: no crackle when lifting off at speed`);
  }
  const sedan = V.buildFromTraffic(ty("sedan"), 0x2f5d9c);
  const sd = drive(sedan, "sedan");
  if (sd.kind === "car" && (sd.pops || sd.crackles)) fail(`a plain sedan pops (${sd.pops} pops, ${sd.crackles} crackles)`);
  if (!fails) ok(`${gt.name} (${gt.kind}): ${gt.clunks} clunks, ${gt.pops} pops, ${gt.crackles} lift-off crackles, top ${gt.top.toFixed(0)} m/s; sedan (${sd.kind}): ${sd.clunks} clunks, no pops`);
});

/* 2. getting out */
guard("getting out", () => {
  const v = V.ownCar;
  v.wreck = false; V.set_car(v); P.session.mode = "drive"; K.f = true; run(2);
  K.f = false; P.playerInp && (P.playerInp.hb = true);
  const o0 = by("off");
  P.player.pos.set(v.pos.x + 1.5, 0, v.pos.z);   // you step out beside the car
  P.session.mode = "foot"; run(0.1);
  if (by("off") !== o0 + 1) fail(`getting out played ${by("off") - o0} engine-off sounds (want 1)`);
  run(2);
  if (D().engine > 0.01) fail(`engine still at ${D().engine.toFixed(3)} after getting out`);
  if (D().skid > 0.01) fail(`tyre squeal stuck at ${D().skid.toFixed(3)} after getting out`);
  V.set_car(v); P.session.mode = "drive"; run(1);
  v.wreck = true; const o1 = by("off");
  P.player.pos.set(v.pos.x + 1.5, 0, v.pos.z);
  P.session.mode = "foot"; run(1);
  if (by("off") !== o1) fail("getting out of a wreck played an engine-off sound");
  v.wreck = false; v.health = 100;
  if (!fails) ok("getting out: one engine-off sound, engine and tyres silent after; none from a wreck");
});

/* 3. a car can name its engine sound */
guard("muscle", () => {
  const v = V.ownCar, spec = v.baseSpec || v.spec, had = spec.sound;
  spec.sound = "muscle";
  V.set_car(v); P.session.mode = "drive"; K.f = true; run(1.5); K.f = false;
  if (D().engineKind !== "muscle") fail(`a car with sound "muscle" plays the ${D().engineKind} engine`);
  if (!(D().engine > 0.05)) fail("the muscle engine is silent");
  spec.sound = had; if (had === undefined) delete spec.sound;
  P.session.mode = "foot"; run(1);
  if (!fails) ok("a car naming sound: \"muscle\" gets the muscle V8");
});

/* 4. a friend's car online */
guard("friend", () => {
  P.session.mode = "foot"; K.f = false; run(0.5);
  const f = V.buildFromTraffic(ty("super"), 0xd81b1b);
  f.pos.set(SC.camera.position.x + 12, 0, SC.camera.position.z); f.vel.set(0, 0, 20); f.heading = 0; f.wreck = false;
  const i0 = V.vehicles.indexOf(f); if (i0 >= 0) V.vehicles.splice(i0, 1);
  for (const v of V.vehicles) if (!v.isHeli) v.vel.set(0, 0, 0);
  let heard = false;
  for (let a = 0; a < 1.5; a += 1 / 60) {
    // as online: the game step rebuilds the list of friends' cars, then the sound engine runs
    t += 1 / 60; S.step(1 / 60, t); SC.remoteVehs.push(f); ctx().currentTime += 1 / 60; AU.updateAudio(1 / 60); calm();
    const d = D(); if (d.aiVeh.includes(f) && Math.max(...d.ai) > 0.01) heard = true;
  }
  SC.remoteVehs.length = 0; run(1);
  if (!heard) fail("a friend's car driving past 12 m away has no engine sound");
  if (D().aiVeh.includes(f)) fail("a friend's car keeps its engine voice after it's gone");
  if (!fails) ok("a friend's car driving past gets an engine voice, and loses it when it's gone");
});

if (REC.errors.length) fail(`the browser would reject: ${REC.errors[0]}`);
console.log(fails ? `\n${fails} vehicle sound check(s) failed` : "\nall vehicle sound checks passed");
process.exit(fails ? 1 : 0);
