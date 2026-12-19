// Stage 18.1 sound gaps (headless, real game code, with the recording Web Audio stand-in):
//  - the horn: H (or whatever key you set) sounds while held in a car, in the pitch of that kind of
//    vehicle, and stops on release, when you get out, or when the window loses focus;
//  - a traffic car that's been stuck for a moment honks (and only once per hold-up), never from far away;
//  - bullets that land make an impact sound (wall, ground, metal); an empty gun clicks;
//  - a jump you make whooshes, stepping off a ledge doesn't;
//  - thunder rolls in the rain, never when it's dry;
//  - a truck or bus stopping lets its air brakes go;
//  - the race countdown beeps 3, 2, 1 and GO, and the finish plays its fanfare;
//  - an on-screen message chimes, but not the radio's own station name;
//  - none of it adds a looping sound that never stops, and every new one-shot cleans up.
// Exit code 1 on any failure.   npm run check:sounds
import { bootGame } from "./headless.mjs";
import { REC, FakeCtx } from "./fake-audio.mjs";

let t = 0, fails = 0;
performance.now = () => 1e6 + t * 1000;
const m = await bootGame();
let NEWMAP0 = false;
{   // stage 27 new map: drive from a long straight street (the start's road ends at a crossing after 115 m)
  const { NEWMAP } = await import("../src/game/map-mode.js"); NEWMAP0 = NEWMAP;
  if (NEWMAP) { const S = (await import("./test-spots.mjs")).straightLane(250), c = m["04"].ownCar; c.pos.set(S.x, S.y, S.z); c.heading = S.h; c.group.position.copy(c.pos); }
}
globalThis.AudioContext = FakeCtx;
// keep the key listeners the audio code registers so we can press keys
const LST = [];
globalThis.addEventListener = (ev, fn) => LST.push([ev, fn]);
globalThis.removeEventListener = () => {};
const { ui } = await import("../src/game/ctx.js");
const AU = await import("../src/game/37-audio.js");
const SY = await import("../src/game/audio-synth.js");
const V = m["04"], P = m["05"], S = m["35"], W = m["11"], L = m["14"], C = m["18"], T = m["07"], TW = m["03"];
const RC = m["26"], RF = m["28"], NPC = m["19"];
AU.stopAudio(); AU.init();
const fail = (msg) => { fails++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
const ctx = () => AU.A && AU.A.ctx;
const frame = (dt = 1 / 60) => { t += dt; S.step(dt, t); if (ctx()) ctx().currentTime += dt; AU.updateAudio(dt); calm(); };
const run = (sec, each) => { for (let i = 0; i < Math.round(sec * 60); i++) { frame(); if (each) each(i); } };
const D = () => AU.audioDebug();
const by = (k) => (D().stats.by[k] || 0);
const calm = () => { W.law.stars = 0; W.law.heat = 0; W.law.reports.length = 0; C.pl.hp = 100; L.clearPolice && L.clearPolice(); };
const key = (type, code) => { for (const [ev, fn] of LST) if (ev === type) fn({ code, repeat: false, shiftKey: false, target: {}, preventDefault() {} }); };
const fire = (type) => { for (const [ev, fn] of LST) if (ev === type) fn({}); };
const guard = (name, fn) => { try { fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };
ui.cfgRef.current = { ...ui.cfgRef.current };
ui.setCfg = (f) => { ui.cfgRef.current = typeof f === "function" ? f(ui.cfgRef.current) : f; };

key("keydown", "KeyW"); key("keyup", "KeyW");   // the first key press turns sound on
if (!ctx()) { console.log("FAIL no audio after a key press"); process.exit(1); }
run(0.5);
const loops0 = REC.endless.size;

/* 1. the horn */
guard("horn", () => {
  const car = V.ownCar;
  P.session.mode = "drive"; V.set_car(car); car.vel.set(0, 0, 0);
  run(0.3);
  if (D().horn > 0.01) fail("the horn sounds without the key");
  key("keydown", "KeyH"); run(0.3);
  const kind = D().engineKind, want = SY.hornNotes(kind)[0];
  if (!(D().horn > 0.1)) fail(`holding H gives no horn (level ${D().horn.toFixed(3)})`);
  else if (Math.abs(D().hornHz - want) > 1) fail(`the ${kind}'s horn is ${D().hornHz} Hz, expected ${want}`);
  else ok(`horn: held H in the ${kind}, ${D().hornHz} Hz at level ${D().horn.toFixed(2)}`);
  key("keyup", "KeyH"); run(0.3);
  if (D().horn > 0.01) fail("the horn keeps going after H is let go");
  key("keydown", "KeyH"); run(0.2); fire("blur"); run(0.3);
  if (D().horn > 0.01) fail("the horn sticks on when the window loses focus");
  key("keydown", "KeyH"); run(0.2); P.session.mode = "foot"; run(0.3);
  if (D().horn > 0.01) fail("the horn keeps going after you get out");
  key("keyup", "KeyH");
  // a bus has a deep horn
  const bus = V.buildFromTraffic(T.TTYPES.find((x) => x.name === "bus") || T.TTYPES[T.TTYPES.length - 1], 0xdddddd);
  bus.pos.copy(car.pos); bus.pos.x += 12;
  if (NEWMAP0) { bus.pos.copy(car.pos); bus.pos.x += Math.sin(car.heading) * 25; bus.pos.z += Math.cos(car.heading) * 25; bus.heading = car.heading; }   // new map: up the same street
  bus.group.position.copy(bus.pos);
  if (V.vehicles.indexOf(bus) < 0) V.vehicles.push(bus);
  P.session.mode = "drive"; V.set_car(bus); run(0.3);
  key("keydown", "KeyH"); run(0.3);
  if (D().engineKind !== "diesel") fail(`a bus counts as ${D().engineKind}, not diesel`);
  else if (Math.abs(D().hornHz - SY.hornNotes("diesel")[0]) > 1) fail(`the bus horn is ${D().hornHz} Hz`);
  else ok(`bus horn: ${D().hornHz} Hz (deeper than the car's)`);
  key("keyup", "KeyH"); run(0.2);
  // its air brakes hiss when it comes to a stop under braking
  const air0 = by("air");
  const K = m["06"];
  bus.vel.set(Math.sin(bus.heading) * 10, 0, Math.cos(bus.heading) * 10); run(0.1);
  K.keys.b = true;
  let stopAt = -1;
  run(6, (i) => { if (stopAt < 0 && bus.vel.length() < 1.2) stopAt = i; });
  K.keys.b = false; run(0.2);
  console.log(`bus braking from 10 m/s: stopped after ${stopAt < 0 ? "never" : (stopAt / 60).toFixed(1) + " s"}`);
  if (by("air") <= air0) fail("the bus came to a stop without its air brakes hissing");
  else ok("bus stopping: air brakes hiss");
  V.set_car(car); P.session.mode = "foot"; bus.group.visible = false;
  const bi = V.vehicles.indexOf(bus); if (bi >= 0) V.vehicles.splice(bi, 1);
});

/* 2. traffic honks when held up */
const beforeHonkTest = P.player.pos.clone();
guard("traffic honks", () => {
  P.session.mode = "foot";
  const near = T.traffic.filter((x) => x.mode === "ai");
  if (!near.length) { fail("no traffic to test honks"); return; }
  const tc = near[0];
  let wait = 0;
  // only this one car is ever stuck, so any honk is its honk
  for (const x of T.traffic) Object.defineProperty(x, "waitT", { get: () => (x === tc ? wait : 0), set() {}, configurable: true });
  const h0 = by("honk");
  let episodes = 0;
  for (let k = 0; k < 14 && by("honk") === h0; k++) {
    const by6 = () => P.player.pos.set(tc.pos.x + 6, 0, tc.pos.z);
    by6(); wait = 0; run(1, by6); wait = 2.2; run(2.7, by6); episodes++;
  }
  const n1 = by("honk") - h0;
  if (n1 < 1) fail(`a stuck traffic car never honked (${episodes} hold-ups)`);
  else {
    const before = by("honk"); run(4);
    if (by("honk") > before) fail("a stuck traffic car honked more than once in the same hold-up");
    else ok(`stuck traffic honks (after ${episodes} hold-up${episodes > 1 ? "s" : ""}), once per hold-up`);
  }
  // far away: nothing
  // far away: a held-up car you can't hear doesn't honk at you (traffic is recycled near you, so judge
  // each honk by how far that car was from where you hear at that moment)
  const cam = m["00"].camera.position;
  const far = () => P.player.pos.set(tc.pos.x + 300, 0, tc.pos.z);
  far(); wait = 0; run(4, far);
  let farHonks = 0, nearHonks = 0, last = by("honk");
  const watch = () => { far(); const n = by("honk"); if (n > last) { if (Math.hypot(tc.pos.x - cam.x, tc.pos.z - cam.z) > 60) farHonks++; else nearHonks++; last = n; } };
  for (let k = 0; k < 6; k++) { wait = 0; run(1, watch); wait = 2.2; run(2.7, watch); }
  if (farHonks) fail(`a traffic car more than 60 m away honked loud enough to play (${farHonks} times)`);
  for (const x of T.traffic) { delete x.waitT; x.waitT = 0; }
});

/* 3. bullets landing, an empty gun */
guard("impacts", () => {
  // The honk test teleports 300 m beyond a moving car, sometimes out to
  // sea. Return to land before testing solid impacts (water has its own sound).
  P.player.pos.copy(beforeHonkTest);
  P.player.swim = null;
  P.session.mode = "foot"; P.player.air = null; run(4);   // let the camera (where you hear from) catch up
  const p0 = P.player.pos.clone();
  const shooter = { pos: p0.clone().add({ x: 5, y: 0, z: 0 }), heading: -Math.PI / 2 };
  const i0 = Object.keys(D().stats.by).filter((k) => k.startsWith("impact:")).reduce((a, k) => a + by(k), 0);
  for (let k = 0; k < 40; k++) { NPC.npcFire(shooter, 0, 0); frame(); C.pl.hp = 100; }
  const i1 = Object.keys(D().stats.by).filter((k) => k.startsWith("impact:")).reduce((a, k) => a + by(k), 0);
  if (i1 <= i0) fail("40 missed shots landed without a single impact sound");
  else ok(`missed shots: ${i1 - i0} impact sounds (${Object.keys(D().stats.by).filter((k) => k.startsWith("impact:")).join(", ")})`);
  const m0 = by("impact:metal"), w0 = by("impact:wall");
  run(3); AU.sfxImpact("veh", p0); run(0.1); AU.sfxImpact("wall", p0); run(0.1); AU.sfxImpact("ped", p0);
  if (by("impact:metal") <= m0 || by("impact:wall") <= w0) fail("a bullet hitting a car or a wall made no sound");
  // dry fire
  C.pl.wi = C.WI.pistol; C.pl.reloadT = 0;
  const inv = C.pl.inv.pistol; inv.mag = 0; inv.res = 0;
  const d0 = by("dry");
  NPC.playerFire(); run(0.05); NPC.playerFire(); run(0.3); NPC.playerFire();
  const nd = by("dry") - d0;
  if (nd < 1) fail("pulling the trigger on an empty gun makes no click");
  else if (nd > 2) fail(`an empty gun clicked ${nd} times for 3 trigger pulls in 0.35 s (too many)`);
  else ok(`empty gun: ${nd} clicks for 3 quick pulls`);
  inv.mag = 12; inv.res = 48;
});

/* 4. jumping vs stepping off */
guard("jump", () => {
  P.session.mode = "foot"; P.player.air = null; run(0.3);
  const j0 = by("jump");
  P.player.air = { vx: 0, vz: 0, vy: 6.3, chute: false, t: 0, hbPrev: true, openT: 0, noChute: true, jump: true };
  P.player.pos.y += 0.05;
  run(1.5);
  if (by("jump") !== j0 + 1) fail(`a jump made ${by("jump") - j0} jump sounds (expected 1)`);
  P.player.air = { vx: 0, vz: 0, vy: 0, chute: false, t: 0.4, hbPrev: true, openT: 0, noChute: true, jump: true };
  run(1.0);
  if (by("jump") !== j0 + 1) fail("stepping off a ledge played the jump sound");
  else ok("jump: one whoosh for a jump, none for stepping off");
  P.player.air = null; run(0.2);
});

/* 5. thunder */
guard("thunder", () => {
  TW.set_rainOn(false); run(70);
  if (by("thunder") > 0) fail("thunder with no rain");
  TW.set_rainOn(true); run(130);
  const n = by("thunder");
  if (n < 2) fail(`only ${n} thunder claps in 130 s of rain`);
  else if (n > 8) fail(`${n} thunder claps in 130 s of rain (too many)`);
  else ok(`thunder: ${n} claps in 130 s of rain, none when dry`);
  TW.set_rainOn(false); run(8);
});

/* 6. race countdown and finish */
guard("race", () => {
  const car = V.ownCar;
  P.session.mode = "drive"; V.set_car(car);
  car.pos.set(RC.RACE.ring.x, 0, RC.RACE.ring.z); car.vel.set(0, 0, 0); car.heading = -Math.PI / 2; car.group.position.copy(car.pos);
  run(0.1);
  if (!RF.inRing()) { fail("couldn't stand in the race ring"); return; }
  RF.raceKey("start");
  for (let k = 0; k < 120 && !(RC.race && RC.race.phase === "count"); k++) frame();
  if (!RC.race || RC.race.phase !== "count") { fail("the race never counted down"); return; }
  const c0 = by("uicount"), g0 = by("uigo"), n0 = by("notify");
  for (let k = 0; k < 900 && RC.race && RC.race.phase === "count"; k++) frame();
  run(0.5);
  const nc = by("uicount") - c0, ng = by("uigo") - g0;
  if (nc !== 3 || ng !== 1) fail(`the countdown beeped ${nc} times and GO ${ng} times (expected 3 and 1)`);
  else ok("race countdown: 3, 2, 1 beeps and a GO");
  if (by("notify") > n0) fail("lap or race messages chimed during the race");
  const f0 = by("stfinish");
  RC.race.phase = "done"; RC.race.finishT = 60; RC.race.finShown = RC.rtNow();
  frame();
  if (by("stfinish") !== f0 + 1) fail("finishing the race played no fanfare");
  else ok("race finish: fanfare");
  RF.raceLeave(""); for (let k = 0; k < 600 && RC.race; k++) frame();
  P.session.mode = "foot";
});

/* 7. on-screen messages chime, the radio's own name doesn't */
guard("messages", () => {
  run(3);
  const n0 = by("notify");
  L.flash("TEST MESSAGE", "#fff", 2); run(0.3);
  if (by("notify") !== n0 + 1) fail(`a message on screen chimed ${by("notify") - n0} times (expected 1)`);
  run(3);
  AU.nextStation(1); run(0.5);
  if (by("notify") !== n0 + 1) fail("switching the radio chimed like a message");
  else ok("messages chime once, the radio's station name doesn't");
});

/* 8. clean-up */
guard("clean-up", () => {
  // the game keeps running, so a cop or a fight can start a new sound in these 8 s (that's what made this flaky on CI):
  // what must be gone is every one-shot from before, and anything whose end time has passed
  const t0 = ctx().currentTime;
  run(8);
  const d = D(), old = d.shotStarts.filter((s) => s < t0).length, over = d.shotEnds.filter((e) => e <= d.now).length;
  if (old > 0) fail(`${old} one-shots from before still connected 8 s later`);
  else if (over > 0) fail(`${over} one-shots past their end still connected`);
  else if (d.live > 0) console.log(`(${d.live} new one-shot(s) the running game started in these 8 s, still sounding)`);
  if (REC.endless.size > loops0 + 2) fail(`looping sources grew from ${loops0} to ${REC.endless.size}`);
  if (REC.errors.length) fail("the browser would have rejected: " + REC.errors.slice(0, 3).join("; "));
  console.log(`${D().stats.played} sounds played, ${D().stats.dropped} skipped, ${REC.endless.size} loops (music notes included)`);
});

console.log(fails ? `${fails} sound check(s) failed` : "stage 18.1 sound checks passed");
process.exit(fails ? 1 : 0);
