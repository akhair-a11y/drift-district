// Real match, real rayHit and arena. No rendering or network connection needed.
import assert from "node:assert/strict";
import { bootGame } from "./headless.mjs";
const m = await bootGame();
const A = await import("../src/game/activity.js");
const { DM, PICKUPS, toWorld } = await import("../src/game/dm-arena.js");
const { ROSTER, SKILL, fireAt, clearSegment } = await import("../src/game/dm-ai.js");
const { squadNet, activeSquads } = await import("../src/game/mg-npc.js");
const { ui } = await import("../src/game/ctx.js");
for (const key of ["actHudRef", "actBigRef", "actResRef"]) ui[key] = { current: { style: {}, dataset: {} } };
let time = 0;
function tick(n) {
  for (let i = 0; i < n; i++) m["35"].step(1 / 60, time += 1 / 60);
}
tick(10);
A.dismountNow(...toWorld(...DM.start), Math.PI);
tick(5);
for (let i = 0; i < 8; i++) assert(A.actKey("use"));
assert(A.actKey("quit"));
assert(A.actKey("race"));
tick(340);
const c = A.actCur();
assert.equal(c.phase, "run");
const { S, nav, rivals } = c.ctx.data;
assert.equal(S.peds.length, 8);
assert.deepEqual(rivals.map(r => r.name), ROSTER.map(r => r.name));
assert.equal(new Set(S.peds.map(p => p.mgLook.top)).size, 8);
assert([...S.brains.values()].every(b => b.skill === SKILL.hard));
assert(SKILL.easy.reaction > SKILL.normal.reaction && SKILL.normal.reaction > SKILL.hard.reaction);
assert(SKILL.easy.accuracy < SKILL.normal.accuracy && SKILL.normal.accuracy < SKILL.hard.accuracy);
const point = (x, z, y = 0) => ({ x: DM.cx + x, y, z: DM.cz + z });
const start = point(-32, -24);
for (const { x, z, y } of [...PICKUPS, { x: -32, z: 3 }, { x: 32, z: -3 }, { x: 0, z: -23 }, { x: 0, z: 23 }]) {
  const path = nav.route(start, point(x, z, y));
  assert(path.length && Math.abs(path.at(-1).y - (y || 0)) < .3, "unreachable " + [x, z, y]);
}
for (const side of [-1, 1]) for (const [x, z] of [[-25, 13.75], [20, 8.25]]) {
  const path = nav.route(point(x * side, z * side), point((x < 0 ? -19 : 14) * side, Math.sign(z) * 11 * side, DM.deck));
  assert(path.length < 24 && path.filter(n => n.kind === "step").length >= 9, "stair " + [x, z, side]);
}
console.log("Reached lanes, sheds, pickups, four stairs and tower via deck bridges.");
const [p, q, other] = S.peds;
const spawns = S.peds.map(r => r.pos.clone());
assert.equal(new Set(spawns.map(r => [r.x, r.z].join())).size, 8);
const target = () => ({ ...q.pos, ped: q, alive: true, id: "rival" });
let hits = 0;
const shot = () => fireAt(p, target(), 1, () => hits++);
p.heading = Math.PI / 2;
p.pos.copy(point(-20, 1)); q.pos.copy(point(-12, 1));
assert(!shot(), "shot through 3 m barrier");
p.pos.copy(point(-16.4, 1));
assert(!shot(), "barrel crossed barrier");
p.pos.copy(point(-20, -3)); q.pos.copy(point(-12, -3));
assert(shot(), "clear shot refused");
other.pos.copy(point(-16, -3));
assert(!shot(), "shot through another fighter");
other.pos.copy(point(31, 10));
q.pos.copy(point(-12, 1)); p.pos.copy(point(-20, 1));
assert(!shot() && hits === 1, "cached sight after target moved behind cover");
// Top of step 4 is 1.4m. Muzzle embedded in the next riser, eyes above it.
p.heading = Math.PI;
p.pos.copy(point(-22.75, 15)); q.pos.copy(point(-22.75, 12.25, 3.5));
assert(clearSegment(point(-22.75, 15, 1.6), point(-22.75, 12.25, 5)));
assert(!clearSegment(point(-22.75, 15, 1.4), point(-22.75, 14.5, 1.4)));
assert(!shot(), "fired with a clear eye line but a buried barrel");
p.heading = Math.PI / 2;
console.log("Checked clear, obstructed, intervening fighter and stale shot paths.");
q.pos.copy(point(-12, -3)); p.pos.copy(point(-20, -3));
const b = S.brains.get(p);
S.frozen = false;
const targets = S.targetsFor;
S.targetsFor = () => [target()];
b.mag = 1;
function step(n) {
  for (let i = 0; i < n; i++) { S.t += 1 / 60; S.step(p, 1 / 60); }
}
step(6);
assert.equal(p.mgFired, 1, "instant reaction");
step(15);
assert(b.reload > 0 && b.mode === "cover", "did not seek cover to reload");
const last = { ...b.memory };
q.pos.copy(point(32, 24));
step(18);
assert.equal(b.focus, undefined);
assert.deepEqual(b.memory, last, "tracked a hidden opponent");
assert.equal(p.mgFired, 2);
step(90);
assert(b.mag === 12 && b.reload <= 0);
S.targetsFor = targets;
p.pos.copy(point(0, 0, DM.deck));
assert.equal(squadNet(S)[0][7], DM.deck);
console.log("Verified reaction, cover, reload, last-known position and network height.");
// Start again and measure a full squad through the real frame loop.
A.actKey("quit"); tick(30);
assert.equal(activeSquads(), 0);
A.dismountNow(...toWorld(...DM.start), Math.PI);
tick(5); A.actKey("race"); tick(340);
const squad = A.actCur().ctx.data.S;
assert.equal(squad.peds.length, 8);
const begin = performance.now();
const moved = new Set();
for (let i = 0; i < 420; i++) {
  tick(1);
  for (const r of squad.peds) if (r.pos.distanceTo(spawns[ROSTER.findIndex(b => b.name === r.mgName)]) > 1) moved.add(r);
}
const cost = (performance.now() - begin) / 420;
assert(squad.peds.some(r => r.mgFired !== 0), "no shots in eight-bot match");
for (const r of squad.peds) assert(moved.has(r) || r.mgDead, r.mgName + " never left spawn");
console.log("Eight bots, 420 full headless steps:", cost.toFixed(2), "ms/step");
A.actKey("quit"); tick(30);
assert.equal(activeSquads(), 0);
