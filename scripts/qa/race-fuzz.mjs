// QA race fuzz: start solo races in random vehicles, do random things during them (drive badly, reset, shoot tyres,
// explosions, wanted stars, F, quit at a random phase or finish), then check you're back in the city as before:
// no race left over, rivals gone, vehicle count and scene objects back, your car out of race mode, not under the
// ground, no NaN, no exceptions.   node scripts/qa/race-fuzz.mjs [seed] [races]
import { bootGame } from "../headless.mjs";

const SEED = +(process.argv[2] || 1), N = +(process.argv[3] || 12);
let rs = SEED * 2713 + 9;
const rnd = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
const m = await bootGame();
await m["39"].warmupAll();
const { ui } = await import("../../src/game/ctx.js");
ui.menuCtl.current = { isOpen: false, open: () => {}, close: () => {} };
const SC = await import("../../src/game/00-scene.js");
const S = m["35"], P = m["05"], K = m["06"].keys, V = m["04"], T = m["07"], D = m["10"], W = m["11"], LL = m["14"], C = m["18"], H = m["33"];
const RC = m["26"], RF = m["28"], TY = m["30"], CB = m["02"];
let t = 0;
performance.now = () => 1e6 + t * 1000;   // race clock follows simulated time
const fin = (...a) => a.every(Number.isFinite);
const issues = new Map();
let desc = "";
const note = (k, msg) => { const e = issues.get(k); if (e) e.n++; else { issues.set(k, { n: 1, msg, desc }); console.log(`${k}: ${msg}   [${desc}]`); } };
const step = (n = 1, each) => { for (let i = 0; i < n; i++) { t += 1 / 60; try { S.step(1 / 60, t); } catch (e) { note("exception", e.stack.split("\n").slice(0, +(process.env.DEPTH || 3)).join(" | ")); } C.pl.hp = Math.max(C.pl.hp, 60); if (each && each() === false) break; } };
const ev = (code) => ({ code, key: "", repeat: false, target: null, preventDefault() {} });
const press = (c) => { try { H.onKeyDown(ev(c)); H.onKeyUp(ev(c)); } catch (e) { note("exception", e.stack.split("\n").slice(0, +(process.env.DEPTH || 3)).join(" | ")); } };
const countScene = () => { let n = 0; SC.scene.traverse(() => n++); return n; };
step(30);
const TT = T.TTYPES;
const designs = [() => V.ownCar, ...TT.map((ty) => () => V.buildFromTraffic(ty, 0x3a7bd5))];
for (let r = 0; r < N; r++) {
  for (const k in K) K[k] = false;
  W.law.stars = 0; W.law.heat = 0; LL.clearPolice();
  const v = designs[Math.floor(rnd() * designs.length)]();
  if (V.vehicles.indexOf(v) < 0) V.vehicles.push(v);
  V.set_car(v); P.session.mode = "drive";
  v.pos.set(RC.RACE.ring.x, 0, RC.RACE.ring.z); v.vel.set(0, 0, 0); v.heading = -Math.PI / 2; v.group.position.copy(v.pos);
  v.health = 100; v.wreck = false;
  step(10);
  global.gc && global.gc();
  const scene0 = countScene(), veh0 = V.vehicles.length;
  const how = ["quit-count", "quit-mid", "quit-late", "finish", "reset-spam", "stars", "boom", "F-key"][Math.floor(rnd() * 8)];
  desc = `race ${r} in ${v.type ? v.type.name : "own car"}, ${how}`;
  if (!RF.inRing()) { note("not-in-ring", "car on the pad isn't in the start ring"); continue; }
  RF.raceKey("start");
  step(120, () => !(RC.race && RC.race.phase === "count"));
  if (!RC.race) { note("no-race", "race never started"); continue; }
  let laps = 0, quitAt = how === "quit-count" ? 1 : how === "quit-mid" ? 30 + rnd() * 30 : how === "quit-late" ? 90 + rnd() * 60 : 1e9;
  const t0 = t;
  let worst = 0;
  // drive: steer at the race's own AI input for the player's car with random mistakes
  for (let f = 0; f < 60 * 420; f++) {
    const raced = t - t0;
    if (!RC.race || RC.race.phase === "left") break;
    if (RC.race.phase === "post" && raced > 5) break;
    if (raced > quitAt) { press("Backspace"); quitAt = 1e9; }
    let inp = null;
    try { if (V.car && V.car.racing) inp = RF.aiRaceInput(V.car, 1 / 60); } catch (e) { inp = null; }
    if (inp) { K.f = !!inp.f; K.b = !!inp.b; K.hb = !!inp.hb; K.l = inp.steer > 0.2; K.r = inp.steer < -0.2; K.nitro = !!inp.nitro; }
    else { K.f = true; }
    if (rnd() < 0.01) { K.l = !K.l; K.r = false; }
    if (how === "reset-spam" && f % 200 === 100) press("KeyR");
    if (how === "stars" && f % 600 === 0) { W.law.stars = 3; W.law.heat = W.STAR_HEAT[3]; W.law.lastSeen = D.simNow; }
    if (how === "boom" && f % 900 === 450 && V.car) D.explodeAt(V.car.pos.x + 6, V.car.pos.z + 6, 1, null, true);
    if (how === "F-key" && f % 700 === 350) press("KeyF");
    if (rnd() < 0.002 && V.car && V.car.racing && V.car.rr && V.car.raceSkin) { try { TY.punctureLocal(V.car, Math.floor(rnd() * V.car.raceSkin.userData.wheels.length)); } catch (e) { note("exception-puncture", `${e.stack.split("\n")[0]} (car racing ${V.car.racing}, rr ${!!V.car.rr}, raceSkinOn ${V.car.raceSkinOn}, mode ${P.session.mode}, phase ${RC.race && RC.race.phase}, bail ${V.car.bail})`); } }
    if (process.env.TRACE && f % 60 === 0) console.log(`  t${(t - t0).toFixed(0)} mode ${P.session.mode} racing ${V.car && V.car.racing} rr ${!!(V.car && V.car.rr)} skin ${!!(V.car && V.car.raceSkin)} on ${V.car && V.car.raceSkinOn} phase ${RC.race && RC.race.phase} stars ${W.law.stars}`);
    step();
    const c = V.car;
    if (c && !fin(c.pos.x, c.pos.y, c.pos.z, c.vel.x, c.vel.z)) { note("nan", "racing car NaN"); break; }
  }
  for (const k in K) K[k] = false;
  // let the race wind up, then leave if still in it
  step(60 * 8, () => !!RC.race);
  if (RC.race) { RF.raceLeave(""); step(400, () => !!RC.race); }
  step(60 * 3);
  W.law.stars = 0; W.law.heat = 0; LL.clearPolice(); step(30);
  global.gc && global.gc();
  if (RC.race) note("race-left-over", `race still there after leaving (phase ${RC.race.phase})`);
  if (V.car && (V.car.racing || V.car.raceSkinOn)) note("still-racing", "your car is still in race mode");
  const p = P.session.mode === "drive" && V.car ? V.car.pos : P.player.pos;
  if (!fin(p.x, p.y, p.z)) note("nan-after", "position NaN after the race");
  else {
    if (Math.abs(p.x) > m["01"].HALF + 5 || Math.abs(p.z) > m["01"].HALF + 5) note("not-back", `not back in the city after the race: ${p.x.toFixed(0)},${p.z.toFixed(0)} (${P.session.mode})`);
    if (p.y < CB.landHeightAt(p.x, p.z, p.y + 1) - 1) note("under-after", `under the ground after the race at ${p.x.toFixed(0)},${p.z.toFixed(0)}`);
  }
  const rivals = V.vehicles.filter((x) => x.racing && x !== V.car).length;
  if (rivals) note("rivals-left", `${rivals} race cars left racing after the race`);
  const sc = countScene(), vc = V.vehicles.length;
  if (vc > veh0 + 1) note("vehicles-grew", `vehicles ${veh0} -> ${vc} after the race`);
  console.log(`${desc}: phase reached ${how}, back in ${P.session.mode}, scene ${scene0} -> ${sc}, vehicles ${veh0} -> ${vc}`);
  if (P.session.mode === "foot") { V.set_car(V.ownCar); }
}
console.log(`seed ${SEED}: ${N} races; issues ${issues.size}`);
for (const [k, v] of issues) console.log(`  ${k} x${v.n}: ${v.msg} [${v.desc}]`);
process.exit(0);
