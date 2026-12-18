// Police keep their distance (headless, real game code), so you have room to fight back.
//  On foot at 3 stars: police cars pull up well short of you, officers with guns out hold a firing distance
//  (and still shoot), and back off if you walk at them. At 1 star, standing still still gets you busted.
//  In a car at 2 stars, they tail you instead of ramming.
// Exit code 1 on any failure.   npm run check:cops
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const S = m["35"], W = m["11"], P = m["05"], L = m["14"], C = m["18"], V = m["04"], PO = m["12"], PD = m["08"];
const { POLICE_GAP } = PO;
const { nearColliders } = await import("../src/game/01-city-layout.js");
let t = 0, bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const pl = C.pl, player = P.player;
const step = () => { t += 1 / 60; S.step(1 / 60, t); };
// a new "wasted" / "busted" this frame (the overlay timer jumps up when one starts)
let prevO = 0;
const fate = () => { const o = L.overlayT || 0, hit = o > prevO + 1; prevO = o; return hit ? L.lastFate : ""; };
for (let i = 0; i < 30; i++) step();

function reset(stars) {
  for (let i = 0; i < 60 * 5 && (L.overlayT || 0) > 0; i++) step();
  L.respawnPlayer(); L.clearPolice();
  for (let i = 0; i < 30; i++) step();
  prevO = L.overlayT || 0;
  P.session.mode = "foot"; pl.down = 0; pl.tumble = null; pl.tilt = 0;
  W.law.stars = stars; W.law.heat = W.STAR_HEAT[stars]; W.law.lastSeen = t; W.law.spawnT = 0;
}
const at = player.pos.clone();
const hold = () => { player.pos.copy(at); player.vel.set(0, 0, 0); };
const cars = () => V.vehicles.filter((v) => v.kind === "police" && v !== V.car && !v.wreck);
const cops = () => PD.peds.filter((p) => p.cop && p.state === "cop");

// 1. on foot, 3 stars, standing your ground
reset(3);
let carMin = 1e9, gunMin = 1e9, hpLost = 0, armed = 0, sawCop = false, frames = 0, gunFrames = 0, near = 0;
for (let i = 0; i < 60 * 75; i++) {
  hold(); const hp0 = pl.hp; step();
  if (pl.hp < hp0) hpLost += hp0 - pl.hp;
  pl.hp = 100; pl.armor = 100; W.law.stars = 3; W.law.heat = Math.max(W.law.heat, W.STAR_HEAT[3]);
  if (fate()) break;
  for (const v of cars()) { if (v.ai.deployed && !v._seenDeploy) { v._seenDeploy = true; carMin = Math.min(carMin, v.pos.distanceTo(player.pos)); } if (!v.ai.deployed) carMin = Math.min(carMin, v.pos.distanceTo(player.pos) + (v.vel.length() > 3 ? 1e9 : 0)); }
  for (const p of cops()) {
    sawCop = true;
    if (p.copT > 8) { gunFrames++; const d = p.pos.distanceTo(player.pos); gunMin = Math.min(gunMin, d); if (d < POLICE_GAP.shootMin - POLICE_GAP.backOff - 1) near++; }
  }
}
console.log(`3 stars on foot: closest stopped police car ${carMin.toFixed(1)} m, closest officer with gun out ${gunMin.toFixed(1)} m, ${(100 * near / Math.max(1, gunFrames)).toFixed(1)}% of officer time too close, damage taken ${hpLost.toFixed(0)}`);
if (!sawCop) fail("no officers got out of their cars");
if (carMin < POLICE_GAP.carStop[2] - 8) fail(`a police car stopped ${carMin.toFixed(1)} m from you (should stay near ${POLICE_GAP.carStop[2]} m)`);
if (gunMin < 10) fail(`an officer with a gun came within ${gunMin.toFixed(1)} m`);
if (near / Math.max(1, gunFrames) > 0.1) fail("officers spend too long inside their firing distance");
if (hpLost < 5) fail("officers never hit you, so they aren't shooting from their new distance");

// 2. walk straight at an officer: he backs off (also while he sidesteps for a clear shot). Measured on an officer who
// stays up for the whole walk: one that gets run over or caught in crossfire stops moving at all (a chance failure on
// CI). Up to 6 officers are tried (3 was too few once traffic AI changed who ends up where); the first one still up after the walk counts, with the same limit as before.
{
  const tried = new Set();
  let done = false;
  for (let tries = 0; tries < 6 && !done; tries++) {
    for (let i = 0; i < 60 * 3; i++) { hold(); step(); pl.hp = 100; W.law.stars = 3; }   // let them settle
    const pick = cops().filter((p) => !tried.has(p)).sort((a, b) => a.pos.distanceTo(player.pos) - b.pos.distanceTo(player.pos))[0];
    if (!pick) continue;
    tried.add(pick);
    const cop = pick, d0 = cop.pos.distanceTo(player.pos);
    let clean = true;
    for (let i = 0; i < 60 * 4; i++) {
      const dx = cop.pos.x - player.pos.x, dz = cop.pos.z - player.pos.z, d = Math.hypot(dx, dz);
      player.pos.x += (dx / d) * 4 / 60; player.pos.z += (dz / d) * 4 / 60; player.vel.set(0, 0, 0);
      step(); pl.hp = 100;
      if (cop.state !== "cop") { clean = false; break; }
    }
    const d1 = cop.pos.distanceTo(player.pos);
    at.copy(player.pos);
    // an officer whose back is to a wall can't back off any further: try another (which officer ends up where moves
    // with the seeded traffic, and three.js ids draw from Math.random too, so any change to the models can move it)
    const ax = cop.pos.x - player.pos.x, az = cop.pos.z - player.pos.z, aL = Math.hypot(ax, az) || 1;
    const bx = cop.pos.x + (ax / aL) * 1.2, bz = cop.pos.z + (az / aL) * 1.2;
    if (clean && nearColliders(bx, bz, 0.4).some((c) => bx > c.x0 - 0.4 && bx < c.x1 + 0.4 && bz > c.z0 - 0.4 && bz < c.z1 + 0.4)) {
      console.log(`walked at an officer: he backed into a wall, trying another (${d0.toFixed(1)} -> ${d1.toFixed(1)} m)`); continue;
    }
    if (!clean) { console.log(`walked at an officer: he went down, trying another (${d0.toFixed(1)} -> ${d1.toFixed(1)} m)`); continue; }
    done = true;
    console.log(`walked at an officer for 4 s: gap ${d0.toFixed(1)} m -> ${d1.toFixed(1)} m`);
    if (d1 < Math.min(d0, POLICE_GAP.shootMin) - 12) fail(`officer didn't back off (gap ${d0.toFixed(1)} -> ${d1.toFixed(1)} m)`);
  }
  if (!done) fail("no officer stayed up long enough to walk at");
}

// 3. one star, stand still: you still get busted
reset(1); at.copy(player.pos);
let busted = false;
for (let i = 0; i < 60 * 90 && !busted; i++) { hold(); step(); pl.hp = 100; W.law.stars = 1; W.law.lastSeen = t; if (fate() === "busted") busted = true; }
console.log(`1 star standing still: ${busted ? "busted" : "never busted"}`);
if (!busted) fail("standing still at 1 star never got you busted");

// 4. two stars sitting in a stopped car: police pull up short and send officers out, no ramming
reset(0); for (let i = 0; i < 60 * 3; i++) step();
P.session.mode = "drive";
W.law.stars = 2; W.law.heat = W.STAR_HEAT[2]; W.law.spawnT = 0;
const car = V.car, cAt = car.pos.clone();
let hits = 0, chased = false, carStop = 1e9;
for (let i = 0; i < 60 * 70; i++) {
  car.pos.copy(cAt); car.vel.set(0, 0, 0);
  step(); pl.hp = 100; W.law.stars = 2; W.law.lastSeen = t;
  if (fate() || P.session.mode !== "drive") break;
  for (const v of cars()) {
    const d = v.pos.distanceTo(car.pos); if (d < 40) chased = true; if (d < 4.5) hits++;
    if (v.ai.deployed && !v._seenDeploy) { v._seenDeploy = true; carStop = Math.min(carStop, d); }
  }
}
console.log(`2 stars in a stopped car: ${chased ? "police arrived" : "police never arrived"}, stopped ${carStop.toFixed(1)} m away, ${hits} frames touching`);
if (!chased) fail("police never reached you in the car test");
if (hits > 30) fail(`police drove into your stopped car at 2 stars (${hits} frames in contact)`);
if (carStop < 18) fail(`a police car stopped ${carStop.toFixed(1)} m from your car`);

// Mirror Lake. Test the same x/z above and below the island bridge.
if ((await import("../src/game/map-mode.js")).NEWMAP) {
  const { roadY, wetStep } = await import("../src/game/road-surface.js");
  const { waterAt } = await import("../src/game/water.js");
  const { copNetMsg, hiddenDiver } = await import("../src/game/cop-targets.js");
  reset(4);
  const unit = PO.spawnPolice(), pos = unit.pos;
  pos.set(-110, roadY(-110, -59), -59);
  PO.guardShore(unit);
  if (!unit.ai.bank || wetStep(pos.x, pos.z)) fail("bridge deck blocked");
  const deck = pos.clone(), w = waterAt(-110, -45);
  if (!w || !wetStep(-110, -45)) fail("missing lake fixture");
  pos.set(-110, w.bed, -45);
  PO.deployOfficers(unit);
  if (unit.ai.deployed || cops().length) fail("officers deployed on lakebed");
  PO.guardShore(unit);
  if (!pos.equals(deck)) fail("collision pushed cruiser into lake");
  player.pos.set(-110, waterAt(-110, -59).y - 2, -59);
  const hp = pl.hp;
  copNetMsg({ k: "copfire", d: 10, x: -111, z: -59 });
  if (!hiddenDiver() || hp !== pl.hp) fail("submerged target visible or hit online");
  PO.deployOfficers(unit);
  if (!cops().length) fail("dry bridge deployment blocked");
  for (const officer of cops()) {
    officer.copT = 9; officer.cool = 0; officer.bustT = 1;
    PO.updateCop(officer, 0.2);
    if (officer.bustT || officer.copT || wetStep(officer.pos.x, officer.pos.z)) fail("engaged swimmer below bridge");
  }
  unit.ai.deployed = false;
  let x = -110;
  while (x < 0 && wetStep(x, -45)) x++;
  pos.set(x + 5, roadY(x + 5, -45), -45); unit.heading = -Math.PI / 2;
  unit.vel.set(-14, 0, 0);
  const input = PO.policeInput(unit, 1/60);
  if (input.f || !input.hb || unit.vel.length() >= 14) fail("failed to brake before bank");
  console.log("Mirror Lake patrol, bridge deployment, swimmer and network checks complete");
}

console.log(bad ? `${bad} problem(s)` : "police distance checks passed");
process.exit(bad ? 1 : 0);
