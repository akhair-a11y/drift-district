// Full host simulation, seven remote player states. No real sockets, GPU or live players.
import assert from "node:assert/strict";
import { bootGame } from "./headless.mjs";
const m = await bootGame();
const A = await import("../src/game/activity.js");
const { matchSpawn } = await import("../src/game/mg-deathmatch.js");
const { DM, toWorld, ensureArena } = await import("../src/game/dm-arena.js");
const { net } = await import("../src/game/00-scene.js");
const { addPeer } = await import("../src/game/23-online.js");
const { activeSquads } = await import("../src/game/mg-npc.js");
const { ui } = await import("../src/game/ctx.js");
for (const k of ["actHudRef","actBigRef","actResRef"]) ui[k] = { current: { style: {}, dataset: {} } };
const C = m["18"];
let t = 0;
function tick(n = 1) {
  for (let i=0; i<n; i++) m["35"].step(1/60,t+=1/60);
}
const key = k => assert(A.actKey(k), k);
tick(30);
Object.assign(net, { state:"on", id:"host", host:"host", name:"Host", ws:{readyState:1, send() {}} });
const [x,z] = toWorld(...DM.start);
const peers = Array.from({length:7}, (_,i) => {
  const id = "friend" + i;
  addPeer(id,id);
  return net.peers.get(id);
});
C.set_god(true);
const inventory = structuredClone(C.pl.inv);
const arena = ensureArena();
for (let game=0; game<3; game++) {
  A.dismountNow(x,z,Math.PI);
  for (const p of peers) Object.assign(p,{ x,z,y:0,st:{m:"f",p:[x,0,z],h:0,sp:0} });
  tick(10);
  if (!game) for (let i=0;i<8;i++) key("use");
  if (game) key("ArrowRight");
  C.pl.hp = 73; C.pl.armor = 19;
  key("race"); tick();
  const c = A.actCur();
  for (const p of peers) p.st.ac = [c.sid,0,0,0,1,100,0];
  tick(3);
  assert.equal(c.members.length,8);
  key("race"); tick();
  const D = c.data, sides = c.params.sides;
  assert.equal(D.S.peds.length,8);
  const starts = Array.from({length:16},(_,i) => matchSpawn(sides,i,1));
  assert.equal(new Set(starts.map(String)).size,16);
  if (game) for (const [i,[sx]] of starts.entries()) {
    assert.equal(Math.sign(sx),sides[i]===1 ? -1 : 1);
    assert.equal(Math.sign(matchSpawn(sides,i,2)[0]),-Math.sign(sx));
  }
  for (const r of D.rivals) {
    const [sx,sz] = toWorld(...starts[r.slot]);
    assert(Math.hypot(r.p.pos.x-sx, r.p.pos.z-sz) < .5, "wrong AI spawn");
  }
  peers.forEach((p,i) => {
    [p.x,p.z] = toWorld(...starts[i+1]);
    p.st.p = [p.x,0,p.z];
    p.st.ac[1] = 2;
  });
  tick(310);
  assert.equal(c.phase,"run");
  assert(!C.god && A.actBlocks("Cheats") && A.actBlocks("Police"));
  assert.equal(D.board.length,16);
  const samples = [];
  let bytes = 0, shots = 0;
  for (let i=0;i<600;i++) {
    const start = performance.now();
    tick();
    if (i%3===0) bytes = Math.max(bytes, Buffer.byteLength(JSON.stringify(A.actNet())));
    samples.push(performance.now()-start);
    if (D.rivals.some(r=>r.p.mgFired)) shots++;
  }
  assert(shots>0,"no shots in test arena");
  samples.sort((a,b)=>a-b);
  const mean = samples.reduce((a,b)=>a+b,0)/samples.length;
  console.log(c.params.mode, "600 steps", mean.toFixed(2), "ms mean,", samples[569].toFixed(2), "ms p95,", bytes, "bytes activity state");
  assert(mean < 16.67 && samples[569] < 33.34);
  assert(bytes < 4096);
  delete peers[0].st.ac;
  tick(3);
  assert(c.ctx.peers().find(p=>p.id===peers[0].id).gone);
  key("quit"); tick(5);
  assert.equal(A.actCur(),null);
  assert.equal(activeSquads(),0);
  assert.equal(ensureArena(),arena);
  assert(arena.gateCol.off);
  assert(C.god);
  assert.equal(C.pl.hp,73);
  assert.equal(C.pl.armor,19);
  assert.deepEqual(C.pl.inv,inventory);
  assert(!A.actBlocks("Weapons") && !A.actBlocks("Police"));
}
console.log("Eight players and eight rivals across three modes, city state restored on every exit.");
