import assert from "node:assert/strict";
import { bootGame } from "./headless.mjs";
import { FakeCtx, REC } from "./fake-audio.mjs";

const m = await bootGame();
const { BOATS, BOAT_KINDS, buildBoat } = await import("../src/game/boat.js");
const D = await import("../src/game/boat-deck.js");
const R = await import("../src/game/25-passengers.js");
const AU = await import("../src/game/37-audio.js");
const { SWIM } = await import("../src/game/swim.js");
const { player, session } = m["05"], { net } = m["00"], { keys } = m["06"];
net.state = "on";
globalThis.AudioContext = FakeCtx;
AU.unlockAudio();
const loops = REC.endless.size;
const audio = () => { AU.A.ctx.currentTime += 1/60; AU.updateAudio(1/60); return AU.audioDebug(); };
const pitch = {};
for (const kind of BOAT_KINDS) {
  const v = buildBoat(kind);
  v.pos.set(-197,-2.2,-102);
  const p = { id: "driver", veh: v, vehKey: R.myVehKey(v), name: "Pilot", st: { m: "d" } };
  net.peers.set(p.id, p);
  session.mode = "foot";
  const spots = [];
  for (let i=0; i<R.rideSeats(v); i++) {
    const q = R.seatLocal(v, i, v.pos.clone());
    assert.ok(spots.every(s => s.distanceTo(q) > 0.6));
    spots.push(q);
    player.pos.copy(v.pos); player.pos.x += 1.8; player.swim = {};
    assert.equal(R.friendRideNear(), p);
    R.startRide(p, i);
    assert.ok(!player.swim && R.riding.board);
    for (let j=0;j<60;j++) R.updateRide(1/60);
    assert.equal(player.seat, 1);
    assert.ok(player.pos.distanceTo(D.hullWorld(v,q,v.pos.clone())) < 0.001);
    D.toggleDeck(R.riding);
    assert.ok(R.riding.deck);
    const initial = R.riding.deck.clone();
    keys.l = true;
    for (let j=0;j<80;j++) {
      v.heading += 0.03;
      v.body.rotation.x = 0.09;
      R.updateRide(1/60);
      R.updateRide(0);
      assert.ok(player.pos.distanceTo(v.pos) < v.bt.L / 2);
    }
    keys.l = false;
    assert.ok(initial.distanceTo(R.riding.deck) > 0.05);
    const ghost = {}, { x,z } = R.riding.deck;
    assert.ok(D.peerDeck(ghost,v,[p.id,i,p.vehKey,x,z],1));
    assert.ok(player.pos.distanceTo(ghost) < 0.001);
    assert.ok(!D.peerDeck(ghost,v,[p.id,i,p.vehKey,NaN,0],1));
    D.toggleDeck(R.riding);
    R.updateRide(0);
    assert.equal(player.seat, 1);
    R.endRide(false);
    assert.ok(!player.air && !R.riding);
  }
  session.mode = "drive"; m["04"].set_car(v);
  v.spool = 1; v.vel.set(v.bt.maxSpd,0,0);
  for (let j=0;j<60;j++) audio();
  const a = audio();
  assert.equal(a.engineKind, "outboard"); assert.equal(a.skid, 0);
  pitch[kind] = a.engineHz;
  console.log(kind, spots.length, "passenger seats", a.engineHz, "Hz");
}
assert.ok(pitch.speed > pitch.motor && pitch.motor > pitch.cruiser);
session.mode = "foot";
player.swim = {}; SWIM.under = true;
AU.sfxImpact("water", player.pos);
assert.equal(audio().muffle, 440);
SWIM.under = false;
assert.equal(audio().muffle, 20000);
assert.equal(REC.endless.size, loops);
console.log("Boat crews and marine audio passed");
if (BOATS.length) {
  const local = BOATS[0];
  net.peers.set("driver", { st: { v: { k: "boat", berth: 0, x: local.pos.x, z: local.pos.z } } });
  m["31"].syncBerths();
  assert.equal(local.group.visible, false);
  net.peers.clear();
  m["31"].syncBerths();
  assert.equal(local.group.visible, true);
}
