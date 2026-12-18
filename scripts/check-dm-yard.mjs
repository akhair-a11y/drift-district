// Stage 30.3. Exercise both halves of the yard in the real headless game.
import assert from "node:assert/strict";
import { bootGame } from "./headless.mjs";
const m = await bootGame();
const A = await import("../src/game/activity.js");
const { DM, ensureArena, toWorld } = await import("../src/game/dm-arena.js");
const { clearSegment } = await import("../src/game/dm-ai.js");
const { yardNav } = await import("../src/game/dm-nav.js");
const { ui } = await import("../src/game/ctx.js");
for (const k of ["actHudRef","actBigRef","actResRef"]) ui[k] = { current: { style: {}, dataset: {} } };
let t = 0;
function tick(n) {
  for (let i = 0; i < n; i++) m["35"].step(1/60, t += 1/60);
}
tick(15);
const arena = ensureArena(), nav = yardNav();
assert.equal(new Set(arena.meshes.map(m => m.material.map).filter(Boolean)).size, 1);
for (const s of [-1, 1]) {
  const point = (x,z,y=0) => ({ x: DM.cx+s*x, z: DM.cz+s*z, y: arena.y+y });
  for (const [x,z,d] of [[16,19,4],[-2,11,3]]) {
    assert(clearSegment(point(x,z-d,1.7), point(x,z+d,1.7)));
    assert(!clearSegment(point(x,z,1), point(x,z,4)));
    const path = nav.route(point(x,z-d), point(x,z+d));
    assert(path.length && path.length <= d*4+1 && path.every(n => n.y < .1));
  }
  const flank = nav.route(point(-29.5,3,3.25), point(-29.5,11,3.5));
  assert(flank.length && flank.length < 20 && flank.every(n => n.y >= 3.25));
}
console.log("Both loading bays, two container tunnels and both roof links clear.");
A.dismountNow(...toWorld(...DM.start), Math.PI);
tick(5);
assert(A.actKey("race"));
tick(50);
const match = A.actCur(), D = match.data, combat = m["18"];
assert.equal(match.phase, "count");
assert(A.actBlocks("Weapons"));
assert.equal(combat.curW().id, "fists");
const ped = D.rivals[0].p;
combat.hitPed(ped, 100, 1, 0, true);
assert.equal(ped.hp, 100);
for (let frame=0; frame<360 && match.phase === "count"; frame++) tick(1);
assert.equal(match.phase, "run");
tick(1); // the first run step paints the combat HUD
assert(!A.actBlocks("Weapons"));
const hud = () => ui.actHudRef.current.innerHTML;
assert.match(hud(), /R1\/.*\d+:\d\d.*LEFT/);
assert.doesNotMatch(hud(), /AMMO|ARMOUR|ALLIES|FIGHTER|<br>/);
const b = D.S.brains.get(ped);
ped.hp = 30;
ped.pos.set(DM.cx-28,0,DM.cz-15);
D.S.pickup(ped,b);
assert.equal(ped.hp,80);
assert.equal(D.picks[1],false);
ped.pos.set(DM.cx-14,3.5,DM.cz+11);
D.S.pickup(ped,b);
assert.equal(b.armor,50);
combat.hitPed(ped, 10, 0, 1, true);
assert.equal(ped.hp,76);
assert.equal(b.armor,44);
combat.playerHurt(999,DM.cx,DM.cz);
tick(10);
assert(A.actBlocks("Weapons"));
assert.match(hud(),/WATCHING/);
assert.match(hud(),/FIGHTER/);
assert.equal(D.board.find(f=>f.id===match.ctx.me).deaths,1);
const { scoreboard } = await import("../src/game/dm-score.js");
const card = scoreboard([{team:1, name:"<test>", kills:2, deaths:0,wins:1}], [0,1,0], true);
assert.match(card,/BLUE · CHAMPION/);
assert.match(card,/&lt;test&gt;/);
assert(!card.includes("<test>"));
assert(A.actKey("quit"));
tick(10);
assert.equal(A.actCur(),null);
console.log("Countdown, pickups, armour damage, spectator board, safe names and cleanup verified.");
const { spawnFor } = await import("../src/game/mg-deathmatch.js");
for (let round=1; round<=7; round++) {
  const starts = [];
  for (let slot=0; slot<16; slot++) {
    const [x,z] = toWorld(...spawnFor(slot,round));
    const node = nav.nearest({x,z});
    assert(node.links.length && Math.hypot(node.x-x,node.z-z) < .5 && node.y < .3);
    for (const other of starts) {
      assert(Math.hypot(other.x-x,other.z-z)>6);
      for (const y of [.9,1.3,1.7]) assert(!clearSegment({x,z,y}, {...other,y}), "exposed spawn " + slot);
    }
    starts.push({x,z});
  }
}
console.log("16 distinct hidden spawn points across seven rounds.");
