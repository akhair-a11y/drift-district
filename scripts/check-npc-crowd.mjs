// R24 street people (npc-crowd.js, npc-fof.js) in the real game code:
//  1. bodies: the people near you are drawn on the player rig, men and women both, at most CROWD.rigs at once, and the
//     box person under each body is hidden; people further off keep the box body
//  2. clothes: plain everyday pieces only (no jackets, no hats or glasses piled up: at most one small extra)
//  3. holsters: an armed person carries the gun in a thigh holster; it is in the hand only once drawn to fight
//  4. fight or flight: shot at from range, about two in three fight (FOF.fight), the rest run to cover; people who
//     run for cover sprint faster than the old 4.6 m/s scatter and end up where a wall or car hides them from the shooter
//  5. with BASE on, the bodies are the base bodies; no NaN anywhere
//  6. everyday life (ped-life.js): someone on a bench or standing about keeps the body and sits or stands sensibly
// Exit code 1 on any failure.   npm run check:npccrowd
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const P = m["05"], S = m["35"], C = m["18"], W = m["11"], PD = m["08"];
const NC = await import("../src/game/npc-crowd.js");
const F = await import("../src/game/npc-fof.js");
const BB = await import("../src/game/base-body.js");
const { ui } = await import("../src/game/ctx.js");
const setModel = (v) => { ui.cfgRef = ui.cfgRef || { current: {} }; ui.cfgRef.current = { ...(ui.cfgRef.current || {}), charModel: v }; };
const pl = P.player, peds = PD.peds;
let t = 0, bad = 0;
const fail = (msg) => { bad++; if (bad <= 40) console.log("FAIL " + msg); };
const step = (n = 1, each) => {
  for (let i = 0; i < n; i++) {
    t += 1 / 60; S.step(1 / 60, t);
    W.law.stars = 0; W.law.heat = 0; W.law.reports.length = 0; C.pl.hp = 100;
    each && each(i);
  }
};
P.session.mode = "foot";
pl.pos.set(30, 0, 0); pl.vel.set(0, 0, 0);
step(30);

/* ---- 1. bodies ---- */
const near = () => peds.filter((p) => Math.hypot(p.pos.x - pl.pos.x, p.pos.z - pl.pos.z) < NC.CROWD.near);
// walk a few people over to us so there is a crowd to look at
let k = 0;
for (const p of peds) {
  if (p.seat || p.worker || p.mg || p.cop || p.emsBy || k >= 16) continue;
  const a = k * 0.7, r = 6 + k * 1.6;
  p.pos.set(pl.pos.x + Math.cos(a) * r, p.pos.y, pl.pos.z + Math.sin(a) * r);
  p._cx = p.pos.x; p._cz = p.pos.z;
  p.state = "walk"; k++;
}
step(20);
const rigs = NC.crowdRigs();
const used = rigs.filter((e) => e.ped);
console.log(`${near().length} people within ${NC.CROWD.near} m, ${used.length} on full bodies (cap ${NC.CROWD.rigs})`);
if (!used.length) fail("nobody near you got a body");
if (rigs.length > NC.CROWD.rigs) fail(`${rigs.length} rigs made, cap is ${NC.CROWD.rigs}`);
for (const e of used) {
  const p = e.ped;
  if (!e.rig.g.visible) fail(`ped ${p.idx}'s body is hidden`);
  if (Math.hypot(e.rig.g.position.x - p.pos.x, e.rig.g.position.z - p.pos.z) > 0.01) fail(`ped ${p.idx}'s body isn't where the ped is`);
  PD.pdTorso.getMatrixAt(p.idx, m.__mat || (m.__mat = new (await import("three")).Matrix4()));
  if (Math.abs(m.__mat.elements[0]) + Math.abs(m.__mat.elements[5]) > 1e-6) fail(`ped ${p.idx} still shows the box body under the rig`);
  const r = e.rig;
  if ([r.hips.position.y, r.armL.rotation.x, r.legL.rotation.x, r.g.rotation.y].some((x) => !Number.isFinite(x))) fail(`NaN in ped ${p.idx}'s pose`);
}
// the nearest people are the ones with bodies
const noBody = near().filter((p) => !p.rigE && NC.RIG_STATES.has(p.state) && !p.seat && !p.worker && !p.mg && !p.emsBy);
if (used.length < NC.CROWD.rigs && noBody.length) fail(`${noBody.length} people near you have no body while rigs are free`);

/* ---- 2. clothes ---- */
let men = 0, women = 0;
for (let i = 0; i < 200; i++) {
  const L = NC.npcLook();
  L.gender === "f" ? women++ : men++;
  if (L.topType === "jacket" || L.jacket !== 0x1d1d22 && L.topType === "jacket") fail("a jacket on a street person");
  const extras = ["hat", "glasses", "ears", "neck", "wrist", "ankle", "bag"].filter((s) => L.mh[s] && L.mh[s] !== "none");
  if (extras.length > 1) fail(`decked out: ${extras.join(", ")}`);
  if (!/casualsuit|sportsuit|worksuit/.test(L.mh.outfit)) fail(`not an everyday outfit: ${L.mh.outfit}`);
  if (L.mh.mus < 0 || L.mh.mus > 1 || L.mh.fat < 0 || L.mh.fat > 1) fail("a slider out of range");
}
console.log(`200 looks: ${men} men, ${women} women`);
if (men < 60 || women < 60) fail("men and women aren't both common");

/* ---- 3. holsters ---- */
const armed = used.find((e) => e.ped.npc && e.ped.npc.gun) || (() => {
  const e = used[0];
  e.ped.npc.gun = "pistol"; e.ped.armed = true; e.key = ""; return e;
})();
NC.CROWD.draw = 0.32;
step(10);
{
  const p = armed.ped;
  if (!p || !p.rigE) fail("the armed person lost their body");
  else {
    const V = armed.rig.carryV;
    const hol = V && V.slots && V.slots.holR;
    if (!hol || !hol.gun || !hol.gun.visible && !hol.g.visible) fail("an armed person shows no gun in a thigh holster");
    if (armed.gun && armed.gun.visible) fail("the gun is in the hand while they're only walking");
    // a fight: the gun comes out
    p.state = "fight"; p.fighter = true; p.armed = true; p.mad = 12;
    step(40, () => { p.state = "fight"; });
    if (!armed.gun || !armed.gun.visible) fail("an armed fighter didn't draw the gun");
    p.state = "walk"; p.mad = 0; p.shootT = 0; p.fofAim = 0;
    step(60, () => { p.state = "walk"; p.shootT = 0; p.fofAim = 0; });
    if (armed.gun && armed.gun.visible) fail("the gun stayed in the hand after the fight");
  }
}

/* ---- 4. fight or flight ---- */
{
  let fight = 0, n = 400;
  const p = peds.find((q) => !q.cop && !q.worker && !q.mg && !q.seat);
  for (let i = 0; i < n; i++) {
    p.fofDec = null; p.state = "walk"; p.fighter = false; p.fof = null; p.armed = i % 2 === 0;
    pl.pos.set(p.pos.x + 20, 0, p.pos.z);
    F.fofProvoke(p);
    if (p.state === "fight" || (p.fof && p.fof.fight)) fight++;
  }
  const share = fight / n;
  console.log(`shot at from range: ${(share * 100).toFixed(0)}% fight (FOF.fight ${F.FOF.fight})`);
  if (Math.abs(share - F.FOF.fight) > 0.08) fail("the fight share is off FOF.fight");
}
{
  // a near miss: bystanders run for cover, faster than the old scatter, and end up hidden from the shooter
  for (const p of peds) { p.fofDec = null; p.fof = null; }
  pl.pos.set(30, 0, 0);
  const watch = peds.filter((p) => !p.cop && !p.worker && !p.mg && !p.seat && Math.hypot(p.pos.x - pl.pos.x, p.pos.z - pl.pos.z) < 20).slice(0, 8);
  F.fofRng.force = 0.99;   // everyone picks flight for this test
  for (const p of watch) { p.state = "walk"; p.fighter = false; p.armed = false; }
  C.shotsHeard(pl.pos.x, pl.pos.z, true);
  F.fofRng.force = null;
  const inCover = watch.filter((p) => p.state === "cover");
  console.log(`${inCover.length} of ${watch.length} nearby people ran for cover`);
  if (watch.length && inCover.length < Math.ceil(watch.length / 2)) fail("shots close by didn't send people to cover");
  let top = 0;
  step(60, () => { for (const p of inCover) if (p.state === "cover") top = Math.max(top, p.animSpeed || 0); });
  console.log(`fastest run to cover: ${top.toFixed(1)} m/s`);
  if (inCover.length && top < 5) fail("people shot at don't run faster than the old 4.6 m/s scatter");
}
{
  // cover: a spot behind a wall or car, out of the shooter's line
  let found = 0, tries = 0;
  for (let i = 0; i < 30; i++) {
    const x = -120 + i * 8, z = (i % 5) * 12 - 24;
    tries++;
    const c = F.findCover(x, z, x + 15, z + 4);
    if (c) {
      found++;
      if (!Number.isFinite(c.x) || !Number.isFinite(c.z)) fail("a cover spot with NaN");
      if (Math.hypot(c.x - x, c.z - z) > F.FOF.coverR + 2) fail("a cover spot past the search range");
    }
  }
  console.log(`cover found at ${found} of ${tries} street spots`);
  if (found < tries / 3) fail("cover is hard to find on the streets");
}

/* ---- 6. everyday life: benches, phones, chats ---- */
{
  const e = NC.crowdRigs().find((x) => x.ped && !x.ped.cop && x.ped.state !== "down");
  if (!e) fail("no street body to sit down");
  else {
    const p = e.ped, r = e.rig;
    const hold = (st, extra) => step(40, () => { p.state = st; Object.assign(p, extra); p.vel.set(0, 0, 0); p.animSpeed = 0; });
    hold("lsit", { sitB: 1, ltimer: 30 });
    const sitHip = r.hips.position.y, thigh = r.legL.rotation.x;
    console.log(`on a bench: hips ${sitHip.toFixed(2)}, thigh ${thigh.toFixed(2)}`);
    if (e.ped !== p) fail("someone sitting down lost their body");
    if (!(sitHip < 0.6 && thigh < -1)) fail("someone on a bench isn't drawn sitting");
    hold("lstand", { sitB: 0, lpose: "phone", ltimer: 30 });
    if (e.ped !== p) fail("someone standing about lost their body");
    if (!(r.armR.rotation.x < -0.9 && r.foreR.rotation.x < -1.5)) fail("on the phone without a hand at the ear");
    for (const x of [r.hips.position.y, r.armR.rotation.x, r.legL.rotation.x, r.headG.rotation.y]) if (!Number.isFinite(x)) fail("NaN standing about");
    p.state = "walk"; p.lpose = null; p.sitB = 0; step(5);
  }
}

/* ---- 5. BASE bodies ---- */
{
  // every piece a street person can wear is a real item of the free MakeHuman set
  const IT = BB._test.ITEM;
  for (let i = 0; i < 300; i++) {
    const L = NC.npcLook();
    for (const [s, id] of Object.entries(L.mh)) if (typeof id === "string" && id !== "none" && !IT[s + ":" + id]) fail(`no such ${s}: ${id}`);
  }
  setModel("base"); BB.setBaseBodies(true);
  const live = () => NC.crowdRigs().filter((r) => r.ped);
  for (const e of live()) await BB.baseReady(e.rig);
  step(10);
  for (const e of live()) await BB.baseReady(e.rig);
  step(2);
  const on = live().filter((e) => e.rig.base && e.rig.base.shown).length;
  console.log(`BASE on: ${on} of ${live().length} street bodies are base bodies`);
  if (!live().length || on < live().length) fail("with BASE on, street people aren't on the base body");
  for (const e of live()) {
    const r = e.rig;
    if ([r.hips.position.y, r.armL.rotation.x, r.legL.rotation.x].some((x) => !Number.isFinite(x))) fail("NaN on a base body");
  }
  setModel("new"); BB.setBaseBodies(false);
  step(2);
}

for (const hz of [30, 60, 120]) {
  const ped = {};
  for (const [x,z] of [[0,1.4], [0,4.6], [-2,0], [0,-1.7], [0,0]]) {
    for (let n = 0; n < hz; n++) PD.measureStride(ped, x/hz, z/hz, 1/hz);
    if (Math.abs(ped.strideX-x) + Math.abs(ped.strideZ-z) + Math.abs(ped.animSpeed-Math.hypot(x,z)) > 0.01) fail("incorrect stride at " + hz);
  }
  PD.measureStride(ped, 50, 0, 1/hz);
  if (ped.animSpeed > 0.01) fail("teleport counted as stride");
}
if (bad) { console.log(`\n${bad} failure(s)`); process.exit(1); }
console.log("\nnpc crowd: all good");
process.exit(0);
