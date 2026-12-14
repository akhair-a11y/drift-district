// check:parked — every parked car in the city is a real car (src/game/24-parked.js, parking-spots.js), headless:
//  1. the spot list holds the curbside cars and the car-park, garage, deck and dealership cars, each with a place,
//     a heading and a collider; the old curbside boxes are gone;
//  2. walking up to a parked car turns it into a real vehicle on its spot, facing the spot's way, with its collider
//     off; further ones are drawn instanced (the far-away Blender model in NEW, the code-built shape in CLASSIC);
//  3. F gets you in, it drives, and once it's off its spot the spot stays empty;
//  4. an explosion next to a far parked car wakes it in time to take the blast (chain explosions);
//  5. online: the host sends the taken spots with the world, a guest applies them, a guest's take reaches the host;
//  6. the cost stays small: few live cars, a bounded number of far ones and triangles, a quick update.
// Exit code 1 on any failure.   npm run check:parked
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const V = m["04"], P = m["05"], T = m["07"], K = m["24"], S = m["35"], G = m["21"], D = m["10"], O = m["31"];
const PS = await import("../src/game/parking-spots.js");
const { ui } = await import("../src/game/ctx.js");
const { net } = await import("../src/game/00-scene.js");
let bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok: " + msg);
const DT = 1 / 60;
let t = 0;
const frame = () => { t += DT; const a = performance.now(); S.step(DT, t); G.renderFrame(DT); return performance.now() - a; };
const run = (sec) => { for (let i = 0; i < Math.round(sec * 60); i++) frame(); };

/* 1. the spot list */
const spots = PS.PARK_SPOTS, curb = spots.filter((o) => o.kind === "curb"), lot = spots.filter((o) => o.kind === "lot");
if (curb.length < 100) fail(`only ${curb.length} curbside spots`);
if (lot.length < 10) fail(`only ${lot.length} car-park/garage/dealership spots`);
const broken = spots.filter((o, i) => o.id !== i || ![o.x, o.z, o.heading, o.y].every(Number.isFinite) || !o.c);
if (broken.length) fail(`${broken.length} spots without an id, place, heading or collider`);
const { props, pMesh } = m["02"];
const e = pMesh.instanceMatrix.array;
const boxes = props.filter((o) => !o.bar && o.ci != null && e[o.i * 16] !== 0);
if (boxes.length) fail(`${boxes.length} old curbside boxes still drawn`);
ok(`${spots.length} parked cars: ${curb.length} curbside, ${lot.length} in car parks, garages, decks and the dealership`);

/* quiet world: traffic off, the cars we don't need far away */
for (const tr of T.traffic) tr.mode = "off";
for (const p of m["08"].peds) p.pos.set(5000, 0, 5000);
for (const h of m["13"].helis) m["13"].hideHeli(h);
const pl = P.player;
P.session.mode = "foot";
// a curbside spot on the ground, away from the raceway
const o1 = curb.find((o) => !m["27"].onTrackPos(o.x, o.z) && Math.hypot(o.x, o.z) > 60) || curb[0];
const nx = Math.cos(o1.heading), nz = -Math.sin(o1.heading);   // the car's side
pl.pos.set(o1.x + 3 * nx, 0, o1.z + 3 * nz); pl.seq = { phase: "idle", t: 0 };
run(3);

/* 2. near: real; far: instanced */
const v1 = o1.v;
if (!v1 || V.vehicles.indexOf(v1) < 0) fail("walking up to a parked car didn't make it a real vehicle");
else {
  if (Math.hypot(v1.pos.x - o1.x, v1.pos.z - o1.z) > 0.5) fail(`the real car stands ${Math.hypot(v1.pos.x - o1.x, v1.pos.z - o1.z).toFixed(2)} m off its spot`);
  const dh = Math.abs(((v1.heading - o1.heading + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
  if (dh > 0.01) fail(`the real car faces ${dh.toFixed(2)} rad off its spot's heading`);
  if (o1.c && !o1.c.off) fail("the spot's collider is still on under the real car");
  ok(`near you: a real ${v1.name || v1.kind} on its spot, ${K.parkStats.live} live, ${K.parkStats.far} drawn further off`);
}
if (K.parkStats.live > K.LIVE.max + 6) fail(`${K.parkStats.live} parked cars live at once (cap ${K.LIVE.max} plus the ones right next to you)`);
if (K.parkStats.far < 20) fail(`only ${K.parkStats.far} parked cars drawn further off`);
const farTris = (mode) => {
  ui.cfgRef.current.carModel = mode; run(0.6);
  let tri = 0, n = 0;
  m["00"].scene.traverse((ob) => {
    if (!ob.isInstancedMesh || !ob.visible || !ob.count) return;
    if (!K.farMeshes().includes(ob)) return;
    const g = ob.geometry, c = g.index ? g.index.count : g.attributes.position ? g.attributes.position.count : 0;
    tri += (c / 3) * ob.count; n++;
  });
  return { tri, n, far: K.parkStats.far };
};
const fn = farTris("new"), fc = farTris("classic");
ok(`far ones: NEW ${fn.far} cars ${Math.round(fn.tri / 1000)}k triangles in ${fn.n} meshes; CLASSIC ${fc.far} cars ${Math.round(fc.tri / 1000)}k`);
if (fn.tri > 260000) fail(`the far parked cars draw ${Math.round(fn.tri / 1000)}k triangles in NEW (budget 260k)`);
if (fc.tri > 260000) fail(`the far parked cars draw ${Math.round(fc.tri / 1000)}k triangles in CLASSIC (budget 260k)`);
if (fn.n < 4) fail("NEW draws the far parked cars in fewer than 4 meshes (paint, glass, trim, lamps)");
ui.cfgRef.current.carModel = "new"; run(0.6);

/* 6. cost: the update itself */
{
  let worst = 0, sum = 0;
  for (let i = 0; i < 120; i++) { const a = performance.now(); K.updateParked(0.5); const d = performance.now() - a; sum += d; worst = Math.max(worst, d); }
  ok(`updateParked: ${(sum / 120).toFixed(2)} ms average, ${worst.toFixed(1)} ms worst (each call a full half-second tick)`);
  if (sum / 120 > 2) fail(`updateParked averages ${(sum / 120).toFixed(2)} ms per tick`);
}

/* 3. F gets you in, it drives, the spot stays empty */
if (v1) {
  P.session.mode = "foot"; pl.pos.set(o1.x + 3 * nx, 0, o1.z + 3 * nz); pl.seq = { phase: "idle", t: 0 };
  P.startEnter(v1);
  let k = 0;
  while (P.session.mode !== "drive" && k++ < 60 * 25) { v1.vel.set(0, 0, 0); frame(); }
  if (P.session.mode !== "drive" || V.car !== v1) fail("F didn't get you into the parked car");
  else {
    const i = { f: true, b: false, hb: false, steer: 0, nitro: false, mthr: 0 };
    const x0 = v1.pos.x, z0 = v1.pos.z;
    for (let j = 0; j < 90; j++) m["34"].simVehicle(v1, DT, i);
    const moved = Math.hypot(v1.pos.x - x0, v1.pos.z - z0);
    if (moved < 4) fail(`the parked car only moved ${moved.toFixed(1)} m in 1.5 s of throttle`);
    v1.pos.set(o1.x + 12 * Math.sin(o1.heading), 0, o1.z + 12 * Math.cos(o1.heading)); v1.vel.set(0, 0, 0);
    run(1.2);
    if (!o1.taken) fail("driving off didn't leave the spot empty");
    if (o1.v) fail("the spot still points at the car you drove off in");
    if (!K.parkTaken.has(o1.id)) fail("the taken spot isn't in the list the host sends");
    if (V.vehicles.indexOf(v1) < 0) fail("the car you drove off in was removed");
    run(1);
    if (o1.v) fail("a new car appeared on the spot you drove off from");
    ok(`in with F, drove ${moved.toFixed(1)} m, the spot stays empty`);
    P.startExit(); let j = 0; while (P.session.mode !== "foot" && j++ < 600) frame();
  }
}

/* 4. an explosion wakes the parked cars around it */
{
  const fx = m["07"].focusPos;
  const o2 = spots.find((o) => !o.v && !o.taken && (o.y || 0) === 0 && Math.hypot(o.x - fx.x, o.z - fx.z) > K.LIVE.dropAt + 40 && Math.hypot(o.x - fx.x, o.z - fx.z) < K.LIVE.far);
  if (!o2) fail("no far parked car to blow up");
  else {
    const n0 = V.vehicles.length;
    D.explodeAt(o2.x + 2, o2.z, 1, null, false);
    if (!o2.v) fail("an explosion 2 m from a parked car didn't make it a real one first");
    else {
      for (let i = 0; i < 60 * 3; i++) D.updateRockets(DT);
      if (!(o2.v.health < 100 || o2.v.wreck)) fail("the woken parked car took no damage from the blast");
      ok(`a blast next to a far parked car woke ${V.vehicles.length - n0} car(s); it took the hit (health ${Math.round(o2.v.health)}${o2.v.wreck ? ", wrecked" : ""})`);
    }
  }
}

/* 5. online */
{
  const sent = [];
  const ws0 = net.ws;
  net.ws = { readyState: 1, send: (s) => sent.push(JSON.parse(s)) };
  O.sendWorld(t);
  const w = sent.find((x) => x.t === "w");
  if (!w || !Array.isArray(w.pk) || !w.pk.includes(o1.id)) fail("the host's world message doesn't carry the taken parked spots");
  // a guest applying it: a live parked car on a taken spot goes
  const o3 = spots.find((o) => o.v && !o.taken && o.v !== V.car);
  if (o3) {
    const v3 = o3.v;
    K.markParkTaken([o3.id]);
    if (!o3.taken || o3.v || V.vehicles.indexOf(v3) >= 0) fail("a spot someone else took kept its car here");
  }
  // a guest's take reaches the host as an event
  const g0 = net.role;
  O.hostEvent({ k: "pk", s: 5 });
  if (!spots[5].taken || !K.parkTaken.has(5)) fail("the host didn't mark a spot a guest drove off from");
  net.ws = ws0; net.role = g0;
  ok("online: taken spots go out with the world, apply in a guest's game, a guest's take reaches the host");
}

if (bad) { console.log(`parked: ${bad} problem(s)`); process.exit(1); }
console.log("parked: all good");
process.exit(0);
